export type DiagramFit = "screen" | "width";
type Size = { width: number; height: number };

const minZoom = 0.1;
const maxZoom = 4;
export const zoomStep = 1.25;
export const canZoomIn = (scale: number) => scale < maxZoom;
export const canZoomOut = (scale: number) => scale > minZoom;

/** Scales are relative to the diagram's own size, so 1 always means the same text size. */
export const clampZoom = (scale: number) => Math.min(maxZoom, Math.max(minZoom, scale));

export function fitScale(fit: DiagramFit, diagram: Size, available: Size): number {
  const byWidth = available.width / diagram.width;
  // Enlarging a small diagram to fill the window makes it harder to read, not easier.
  const scale = fit === "width" ? Math.min(maxZoom, byWidth) : Math.min(1, byWidth, available.height / diagram.height);
  return Math.max(0.01, scale);
}

const darkText = "#14181c";
const lightText = "#ffffff";

/** Parses computed colors (`rgb()`/`rgba()`), blended over the white canvas. */
function parseColor(color: string): number[] | undefined {
  const match = color.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/);
  if (!match) return undefined;
  const alpha = match[4] === undefined ? 1 : Number(match[4]);
  return match.slice(1, 4).map(channel => Number(channel) * alpha + 255 * (1 - alpha));
}

function luminance(channels: number[]): number {
  const [r, g, b] = channels.map(channel => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** Returns a replacement only when the text misses WCAG AA contrast (4.5:1) on its background. */
export function readableTextColor(text: string, background: string): string | undefined {
  const textColor = parseColor(text);
  const backgroundColor = parseColor(background);
  if (!textColor || !backgroundColor) return undefined;
  const behind = luminance(backgroundColor);
  if (contrast(luminance(textColor), behind) >= 4.5) return undefined;
  return contrast(luminance([20, 24, 28]), behind) >= contrast(1, behind) ? darkText : lightText;
}

/** True when the diagram source picks a Mermaid theme in frontmatter or an init directive. */
export function hasOwnTheme(source: string): boolean {
  const themeKey = /(?:^|[\s{,"'])theme["']?\s*:/;
  const frontmatter = source.match(/^\s*---[^\S\r\n]*\r?\n([\s\S]*?)\r?\n\s*---/)?.[1] ?? "";
  const directives = source.match(/%%\{[\s\S]*?\}%%/g) ?? [];
  return [frontmatter, ...directives].some(part => themeKey.test(part));
}
