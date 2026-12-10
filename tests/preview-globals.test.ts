import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readOpenApi } from "../src/core/openapi";
import { resolveConfiguration } from "../src/browser/config";
import { BrowserWorkspace } from "../src/browser/workspace";
import type { StudioData } from "../src/browser/storage";
import type { Json } from "../src/core/shared/scenario";
import type { GlobalIssue } from "../src/core/shared/preflight";

const catalog = readOpenApi(readFileSync(new URL("../demo/openapi.json", import.meta.url), "utf8"));
function workspace(globals: Record<string, Json> = {}) {
  const data: StudioData = { version: 1, scenarios: [], globals, docInputs: {}, requestAuth: null };
  const config = resolveConfiguration({ element: "#app", specUrl: "/demo/openapi.json" }, catalog, "https://backend.test/ui");
  return new BrowserWorkspace(config, catalog, {
    read: async () => structuredClone(data),
    update: async change => change(data),
    close() {},
  });
}
const missing = (issues: GlobalIssue[] | undefined) => (issues ?? []).map(issue => issue.global).sort();

test("a global used anywhere in a step's request or checks is reported when it has no value", async () => {
  const { executionIssues, issues } = await workspace().preview(`name: g
server: backend
steps:
  - api: POST /items
    headers: { X-Trace: "{{globals.traceId}}" }
    body: { name: "{{globals.itemName}}", tags: [{ label: "{{globals.nestedTag}}" }] }
  - api: GET /items/{id}
    pathParams: { id: "{{globals.itemId}}" }
    query: { q: "{{globals.search}}" }
    expect:
      - { source: body, pointer: /name, operator: equals, value: "{{globals.expectedName}}" }
      - { source: header, header: x-trace, operator: contains, value: "prefix-{{globals.expectedTrace}}" }
  - api: POST /upload
    multipart:
      - { kind: text, name: description, value: "{{globals.uploadNote}}" }
`);
  assert.deepEqual(issues, []);
  assert.deepEqual(missing(executionIssues), [
    "expectedName",
    "expectedTrace",
    "itemId",
    "itemName",
    "nestedTag",
    "search",
    "traceId",
    "uploadNote",
  ]);
  assert.match(executionIssues!.find(issue => issue.global === "uploadNote")!.message, /^3단계/);
});

test("a global counts only after an earlier step has extracted it", async () => {
  const { executionIssues } = await workspace().preview(`name: order
server: backend
steps:
  - api: GET /session
    headers: { X-Token: "{{globals.token}}" }
  - api: POST /auth/login
    extract: [{ pointer: /accessToken, target: globals.token }]
  - api: GET /session
    headers: { X-Token: "{{globals.token}}" }
`);
  assert.deepEqual(missing(executionIssues), ["token"]);
  assert.match(executionIssues![0].message, /^1단계/);
});

test("a stored global with a value is available; an empty or null one is not", async () => {
  const yaml = `name: stored
server: backend
steps:
  - api: GET /session
    headers: { A: "{{globals.filled}}", B: "{{globals.empty}}", C: "{{globals.nothing}}" }
`;
  assert.deepEqual(missing((await workspace({ filled: "x", empty: "", nothing: null }).preview(yaml)).executionIssues), [
    "empty",
    "nothing",
  ]);
});

test("a step whose API is missing from the spec still counts for the globals around it", async () => {
  const { issues, executionIssues } = await workspace().preview(`name: gone
server: backend
steps:
  - api: GET /removed
    headers: { A: "{{globals.unset}}" }
    extract: [{ pointer: /accessToken, target: globals.token }]
  - api: GET /session
    headers: { X-Token: "{{globals.token}}" }
`);
  assert.equal(issues.length, 1);
  assert.match(issues[0], /^1단계.*API를 찾을 수 없습니다/);
  // The missing API is reported once; its extracted global does not cascade into step 2, and its own unset global is still found.
  assert.deepEqual(missing(executionIssues), ["unset"]);
  assert.match(executionIssues![0].message, /^1단계/);
});

test("authentication globals follow the same rule, including those produced earlier in the scenario", async () => {
  const yaml = `name: auth
server: backend
auth: globals.token
steps:
  - api: POST /auth/login
    auth: none
    extract: [{ pointer: /accessToken, target: globals.token }]
  - api: GET /session
`;
  assert.deepEqual((await workspace().preview(yaml)).executionIssues, []);
  assert.deepEqual(missing((await workspace().preview(yaml.replace("    auth: none\n", ""))).executionIssues), ["token"]);
});
