import { z } from "zod";
import { stringifyScenario, type Scenario } from "../core/shared/scenario";
import type { SavedApiScenario } from "../core/shared/workspace";

export const manifestSchema = z
  .object({
    version: z.literal(1),
    scenarios: z
      .array(
        z
          .object({
            file: z.string().min(1),
            groupPath: z.array(z.string().trim().min(1)).optional(),
            tags: z.array(z.string().trim().min(1)).optional(),
          })
          .strict(),
      )
      .max(100),
  })
  .strict();

/** A listed file that could not be read or parsed; the other files still load. */
/** `kept`: the previously loaded copy of this file stays in the list. */
export type ProjectScenarioFailure = { file: string; message: string; kept: boolean };
export type ProjectScenarioLoad = { items: SavedApiScenario[]; failures: ProjectScenarioFailure[] };
const maxConcurrentReads = 6;

/**
 * Project files are a read-only snapshot, separate from browser-owned scenarios.
 * A bad manifest or an aborted load fails as a whole; a bad file is reported in `failures`
 * and keeps its copy from `previous`, so a refresh never loses a scenario that was loaded.
 */
export async function loadProjectScenarios(
  manifestUrl: string,
  credentials: RequestCredentials,
  normalize: (source: string) => Scenario,
  serverNames: Record<string, string>,
  signal: AbortSignal,
  previous: SavedApiScenario[] = [],
): Promise<ProjectScenarioLoad> {
  const read = async (url: string) => {
    const response = await fetch(url, {
      credentials,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const source = await response.text();
    if (new TextEncoder().encode(source).byteLength > 1_000_000) throw new Error("파일은 1MB 이하로 제공하세요");
    return source;
  };
  let manifest: z.infer<typeof manifestSchema>;
  try {
    manifest = manifestSchema.parse(JSON.parse(await read(manifestUrl)));
  } catch (error) {
    throw new Error(`프로젝트 시나리오 목록을 읽지 못했습니다: ${error instanceof Error ? error.message : String(error)}`);
  }
  const directory = new URL(".", manifestUrl);
  const seen = new Set<string>();
  const entries = manifest.scenarios.map(entry => {
    const url = new URL(entry.file, directory);
    if (
      url.origin !== directory.origin ||
      !url.pathname.startsWith(directory.pathname) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !/\.ya?ml$/i.test(url.pathname)
    )
      throw new Error(`${entry.file}: 목록과 같은 폴더 또는 하위 폴더의 YAML 파일을 지정하세요`);
    if (seen.has(url.href)) throw new Error(`${entry.file}: 중복된 시나리오 파일입니다`);
    seen.add(url.href);
    return { ...entry, url: url.href };
  });
  const loaded = new Array<SavedApiScenario | undefined>(entries.length);
  const failed = new Array<ProjectScenarioFailure | undefined>(entries.length);
  let next = 0;
  const worker = async () => {
    while (next < entries.length) {
      const index = next++;
      const entry = entries[index];
      try {
        const scenario = normalize(await read(entry.url));
        const id = `project:${entry.url}`;
        loaded[index] = {
          id,
          name: scenario.name,
          source: stringifyScenario({ ...scenario, id }, true, undefined, serverNames),
          sourceUrl: entry.url,
          bindings: {},
          updatedAt: new Date().toISOString(),
          groupPath: entry.groupPath,
          tags: entry.tags,
        };
      } catch (error) {
        signal.throwIfAborted();
        const kept = previous.find(item => item.id === `project:${entry.url}`);
        loaded[index] = kept;
        failed[index] = { file: entry.file, message: error instanceof Error ? error.message : String(error), kept: Boolean(kept) };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(maxConcurrentReads, entries.length) }, worker));
  signal.throwIfAborted();
  const items = loaded.filter((item): item is SavedApiScenario => Boolean(item));
  return { items, failures: failed.filter((failure): failure is ProjectScenarioFailure => Boolean(failure)) };
}
