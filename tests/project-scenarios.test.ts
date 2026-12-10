import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseScenario, stringifyScenario } from "../src/core/shared/scenario";
import { readOpenApi } from "../src/core/openapi";
import { resolveConfiguration } from "../src/browser/config";
import { loadProjectScenarios } from "../src/browser/project-scenarios";
import { BrowserWorkspace } from "../src/browser/workspace";
import type { StudioData } from "../src/browser/storage";

const manifestUrl = "https://backend.test/studio/api-scenarios/index.json";
const yaml = readFileSync(new URL("../demo/scenario.yaml", import.meta.url), "utf8");
const catalog = readOpenApi(readFileSync(new URL("../demo/openapi.json", import.meta.url), "utf8"));
const load = () => loadProjectScenarios(manifestUrl, "include", parseScenario, {}, new AbortController().signal);
function setup() {
  const data: StudioData = { version: 1, scenarios: [], globals: {}, docInputs: {}, requestAuth: null };
  const config = resolveConfiguration(
    { element: "#app", specUrl: "/demo/openapi.json", scenariosUrl: manifestUrl },
    catalog,
    "https://backend.test/studio/",
  );
  const workspace = new BrowserWorkspace(config, catalog, {
    read: async () => structuredClone(data),
    update: async change => change(data),
    close() {},
  });
  return { data, workspace };
}

test("scenario list URLs resolve against the page and reject unsupported addresses", () => {
  const options = { element: "#app", specUrl: "https://api.test/openapi.json", scenariosUrl: "./api-scenarios/index.json" };
  assert.equal(resolveConfiguration(options, catalog, "https://backend.test/studio/index.html").scenariosUrl, manifestUrl);
  for (const scenariosUrl of ["file:///tmp/index.json", "https://user:secret@backend.test/index.json", ""]) {
    assert.throws(() => resolveConfiguration({ ...options, scenariosUrl }, catalog, "https://backend.test/"), /시나리오/);
  }
});

test("project files load with metadata, stable URL identities and explicit browser credentials", async t => {
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    requests.push(url);
    assert.equal(init.credentials, "include");
    assert.equal(init.cache, "no-store");
    assert.equal(init.redirect, "error");
    assert.equal(new Headers(init.headers).has("Authorization"), false);
    return url === manifestUrl
      ? Response.json({ version: 1, scenarios: [{ file: "auth/login.yaml", groupPath: ["인증"], tags: ["회귀"] }, { file: "other.yaml" }] })
      : new Response(yaml);
  });
  const first = (await load()).items;
  const second = (await load()).items;
  assert.equal(first.length, 2);
  assert.deepEqual(
    first.map(item => item.id),
    second.map(item => item.id),
  );
  assert.notEqual(first[0].id, first[1].id); // Identical YAML names must not collide.
  assert.equal(first[0].sourceUrl, "https://backend.test/studio/api-scenarios/auth/login.yaml");
  assert.deepEqual(first[0].groupPath, ["인증"]);
  assert.deepEqual(first[0].tags, ["회귀"]);
  assert.equal(parseScenario(first[0].source).id, first[0].id);
  assert.equal(requests.length, 6);
});

test("invalid manifests, duplicate files and off-folder paths fail before requesting YAML", async t => {
  for (const files of [
    ["../outside.yaml"],
    ["https://other.test/file.yaml"],
    ["a.yaml?key=x"],
    ["a.yaml#x"],
    ["a.json"],
    ["a.yaml", "./a.yaml"],
  ]) {
    let calls = 0;
    t.mock.method(globalThis, "fetch", async () => {
      calls++;
      return Response.json({ version: 1, scenarios: files.map(file => ({ file })) });
    });
    await assert.rejects(load());
    assert.equal(calls, 1);
  }
  for (const manifest of [
    { version: 2, scenarios: [] },
    { version: 1, scenarios: Array.from({ length: 101 }, (_, i) => ({ file: `${i}.yaml` })) },
    { version: 1, scenarios: [{ file: "a.yaml", unknown: true }] },
  ]) {
    t.mock.method(globalThis, "fetch", async () => Response.json(manifest));
    await assert.rejects(load(), /목록을 읽지 못했습니다/);
  }
});

test("a missing manifest or an aborted load still fails the whole load", async t => {
  t.mock.method(globalThis, "fetch", async () => new Response("", { status: 401 }));
  await assert.rejects(load(), /HTTP 401/);
  const controller = new AbortController();
  controller.abort();
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    init.signal!.throwIfAborted();
    return new Response();
  });
  await assert.rejects(loadProjectScenarios(manifestUrl, "same-origin", parseScenario, {}, controller.signal));
});

test("a broken, oversized or unreachable file is reported without hiding the other scenarios", async t => {
  const bodies: Record<string, () => Response> = {
    "a.yaml": () => new Response(yaml),
    "broken.yaml": () => new Response("name: [broken"),
    "big.yaml": () => new Response("x".repeat(1_000_001)),
    "missing.yaml": () => new Response("", { status: 404 }),
    "z.yaml": () => new Response(yaml),
  };
  t.mock.method(globalThis, "fetch", async (url: string) =>
    url === manifestUrl
      ? Response.json({ version: 1, scenarios: Object.keys(bodies).map(file => ({ file })) })
      : bodies[url.split("/").pop()!](),
  );
  const { items, failures } = await load();
  assert.deepEqual(
    items.map(item => item.sourceUrl!.split("/").pop()),
    ["a.yaml", "z.yaml"],
  );
  assert.deepEqual(
    failures.map(failure => failure.file),
    ["broken.yaml", "big.yaml", "missing.yaml"],
  );
  assert.match(failures[2].message, /HTTP 404/);
  assert.match(failures[1].message, /1MB/);
});

test("a file that fails on refresh keeps its previously loaded content and is marked as kept", async t => {
  let broken = false;
  t.mock.method(globalThis, "fetch", async (url: string) =>
    url === manifestUrl
      ? Response.json({ version: 1, scenarios: [{ file: "a.yaml" }, { file: "b.yaml" }] })
      : new Response(broken && url.endsWith("b.yaml") ? "name: [broken" : yaml),
  );
  const first = await load();
  broken = true;
  const again = await loadProjectScenarios(manifestUrl, "include", parseScenario, {}, new AbortController().signal, first.items);
  assert.deepEqual(
    again.items.map(item => item.id),
    first.items.map(item => item.id),
  );
  assert.equal(again.items[1], first.items[1]);
  assert.deepEqual(
    again.failures.map(failure => [failure.file, failure.kept]),
    [["b.yaml", true]],
  );
  // Without a previous copy there is nothing to keep.
  assert.deepEqual(
    (await load()).failures.map(failure => [failure.file, failure.kept]),
    [["b.yaml", false]],
  );
});

test("files load in parallel with a limit and keep the manifest order", async t => {
  let running = 0,
    peak = 0;
  const files = Array.from({ length: 12 }, (_, index) => `s${index}.yaml`);
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url === manifestUrl) return Response.json({ version: 1, scenarios: files.map(file => ({ file })) });
    running++;
    peak = Math.max(peak, running);
    await new Promise(resolve => setTimeout(resolve, url.endsWith("s0.yaml") ? 30 : 5));
    running--;
    return new Response(yaml);
  });
  const { items } = await load();
  assert.deepEqual(
    items.map(item => item.sourceUrl!.split("/").pop()),
    files,
  );
  assert.ok(peak > 1 && peak <= 6, `peak ${peak}`);
});

test("refresh replaces the project list, keeps working files when one breaks, and ignores legacy browser scenarios", async t => {
  const { data, workspace } = setup();
  let files = ["a.yaml"];
  let source = yaml;
  let broken = false;
  t.mock.method(globalThis, "fetch", async (url: string) =>
    url === manifestUrl
      ? Response.json({ version: 1, scenarios: files.map(file => ({ file })) })
      : new Response(broken && url.endsWith("b.yaml") ? "name: [broken" : source),
  );
  assert.deepEqual(await workspace.reloadProjectScenarios(), []);
  const [project] = await workspace.bridge.listScenarios(workspace.config.project.id);
  assert.equal(data.scenarios.length, 0);
  const copy = { ...project, id: "browser-copy", name: "브라우저 사본", sourceUrl: undefined };
  data.scenarios.push(copy);
  files = ["a.yaml", "b.yaml"];
  broken = true;
  const failures = await workspace.reloadProjectScenarios();
  assert.deepEqual(
    failures.map(failure => [failure.file, failure.kept]),
    [["b.yaml", false]],
  );
  assert.deepEqual(
    (await workspace.bridge.listScenarios(workspace.config.project.id)).map(item => item.name),
    [project.name],
  );
  broken = false;
  await workspace.reloadProjectScenarios();
  broken = true;
  assert.deepEqual(
    (await workspace.reloadProjectScenarios()).map(failure => [failure.file, failure.kept]),
    [["b.yaml", true]],
  );
  assert.equal((await workspace.bridge.listScenarios(workspace.config.project.id)).length, 2);
  files = ["a.yaml", "b.yaml"];
  files = ["a.yaml"];
  broken = false;
  source = yaml.replace("로그인 후 항목 생성·조회", "수정된 프로젝트");
  await workspace.reloadProjectScenarios();
  const updated = await workspace.bridge.listScenarios(workspace.config.project.id);
  assert.equal(updated[0].id, project.id);
  assert.equal(updated[0].name, "수정된 프로젝트");
  assert.equal(updated.length, 1);
  files = [];
  await workspace.reloadProjectScenarios();
  assert.deepEqual(await workspace.bridge.listScenarios(workspace.config.project.id), []);
  assert.deepEqual(data.scenarios, [copy]);
});

test("bundled authoring examples and guide YAML match the supported format", async () => {
  const source = readFileSync(new URL("../templates/api-scenarios/login-and-create.example.yaml", import.meta.url), "utf8");
  assert.equal(parseScenario(source).steps.length, 3);
  const { workspace } = setup();
  assert.deepEqual((await workspace.preview(source)).issues, []);
  const guide = readFileSync(new URL("../docs/scenarios.md", import.meta.url), "utf8");
  const snippets = [...guide.matchAll(/```yaml\n([\s\S]*?)```/g)];
  assert.equal(snippets.length, 4);
  for (const [, snippet] of snippets) assert.ok(parseScenario(snippet).steps.length);
  const empty = JSON.parse(readFileSync(new URL("../templates/api-scenarios/index.json", import.meta.url), "utf8"));
  assert.deepEqual(empty, { version: 1, scenarios: [] });
});
