import { ApiRunner } from "../core/execution";
import { readOpenApi } from "../core/openapi";
import { parseScenario, scenarioStepInputs, type Json, type Scenario } from "../core/shared/scenario";
import type { ApiResponse, ApiScenarioResult } from "../core/shared/workspace";
import { atPointer, GlobalStore } from "../core/variables";
import { failureReport } from "../ui/entities/api-testing/lib/failure-report";

export type RunOptions = {
  source: string;
  spec: string;
  baseUrl: string;
  /** Hosts besides localhost that may be called. */
  allowHosts?: string[];
  /** Run inputs and globals as typed on the command line (strings). */
  inputs?: Record<string, string>;
  globals?: Record<string, string>;
  fetch?: typeof fetch;
};
export type RunReport = { ok: boolean; report: string };

const localHost = (host: string) => host === "localhost" || host.endsWith(".localhost") || host === "127.0.0.1" || host === "[::1]";
export const hostAllowed = (url: URL, allowHosts: string[] = []) =>
  localHost(url.hostname) || allowHosts.includes(url.hostname) || allowHosts.includes(url.host);

/** Only allowed hosts are called, redirects are followed by hand so each hop is checked, and cookies are kept for the run. */
function guardedFetch(real: typeof fetch, allowHosts: string[] | undefined): typeof fetch {
  const jar = new Map<string, Map<string, string>>();
  return (async (input: string | URL | Request, init: RequestInit = {}) => {
    let url = new URL(input instanceof Request ? input.url : String(input));
    let method = init.method ?? "GET",
      body = init.body;
    for (let hop = 0; hop < 6; hop++) {
      if (!hostAllowed(url, allowHosts))
        throw new Error(`허용되지 않은 호스트입니다: ${url.host}. 개발 서버라면 --allow-host ${url.hostname}로 허용하세요`);
      const headers = new Headers(init.headers);
      const cookies = [...(jar.get(url.host) ?? [])].map(([name, value]) => `${name}=${value}`).join("; ");
      if (cookies) headers.set("cookie", cookies);
      const response = await real(url, { ...init, method, body, headers, redirect: "manual" });
      for (const line of response.headers.getSetCookie?.() ?? []) {
        const [pair, ...attributes] = line.split(";");
        const [name, ...rest] = pair.split("=");
        const store = jar.get(url.host) ?? new Map<string, string>();
        jar.set(url.host, store);
        const expired = attributes.some(attribute => /^\s*max-age\s*=\s*0\s*$/i.test(attribute));
        if (expired || rest.join("=") === "") store.delete(name.trim());
        else store.set(name.trim(), rest.join("="));
      }
      const location = response.headers.get("location");
      if (response.status < 300 || response.status >= 400 || !location) return response;
      url = new URL(location, url);
      if (response.status !== 307 && response.status !== 308) {
        method = "GET";
        body = undefined;
      }
    }
    throw new Error("리다이렉트가 너무 많습니다");
  }) as typeof fetch;
}

function typed(value: string, type: string): Json {
  if (type === "number") {
    const number = Number(value);
    if (value.trim() === "" || Number.isNaN(number)) throw new Error(`숫자가 아닙니다: ${value}`);
    return number;
  }
  if (type === "boolean") {
    if (value !== "true" && value !== "false") throw new Error(`true 또는 false로 쓰세요: ${value}`);
    return value === "true";
  }
  if (type === "object" || type === "array") return JSON.parse(value) as Json;
  return value;
}

/** Things that would fail before a request is sent, in the same words the screen uses. */
function preflight(scenario: Scenario, catalog: ReturnType<typeof readOpenApi>, globals: Record<string, string>): string[] {
  const issues: string[] = [],
    available = new Set(Object.keys(globals).filter(name => globals[name] !== ""));
  scenario.steps.forEach((step, index) => {
    const label = `${index + 1}단계 · ${step.name || step.id}`;
    const matches = catalog.operations.filter(op =>
      "operationId" in step.api ? op.operationId === step.api.operationId : op.method === step.api.method && op.path === step.api.path,
    );
    if (matches.length !== 1)
      issues.push(
        `${label}: 명세에서 API를 찾을 수 없습니다 (${"operationId" in step.api ? step.api.operationId : `${step.api.method} ${step.api.path}`})`,
      );
    const auth = step.auth === "none" ? undefined : (step.auth ?? scenario.auth);
    if (auth && !available.has(auth.slice(8)))
      issues.push(
        `${label}: 인증 전역변수 '${auth.slice(8)}' 값이 없습니다. --global ${auth.slice(8)}=값 으로 넘기거나 앞 단계에서 추출하세요`,
      );
    for (const match of JSON.stringify([step.request, step.expect]).matchAll(/\{\{globals\.([A-Za-z][A-Za-z0-9_]*)\}\}/g))
      if (!available.has(match[1])) issues.push(`${label}: 전역변수 '${match[1]}' 값이 없습니다`);
    for (const extraction of step.extract) if (extraction.target.startsWith("globals.")) available.add(extraction.target.slice(8));
  });
  return [...new Set(issues)];
}

/** Runs one scenario for real against an allowed server and says what happened in text an agent can act on. */
export async function runScenarioSource(options: RunOptions): Promise<RunReport> {
  const base = new URL(options.baseUrl);
  if (!hostAllowed(base, options.allowHosts))
    throw new Error(`허용되지 않은 호스트입니다: ${base.host}. 개발 서버라면 --allow-host ${base.hostname}로 허용하세요`);
  const catalog = readOpenApi(options.spec);
  const parsed = parseScenario(options.source);
  const scenario: Scenario = { ...parsed, steps: parsed.steps.map(step => ({ ...step, server: "api" })) };
  const issues = preflight(scenario, catalog, options.globals ?? {});
  if (issues.length)
    return { ok: false, report: `실행 전에 보완이 필요합니다. 요청은 보내지 않았습니다.\n${issues.map(issue => `- ${issue}`).join("\n")}` };

  const types = new Map(scenario.steps.flatMap(step => scenarioStepInputs(step)).map(input => [input.name, input.type]));
  const inputs: Record<string, Json> = {};
  for (const [name, value] of Object.entries(options.inputs ?? {})) inputs[name] = typed(value, types.get(name) ?? "string");

  const globals = new GlobalStore();
  globals.commit("cli", options.globals ?? {});
  const details = new Map<string, { request?: ApiResponse["request"]; headers?: Record<string, string>; body?: Json }>();
  let variables: Record<string, Json> = {};
  const original = globalThis.fetch;
  globalThis.fetch = guardedFetch(options.fetch ?? original, options.allowHosts);
  try {
    const result = await new ApiRunner(globals).run(scenario, {
      projectId: "cli",
      environment: "cli",
      servers: { api: { baseUrl: options.baseUrl } },
      inputs,
      runId: "cli",
      resolveRef: ref => (ref.startsWith("#/") && catalog.spec !== undefined ? atPointer(catalog.spec, ref.slice(1)) : undefined),
      resolveOperation: (_server, api) =>
        catalog.operations.find(op =>
          "operationId" in api ? op.operationId === api.operationId : op.method === api.method && op.path === api.path,
        )!,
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
  } finally {
    globalThis.fetch = original;
  }
}
