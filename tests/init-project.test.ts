import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initProject } from "../src/cli/init";

const assets = {
  guide: "# 가이드\n",
  skill: "---\nname: s\n---\n폴더 {{SCENARIO_DIR}} 가이드 {{GUIDE}}\n",
  instructions: "시나리오는 {{SCENARIO_DIR}}, 규칙은 {{GUIDE}}.\n",
  index: '{ "version": 1, "scenarios": [] }\n',
};
const root = () => mkdtempSync(join(tmpdir(), "init-"));
const read = (dir: string, file: string) => readFileSync(join(dir, file), "utf8");
const options = { scenarioDir: "src/main/resources/static/api-scenarios", assets };

test("a fresh project gets the list, guide, skill and agent instructions", async () => {
  const dir = root();
  const result = await initProject(dir, options);
  assert.equal(read(dir, "src/main/resources/static/api-scenarios/index.json"), assets.index);
  assert.equal(read(dir, "docs/api-scenarios.md"), assets.guide);
  assert.equal(
    read(dir, ".claude/skills/openapi-studio-scenarios/SKILL.md"),
    "---\nname: s\n---\n폴더 src/main/resources/static/api-scenarios 가이드 docs/api-scenarios.md\n",
  );
  assert.match(read(dir, "AGENTS.md"), /시나리오는 src\/main\/resources\/static\/api-scenarios, 규칙은 docs\/api-scenarios\.md/);
  assert.ok(result.created.length >= 4);
});

test("existing files are never overwritten and instructions are appended once", async () => {
  const dir = root();
  mkdirSync(join(dir, "docs"));
  writeFileSync(join(dir, "docs/api-scenarios.md"), "내 가이드");
  writeFileSync(join(dir, "AGENTS.md"), "# 기존 지침\n");
  writeFileSync(join(dir, "CLAUDE.md"), "# 클로드 지침\n");
  await initProject(dir, options);
  await initProject(dir, options);
  assert.equal(read(dir, "docs/api-scenarios.md"), "내 가이드");
  for (const file of ["AGENTS.md", "CLAUDE.md"]) {
    const text = read(dir, file);
    assert.ok(text.startsWith(file === "AGENTS.md" ? "# 기존 지침\n" : "# 클로드 지침\n"));
    assert.equal(text.split("openapi-studio:scenarios").length - 1, 2); // one start and one end marker
  }
  assert.equal(existsSync(join(dir, "CLAUDE.md")), true);
});

test("CLAUDE.md is not created when it does not exist", async () => {
  const dir = root();
  await initProject(dir, options);
  assert.equal(existsSync(join(dir, "CLAUDE.md")), false);
});
