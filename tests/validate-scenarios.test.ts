import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateScenarioDirectory } from "../src/cli/validate";

const good = `name: 로그인
server: api
steps:
  - api: POST /login
    inputs: [{ name: id }]
    body: { id: "{{inputs.id}}" }
  - api: GET /me
    expect: [{ source: body, pointer: /id, operator: equals, value: "{{steps.1.response.body./id}}" }]
`;
function project(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "scn-"));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, ".."), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}
const index = (...files: string[]) => JSON.stringify({ version: 1, scenarios: files.map(file => ({ file })) });
const messages = async (dir: string) => (await validateScenarioDirectory(dir)).map(issue => `${issue.file}: ${issue.message}`).join("\n");

test("a consistent folder has no problems", async () => {
  assert.deepEqual(await validateScenarioDirectory(project({ "index.json": index("a.yaml"), "a.yaml": good })), []);
});

test("a missing or malformed index.json is reported", async () => {
  assert.match(await messages(project({ "a.yaml": good })), /index\.json/);
  assert.match(await messages(project({ "index.json": "{", "a.yaml": good })), /index\.json/);
});

test("YAML syntax and format errors name the file", async () => {
  const text = await messages(
    project({ "index.json": index("a.yaml", "b.yaml"), "a.yaml": "name: [broken", "b.yaml": "name: x\nsteps:\n  - api: POST /x\n" }),
  );
  assert.match(text, /a\.yaml: /);
  assert.match(text, /b\.yaml: .*server/);
});

test("references to later or missing steps and undeclared inputs are reported", async () => {
  const later = good.replace("steps.1.response", "steps.3.response");
  assert.match(await messages(project({ "index.json": index("a.yaml"), "a.yaml": later })), /a\.yaml: /);
  const undeclared = good.replace("inputs: [{ name: id }]", "");
  assert.match(await messages(project({ "index.json": index("a.yaml"), "a.yaml": undeclared })), /inputs\.id/);
});

test("listed files that do not exist and YAML files missing from index.json are reported", async () => {
  const text = await messages(project({ "index.json": index("a.yaml", "gone.yaml"), "a.yaml": good, "sub/extra.yaml": good }));
  assert.match(text, /gone\.yaml: .*없습니다/);
  assert.match(text, /sub\/extra\.yaml: .*index\.json/);
});
