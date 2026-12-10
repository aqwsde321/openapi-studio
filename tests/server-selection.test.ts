import { test } from "node:test";
import assert from "node:assert/strict";
import { readOpenApi } from "../src/core/openapi";
import { resolveConfiguration } from "../src/browser/config";
import { BrowserWorkspace } from "../src/browser/workspace";
import { parseScenario } from "../src/core/shared/scenario";
import type { StudioData } from "../src/browser/storage";

const spec = (servers?: unknown) =>
  readOpenApi(
    JSON.stringify({
      openapi: "3.0.3",
      info: { title: "t", version: "1" },
      ...(servers ? { servers } : {}),
      paths: { "/ping": { get: { responses: { "200": { description: "OK" } } } } },
    }),
  );
const options = { element: "#app", specUrl: "https://docs.test/openapi.json" };
const resolve = (catalog = spec(), extra = {}) => resolveConfiguration({ ...options, ...extra }, catalog, "https://docs.test/");

test("every spec server becomes a choice named by its description", () => {
  const config = resolve(
    spec([
      { url: "https://dev.test/", description: "개발" },
      { url: "https://{region}.prod.test/v1", description: "운영", variables: { region: { default: "kr" } } },
      { url: "/local" },
    ]),
  );
  assert.deepEqual(config.servers, [
    { name: "개발", baseUrl: "https://dev.test" },
    { name: "운영", baseUrl: "https://kr.prod.test/v1" },
    { name: "https://docs.test/local", baseUrl: "https://docs.test/local" },
  ]);
  assert.equal(config.baseUrl, "https://dev.test");
});

test("no servers falls back to the spec origin, and the baseUrl option overrides the list", () => {
  assert.deepEqual(resolve().servers, [{ name: "https://docs.test", baseUrl: "https://docs.test" }]);
  const config = resolve(spec([{ url: "https://dev.test" }, { url: "https://prod.test" }]), { baseUrl: "https://mine.test" });
  assert.deepEqual(config.servers, [{ name: "https://mine.test", baseUrl: "https://mine.test" }]);
});

test("runs use the selected server", async t => {
  const config = resolve(
    spec([
      { url: "https://dev.test", description: "개발" },
      { url: "https://prod.test", description: "운영" },
    ]),
  );
  const data: StudioData = { version: 1, scenarios: [], globals: {}, docInputs: {}, requestAuth: null };
  const workspace = new BrowserWorkspace(config, spec(), {
    read: async () => structuredClone(data),
    update: async c => c(data),
    close() {},
  });
  const urls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    urls.push(String(url));
    return new Response("{}", { status: 200 });
  });
  const key = workspace.catalog.operations[0].key;
  await workspace.bridge.execute(config.scope, key, {});
  workspace.selectServer(1);
  assert.equal(workspace.baseUrl, "https://prod.test");
  await workspace.bridge.execute(config.scope, key, {});
  assert.deepEqual(urls, ["https://dev.test/ping", "https://prod.test/ping"]);
  assert.throws(() => workspace.selectServer(5));
});

test("the old scenario environments field is no longer accepted", () => {
  assert.throws(() => parseScenario("version: 1\nname: x\nenvironments: [dev]\nsteps:\n  - api: GET /ping\n"));
});

test("the chosen server is remembered per project and ignored when it no longer exists", t => {
  const store = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
  });
  t.after(() => (original ? Object.defineProperty(globalThis, "localStorage", original) : void delete (globalThis as any).localStorage));
  const make = (servers: unknown) => {
    const config = resolve(spec(servers));
    const data: StudioData = { version: 1, scenarios: [], globals: {}, docInputs: {}, requestAuth: null };
    return new BrowserWorkspace(config, spec(), { read: async () => structuredClone(data), update: async c => c(data), close() {} });
  };
  const both = [{ url: "https://dev.test" }, { url: "https://prod.test" }];
  const first = make(both);
  assert.equal(first.selected, 0);
  first.selectServer(1);
  assert.equal(make(both).baseUrl, "https://prod.test");
  assert.equal(make([{ url: "https://other.test" }]).selected, 0);
});
