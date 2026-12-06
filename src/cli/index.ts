import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { initProject } from "./init";
import { validateScenarioDirectory } from "./validate";

const usage = `사용법:
  openapi-studio init <시나리오 폴더>       에이전트 지침·스킬·가이드·index.json 준비 (예: src/main/resources/static/api-scenarios)
  openapi-studio validate <시나리오 폴더>   시나리오 검사 (예: npx openapi-studio validate api-scenarios/)`;
const [command, dir] = process.argv.slice(2);
if ((command !== "validate" && command !== "init") || !dir) { console.error(usage); process.exit(2); }

/** The package root holds docs/ and templates/, whether this runs from dist/ or from src/cli/. */
function packageRoot() {
  let current = dirname(fileURLToPath(import.meta.url));
  while (!existsSync(join(current, "templates")) && dirname(current) !== current) current = dirname(current);
  return current;
}

try {
  if (command === "init") {
    const base = packageRoot(), text = (file: string) => readFileSync(join(base, file), "utf8");
    const result = await initProject(process.cwd(), { scenarioDir: dir, assets: {
      guide: text("docs/scenarios.md"), skill: text("templates/agent/SKILL.md"),
      instructions: text("templates/agent/instructions.md"), index: text("templates/api-scenarios/index.json"),
    } });
    for (const file of result.created) console.log(`+ ${file} 만듦`);
    for (const file of result.updated) console.log(`~ ${file} 안내 추가`);
    for (const file of result.skipped) console.log(`= ${file} 이미 있어 건드리지 않음`);
    console.log("\n다음: Studio 페이지(templates/api-studio.html)를 프로젝트에 배치하고, 에이전트에게 시나리오 작성을 요청하세요.");
    process.exit(0);
  }
  const issues = await validateScenarioDirectory(dir);
  if (!issues.length) { console.log(`✓ ${dir}: 문제가 없습니다`); process.exit(0); }
  for (const issue of issues) console.error(`✗ ${issue.file}: ${issue.message}`);
  console.error(`\n${issues.length}개 문제를 찾았습니다. 고친 뒤 다시 실행하세요.`);
  process.exit(1);
} catch (error) {
  console.error(`폴더를 읽지 못했습니다: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(2);
}
