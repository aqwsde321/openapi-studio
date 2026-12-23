import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { createRoot, type Root } from "react-dom/client";
import DOMPurify from "dompurify";

import { canZoomIn, canZoomOut, clampZoom, fitScale, readableTextColor, zoomStep, type DiagramFit } from "../lib/diagram-view";
import { mermaidEnabled, renderMermaid } from "../lib/mermaid-engine";
import { type SwaggerComponent } from "../model/swagger-types";

type DiagramDefinition = { source: string; title: string };

function cleanDiagram(svg: string): string {
  const clean = DOMPurify.sanitize(svg, { USE_PROFILES: { svg: true, svgFilters: true }, FORBID_TAGS: ["foreignObject", "a", "image"] });
  const doc = new DOMParser().parseFromString(clean, "image/svg+xml");
  const walker = doc.createTreeWalker(doc.documentElement, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    walker.currentNode.textContent = (walker.currentNode.textContent ?? "").replace(/&#(\d+);/g, (original, number) =>
      Number(number) <= 0x10ffff ? String.fromCodePoint(Number(number)) : original,
    );
  }
  return new XMLSerializer().serializeToString(doc.documentElement);
}

// Authors often set only a node's fill; keep it and fix the label when the two are hard to tell apart.
function correctTextContrast(root: Element | null) {
  const svg = root?.querySelector("svg[aria-roledescription^='flowchart'], svg[aria-roledescription^='stateDiagram']");
  svg?.querySelectorAll("g.node, g.cluster").forEach(group => {
    const shape = [...group.querySelectorAll("rect, polygon, circle, ellipse, path")].find(
      element => !element.closest(".label, .cluster-label") && getComputedStyle(element).fill !== "none",
    );
    if (!shape) return;
    const background = getComputedStyle(shape).fill;
    group.querySelectorAll<SVGElement>("text, tspan").forEach(text => {
      const color = readableTextColor(getComputedStyle(text).fill, background);
      if (color) text.style.setProperty("fill", color, "important");
    });
  });
}

// Decorate only configuration JSON leaves; endpoint labels and API diagrams stay intact.
function decorateFlowBadges(root: Element | null) {
  if (!root) return;
  const ns = "http://www.w3.org/2000/svg";
  root.querySelectorAll<SVGTextElement>("g.node.request text, g.node.response text").forEach(text => {
    if (text.dataset.aligned) return;
    const left = text.getBBox().x;
    text.style.textAnchor = "start";
    text.style.whiteSpace = "pre";
    let depth = 0;
    text.querySelectorAll(":scope > tspan").forEach((line, index) => {
      const content = (line.textContent ?? "").trim();
      if (/^[}\]]/.test(content)) depth = Math.max(0, depth - 1);
      line.setAttribute("x", String(left + (index ? depth * 14 : 0)));
      if (/[{\[]$/.test(content)) depth++;
    });
    text.dataset.aligned = "true";
  });
  root.querySelectorAll<SVGTSpanElement>("g.node.request text > tspan, g.node.response text > tspan").forEach(line => {
    if (line.dataset.badge) return;
    const match = (line.textContent ?? "").match(/^(\s*"(?:[^"\\]|\\.)*"\s*:)\s*("(?:[^"\\]|\\.)*")(,?)$/);
    if (!match) return;
    const value: string = JSON.parse(match[2]);
    const text = line.closest("text")!;
    const group = text.parentElement!;
    line.dataset.badge = "true";
    line.textContent = `${match[1]}  `;
    const badge = document.createElementNS(ns, "tspan");
    badge.textContent = value;
    const global = value.includes("전역변수");
    const linked = /단계|시나리오/.test(value);
    badge.setAttribute("fill", global ? "#65459a" : linked ? "#267653" : "#17607f");
    line.append(badge, document.createTextNode(`  ${match[3]}`));
    const bounds = badge.getBBox();
    const background = document.createElementNS(ns, "rect");
    Object.entries({ x: bounds.x - 4, y: bounds.y - 1, width: bounds.width + 8, height: bounds.height + 2, rx: 7 }).forEach(
      ([key, value]) => background.setAttribute(key, String(value)),
    );
    background.setAttribute("fill", global ? "#f6f1fc" : linked ? "#f1faf5" : "#edf7fa");
    background.setAttribute("stroke", global ? "#c9b9e6" : linked ? "#b8dec9" : "#a8cfe0");
    background.setAttribute("stroke-width", "0.7");
    group.insertBefore(background, text);
  });
}

function htmlText(markup: string, collapseWhitespace = true): string {
  const text = new DOMParser().parseFromString(markup, "text/html").body.textContent ?? "";
  return collapseWhitespace ? text.replace(/\s+/g, " ").trim() : text;
}

const mermaidDivPattern = /<div\b[^>]*class\s*=\s*["'][^"']*\bmermaid\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i;
const mermaidFencePattern = /```mermaid[^\S\r\n]*\r?\n([\s\S]*?)```/i;

function extractDiagramSource(markup: string): string | undefined {
  const div = markup.match(mermaidDivPattern);
  if (div) return htmlText(div[1], false).trim();
  const fence = markup.match(mermaidFencePattern);
  return fence?.[1].trim();
}

function extractDiagramTitle(markup: string): string {
  const summary = markup.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
  return (summary ? htmlText(summary[1]) : "") || "Mermaid 다이어그램 보기";
}

export function Diagram({ source, title }: DiagramDefinition) {
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [svgMarkup, setSvgMarkup] = useState("");
  // React rewrites the HTML whenever this object changes, which would drop the label corrections below.
  const svgHtml = useMemo(() => ({ __html: svgMarkup }), [svgMarkup]);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<DiagramFit | undefined>("screen");
  const [scale, setScale] = useState(1);
  const [naturalWidth, setNaturalWidth] = useState<number>();
  /** Point of the diagram (as a fraction) that must stay under the given screen position. */
  const anchor = useRef<{ x: number; y: number; clientX: number; clientY: number }>(undefined);
  const drag = useRef<{ x: number; y: number; left: number; top: number }>(undefined);
  const pressedBackdrop = useRef(false);

  useEffect(() => {
    correctTextContrast(dialog.current);
    decorateFlowBadges(dialog.current);
  }, [svgMarkup]);

  useEffect(() => {
    const element = viewport.current;
    const box = element?.querySelector("svg")?.viewBox.baseVal;
    if (!element || !box?.width || !box.height) return;
    setNaturalWidth(box.width);
    if (!fit) return;
    const measure = () => {
      if (!element.clientWidth) return;
      const style = getComputedStyle(element);
      const width = element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const height = element.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      setScale(fitScale(fit, box, { width, height }));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, [svgMarkup, fit]);

  const changeFit = (next: DiagramFit) => {
    setFit(next);
    viewport.current?.scrollTo({ top: 0, left: 0 });
  };
  /** Zooms around a screen position, or around the middle of the visible area. */
  const zoomTo = (next: (current: number) => number, clientX?: number, clientY?: number) => {
    const element = viewport.current;
    const rect = element?.querySelector("svg")?.getBoundingClientRect();
    if (!element || !rect?.width || !rect.height) return;
    const view = element.getBoundingClientRect();
    const x = clientX ?? view.left + element.clientWidth / 2;
    const y = clientY ?? view.top + element.clientHeight / 2;
    anchor.current = { x: (x - rect.left) / rect.width, y: (y - rect.top) / rect.height, clientX: x, clientY: y };
    setFit(undefined);
    setScale(current => clampZoom(next(current)));
  };
  useLayoutEffect(() => {
    const element = viewport.current;
    const rect = element?.querySelector("svg")?.getBoundingClientRect();
    const point = anchor.current;
    anchor.current = undefined;
    if (!element || !rect || !point) return;
    element.scrollLeft += rect.left + point.x * rect.width - point.clientX;
    element.scrollTop += rect.top + point.y * rect.height - point.clientY;
  }, [scale]);

  // React registers wheel listeners as passive, which cannot stop the page itself from zooming.
  useEffect(() => {
    const element = viewport.current;
    if (!element || !svgMarkup) return;
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const pixels = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? event.deltaY : event.deltaY * 16;
      const factor = Math.exp(-Math.max(-50, Math.min(50, pixels)) * 0.005);
      zoomTo(current => current * factor, event.clientX, event.clientY);
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [svgMarkup]);

  // Touch already pans by scrolling; dragging adds the same for a mouse.
  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    const element = event.currentTarget;
    const view = element.getBoundingClientRect();
    const onScrollbar = event.clientX - view.left >= element.clientWidth || event.clientY - view.top >= element.clientHeight;
    if (event.pointerType !== "mouse" || event.button !== 0 || onScrollbar) return;
    drag.current = { x: event.clientX, y: event.clientY, left: element.scrollLeft, top: element.scrollTop };
    element.setPointerCapture(event.pointerId);
    element.dataset.dragging = "true";
  };
  const moveDrag = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start) return;
    event.currentTarget.scrollLeft = start.left - (event.clientX - start.x);
    event.currentTarget.scrollTop = start.top - (event.clientY - start.y);
  };
  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    drag.current = undefined;
    delete event.currentTarget.dataset.dragging;
  };

  const renderDiagram = async () => {
    setStatus("loading");
    try {
      if (source.length > 50_000) throw new Error("Diagram too large");
      const clean = cleanDiagram(await renderMermaid(source));
      // Diagram markup never receives host privileges or network access.
      setSvgMarkup(clean);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  };
  const open = () => {
    changeFit("screen");
    if (!dialog.current?.open) dialog.current?.showModal();
    if (status === "ready" && svgMarkup) {
      return;
    }
    if (status !== "loading") void renderDiagram();
  };
  return (
    <div className="api-diagram">
      <button
        ref={trigger}
        type="button"
        className="api-diagram-trigger"
        aria-label={title}
        aria-haspopup="dialog"
        disabled={status === "loading"}
        onClick={open}
      >
        {title}
        {status === "loading" ? " · 그리는 중…" : ""}
      </button>
      {status === "error" && <p role="alert">다이어그램을 표시하지 못했습니다. 버튼을 다시 눌러 재시도하세요.</p>}
      <dialog
        ref={dialog}
        className="api-diagram-dialog"
        aria-label={title}
        onClose={() => trigger.current?.focus()}
        onPointerDown={event => (pressedBackdrop.current = event.target === event.currentTarget)}
        onClick={event => {
          if (pressedBackdrop.current && event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <header className="api-diagram-header">
          <strong className="api-diagram-title">{title}</strong>
          <button type="button" className="api-diagram-close" onClick={() => dialog.current?.close()}>
            닫기
          </button>
        </header>
        <div
          ref={viewport}
          className="api-diagram-viewport"
          role="region"
          tabIndex={0}
          aria-label="다이어그램 스크롤 영역"
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          {svgMarkup ? (
            <div
              className="api-diagram-zoom"
              style={{ width: naturalWidth ? `${naturalWidth * scale}px` : "100%" }}
              dangerouslySetInnerHTML={svgHtml}
            />
          ) : status === "error" ? (
            <p role="alert">다이어그램을 표시하지 못했습니다. 닫고 버튼을 다시 눌러 재시도하세요.</p>
          ) : (
            <p>다이어그램을 그리는 중…</p>
          )}
        </div>
        {svgMarkup && (
          <div className="api-diagram-toolbar" role="toolbar" aria-label="다이어그램 보기 조절">
            <button type="button" aria-label="축소" disabled={!canZoomOut(scale)} onClick={() => zoomTo(v => v / zoomStep)}>
              −
            </button>
            <output aria-label="확대 비율">{Math.round(scale * 100)}%</output>
            <button type="button" aria-label="확대" disabled={!canZoomIn(scale)} onClick={() => zoomTo(v => v * zoomStep)}>
              ＋
            </button>
            <span className="api-diagram-divider" aria-hidden="true" />
            <button type="button" aria-pressed={fit === "screen"} onClick={() => changeFit("screen")}>
              화면 맞추기
            </button>
            <button type="button" aria-pressed={fit === "width"} onClick={() => changeFit("width")}>
              너비 맞추기
            </button>
            <button type="button" onClick={() => zoomTo(() => 1)}>
              실제 크기
            </button>
          </div>
        )}
      </dialog>
    </div>
  );
}

/** Keep Swagger's HTML sanitization; render only explicit Mermaid blocks separately. */
function DescriptionMarkdownView({ Original, source, ...props }: { Original: SwaggerComponent; source?: string; [key: string]: unknown }) {
  const root = useRef<HTMLDivElement>(null);
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const prepared = useMemo(() => {
    const diagrams: DiagramDefinition[] = [];
    // Without the Mermaid option, diagram sources stay visible as ordinary code.
    if (!mermaidEnabled()) return { text: source ?? "", diagrams };
    const marker = (diagramSource: string, title = "Mermaid 다이어그램 보기") =>
      `<pre>STUDIODIAGRAM${id}_${diagrams.push({ source: diagramSource, title }) - 1}</pre>`;
    let text = source ?? "";
    text = text.replace(/<details\b[^>]*>[\s\S]*?<\/details>/gi, details => {
      const diagramSource = extractDiagramSource(details);
      return diagramSource ? marker(diagramSource, extractDiagramTitle(details)) : details;
    });
    text = text
      .replace(mermaidDivPattern, (_, content: string) => marker(htmlText(content, false).trim()))
      .replace(/```mermaid[^\S\r\n]*\r?\n([\s\S]*?)```/g, (_, content: string) => marker(content.trim()));
    return { text, diagrams };
  }, [source, id]);
  useEffect(() => {
    if (!prepared.diagrams.length || !root.current) return;
    let live = true;
    const mounted = new Map<HTMLElement, Root>();
    const scan = () => {
      for (const [node, renderer] of mounted)
        if (!node.isConnected) {
          renderer.unmount();
          mounted.delete(node);
        }
      root.current?.querySelectorAll("pre").forEach(node => {
        if (mounted.has(node)) return;
        const index = prepared.diagrams.findIndex((_, i) => node.textContent?.trim() === `STUDIODIAGRAM${id}_${i}`);
        if (index < 0) return;
        node.textContent = "";
        const renderer = createRoot(node);
        mounted.set(node, renderer);
        renderer.render(<Diagram {...prepared.diagrams[index]} />);
      });
    };
    const observer = new MutationObserver(scan);
    observer.observe(root.current, { childList: true, subtree: true });
    queueMicrotask(() => {
      if (live) scan();
    });
    return () => {
      live = false;
      observer.disconnect();
      queueMicrotask(() => mounted.forEach(renderer => renderer.unmount()));
    };
  }, [prepared, id]);
  return (
    <div
      ref={root}
      className="api-rich-description"
      onClick={event => event.stopPropagation()}
      onKeyDown={event => event.stopPropagation()}
    >
      <Original {...props} source={prepared.text} />
    </div>
  );
}

/**
 * Swagger re-renders every description whenever any operation opens or closes, which reset the
 * HTML and redrew every diagram (a visible jump). Only the text and class decide the output.
 */
export const DescriptionMarkdown = memo(
  DescriptionMarkdownView,
  (a, b) => a.Original === b.Original && a.source === b.source && a.className === b.className,
);
