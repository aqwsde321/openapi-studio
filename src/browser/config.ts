import type { ApiCatalog, ApiProject, ApiScope } from "../core/shared/workspace";
export type StudioOptions = {
  element: string | HTMLElement;
  specUrl: string;
  scenariosUrl?: string;
  storageKey?: string;
  baseUrl?: string;
  credentials?: RequestCredentials;
  /** Render Mermaid blocks in descriptions. true loads openapi-studio.mermaid.js next to the main script; a string is that file's URL. */
  mermaid?: boolean | string;
};
const object = (value: unknown): Record<string, any> => (value && typeof value === "object" && !Array.isArray(value) ? value : {});

export function resolveConfiguration(options: StudioOptions, catalog: ApiCatalog, pageUrl: string) {
  const specUrl = new URL(options.specUrl, pageUrl);
  const scenariosUrl = options.scenariosUrl === undefined ? undefined : new URL(options.scenariosUrl, pageUrl);
  if (
    scenariosUrl &&
    (!["http:", "https:"].includes(scenariosUrl.protocol) ||
      scenariosUrl.username ||
      scenariosUrl.password ||
      !options.scenariosUrl?.trim())
  )
    throw new Error("시나리오 목록 주소는 인증정보 없는 HTTP(S) 주소여야 합니다");
  if (!["http:", "https:"].includes(specUrl.protocol) || specUrl.username || specUrl.password)
    throw new Error("명세 주소는 HTTP(S) 주소여야 합니다");
  const spec = object(catalog.spec);
  if (
    !options.baseUrl &&
    Object.values(object(spec.paths)).some(raw => {
      const path = object(raw);
      return path.servers?.length || Object.values(path).some(operation => object(operation).servers?.length);
    })
  )
    throw new Error("API별 servers 주소는 아직 지원하지 않습니다. 사용할 백엔드 주소를 baseUrl로 지정하세요.");
  const toBase = (raw: string) => {
    const base = new URL(raw, specUrl);
    if (!["http:", "https:"].includes(base.protocol) || base.username || base.password || base.search || base.hash)
      throw new Error("기본 주소는 쿼리·인증정보 없는 HTTP(S) 주소여야 합니다");
    return base.href.replace(/\/$/, "");
  };
  const listed: Record<string, any>[] = Array.isArray(spec.servers)
    ? spec.servers.map(object).filter(item => typeof item.url === "string")
    : [];
  const servers: { name: string; baseUrl: string }[] = options.baseUrl
    ? [{ name: toBase(options.baseUrl), baseUrl: toBase(options.baseUrl) }]
    : (listed.length ? listed : [{ url: specUrl.origin }]).map(server => {
        const url = (server.url as string).replace(/\{([^}]+)\}/g, (_match, key) => {
          const defaultValue = object(object(server.variables)[key]).default;
          if (typeof defaultValue !== "string") throw new Error(`서버 변수 ${key}의 기본값이 없습니다. baseUrl을 지정하세요.`);
          return defaultValue;
        });
        const baseUrl = toBase(url);
        return { name: typeof server.description === "string" && server.description.trim() ? server.description.trim() : baseUrl, baseUrl };
      });
  const serverId = "00000000-0000-4000-8000-000000000002";
  const environmentId = "00000000-0000-4000-8000-000000000003";
  const key = options.storageKey?.trim() || specUrl.href;
  const scope: ApiScope = { projectId: `studio:${key}`, serverId, environmentId };
  const project: ApiProject = {
    id: scope.projectId,
    name: catalog.title || "OpenAPI Studio",
    servers: [{ id: serverId, name: "backend" }],
    environments: [{ id: environmentId, name: "default", baseUrls: { [serverId]: servers[0].baseUrl } }],
  };
  return {
    key,
    scope,
    project,
    servers,
    baseUrl: servers[0].baseUrl,
    credentials: options.credentials ?? "same-origin",
    scenariosUrl: scenariosUrl?.href,
  };
}
