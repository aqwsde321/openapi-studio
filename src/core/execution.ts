import { buildMultipart } from "./multipart";
import { jsonEqual as isDeepStrictEqual } from "./json-equal";
import {
  isProvidedScenarioInput,
  matchesScenarioInputType,
  scenarioInputType,
  scenarioSchema,
  scenarioStepInputs,
  scenarioStepLabel,
  type Scenario,
  type Json,
  type ScenarioInputRequest,
  stepAuth,
  globalName,
  isBearerToken,
  type ValueBinding,
} from "./shared/scenario";
import type { ApiRequestTrace } from "./shared/workspace";
import { isBigInteger, parseJson } from "./shared/json";
import type { Multipart } from "./shared/multipart";
import { appendQueryParameter } from "./shared/query";
import { atPointer, GlobalStore, MissingValue, resolve, type Context, type Variables } from "./variables";

type Status = "passed" | "failed" | "blocked" | "skipped" | "cancelled";
type InputResult = { name: string; provided: boolean };
/** One response check: `expect` is its index in step.expect; absent = the automatic 2xx check. `actual` only for failures, shortened. */
export type CheckResult = { expect?: number; passed: boolean; actual?: string };
export type StepResult = {
  id: string;
  name: string;
  status: Status;
  durationMs: number;
  httpStatus?: number;
  error?: string;
  checks?: CheckResult[];
  failure?: {
    kind: "http" | "assertion" | "extraction" | "request" | "input" | "other";
    source?: "status" | "header" | "body";
    operator?: "exists" | "equals" | "contains";
  };
  input?: InputResult;
  inputs?: InputResult[];
};
export type RunResult = { status: Status; steps: StepResult[] };
export type RunOptions = {
  projectId: string;
  environment: string;
  servers: Record<string, { baseUrl: string }>;
  inputs?: Variables;
  signal?: AbortSignal;
  timeoutMs?: number;
  runId?: string;
  /** Sends the requests; defaults to the global fetch. */
  fetch?: typeof fetch;
  /** Browser-managed cookies and redirects. */
  credentials?: RequestCredentials;
  requestInput?: (request: ScenarioInputRequest) => Promise<Json | undefined>;
  onRequest?: (request: ApiRequestTrace, stepId: string) => void;
  onResponse?: (response: { headers: Record<string, string>; body: Json }, stepId: string) => void;
  onVariables?: (variables: Variables) => void;
  onProgress?: (progress: { completed: number; total: number; currentId: string | null; steps: StepResult[] }) => void;
  /** Resolves a `#/…` reference inside the spec so nested schemas can be checked. */
  resolveRef?: (ref: string) => Json | undefined;
  resolveOperation?: (
    server: string,
    api: Scenario["steps"][number]["api"],
  ) => {
    method: string;
    path: string;
    bodySchema?: Json;
    parameters?: Array<{ name: string; location: string; type: string; style?: string; explode?: boolean }>;
  };
};

type ResponseSnapshot = { status: number; headers: Record<string, string>; body: Json };
type RequestSnapshot = NonNullable<Scenario["steps"][number]["request"]>;

/** Its message is shown to the user as is, so it must never contain credentials or full URLs. A custom `fetch` may throw it too. */
export class RequestValueError extends Error {}
/** A scenario-level input that is missing or has the wrong type; its message names only the input. */
class ScenarioInputError extends MissingValue {}
class SafeCheckFailure extends Error {
  constructor(
    readonly failure: NonNullable<StepResult["failure"]>,
    message = "응답 검증 실패",
  ) {
    super(message);
  }
}

type SchemaNode = Record<string, unknown>;
const isRecord = (value: unknown): value is SchemaNode => value !== null && typeof value === "object" && !Array.isArray(value);
type RefResolver = (ref: string) => Json | undefined;
/** Looks up a `#/…` reference inside a loaded spec. */
export const specRefResolver =
  (spec: Json | undefined): RefResolver =>
  ref =>
    ref.startsWith("#/") && spec !== undefined ? atPointer(spec, ref.slice(1)) : undefined;

/** Follows `$ref` chains (bounded) so a schema node can be read; unresolvable nodes impose nothing. */
function schemaNode(raw: unknown, resolveRef: RefResolver | undefined): SchemaNode {
  let node = raw;
  for (let hops = 0; isRecord(node) && typeof node.$ref === "string"; hops++) {
    const target = hops < 20 ? resolveRef?.(node.$ref) : undefined;
    if (target === undefined) return {};
    node = target;
  }
  return isRecord(node) ? node : {};
}

/** `allOf` parts are merged into one node: every part's properties and required fields apply. */
function flatSchema(raw: unknown, resolveRef: RefResolver | undefined, depth = 0): SchemaNode {
  const node = schemaNode(raw, resolveRef);
  if (!Array.isArray(node.allOf) || depth > 8) return node;
  const { allOf, ...own } = node;
  const merged: SchemaNode = {};
  const properties: SchemaNode = {};
  const required = new Set<string>();
  for (const part of [...allOf, own]) {
    const flat = flatSchema(part, resolveRef, depth + 1);
    Object.assign(properties, isRecord(flat.properties) ? flat.properties : {});
    for (const field of Array.isArray(flat.required) ? flat.required : []) if (typeof field === "string") required.add(field);
    for (const key of ["type", "enum", "items", "nullable", "oneOf", "anyOf"]) if (flat[key] !== undefined) merged[key] = flat[key];
  }
  return { ...merged, ...(Object.keys(properties).length ? { properties } : {}), required: [...required] };
}

/** The JSON types a schema allows; undefined when it does not pin them down (oneOf/anyOf with different types, no type). */
function allowedTypes(node: SchemaNode, resolveRef: RefResolver | undefined, depth = 0): string[] | undefined {
  let types: string[] | undefined;
  if (typeof node.type === "string") types = [node.type];
  else if (Array.isArray(node.type)) types = node.type.filter((type): type is string => typeof type === "string");
  else if (isRecord(node.properties)) types = ["object"];
  else if (node.items !== undefined) types = ["array"];
  else if (depth < 4) {
    const alternatives = [...(Array.isArray(node.oneOf) ? node.oneOf : []), ...(Array.isArray(node.anyOf) ? node.anyOf : [])].map(option =>
      allowedTypes(flatSchema(option, resolveRef), resolveRef, depth + 1),
    );
    if (
      alternatives.length &&
      alternatives.every(option => option?.length === 1) &&
      new Set(alternatives.map(option => option![0])).size === 1
    )
      types = alternatives[0];
  }
  if (!types?.length) return undefined;
  return node.nullable === true && !types.includes("null") ? [...types, "null"] : types;
}

function matchesType(value: unknown, type: string): boolean {
  if ((type === "integer" || type === "number") && isBigInteger(value)) return true;
  return type === "integer" ? typeof value === "number" && Number.isInteger(value) : scenarioInputType(value as Json) === type;
}

/** The JSON sent for a body. Integers kept as digits (see parseJson) are written as numbers where the schema asks for one. */
export function requestBodyText(body: Json, bodySchema: Json | undefined, resolveRef?: RefResolver, indent?: number): string {
  const text = JSON.stringify(body, null, indent);
  if (bodySchema === undefined || !/\d{16}/.test(text)) return text;
  const mark = (value: Json, rawSchema: unknown): Json => {
    const node = flatSchema(rawSchema, resolveRef);
    if (isBigInteger(value)) {
      const types = allowedTypes(node, resolveRef) ?? [];
      return !types.includes("string") && types.some(type => matchesType(value, type)) ? `\0${value}\0` : value;
    }
    if (Array.isArray(value)) return value.map(item => mark(item, node.items));
    if (value === null || typeof value !== "object") return value;
    const properties = isRecord(node.properties) ? node.properties : {};
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        mark(item, Object.hasOwn(properties, key) ? properties[key] : node.additionalProperties),
      ]),
    );
  };
  return JSON.stringify(mark(body, bodySchema), null, indent).replace(/"\\u0000(-?\d+)\\u0000"/g, "$1");
}

function requestBindingHint(scenario: Scenario, field: string, value: unknown): string {
  if (typeof value !== "string") return "";
  const match = value.match(/^\{\{vars\.([A-Za-z][A-Za-z0-9_]*)\}\}$/);
  if (!match) return "";
  const binding = scenario.valueBindings.find(candidate => candidate.name === match[1]);
  if (!binding || binding.source !== "response" || binding.area !== "body") return "";
  const parent = binding.pointer ?? "";
  const escapedField = field.replace(/~/g, "~0").replace(/\//g, "~1");
  const suggested = `${parent}/${escapedField}`;
  return ` 현재 응답 연결 경로는 '${parent || "전체 응답"}'입니다. 응답 JSON의 '${field}' 키('${suggested}')를 선택하세요.`;
}

/**
 * Checks a request body against its schema before anything is sent: types, required fields (read-only ones
 * are filled in by the server), enums, and everything nested in objects and arrays. oneOf/anyOf are only
 * checked when every option has the same type, so a valid body is never rejected on a guess.
 */
function validateRequestBody(
  scenario: Scenario,
  index: number,
  body: Json | undefined,
  bodySchema: Json | undefined,
  resolveRef?: RefResolver,
): void {
  if (body === undefined || bodySchema === undefined) return;
  const templateBody = scenario.steps[index].request.body;
  const check = (path: string, value: Json, rawSchema: unknown, hint = ""): void => {
    const node = flatSchema(rawSchema, resolveRef);
    const types = allowedTypes(node, resolveRef);
    if (types && !types.some(type => matchesType(value, type))) {
      const expected = types.filter(type => type !== "null").join(" 또는 ") || "null";
      throw new RequestValueError(
        path === "body"
          ? `요청 본문 형식 오류: 명세는 ${expected}인데 현재 ${scenarioInputType(value)}입니다.`
          : `요청값 형식 오류: ${path}는 ${expected}이어야 하지만 현재 ${scenarioInputType(value)}입니다.${hint}`,
      );
    }
    if (value === null) return;
    // The spec's own big integers were rounded when it was read, so they cannot be compared.
    if (Array.isArray(node.enum) && !isBigInteger(value) && !node.enum.some(option => isDeepStrictEqual(option as Json, value)))
      throw new RequestValueError(
        `요청값 오류: ${path}는 ${node.enum.map(option => JSON.stringify(option)).join(", ")} 중 하나여야 합니다.`,
      );
    if (Array.isArray(value)) {
      if (node.items !== undefined) value.forEach((item, position) => check(`${path}[${position}]`, item, node.items));
      return;
    }
    if (typeof value !== "object") return;
    const properties = isRecord(node.properties) ? node.properties : {};
    for (const field of Array.isArray(node.required) ? node.required : []) {
      if (typeof field !== "string" || Object.hasOwn(value, field)) continue;
      if (schemaNode(properties[field], resolveRef).readOnly === true) continue;
      throw new RequestValueError(`필수 요청값 누락: ${path}.${field}`);
    }
    for (const [field, fieldSchema] of Object.entries(properties)) {
      if (!Object.hasOwn(value, field)) continue;
      const fieldHint =
        path === "body" ? requestBindingHint(scenario, field, isRecord(templateBody) ? templateBody[field] : undefined) : "";
      check(`${path}.${field}`, (value as Record<string, Json>)[field], fieldSchema, fieldHint);
    }
  };
  check("body", body, bodySchema);
}

function readBinding(
  binding: ValueBinding,
  requests: Map<string, RequestSnapshot>,
  responses: Map<string, ResponseSnapshot>,
): Json | undefined {
  if (binding.source === "request") {
    const request = requests.get(binding.step);
    if (!request) return undefined;
    const area = binding.area as "pathParams" | "query" | "headers" | "cookies" | "body";
    const value = request[area];
    return atPointer(value === undefined ? null : (value as Json), binding.pointer ?? "");
  }
  const response = responses.get(binding.step);
  if (!response) return undefined;
  if (binding.area === "body") return atPointer(response.body, binding.pointer ?? "");
  const header = binding.header?.toLowerCase();
  if (!header) return undefined;
  const found = Object.entries(response.headers).find(([name]) => name.toLowerCase() === header);
  return found?.[1];
}

/** Form fields are text, so a linked number or boolean is written out; a part whose value is a blank input is left out. */
function multipartTextValues(parts: Multipart): Multipart {
  return parts.flatMap((part): Multipart => {
    if (part.kind !== "text") return [part];
    const value = part.value as Json | undefined;
    if (value === undefined) return [];
    if (value === null || typeof value === "object")
      throw new RequestValueError(`요청값 오류: multipart 항목 '${part.name}'에는 객체·배열·null을 넣을 수 없습니다.`);
    return [{ ...part, value: String(value) }];
  });
}

/** A later link to a request field that was left out for a blank input is blank as well. */
function isBlankRequestValue(request: RequestSnapshot, binding: ValueBinding, context: Context): boolean {
  if (binding.source !== "request") return false;
  const written = atPointer(((request as Record<string, unknown>)[binding.area] ?? null) as Json, binding.pointer ?? "");
  return written !== undefined && resolve(written, context) === undefined;
}

function applyBindings(
  scenario: Scenario,
  index: number,
  context: Context,
  requests: Map<string, RequestSnapshot>,
  responses: Map<string, ResponseSnapshot>,
): void {
  const indexes = new Map(scenario.steps.map((step, stepIndex) => [step.id, stepIndex]));
  for (const binding of scenario.valueBindings) {
    const sourceIndex = indexes.get(binding.step);
    if (sourceIndex === undefined || sourceIndex >= index) continue;
    const value = readBinding(binding, requests, responses);
    if (value === undefined) continue;
    context.vars[binding.name] = structuredClone(value);
  }
}

/** Use the same resolved URL for session-cookie checks and the outgoing request. */
export function resolveRequestUrl(baseUrl: string, apiPath: string, pathParams: Record<string, Json> = {}): URL {
  const path = apiPath.replace(/\{([^}]+)\}/g, (_, key) => {
    const value = pathParams[key];
    if (value === undefined || value === null || typeof value === "object") throw new MissingValue(`경로 변수 오류: ${key}`);
    return encodeURIComponent(String(value));
  });
  const base = new URL(baseUrl);
  if (!["http:", "https:"].includes(base.protocol) || base.username || base.password || base.search || base.hash)
    throw new Error("잘못된 서버 주소");
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("?") || path.includes("#")) throw new Error("잘못된 API 경로");
  const url = new URL(base.toString().replace(/\/$/, "") + path);
  if (url.origin !== base.origin) throw new Error("API 서버 범위를 벗어난 경로");
  return url;
}

function validateBrowserHeaders(headers: Headers, cookies: Record<string, Json>): void {
  if (Object.keys(cookies).length || headers.has("cookie"))
    throw new RequestValueError("쿠키는 브라우저가 자동으로 보냅니다. 시나리오의 직접 쿠키 설정을 제거하세요.");
  const forbidden =
    /^(accept-charset|accept-encoding|access-control-request-headers|access-control-request-method|connection|content-length|date|dnt|expect|host|keep-alive|origin|permissions-policy|referer|set-cookie|te|trailer|transfer-encoding|upgrade|via|proxy-.*|sec-.*)$/i;
  for (const name of headers.keys())
    if (forbidden.test(name)) throw new RequestValueError(`브라우저가 관리하는 헤더는 직접 설정할 수 없습니다: ${name}`);
}

function waitForScenarioInput(options: RunOptions, request: ScenarioInputRequest): Promise<Json | undefined> {
  if (!options.requestInput) return Promise.resolve(undefined);
  const signal = options.signal;
  if (!signal) return options.requestInput(request);
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => signal.removeEventListener("abort", onAbort);
    const finish = (value: Json | undefined) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };
    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };
    const onAbort = () => finish(undefined);
    if (signal.aborted) {
      finish(undefined);
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    void options.requestInput!(request).then(finish, fail);
  });
}

/** Contains no raw request/response values; a masked trace adapter can be added for UI. */
export class ApiRunner {
  constructor(readonly globals = new GlobalStore()) {}

  async run(input: Scenario, options: RunOptions): Promise<RunResult> {
    const scenario = scenarioSchema.parse(input);
    const release = this.globals.acquire(options.projectId);
    try {
      const blank = new Set<string>();
      const context: Context = {
        inputs: structuredClone(options.inputs ?? {}),
        vars: structuredClone(scenario.vars),
        globals: this.globals.snapshot(options.projectId),
        blank,
      };
      // Reported as the first step being blocked, like a missing step input, so callers always get a result.
      const inputProblem = Object.entries(scenario.inputs).find(([key, definition]) => {
        const v = context.inputs[key];
        return !(v === undefined && !definition.required) && !matchesScenarioInputType(v, definition.type);
      })?.[0];
      const timeoutMs = options.timeoutMs ?? 30_000;
      const results: StepResult[] = [];
      const requestSnapshots = new Map<string, RequestSnapshot>();
      const responseSnapshots = new Map<string, ResponseSnapshot>();
      let stopped = false;
      for (const [index, step] of scenario.steps.entries()) {
        if (options.signal?.aborted || stopped) {
          results.push({
            id: step.id,
            name: scenarioStepLabel(step),
            status: options.signal?.aborted ? "cancelled" : "skipped",
            durationMs: 0,
          });
          continue;
        }
        options.onProgress?.({ completed: results.length, total: scenario.steps.length, currentId: step.id, steps: [...results] });
        const started = Date.now();
        // Time spent waiting for someone to type an input is not the API's time.
        let waitedMs = 0;
        let httpStatus: number | undefined;
        let checks: CheckResult[] | undefined;
        const inputResults: InputResult[] = [];
        const stepResult = (current: typeof step, status: Status): StepResult => ({
          id: current.id,
          name: scenarioStepLabel(current),
          status,
          httpStatus,
          durationMs: Date.now() - started - waitedMs,
          ...(checks ? { checks } : {}),
          ...(inputResults.length === 1 ? { input: inputResults[0] } : inputResults.length > 1 ? { inputs: inputResults } : {}),
        });
        try {
          if (index === 0 && inputProblem) throw new ScenarioInputError(inputProblem);
          applyBindings(scenario, index, context, requestSnapshots, responseSnapshots);
          const server = options.servers[step.server];
          if (!server) throw new MissingValue(`API 서버 없음: ${step.server}`);
          const api = options.resolveOperation
            ? options.resolveOperation(step.server, step.api)
            : "operationId" in step.api
              ? undefined
              : step.api;
          if (!api) throw new MissingValue("operationId 명세 연결이 필요합니다");
          for (const input of scenarioStepInputs(step)) {
            let value: Json | undefined;
            if (Object.hasOwn(context.vars, input.name)) value = context.vars[input.name];
            else if (Object.hasOwn(context.inputs, input.name)) value = context.inputs[input.name];
            else if (Object.hasOwn(context.globals, input.name)) value = context.globals[input.name];
            if (!isProvidedScenarioInput(value)) {
              const waitStarted = Date.now();
              value = await waitForScenarioInput(options, {
                ...input,
                runId: options.runId ?? "local-run",
                index,
                totalSteps: scenario.steps.length,
                stepId: step.id,
              });
              waitedMs += Date.now() - waitStarted;
            }
            if (options.signal?.aborted) throw new Error("실행 취소");
            const provided = isProvidedScenarioInput(value);
            inputResults.push({ name: input.name, provided });
            if (!provided) {
              if (input.required) throw new MissingValue(`필수 실행 입력 누락: ${input.name}`);
              blank.add(input.name);
            } else if (!matchesScenarioInputType(value, input.type)) {
              throw new MissingValue(`실행 입력 타입 오류: ${input.name} (${scenarioInputType(value)})`);
            } else {
              context.vars[input.name] = structuredClone(value!);
            }
          }
          const req = resolve(step.request as Json, context) as RequestSnapshot;
          if (req.multipart) req.multipart = multipartTextValues(req.multipart);
          requestSnapshots.set(step.id, structuredClone(req));
          for (const binding of scenario.valueBindings)
            if (binding.step === step.id && isBlankRequestValue(step.request, binding, context)) blank.add(binding.name);
          const url = resolveRequestUrl(server.baseUrl, api.path, req.pathParams);
          for (const [key, v] of Object.entries(req.query ?? {})) {
            const parameter =
              "parameters" in api ? api.parameters?.find(candidate => candidate.location === "query" && candidate.name === key) : undefined;
            appendQueryParameter(url, key, v, parameter);
          }
          const headers = new Headers(req.headers);
          const auth = stepAuth(scenario, step);
          if (auth) {
            if (headers.has("authorization")) throw new Error("단계 인증과 Authorization 헤더가 중복됩니다. 하나만 설정하세요");
            const variable = globalName(auth);
            const token = context.globals[variable];
            if (!isBearerToken(token)) throw new MissingValue(`인증 전역변수 '${variable}'에 유효한 토큰이 없습니다`);
            headers.set("Authorization", `Bearer ${token}`);
          }
          validateBrowserHeaders(headers, req.cookies ?? {});
          const multipart = req.multipart === undefined ? undefined : buildMultipart(req.multipart);
          if (multipart) headers.delete("content-type");
          if (req.body !== undefined && !headers.has("content-type")) headers.set("content-type", "application/json");
          const requestTrace: ApiRequestTrace = {
            method: api.method,
            url: url.toString(),
            headers: Object.fromEntries(headers.entries()),
            ...(multipart ? { body: multipart.trace as Json } : req.body !== undefined ? { body: structuredClone(req.body) } : {}),
          };
          options.onRequest?.(requestTrace, step.id);
          if ((req.body !== undefined || multipart) && /^(GET|HEAD)$/i.test(api.method))
            throw new RequestValueError(`${api.method.toUpperCase()} 요청에는 본문을 보낼 수 없습니다. 단계의 요청 본문을 제거하세요.`);
          const bodySchema = "bodySchema" in api ? api.bodySchema : undefined;
          validateRequestBody(scenario, index, req.body, bodySchema, options.resolveRef);
          const signal = AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(options.signal ? [options.signal] : [])]);
          const response = await (options.fetch ?? fetch)(url, {
            method: api.method,
            headers,
            body: multipart?.body ?? (req.body === undefined ? undefined : requestBodyText(req.body, bodySchema, options.resolveRef)),
            signal,
            credentials: options.credentials ?? "same-origin",
            redirect: "follow",
          });
          httpStatus = response.status;
          const text = await response.text();
          let body: Json = text;
          if (text) {
            try {
              body = parseJson(text);
            } catch {
              /* Non-JSON remains text. */
            }
          }
          responseSnapshots.set(step.id, { status: response.status, headers: Object.fromEntries(response.headers.entries()), body });
          options.onResponse?.({ headers: Object.fromEntries(response.headers.entries()), body }, step.id);
          const read = (source: string, pointer?: string, header?: string): Json | undefined =>
            source === "status"
              ? response.status
              : source === "header"
                ? (response.headers.get(header!) ?? undefined)
                : atPointer(body, pointer!);
          // Every check runs so the result can show each one; the step fails if any fails.
          const shown = (value: Json | undefined) => (value === undefined ? "없음" : (JSON.stringify(value) ?? "없음").slice(0, 80));
          checks = [];
          let firstFailure: NonNullable<StepResult["failure"]> | undefined;
          if (!step.expect?.some(expectation => expectation.source === "status")) {
            const passed = response.status >= 200 && response.status < 300;
            checks.push({ passed, ...(passed ? {} : { actual: String(response.status) }) });
            if (!passed) firstFailure ??= { kind: "http", source: "status" };
          }
          for (const [index, check] of (step.expect ?? []).entries()) {
            const actual = read(check.source, check.pointer, check.header);
            const expected = check.value === undefined ? undefined : resolve(check.value, context);
            // The expected value is an input that was left blank: there is nothing to compare with.
            if (check.operator !== "exists" && expected === undefined) continue;
            const passed =
              check.operator === "exists"
                ? actual !== undefined
                : check.operator === "equals"
                  ? isDeepStrictEqual(actual, expected)
                  : typeof actual === "string" && typeof expected === "string"
                    ? actual.includes(expected)
                    : Array.isArray(actual) && actual.some(v => isDeepStrictEqual(v, expected));
            checks.push({ expect: index, passed, ...(passed ? {} : { actual: shown(actual) }) });
            if (!passed) firstFailure ??= { kind: "assertion", source: check.source, operator: check.operator };
          }
          if (firstFailure) throw new SafeCheckFailure(firstFailure);
          const vars: Variables = {},
            globals: Variables = {};
          for (const extraction of step.extract) {
            const v = read(extraction.source, extraction.pointer, extraction.header);
            // Names where the value was looked for, never the value itself.
            if (v === undefined)
              throw new SafeCheckFailure(
                { kind: "extraction", source: extraction.source },
                `응답 저장 실패: ${extraction.source === "header" ? `응답 헤더 '${extraction.header}'` : `응답 본문 ${extraction.pointer || "전체"}`}에 값이 없어 ${extraction.target.startsWith("globals.") ? `전역변수 ${globalName(extraction.target)}` : `값 변수 ${extraction.target.slice(5)}`}에 저장하지 못했습니다.`,
              );
            const [scope, key] = extraction.target.split(".");
            Object.defineProperty(scope === "vars" ? vars : globals, key, { value: v, enumerable: true });
          }
          if (options.signal?.aborted) throw new Error("실행 취소");
          context.vars = { ...context.vars, ...vars };
          context.globals = { ...context.globals, ...globals };
          this.globals.commit(options.projectId, globals);
          results.push(stepResult(step, "passed"));
        } catch (error) {
          const { status, failure, message } = describeFailure(error, {
            aborted: options.signal?.aborted === true,
            httpStatus,
            timeoutMs,
            auth: stepAuth(scenario, step),
          });
          results.push({ ...stepResult(step, status), failure, error: message });
          stopped = scenario.onFailure === "stop" || status === "cancelled";
        }
      }
      options.onProgress?.({ completed: results.length, total: scenario.steps.length, currentId: null, steps: [...results] });
      options.onVariables?.(structuredClone(context.vars));
      return {
        status: results.some(r => r.status === "cancelled")
          ? "cancelled"
          : results.some(r => r.status === "failed")
            ? "failed"
            : results.some(r => r.status === "blocked")
              ? "blocked"
              : "passed",
        steps: results,
      };
    } finally {
      release();
    }
  }
}

type FailureContext = { aborted: boolean; httpStatus: number | undefined; timeoutMs: number; auth: string | undefined };

/** Status, failure kind and the message shown for a failed step. Network/library errors are never surfaced: they could contain credentials or URLs. */
function describeFailure(
  error: unknown,
  { aborted, httpStatus, timeoutMs, auth }: FailureContext,
): { status: Status; failure: NonNullable<StepResult["failure"]>; message: string } {
  if (aborted)
    return {
      status: "cancelled",
      failure: error instanceof SafeCheckFailure ? error.failure : { kind: error instanceof RequestValueError ? "request" : "other" },
      message: "실행 취소",
    };
  if (error instanceof MissingValue)
    return {
      status: "blocked",
      failure: { kind: "input" },
      message:
        error instanceof ScenarioInputError ? `실행 입력 누락 또는 타입 오류: ${error.message}` : "필수 변수 또는 API 설정이 없습니다",
    };
  if (error instanceof SafeCheckFailure) {
    const { failure } = error;
    const message =
      failure.kind === "extraction"
        ? error.message
        : failure.kind === "http"
          ? `HTTP ${httpStatus} 응답 (2xx 아님)${authHint(httpStatus, auth)}`
          : "응답 검증 실패";
    return { status: "failed", failure, message };
  }
  if (error instanceof RequestValueError) return { status: "failed", failure: { kind: "request" }, message: error.message };
  if (error instanceof Error && error.name === "TimeoutError")
    return {
      status: "failed",
      failure: { kind: "other" },
      message: `${formatDuration(timeoutMs)} 안에 응답이 끝나지 않았습니다. 서버 상태를 확인하거나 제한 시간을 늘리세요.`,
    };
  return {
    status: "failed",
    failure: { kind: "other" },
    message:
      httpStatus === undefined ? "요청을 보내지 못했습니다. 서버 주소·연결 상태나 단계 설정을 확인하세요." : "응답을 처리하지 못했습니다",
  };
}

function formatDuration(ms: number): string {
  return ms < 1000 ? `${ms}ms` : `${Math.round(ms / 100) / 10}초`;
}

/** What a 401/403 most likely means for this step's authentication setting. */
function authHint(httpStatus: number | undefined, auth: string | undefined): string {
  if (httpStatus === 401)
    return auth
      ? ` · 인증 토큰(${globalName(auth)})이 만료됐거나 맞지 않을 수 있습니다`
      : " · 이 단계에 인증이 없습니다. 시나리오 기본 인증이나 단계 인증을 설정하세요";
  if (httpStatus === 403) return " · 이 계정에 권한이 없을 수 있습니다";
  return "";
}
