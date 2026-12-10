import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { ZodError } from "zod";
import { manifestSchema } from "../browser/project-scenarios";
import { parseScenario } from "../core/shared/scenario";

export type ValidationIssue = { file: string; message: string };
const maxBytes = 1_000_000;

async function yamlFiles(root: string, dir = root): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await yamlFiles(root, path)));
    else if (/\.ya?ml$/i.test(entry.name)) found.push(relative(root, path).split(sep).join("/"));
  }
  return found;
}

/** Checks a scenario folder the way the web page loads it: index.json first, then every listed file. */
export async function validateScenarioDirectory(dir: string): Promise<ValidationIssue[]> {
  const issues: ValidationIssue[] = [];
  const add = (file: string, error: unknown) => {
    const text =
      error instanceof ZodError
        ? error.issues
            .map(
              issue =>
                `${issue.path.length ? `${issue.path.map(part => (typeof part === "number" ? `[${part + 1}]` : part)).join(".")}: ` : ""}${issue.message}`,
            )
            .join("\n")
        : error instanceof Error
          ? error.message
          : String(error);
    for (const line of text.split("\n").filter(Boolean)) issues.push({ file, message: line });
  };
  let listed: string[] = [];
  try {
    const manifest = manifestSchema.parse(JSON.parse(await readFile(join(dir, "index.json"), "utf8")));
    listed = manifest.scenarios.map(entry => entry.file.replace(/^\.\//, ""));
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
    issues.push({
      file: "index.json",
      message: missing
        ? 'index.json이 없습니다. { "version": 1, "scenarios": [{ "file": "…yaml" }] } 형식으로 만드세요'
        : `index.json을 읽지 못했습니다: ${error instanceof Error ? error.message : String(error)}`,
    });
  }
  const seen = new Set<string>();
  for (const file of listed) {
    if (seen.has(file)) {
      issues.push({ file, message: "index.json에 중복으로 적혀 있습니다" });
      continue;
    }
    seen.add(file);
    if (!/\.ya?ml$/i.test(file) || file.split("/").includes("..")) {
      issues.push({ file, message: "index.json과 같은 폴더 또는 하위 폴더의 YAML 파일만 지정할 수 있습니다" });
      continue;
    }
    let source: string;
    try {
      source = await readFile(join(dir, file), "utf8");
    } catch {
      issues.push({ file, message: "index.json에 적혀 있지만 파일이 없습니다" });
      continue;
    }
    if (Buffer.byteLength(source) > maxBytes) {
      issues.push({ file, message: "파일은 1MB 이하로 만드세요" });
      continue;
    }
    try {
      parseScenario(source);
    } catch (error) {
      add(file, error);
    }
  }
  for (const file of await yamlFiles(dir))
    if (!seen.has(file)) {
      issues.push({ file, message: "YAML 파일이 index.json에 등록되어 있지 않습니다" });
      try {
        parseScenario(await readFile(join(dir, file), "utf8"));
      } catch (error) {
        add(file, error);
      }
    }
  return issues;
}
