import type { Json, Scenario } from "./scenario";

/**
 * The last values typed into the API docs' "Try it out" for one API, so they are filled in
 * again next time. They stay in this browser only, so nothing is filtered by name. The Authorization
 * header is the one exception: request auth supplies it, and the runner rejects both together.
 */
export type ApiDocInput = {
  pathParams?: Record<string, Json>;
  query?: Record<string, Json>;
  headers?: Record<string, string>;
  cookies?: Record<string, Json>;
  body?: Json;
};

const maxBodyLength = 100_000;

function keptValues<T extends Json>(
  values: Record<string, T> | undefined,
  skip: (name: string) => boolean = () => false,
): Record<string, T> | undefined {
  const kept = Object.entries(values ?? {}).filter(([name, value]) => !skip(name) && value !== undefined && value !== "");
  return kept.length ? Object.fromEntries(kept) : undefined;
}

/** What to remember from a docs request; undefined when nothing is left to keep. */
export function docInputFromRequest(request: Scenario["steps"][number]["request"]): ApiDocInput | undefined {
  const input: ApiDocInput = {};
  const pathParams = keptValues(request.pathParams),
    query = keptValues(request.query),
    cookies = keptValues(request.cookies);
  const headers = keptValues(request.headers, name => name.toLowerCase() === "authorization");
  if (pathParams) input.pathParams = pathParams;
  if (query) input.query = query;
  if (headers) input.headers = headers;
  if (cookies) input.cookies = cookies;
  if (request.body !== undefined && JSON.stringify(request.body).length <= maxBodyLength) input.body = request.body;
  return Object.keys(input).length ? input : undefined;
}
