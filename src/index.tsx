import { createRoot } from "react-dom/client";
import { StudioApp } from "./ui/StudioApp";
import { readOpenApi } from "./core/openapi";
import { resolveConfiguration, type StudioOptions } from "./browser/config";
import { StudioStorage } from "./browser/storage";
import { BrowserWorkspace } from "./browser/workspace";
import { installFavicon } from "./browser/favicon";
import { fetchSpec, requestSpecAccount } from "./browser/spec-auth";
import swaggerStyles from "swagger-ui-react/swagger-ui.css?inline";
import apiStyles from "./ui/pages/api-testing/ui/api-testing.css?inline";
import popoverStyles from "./ui/styles/popover.css?inline";
import tokenStyles from "./styles/tokens.css?inline";
import appStyles from "./styles/studio.css?inline";

import { configureMermaid } from "./ui/pages/api-testing/lib/mermaid-engine";

export type { StudioOptions } from "./browser/config";
export type StudioHandle = { destroy(): void };
type ElementLifetime = { owner: OpenApiStudioElement; signal: AbortSignal };
let mounted: { owner?: OpenApiStudioElement } | undefined;
// Captured while the standalone script runs so companion assets can be found beside it.
const scriptUrl = document.currentScript instanceof HTMLScriptElement ? document.currentScript.src : "";

function mermaidSource(option: StudioOptions["mermaid"]): string | undefined {
  if (!option) return undefined;
  if (typeof option === "string") {
    const url = new URL(option, window.location.href);
    if (!["http:", "https:"].includes(url.protocol)) throw new Error("mermaid 주소는 HTTP(S) 주소여야 합니다");
    return url.href;
  }
  if (scriptUrl) return new URL("openapi-studio.mermaid.js", scriptUrl).href;
  if (import.meta.env.DEV) return "";
  throw new Error("Mermaid 파일 위치를 알 수 없습니다. mermaid에 openapi-studio.mermaid.js 주소를 지정하세요");
}

/** Browser entry point. React, CSS and execution/storage dependencies are bundled. */
export async function init(options: StudioOptions): Promise<StudioHandle> {
  return mount(options);
}

async function mount(options: StudioOptions, lifetime?: ElementLifetime): Promise<StudioHandle> {
  if (!options || typeof options.specUrl !== "string" || !options.specUrl.trim())
    throw new Error("specUrl에 OpenAPI 명세 주소를 지정하세요");
  if (mounted?.owner && !mounted.owner.isConnected) mounted.owner.release();
  if (mounted) throw new Error("한 페이지에는 하나의 OpenAPI Studio만 사용할 수 있습니다");
  const element = typeof options.element === "string" ? document.querySelector<HTMLElement>(options.element) : options.element;
  if (!(element instanceof HTMLElement)) throw new Error("OpenAPI Studio를 표시할 element를 찾을 수 없습니다");
  const specUrl = new URL(options.specUrl, window.location.href);
  if (!["http:", "https:"].includes(specUrl.protocol) || specUrl.username || specUrl.password)
    throw new Error("명세 주소는 HTTP(S) 주소여야 합니다");
  const diagrams = mermaidSource(options.mermaid);
  const controller = new AbortController();
  configureMermaid(diagrams);
  const style = document.createElement("style");
  style.dataset.openapiStudio = "";
  style.textContent = [tokenStyles, swaggerStyles, apiStyles, popoverStyles, appStyles].join("\n");
  document.head.append(style);
  element.classList.add("openapi-studio");
  element.textContent = "API 명세를 불러오는 중…";
  let workspace: BrowserWorkspace | undefined;
  let root: ReturnType<typeof createRoot> | undefined;
  let removeFavicon: (() => void) | undefined;
  const destroy = () => {
    if (controller.signal.aborted) return;
    controller.abort();
    lifetime?.signal.removeEventListener("abort", destroy);
    workspace?.destroy();
    root?.unmount();
    removeFavicon?.();
    style.remove();
    element.classList.remove("openapi-studio");
    configureMermaid(undefined);
    mounted = undefined;
  };
  mounted = { owner: lifetime?.owner };
  lifetime?.signal.addEventListener("abort", destroy);
  try {
    const response = await fetchSpec(
      specUrl.href,
      options.credentials ?? "same-origin",
      request => requestSpecAccount(element, request, controller.signal),
      controller.signal,
    );
    const catalog = readOpenApi(await response.text());
    controller.signal.throwIfAborted();
    const config = resolveConfiguration({ ...options, specUrl: response.url || specUrl.href }, catalog, window.location.href);
    const storage = await StudioStorage.open(config.key);
    if (controller.signal.aborted) {
      storage.close();
      controller.signal.throwIfAborted();
    }
    workspace = new BrowserWorkspace(config, catalog, storage);
    root = createRoot(element);
    root.render(<StudioApp workspace={workspace} />);
    removeFavicon = installFavicon(scriptUrl);
    return { destroy };
  } catch (error) {
    controller.signal.throwIfAborted();
    destroy();
    const alert = document.createElement("p");
    alert.setAttribute("role", "alert");
    alert.textContent = error instanceof Error ? error.message : "OpenAPI Studio를 시작하지 못했습니다";
    element.replaceChildren(alert);
    throw error;
  }
}

const mermaidAttribute = (value: string | null): StudioOptions["mermaid"] =>
  value === null || value === "false" ? false : value === "" || value === "true" ? true : value;

/** Declarative form: <openapi-studio spec-url="/v3/api-docs"></openapi-studio> mounts on insertion and unmounts on removal. */
class OpenApiStudioElement extends HTMLElement {
  private lifetime?: AbortController;
  connectedCallback() {
    queueMicrotask(() => this.mountIfConnected());
  }
  private mountIfConnected() {
    if (!this.isConnected || this.lifetime) return;
    const lifetime = (this.lifetime = new AbortController());
    const attribute = (name: string) => this.getAttribute(name) ?? undefined;
    void mount(
      {
        element: this,
        specUrl: attribute("spec-url") ?? "",
        scenariosUrl: attribute("scenarios-url"),
        storageKey: attribute("storage-key"),
        baseUrl: attribute("base-url"),
        credentials: attribute("credentials") as RequestCredentials | undefined,
        mermaid: mermaidAttribute(this.getAttribute("mermaid")),
      },
      { owner: this, signal: lifetime.signal },
    ).catch(error => {
      if (!lifetime.signal.aborted) console.error(error);
    });
  }
  release() {
    this.lifetime?.abort();
    this.lifetime = undefined;
  }
  disconnectedCallback() {
    // Moving the element fires disconnect then connect; only a real removal tears down.
    queueMicrotask(() => {
      if (this.isConnected) return;
      this.release();
    });
  }
}
if (!customElements.get("openapi-studio")) customElements.define("openapi-studio", OpenApiStudioElement);
