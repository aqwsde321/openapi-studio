import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { initProject } from "./init";
import { hostAllowed, runScenarioSource } from "./run";
import { validateScenarioDirectory } from "./validate";

const usage = `사용법:
  openapi-studio init <시나리오 폴더>       에이전트 지침·스킬·가이드·index.json 준비 (예: src/main/resources/static/api-scenarios)
  openapi-studio validate <시나리오 폴더>   시나리오 검사 (예: npx openapi-studio validate api-scenarios/)
  openapi-studio run <시나리오 파일> --base-url <서버 주소> [--spec <명세 URL 또는 파일>] [--allow-host <호스트>]
                     [--input 이름=값] [--global 이름=값]
      시나리오를 실제로 실행합니다. localhost만 기본 허용하며 다른 서버는 --allow-host로 명시해야 합니다.
      값은 환경변수 OPENAPI_STUDIO_INPUT_<이름>, OPENAPI_STUDIO_GLOBAL_<이름>으로도 넘길 수 있습니다(비밀번호·토큰은 이쪽을 권장).`;
const args = process.argv.slice(2);
const [command, dir] = args;
if (!["validate", "init", "run"].includes(command) || !dir) {
  console.error(usage);
  process.exit(2);
}
const flag = (name: string) => args.flatMap((arg, index) => (arg === `--${name}` ? [args[index + 1] ?? ""] : []));
const flagPairs = (name: string): Record<string, string> =>
  Object.fromEntries(
    flag(name).map(item => {
      const at = item.indexOf("=");
      return at < 0 ? [item, ""] : [item.slice(0, at), item.slice(at + 1)];
    }),
  );
const envPairs = (prefix: string): Record<string, string> =>
  Object.fromEntries(
    Object.entries(process.env)
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, value]) => [key.slice(prefix.length), value ?? ""]),
  );

/** The package root holds docs/ and templates/, whether this runs from dist/ or from src/cli/. */
function packageRoot() {
  let current = dirname(fileURLToPath(import.meta.url));
  while (!existsSync(join(current, "templates")) && dirname(current) !== current) current = dirname(current);
  return current;
}

try {
  if (command === "init") {
    const base = packageRoot(),
      text = (file: string) => readFileSync(join(base, file), "utf8");
    const result = await initProject(process.cwd(), {
      scenarioDir: dir,
      assets: {
        guide: text("docs/scenarios.md"),
        skill: text("templates/agent/SKILL.md"),
        instructions: text("templates/agent/instructions.md"),
        index: text("templates/api-scenarios/index.json"),
      },
    });
    for (const file of result.created) console.log(`+ ${file} 만듦`);
    for (const file of result.updated) console.log(`~ ${file} 안내 추가`);
    for (const file of result.skipped) console.log(`= ${file} 이미 있어 건드리지 않음`);
    console.log("\n다음: Studio 페이지(templates/api-studio.html)를 프로젝트에 배치하고, 에이전트에게 시나리오 작성을 요청하세요.");
    process.exit(0);
  }
  if (command === "run") {
    const [baseUrl] = flag("base-url");
    if (!baseUrl) {
      console.error(`--base-url이 필요합니다.\n\n${usage}`);
      process.exit(2);
    }
    const allowHosts = flag("allow-host");
    const [specArg = `${baseUrl.replace(/\/$/, "")}/v3/api-docs`] = flag("spec");
    let spec: string;
    if (/^https?:\/\//i.test(specArg)) {
      if (!hostAllowed(new URL(specArg), allowHosts))
        throw new Error(`허용되지 않은 호스트입니다: ${new URL(specArg).host}. --allow-host로 허용하세요`);
      const response = await fetch(specArg);
      if (!response.ok) throw new Error(`명세를 읽지 못했습니다: HTTP ${response.status} (${specArg})`);
      spec = await response.text();
    } else spec = readFileSync(specArg, "utf8");
    const result = await runScenarioSource({
      source: readFileSync(dir, "utf8"),
      spec,
      baseUrl,
      allowHosts,
      inputs: flagPairs("input"),
      envInputs: envPairs("OPENAPI_STUDIO_INPUT_"),
      globals: { ...envPairs("OPENAPI_STUDIO_GLOBAL_"), ...flagPairs("global") },
    });
    (result.ok ? console.log : console.error)(result.report);
    process.exit(result.ok ? 0 : 1);
  }
  const issues = await validateScenarioDirectory(dir);
  if (!issues.length) {
    console.log(`✓ ${dir}: 문제가 없습니다`);
    process.exit(0);
  }
  for (const issue of issues) console.error(`✗ ${issue.file}: ${issue.message}`);
  console.error(`\n${issues.length}개 문제를 찾았습니다. 고친 뒤 다시 실행하세요.`);
  process.exit(1);
} catch (error) {
  console.error(
    `${command === "run" ? "실행하지 못했습니다" : "폴더를 읽지 못했습니다"}: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(2);
}
