import { randomId } from "../../../../core/shared/random-id";
import { hasOwnTheme } from "./diagram-view";

type Mermaid = (typeof import("mermaid"))["default"];
declare global {
  interface Window {
    OpenAPIStudioMermaid?: Mermaid;
  }
}

/** Script URL of the separately built Mermaid bundle; undefined keeps diagrams as code. */
let source: string | undefined;
let engine: Promise<Mermaid> | undefined;

export function configureMermaid(url: string | undefined) {
  source = url;
  engine = undefined;
}
export const mermaidEnabled = () => source !== undefined;

function loadScript(url: string): Promise<Mermaid> {
  if (window.OpenAPIStudioMermaid) return Promise.resolve(window.OpenAPIStudioMermaid);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = url;
    script.async = true;
    script.dataset.openapiStudio = "mermaid";
    script.onload = () =>
      window.OpenAPIStudioMermaid
        ? resolve(window.OpenAPIStudioMermaid)
        : reject(new Error("Mermaid 스크립트가 엔진을 등록하지 않았습니다"));
    script.onerror = () => {
      script.remove();
      reject(new Error(`Mermaid 스크립트를 불러오지 못했습니다: ${url}`));
    };
    document.head.append(script);
  });
}

function loadMermaid(): Promise<Mermaid> {
  if (source === undefined) return Promise.reject(new Error("Mermaid가 설정되지 않았습니다"));
  if (engine) return engine;
  // The dev server has no built bundle; this branch is removed from production builds.
  const loaded = import.meta.env.DEV && !source ? import("mermaid").then(module => module.default) : loadScript(source);
  return (engine = loaded.catch(error => {
    engine = undefined;
    throw error;
  }));
}

// Mermaid computes shades from these, so they must be literal colors: the values mirror tokens.css.
const appTheme = {
  background: "#ffffff",
  primaryColor: "#edf4fc",
  primaryBorderColor: "#b9d4f1",
  primaryTextColor: "#14181c",
  secondaryColor: "#f0f3f5",
  secondaryBorderColor: "#d8dde2",
  secondaryTextColor: "#14181c",
  tertiaryColor: "#fafbfc",
  tertiaryBorderColor: "#d8dde2",
  tertiaryTextColor: "#3d4650",
  lineColor: "#5a646e",
  textColor: "#3d4650",
  edgeLabelBackground: "#ffffff",
  clusterBkg: "#fafbfc",
  clusterBorder: "#d8dde2",
  noteBkgColor: "#fff8e8",
  noteBorderColor: "#e0cfa4",
  noteTextColor: "#3d4650",
};

export async function renderMermaid(source: string): Promise<string> {
  const mermaid = await loadMermaid();
  const fontFamily = '"Helvetica Neue", Helvetica, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  // App variables would also tint a theme the author picked, so they apply only without one.
  const theme = hasOwnTheme(source) ? {} : { theme: "base" as const, themeVariables: { ...appTheme, fontFamily } };
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    maxTextSize: 50_000,
    suppressErrorRendering: true,
    flowchart: { htmlLabels: false },
    htmlLabels: false,
    fontFamily,
    ...theme,
  });
  return (await mermaid.render(`api-mermaid-${randomId()}`, source)).svg;
}
