import { validateScenarioDirectory } from "./validate";

const usage = "사용법: openapi-studio validate <시나리오 폴더>   (예: npx openapi-studio validate api-scenarios/)";
const [command, dir] = process.argv.slice(2);
if (command !== "validate" || !dir) { console.error(usage); process.exit(2); }
try {
  const issues = await validateScenarioDirectory(dir);
  if (!issues.length) { console.log(`✓ ${dir}: 문제가 없습니다`); process.exit(0); }
  for (const issue of issues) console.error(`✗ ${issue.file}: ${issue.message}`);
  console.error(`\n${issues.length}개 문제를 찾았습니다. 고친 뒤 다시 실행하세요.`);
  process.exit(1);
} catch (error) {
  console.error(`폴더를 읽지 못했습니다: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(2);
}
