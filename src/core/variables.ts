import type { Json } from "./shared/scenario";

export class MissingValue extends Error {}
export type Variables = Record<string, Json>;
type Scope = "inputs" | "vars" | "globals";
export type Context = Record<Scope, Variables> & {
  /** Names in `vars` whose optional input was left blank. */
  blank?: ReadonlySet<string>;
};
const reference = /\{\{(inputs|vars|globals)\.([A-Za-z][A-Za-z0-9_]*)\}\}/g;
const own = (v: object, k: string) => Object.prototype.hasOwnProperty.call(v, k);

/**
 * Fills in references; any other `{{…}}` is ordinary text and stays as written.
 * A value that is only a blank input becomes undefined, and is left out of the object or list it was in.
 */
export function resolve(value: Json, context: Context): Json | undefined {
  if (Array.isArray(value)) return value.map(v => resolve(v, context)).filter(v => v !== undefined);
  if (value !== null && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).flatMap(([k, v]) => {
        const resolved = resolve(v, context);
        return resolved === undefined ? [] : [[k, resolved]];
      }),
    );
  if (typeof value !== "string") return value;
  const get = (scope: Scope, key: string): Json | undefined => {
    if (own(context[scope], key)) return context[scope][key];
    if (scope === "vars" && context.blank?.has(key)) return undefined;
    throw new MissingValue(`변수 없음: ${scope}.${key}`);
  };
  const exact = /^\{\{(inputs|vars|globals)\.([A-Za-z][A-Za-z0-9_]*)\}\}$/.exec(value);
  if (exact) return structuredClone(get(exact[1] as Scope, exact[2]));
  return value.replace(reference, (_, scope, key) => {
    const v = get(scope, key);
    if (typeof v === "object") throw new Error("객체·배열·null은 문자열 안에 삽입할 수 없습니다");
    return v === undefined ? "" : String(v);
  });
}

export function atPointer(body: Json, pointer: string): Json | undefined {
  if (pointer === "") return body;
  let current: Json | undefined = body;
  for (const part of pointer.slice(1).split("/")) {
    const key = part.replace(/~1/g, "/").replace(/~0/g, "~");
    if (current === null || typeof current !== "object" || !own(current, key)) return undefined;
    current = (current as Record<string, Json>)[key];
  }
  return current;
}

/** Session-only storage. Persistence and OS secret storage are UI integration work. */
export class GlobalStore {
  private values = new Map<string, Variables>();
  private active = new Set<string>();
  clear(project: string) {
    this.values.delete(this.key(project));
  }
  private key(project: string) {
    return JSON.stringify([project]);
  }
  snapshot(project: string): Variables {
    return structuredClone(this.values.get(this.key(project)) ?? {});
  }
  commit(project: string, values: Variables) {
    const key = this.key(project);
    this.values.set(key, { ...this.values.get(key), ...structuredClone(values) });
  }
  delete(project: string, name: string) {
    const key = this.key(project);
    const values = { ...this.values.get(key) };
    delete values[name];
    this.values.set(key, values);
  }
  /** Globals are shared across environments, so only one run per project may write them. */
  acquire(project: string): () => void {
    const key = this.key(project);
    if (this.active.has(key)) throw new Error("같은 프로젝트에서 이미 실행 중입니다");
    this.active.add(key);
    return () => {
      this.active.delete(key);
    };
  }
}
