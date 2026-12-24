// Converts between the stored catalog, Swagger UI state and Studio requests/responses.
import { requestBodyText, specRefResolver } from "../../../../core/execution";
import { type Json, type Scenario } from "../../../../core/shared/scenario";
import { parseJson } from "../../../../core/shared/json";
import { maxMultipartParts, maxUploadBytes, type Multipart } from "../../../../core/shared/multipart";
import { appendQueryParameter } from "../../../../core/shared/query";
import type { ApiCatalog, ApiOperation, ApiResponse } from "../../../../core/shared/workspace";
import { type SwaggerMap, type SwaggerSystem, type Selection } from "../model/swagger-types";

type StepRequest = Scenario["steps"][number]["request"];
const multipartType = "multipart/form-data";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function toPlain(value: unknown): unknown {
  if (!value || typeof value !== "object") return value;
  const candidate = value as { toJS?: () => unknown };
  return typeof candidate.toJS === "function" ? candidate.toJS() : value;
}

export function mapValue(map: unknown, key: string): unknown {
  if (!map || typeof map !== "object") return undefined;
  const candidate = map as { get?: (name: string, notSetValue?: unknown) => unknown };
  return typeof candidate.get === "function" ? candidate.get(key) : undefined;
}

export function textValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function operationSpec(operation: ApiOperation): Record<string, unknown> {
  const parameters = operation.parameters.map(parameter => ({
    name: parameter.name,
    in: parameter.location,
    required: parameter.required,
    ...(parameter.description ? { description: parameter.description } : {}),
    schema: { type: parameter.type },
    ...(parameter.example !== undefined ? { example: parameter.example } : {}),
  }));
  const hasBody = operation.bodySchema !== undefined || operation.bodyExample !== undefined || operation.bodyRequired;
  const requestBody = hasBody
    ? {
        required: operation.bodyRequired,
        content: {
          "application/json": {
            ...(operation.bodySchema !== undefined ? { schema: operation.bodySchema } : {}),
            ...(operation.bodyExample !== undefined ? { example: operation.bodyExample } : {}),
          },
        },
      }
    : undefined;
  return {
    tags: operation.tags?.length ? operation.tags : [operation.tag || "기타"],
    summary: operation.summary,
    ...(operation.description ? { description: operation.description } : {}),
    ...(operation.operationId ? { operationId: operation.operationId } : {}),
    ...(parameters.length ? { parameters } : {}),
    ...(requestBody ? { requestBody } : {}),
    responses: isRecord(operation.responses) ? operation.responses : { default: { description: "응답 명세가 없습니다" } },
  };
}

export function fallbackSpec(catalog: ApiCatalog, baseUrl: string): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const operation of catalog.operations) {
    paths[operation.path] ??= {};
    paths[operation.path][operation.method.toLowerCase()] = operationSpec(operation);
  }
  return {
    openapi: "3.0.3",
    info: { title: catalog.title, version: catalog.version },
    ...(baseUrl ? { servers: [{ url: baseUrl }] } : {}),
    ...(catalog.tags?.length ? { tags: catalog.tags } : {}),
    paths,
  };
}

export function buildSpec(catalog: ApiCatalog, baseUrl: string): Record<string, unknown> {
  const raw = isRecord(catalog.spec) ? catalog.spec : fallbackSpec(catalog, baseUrl);
  if (!baseUrl) return raw;
  // This embed executes against one configured backend. Keep Swagger's server
  // selectors consistent with that address, without changing the source catalog.
  const paths = isRecord(raw.paths)
    ? Object.fromEntries(
        Object.entries(raw.paths).map(([path, value]) => {
          if (!isRecord(value)) return [path, value];
          const item = { ...value };
          delete item.servers;
          for (const method of ["get", "put", "post", "delete", "options", "head", "patch", "trace"]) {
            if (!isRecord(item[method])) continue;
            const operation = { ...item[method] };
            delete operation.servers;
            item[method] = operation;
          }
          return [path, item];
        }),
      )
    : raw.paths;
  return { ...raw, paths, servers: [{ url: baseUrl }] };
}

const operationOf = (catalog: ApiCatalog, { path, method }: Selection): ApiOperation | undefined =>
  catalog.operations.find(item => item.key === `${method.toUpperCase()} ${path}`);

/** A JSON body as it is sent, indented for the editor and curl. */
export const bodyText = (catalog: ApiCatalog, selection: Selection, body: Json): string =>
  requestBodyText(body, operationOf(catalog, selection)?.bodySchema, specRefResolver(catalog.spec), 2);

export function requestBodyValue(catalog: ApiCatalog, selection: Selection, system: SwaggerSystem): Json | undefined {
  const operation = operationOf(catalog, selection);
  const operationHasBody =
    operation && (operation.bodySchema !== undefined || operation.bodyExample !== undefined || operation.bodyRequired);
  if (!operationHasBody) return undefined;
  // The editor stores the example it shows, so nothing here means the body was cleared: send none.
  const value = toPlain(system.oas3Selectors?.requestBodyValue(selection.path, selection.method));
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") return value as Json;
  if (!value.trim()) return undefined;
  try {
    return parseJson(value);
  } catch {
    throw new Error("요청 본문 JSON 문법을 확인하세요");
  }
}

export const sendsMultipart = ({ path, method }: Selection, system: SwaggerSystem): boolean =>
  system.oas3Selectors?.requestContentType(path, method) === multipartType;

async function filePart(name: string, file: File): Promise<Multipart[number]> {
  if (file.size > maxUploadBytes) throw new Error("파일은 5MB 이하만 지원합니다");
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  // In chunks: a whole file as call arguments overflows the stack.
  for (let start = 0; start < bytes.length; start += 0x8000) binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  return { kind: "file", name, file: { name: file.name, type: file.type, source: { kind: "inline", base64: btoa(binary) } } };
}

/** The filled-in form: the parts to send, and the same fields the way Swagger's curl prints them. */
async function multipartForm({ path, method }: Selection, system: SwaggerSystem): Promise<{ parts: Multipart; shown: FormData }> {
  const fields = toPlain(system.oas3Selectors?.requestBodyValue(path, method));
  const sendEmpty = system.oas3Selectors?.requestBodyInclusionSetting(path, method);
  const encoding = ["requestBody", "content", multipartType, "encoding"].reduce<unknown>(
    (node, key) => mapValue(node, key),
    system.specSelectors.operationWithMeta(path, method),
  );
  const parts: Multipart = [];
  const shown = new FormData();
  for (const [name, field] of Object.entries(isRecord(fields) ? fields : {})) {
    const value = isRecord(field) ? field.value : field;
    const items: unknown[] = Array.isArray(value) ? value : value === undefined || value === null || value === "" ? [] : [value];
    if (!items.length && mapValue(sendEmpty, name)) items.push("");
    const contentType = textValue(mapValue(mapValue(encoding, name), "contentType"))
      .split(",")[0]
      .trim();
    for (const item of items) {
      if (parts.length === maxMultipartParts) throw new Error(`multipart 항목은 ${maxMultipartParts}개까지 보낼 수 있습니다`);
      if (item instanceof File) {
        parts.push(await filePart(name, item));
        shown.append(name, item);
        continue;
      }
      const text = typeof item === "string" ? item : (JSON.stringify(item) ?? "");
      if (!contentType || contentType.startsWith("text/plain")) {
        parts.push({ kind: "text", name, value: text });
        shown.append(name, text);
      } else {
        // Only a file part can carry its own content type, e.g. JSON next to an upload.
        parts.push(await filePart(name, new File([text], "blob", { type: contentType })));
        shown.append(name, `${text};type=${contentType}`);
      }
    }
  }
  return { parts, shown };
}

/** What "Try it out" sends; `form` is the same multipart body for display. */
export async function buildRequest(
  catalog: ApiCatalog,
  selection: Selection,
  system: SwaggerSystem,
): Promise<{ request: StepRequest; form?: FormData }> {
  const request: StepRequest = { pathParams: {}, query: {}, headers: {}, cookies: {} };
  const values = toPlain(system.specSelectors.parameterValues([selection.path, selection.method], false));
  const parameterValues = isRecord(values) ? values : {};
  const operation = system.specSelectors.operationWithMeta(selection.path, selection.method);
  const parameters = mapValue(operation, "parameters");
  if (parameters && typeof (parameters as { forEach?: unknown }).forEach === "function") {
    (parameters as { forEach: (callback: (parameter: SwaggerMap) => void) => void }).forEach(parameter => {
      const name = textValue(mapValue(parameter, "name"));
      const location = textValue(mapValue(parameter, "in"));
      if (!name || !["path", "query", "header", "cookie"].includes(location)) return;
      const value = toPlain(parameterValues[`${location}.${name}`]);
      if (value === undefined || value === null) return;
      if (location === "path") request.pathParams![name] = value as Json;
      else if (location === "query") request.query![name] = value as Json;
      else if (location === "header") request.headers![name] = String(value);
      else request.cookies![name] = value as Json;
    });
  }
  if (sendsMultipart(selection, system)) {
    const { parts, shown } = await multipartForm(selection, system);
    return parts.length ? { request: { ...request, multipart: parts }, form: shown } : { request };
  }
  const body = requestBodyValue(catalog, selection, system);
  if (body !== undefined) request.body = body;
  return { request };
}

export function requestUrl(baseUrl: string, path: string, request: StepRequest, operation?: ApiOperation): string {
  const pathParams = request.pathParams ?? {};
  const resolvedPath = path.replace(/\{([^}]+)\}/g, (_, name: string) => encodeURIComponent(String(pathParams[name] ?? `{${name}}`)));
  try {
    const base = new URL(baseUrl);
    const url = new URL(`${base.toString().replace(/\/$/, "")}${resolvedPath}`);
    for (const [name, value] of Object.entries(request.query ?? {})) {
      if (value !== undefined)
        appendQueryParameter(
          url,
          name,
          value,
          operation?.parameters.find(parameter => parameter.location === "query" && parameter.name === name),
        );
    }
    return url.toString();
  } catch {
    return resolvedPath;
  }
}

export function displayRequest(
  catalog: ApiCatalog,
  selection: Selection,
  url: string,
  request: StepRequest,
  form?: FormData,
): Record<string, unknown> {
  const headers = { ...(request.headers ?? {}) };
  const cookies = Object.entries(request.cookies ?? {})
    .filter(([, value]) => value !== undefined && value !== null && typeof value !== "object")
    .map(([name, value]) => `${name}=${String(value)}`);
  if (cookies.length) headers.cookie = [headers.cookie, ...cookies].filter(Boolean).join("; ");
  if (form) {
    // Swagger prints the parts as -F only for exactly this header.
    for (const name of Object.keys(headers)) if (name.toLowerCase() === "content-type") delete headers[name];
    headers["content-type"] = multipartType;
  } else if (request.body !== undefined && !Object.keys(headers).some(name => name.toLowerCase() === "content-type"))
    headers["content-type"] = "application/json";
  return {
    method: selection.method.toUpperCase(),
    url,
    headers,
    ...(form ? { body: form } : {}),
    ...(request.body !== undefined
      ? { body: typeof request.body === "string" ? request.body : bodyText(catalog, selection, request.body) }
      : {}),
  };
}

export function responseText(body: Json | undefined): string {
  if (body === undefined) return "";
  return typeof body === "string" ? body : JSON.stringify(body, null, 2);
}

export function responseFromApi(response: ApiResponse, url: string): Record<string, unknown> {
  return {
    status: response.httpStatus ?? 0,
    headers: response.headers ?? {},
    text: responseText(response.body),
    duration: response.durationMs,
    url,
  };
}

export function responseFromError(error: unknown, url: string): Record<string, unknown> {
  const raw = error instanceof Error ? error.message : String(error);
  const message = raw.replace(/^Error invoking remote method '[^']+': Error: /, "");
  return {
    error: true,
    err: {
      name: "OpenAPIStudio",
      message,
      response: { status: 0, headers: {}, text: "", duration: 0, url },
    },
  };
}

export function tagNames(system: SwaggerSystem, catalog: ApiCatalog): string[] {
  const tagged = system.specSelectors.taggedOperations?.();
  const keySeq = tagged?.keySeq?.();
  const names = keySeq?.toArray?.().filter((value): value is string => typeof value === "string") ?? [];
  if (names.length) return names;
  return [
    ...new Set([
      ...(catalog.tags?.map(tag => tag.name) ?? []),
      ...catalog.operations.flatMap(operation => (operation.tags?.length ? operation.tags : [operation.tag || "기타"])),
    ]),
  ];
}
