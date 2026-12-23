import { test, expect, type Page } from "@playwright/test";

const tall = "flowchart TD\n" + Array.from({ length: 18 }, (_, i) => `n${i}[단계 ${i}] --> n${i + 1}[단계 ${i + 1}]`).join("\n");

async function openDiagram(page: Page, source: string) {
  await page.route("**/demo/openapi.json", async route => {
    const response = await route.fetch();
    const spec = await response.json();
    spec.info.description = "```mermaid\n" + source + "\n```";
    await route.fulfill({ json: spec });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "API 소개", exact: true }).click();
  const trigger = page.getByRole("button", { name: "Mermaid 다이어그램 보기", exact: true });
  await trigger.click();
  const dialog = page.locator("dialog.api-diagram-dialog");
  await expect(dialog.locator("svg")).toBeVisible();
  return {
    trigger,
    dialog,
    viewport: dialog.getByLabel("다이어그램 스크롤 영역"),
    ratio: dialog.getByLabel("확대 비율"),
    button: (name: string) => dialog.getByRole("button", { name, exact: true }),
  };
}

for (const width of [829, 390]) {
  test(`diagram opens fitted to the screen and can fit the width at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const { trigger, dialog, viewport, ratio, button } = await openDiagram(page, tall);
    const fits = () => viewport.evaluate(el => el.scrollHeight <= el.clientHeight + 1);
    await expect(button("화면 맞추기")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(fits).toBe(true);
    const opened = await ratio.textContent();
    await page.setViewportSize({ width, height: 600 });
    await expect(ratio).not.toHaveText(opened!);
    await expect.poll(fits).toBe(true);
    await button("너비 맞추기").click();
    await expect.poll(fits).toBe(false);
    await viewport.hover();
    await page.mouse.wheel(0, 500);
    await expect.poll(() => viewport.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    await button("실제 크기").click();
    await expect(ratio).toHaveText("100%");
    await button("확대").click();
    await expect(ratio).toHaveText("125%");
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await trigger.click();
    await expect(button("화면 맞추기")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(fits).toBe(true);
    await button("닫기").click();
    await expect(dialog).not.toBeVisible();
  });
}

test("a small diagram opens at its actual size", async ({ page }) => {
  const { dialog, ratio } = await openDiagram(page, "flowchart LR\na[로그인] --> b[조회]");
  await expect(ratio).toHaveText("100%");
  const size = await dialog.locator(".api-diagram-zoom svg").evaluate((svg: SVGSVGElement) => ({
    drawn: svg.getBoundingClientRect().width,
    natural: svg.viewBox.baseVal.width,
  }));
  expect(Math.abs(size.drawn - size.natural)).toBeLessThan(1);
});

test("dragging pans and Ctrl+wheel zooms around the pointer", async ({ page }) => {
  const { dialog, viewport, ratio, button } = await openDiagram(page, tall);
  await button("너비 맞추기").click();
  await expect.poll(() => viewport.evaluate(el => el.scrollHeight > el.clientHeight + 400)).toBe(true);
  const box = (await viewport.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 200, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => viewport.evaluate(el => el.scrollTop)).toBeCloseTo(200, -1);

  await button("실제 크기").click();
  await expect(ratio).toHaveText("100%");
  await viewport.evaluate(el => (el.scrollTop = 500));
  await page.mouse.move(x, y);
  const pointed = () =>
    dialog.locator(".api-diagram-zoom svg").evaluate((svg, clientY) => {
      const rect = svg.getBoundingClientRect();
      return (clientY - rect.top) / rect.height;
    }, y);
  const before = await pointed();
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
  await expect.poll(async () => parseInt((await ratio.textContent())!)).toBeGreaterThan(100);
  expect(Math.abs((await pointed()) - before)).toBeLessThan(0.005);
});

test("clicking outside the diagram window closes it", async ({ page }) => {
  const { trigger, dialog } = await openDiagram(page, tall);
  await page.mouse.click(4, 4);
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test("nodes use the app theme, author colors stay, and unreadable text is corrected", async ({ page }) => {
  const { dialog, button, ratio } = await openDiagram(
    page,
    "flowchart LR\na[기본] --> b[어두움] --> c[밝음]\nstyle b fill:#102040\nstyle c fill:#ffee88,color:#990000",
  );
  const colors = (name: string) =>
    dialog.locator("g.node", { hasText: name }).evaluate(node => ({
      fill: getComputedStyle(node.querySelector("rect.label-container")!).fill,
      text: getComputedStyle(node.querySelector("tspan tspan") ?? node.querySelector("tspan")!).fill,
    }));
  expect(await colors("기본")).toEqual({ fill: "rgb(237, 244, 252)", text: "rgb(20, 24, 28)" });
  expect(await colors("어두움")).toEqual({ fill: "rgb(16, 32, 64)", text: "rgb(255, 255, 255)" });
  expect(await colors("밝음")).toEqual({ fill: "rgb(255, 238, 136)", text: "rgb(153, 0, 0)" });
  await button("확대").click();
  await expect(ratio).toHaveText("125%");
  expect((await colors("어두움")).text).toBe("rgb(255, 255, 255)");
});

test("a Mermaid theme chosen by the author replaces the app theme", async ({ page }) => {
  const { dialog } = await openDiagram(page, '%%{init: {"theme": "forest"}}%%\nflowchart LR\na[로그인] --> b[조회]');
  const fill = await dialog
    .locator("rect.label-container")
    .first()
    .evaluate(el => getComputedStyle(el).fill);
  expect(fill).toBe("rgb(205, 228, 152)");
});
