import { access, appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export type InitAssets = { guide: string; skill: string; instructions: string; index: string };
export type InitOptions = { scenarioDir: string; assets: InitAssets; guidePath?: string };
export type InitResult = { created: string[]; updated: string[]; skipped: string[] };

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );
const start = "<!-- openapi-studio:scenarios -->",
  end = "<!-- /openapi-studio:scenarios -->";

/** Sets a backend project up for agent-written scenarios. Never overwrites a file that already exists. */
export async function initProject(
  root: string,
  { scenarioDir, assets, guidePath = "docs/api-scenarios.md" }: InitOptions,
): Promise<InitResult> {
  const result: InitResult = { created: [], updated: [], skipped: [] };
  const fill = (text: string) => text.replaceAll("{{SCENARIO_DIR}}", scenarioDir.replace(/\/+$/, "")).replaceAll("{{GUIDE}}", guidePath);
  const create = async (file: string, text: string) => {
    const path = join(root, file);
    if (await exists(path)) {
      result.skipped.push(file);
      return;
    }
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, text);
    result.created.push(file);
  };
  await create(`${scenarioDir.replace(/\/+$/, "")}/index.json`, assets.index);
  await create(guidePath, assets.guide);
  await create(".claude/skills/openapi-studio-scenarios/SKILL.md", fill(assets.skill));
  const block = `${start}\n## API 시나리오\n\n${fill(assets.instructions).trimEnd()}\n${end}\n`;
  for (const file of ["AGENTS.md", "CLAUDE.md"]) {
    const path = join(root, file);
    if (!(await exists(path))) {
      if (file === "AGENTS.md") await create(file, block);
      continue;
    }
    if ((await readFile(path, "utf8")).includes(start)) {
      result.skipped.push(file);
      continue;
    }
    await appendFile(path, `\n${block}`);
    result.updated.push(file);
  }
  return result;
}
