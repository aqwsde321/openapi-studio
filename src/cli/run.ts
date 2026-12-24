import { ApiRunner, RequestValueError, specRefResolver } from "../core/execution";
import { readOpenApi } from "../core/openapi";
import {
  apiLabel,
  globalName,
  matchesOperation,
  parseScenario,
  scenarioStepInputs,
  stepAuth,
  type Json,
  type Scenario,
} from "../core/shared/scenario";
import { isBigInteger, parseJson } from "../core/shared/json";
import type { ApiResponse, ApiScenarioResult } from "../core/shared/workspace";
import { GlobalStore } from "../core/variables";
import { globalIssues, stepIssueLabel } from "../core/shared/preflight";
import { CookieJar } from "./cookies";
import { failureReport } from "../ui/entities/api-testing/lib/failure-report";

export type RunOptions = {
  source: string;
  spec: string;
  baseUrl: string;
  /** Hosts besides localhost that may be called. */
  allowHosts?: string[];
  /** Run inputs and globals as typed on the command line (strings). */
  inputs?: Record<string, string>;
  /** Run inputs from the environment: `inputs` wins, and names this scenario does not declare are ignored. */
  envInputs?: Record<string, string>;
  globals?: Record<string, string>;
  fetch?: typeof fetch;
};
export type RunReport = { ok: boolean; report: string };

const localHost = (host: string) => host === "localhost" || host.endsWith(".localhost") || host === "127.0.0.1" || host === "[::1]";
export const hostAllowed = (url: URL, allowHosts: string[] = []) =>
  localHost(url.hostname) || allowHosts.includes(url.hostname) || allowHosts.includes(url.host);

const hostNotAllowed = (url: URL) => `허용되지 않은 호스트입니다: ${url.host}. 개발 서버라면 --allow-host ${url.hostname}로 허용하세요`;

/**
 * Only allowed hosts are called, redirects are followed by hand so each hop is checked, and cookies are kept for the run.
 * As in a browser, Authorization is dropped for good once a redirect leaves the origin.
 */
function guardedFetch(real: typeof fetch, allowHosts: string[] | undefined): typeof fetch {
  const jar = new CookieJar();
  return (async (input: string | URL | Request, init: RequestInit = {}) => {
    let url = new URL(input instanceof Request ? input.url : String(input));
    let method = init.method ?? "GET",
      body = init.body;
    const baseHeaders = new Headers(init.headers);
    for (let hop = 0; hop < 6; hop++) {
      if (!hostAllowed(url, allowHosts)) throw new RequestValueError(hostNotAllowed(url));
      const headers = new Headers(baseHeaders);
      const cookies = jar.header(url);
      if (cookies) headers.set("cookie", cookies);
      const response = await real(url, { ...init, method, body, headers, redirect: "manual" });
      jar.store(url, response.headers.getSetCookie?.() ?? []);
      const location = response.headers.get("location");
      if (response.status < 300 || response.status >= 400 || !location) return response;
      const next = new URL(location, url);
      if (next.origin !== url.origin) baseHeaders.delete("authorization");
      url = next;
      if (response.status !== 307 && response.status !== 308) {
        method = "GET";
        body = undefined;
      }
    }
    throw new RequestValueError("리다이렉트가 너무 많습니다");
  }) as typeof fetch;
}

function typed(value: string, type: string): Json {
  if (type === "number") {
    const number = Number(value);
    if (value.trim() === "" || Number.isNaN(number)) throw new Error(`숫자가 아닙니다: ${value}`);
    return isBigInteger(value.trim()) ? value.trim() : number;
  }
  if (type === "boolean") {
    if (value !== "true" && value !== "false") throw new Error(`true 또는 false로 쓰세요: ${value}`);
    return value === "true";
  }
  if (type === "object" || type === "array") return parseJson(value);
  return value;
}

/** Things that would fail before a request is sent, in the same words the screen uses. */
function preflight(scenario: Scenario, catalog: ReturnType<typeof readOpenApi>, globals: Record<string, string>): string[] {
  const missingApis = scenario.steps.flatMap((step, index) =>
    catalog.operations.filter(op => matchesOperation(op, step.api)).length === 1
      ? []
      : [`${stepIssueLabel(step, index)}: 명세에서 API를 찾을 수 없습니다 (${apiLabel(step.api)})`],
  );
  const missingGlobals = globalIssues(scenario, globals, name => `--global ${name}=값 으로 넘기거나 앞 단계에서 추출하세요`);
  return [...missingApis, ...missingGlobals.map(issue => issue.message)];
}

/** Runs one scenario for real against an allowed server and says what happened in text an agent can act on. */
export async function runScenarioSource(options: RunOptions): Promise<RunReport> {
  const base = new URL(options.baseUrl);
  if (!hostAllowed(base, options.allowHosts)) throw new Error(hostNotAllowed(base));
  const catalog = readOpenApi(options.spec);
  const parsed = parseScenario(options.source);
  const scenario: Scenario = { ...parsed, steps: parsed.steps.map(step => ({ ...step, server: "api" })) };
  const types = new Map(scenario.steps.flatMap(step => scenarioStepInputs(step)).map(input => [input.name, input.type]));
  const declared = types.size ? `사용할 수 있는 이름: ${[...types.keys()].join(", ")}` : "이 시나리오에는 실행 입력이 없습니다";
  const issues = [
    ...preflight(scenario, catalog, options.globals ?? {}),
    ...Object.keys(options.inputs ?? {})
      .filter(name => !types.has(name))
      .map(name => `--input '${name}': 시나리오에 선언되지 않은 실행 입력입니다. ${declared}`),
  ];
  if (issues.length)
    return { ok: false, report: `실행 전에 보완이 필요합니다. 요청은 보내지 않았습니다.\n${issues.map(issue => `- ${issue}`).join("\n")}` };

  const inputs: Record<string, Json> = {};
  for (const [name, value] of Object.entries({ ...options.envInputs, ...options.inputs })) {
    const type = types.get(name);
    if (type) inputs[name] = typed(value, type);
  }

  const globals = new GlobalStore();
  globals.commit("cli", options.globals ?? {});
  const details = new Map<string, { request?: ApiResponse["request"]; headers?: Record<string, string>; body?: Json }>();
  let variables: Record<string, Json> = {};
  const result = await new ApiRunner(globals).run(scenario, {
    projectId: "cli",
    environment: "cli",
    servers: { api: { baseUrl: options.baseUrl } },
    inputs,
    runId: "cli",
    fetch: guardedFetch(options.fetch ?? globalThis.fetch, options.allowHosts),
    resolveRef: specRefResolver(catalog.spec),
    resolveOperation: (_server, api) => catalog.operations.find(op => matchesOperation(op, api))!,
    onRequest: (request, id) => details.set(id, { ...details.get(id), request }),
    onResponse: (response, id) => details.set(id, { ...details.get(id), ...response }),
    onVariables: value => {
      variables = value;
    },
  });
  const full: ApiScenarioResult = { ...result, variables, steps: result.steps.map(step => ({ ...step, ...details.get(step.id) })) };
  const lines = full.steps.map(
    (step, index) =>
      `${step.status === "passed" ? "✓" : step.status === "skipped" ? "-" : "✗"} ${index + 1}단계 · ${step.name} → ${step.httpStatus ? `HTTP ${step.httpStatus}` : step.status} (${step.durationMs}ms)`,
  );
  if (full.status === "passed") return { ok: true, report: `${lines.join("\n")}\n\n통과: ${scenario.name}` };
  return { ok: false, report: `${lines.join("\n")}\n\n${failureReport(scenario, full) || `실패: ${full.status}`}` };
}
