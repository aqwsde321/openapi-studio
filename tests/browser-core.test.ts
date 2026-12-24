import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readOpenApi } from "../src/core/openapi";
import { jsonEqual } from "../src/core/json-equal";
import { resolveConfiguration } from "../src/browser/config";
import { BrowserWorkspace } from "../src/browser/workspace";
import { buildSpec } from "../src/ui/pages/api-testing/lib/swagger-request";
import type { StudioData } from "../src/browser/storage";

const catalog = readOpenApi(readFileSync(new URL("../demo/openapi.json", import.meta.url), "utf8"));
function memoryStorage() {
  const data: StudioData = { version: 1, scenarios: [], globals: {}, docInputs: {}, requestAuth: null };
  return { data, read: async () => structuredClone(data), update: async <T>(change: (data: StudioData) => T) => change(data), close() {} };
}
test("JSON equality ignores property insertion order without changing array/scalar semantics", () => {
  assert.equal(jsonEqual({ a: 1, b: [null, true] }, { b: [null, true], a: 1 }), true);
  assert.equal(jsonEqual([1, 2], [2, 1]), false);
  assert.equal(jsonEqual(1, "1"), false);
  assert.equal(jsonEqual({ a: null }, {}), false);
});
test("backend base path, relative servers, variables and override resolve consistently", () => {
  const config = resolveConfiguration({ element: "#app", specUrl: "/docs/openapi.json" }, catalog, "https://backend.test/ui");
  assert.equal(config.baseUrl, "https://backend.test/demo-api");
  const next = { ...catalog, spec: { servers: [{ url: "../{base}", variables: { base: { default: "api" } } }], paths: {} } };
  assert.equal(
    resolveConfiguration({ element: "#app", specUrl: "/docs/openapi.json" }, next, "https://backend.test/ui").baseUrl,
    "https://backend.test/api",
  );
  assert.equal(
    resolveConfiguration({ element: "#app", specUrl: "/docs/openapi.json", baseUrl: "/custom" }, next, "https://backend.test/ui").baseUrl,
    "https://backend.test/custom",
  );
  assert.throws(() =>
    resolveConfiguration({ element: "#app", specUrl: "/docs", baseUrl: "javascript:alert(1)" }, next, "https://backend.test/ui"),
  );
});
test("operation servers are rejected unless backend override is explicit", () => {
  const next = { ...catalog, spec: { paths: { "/other": { get: { servers: [{ url: "https://other.test" }] } } } } };
  assert.throws(() => resolveConfiguration({ element: "#app", specUrl: "/docs" }, next, "https://backend.test/ui"), /baseUrl/);
});
test("an explicit backend also governs Swagger server selectors without mutating the catalog", () => {
  const spec = {
    ...(catalog.spec as Record<string, unknown>),
    paths: {
      "/other": {
        servers: [{ url: "https://path.test" }],
        get: { servers: [{ url: "https://operation.test" }], responses: { "200": { description: "OK" } } },
      },
    },
  };
  const next = { ...catalog, spec };
  const config = resolveConfiguration({ element: "#app", specUrl: "/docs", baseUrl: "/custom" }, next, "https://backend.test/ui");
  const shown = buildSpec(next, config.baseUrl);
  assert.deepEqual(shown.servers, [{ url: "https://backend.test/custom" }]);
  const paths = shown.paths as typeof spec.paths;
  assert.equal(paths["/other"].servers, undefined);
  assert.equal(paths["/other"].get.servers, undefined);
  assert.deepEqual(spec.paths["/other"].get.servers, [{ url: "https://operation.test" }]);
});
test("tokens produced by an earlier login are not blocked by a stale saved value", async () => {
  const storage = memoryStorage();
  storage.data.globals.accessToken = { obsolete: true };
  const config = resolveConfiguration({ element: "#app", specUrl: "/demo/openapi.json" }, catalog, "https://backend.test/ui");
  const workspace = new BrowserWorkspace(config, catalog, storage);
  const source = readFileSync(new URL("../demo/scenario.yaml", import.meta.url), "utf8");
  const preview = await workspace.preview(source);
  assert.deepEqual(preview.issues, []);
  assert.deepEqual(preview.executionIssues, []);
  assert.equal(preview.scenario.valueBindings.length, 1);
});
test("separate backends in YAML cannot be silently routed into the embedded backend", async () => {
  const workspace = new BrowserWorkspace(
    resolveConfiguration({ element: "#app", specUrl: "/demo/openapi.json" }, catalog, "https://backend.test/ui"),
    catalog,
    memoryStorage(),
  );
  await assert.rejects(
    workspace.preview("name: wrong\nsteps:\n  - { server: first, api: POST /auth/login }\n  - { server: second, api: POST /auth/login }\n"),
    /여러 서버/,
  );
});
test("browser-managed cookie parameters do not block login followed by a cookie request", async () => {
  const workspace = new BrowserWorkspace(
    resolveConfiguration({ element: "#app", specUrl: "/demo/openapi.json" }, catalog, "https://backend.test/ui"),
    catalog,
    memoryStorage(),
  );
  assert.deepEqual(
    (await workspace.preview("name: session\nserver: backend\nsteps:\n  - api: POST /auth/login\n  - api: GET /session\n")).issues,
    [],
  );
  assert.match(
    (await workspace.preview("name: manual\nserver: backend\nsteps:\n  - api: GET /session\n    cookies: { custom: value }\n")).issues.join(
      "\n",
    ),
    /직접 쿠키/,
  );
});
test("failed extraction cannot rewrite a global edited in another tab", async t => {
  const storage = memoryStorage();
  storage.data.globals.accessToken = "old";
  const workspace = new BrowserWorkspace(
    resolveConfiguration({ element: "#app", specUrl: "/demo/openapi.json" }, catalog, "https://backend.test/ui"),
    catalog,
    storage,
  );
  t.mock.method(globalThis, "fetch", async () => {
    storage.data.globals.accessToken = "changed-in-another-tab";
    return new Response("{}", { status: 200 });
  });
  const scenario = workspace.normalize(
    "name: extraction\nserver: backend\nsteps:\n  - api: POST /auth/login\n    extract: [{ pointer: /missing, target: globals.accessToken }]\n",
  );
  assert.equal((await workspace.run(scenario, {})).status, "failed");
  assert.equal(storage.data.globals.accessToken, "changed-in-another-tab");
});

test("bulk globals merge atomically and reject invalid names and active execution", async () => {
  const storage = memoryStorage();
  storage.data.globals = { keep: "old", userId: 42 };
  const config = resolveConfiguration({ element: "#app", specUrl: "/demo/openapi.json" }, catalog, "https://backend.test/");
  const workspace = new BrowserWorkspace(config, catalog, storage);
  await workspace.bridge.setGlobals(config.scope, { userId: "123", token: "abc" });
  assert.deepEqual(storage.data.globals, { keep: "old", userId: "123", token: "abc" });
  await assert.rejects(workspace.bridge.setGlobals(config.scope, { partial: "secret", "bad-name": "secret" }));
  assert.equal(Object.hasOwn(storage.data.globals, "partial"), false);
  workspace.active = new AbortController();
  await assert.rejects(workspace.bridge.setGlobals(config.scope, { token: "new" }), /실행 중/);
  assert.equal(storage.data.globals.token, "abc");
});
test("subscribers hear when a run asks for input and when the request ends, without polling", async () => {
  const workspace = new BrowserWorkspace(
    resolveConfiguration({ element: "#app", specUrl: "/demo/openapi.json" }, catalog, "https://backend.test/ui"),
    catalog,
    memoryStorage(),
  );
  const seen: Array<string | null> = [];
  const unsubscribe = workspace.subscribePending(() => {
    const request = workspace.getPendingInput();
    seen.push(request ? request.name : null);
    if (request) workspace.cancel();
  });
  const { scenario } = await workspace.preview(`name: 입력
server: backend
steps:
  - api: GET /items/{id}
    inputs: [{ name: itemId, label: 항목 }]
    pathParams: { id: "{{inputs.itemId}}" }
`);
  const result = await workspace.run(scenario, {});
  unsubscribe();
  assert.equal(result.status, "cancelled");
  assert.deepEqual(seen, ["itemId", null]);
  assert.equal(workspace.getPendingInput(), null);
});

test("a run and its inputs work without crypto.randomUUID, as on a plain http page", async t => {
  Object.defineProperty(crypto, "randomUUID", { configurable: true, value: undefined });
  t.after(() => delete (crypto as { randomUUID?: unknown }).randomUUID);
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    calls.push(String(url));
    return new Response("{}");
  });
  const config = resolveConfiguration({ element: "#app", specUrl: "/demo/openapi.json" }, catalog, "https://backend.test/ui");
  const workspace = new BrowserWorkspace(config, catalog, memoryStorage());
  const { scenario } = await workspace.preview(`name: 입력
server: backend
steps:
  - api: GET /items/{id}
    inputs: [{ name: itemId, type: number }, { name: page, type: number }]
    pathParams: { id: "{{inputs.itemId}}" }
    query: { page: "{{inputs.page}}" }
`);
  const requestIds: string[] = [];
  const running = workspace.run(scenario, {});
  // An id from a 64-bit column arrives as digits; anything that is not a number is still refused.
  for (const value of ["1234567890123456789", 2]) {
    while (!workspace.getPendingInput() || requestIds.includes(workspace.getPendingInput()!.requestId))
      await new Promise(resolve => setImmediate(resolve));
    const { requestId, runId, stepId, name } = workspace.getPendingInput()!;
    requestIds.push(requestId);
    await assert.rejects(workspace.bridge.submitScenarioInput(config.scope, { requestId, runId, stepId, name, value: "12a" }), /형식/);
    await workspace.bridge.submitScenarioInput(config.scope, { requestId, runId, stepId, name, value });
  }
  assert.equal((await running).status, "passed");
  assert.equal(new Set(requestIds).size, 2);
  assert.deepEqual(calls, ["https://backend.test/demo-api/items/1234567890123456789?page=2"]);
});
