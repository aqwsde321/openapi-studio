import { test, expect } from "@playwright/test";

for (const width of [829, 390]) {
  test(`diagram defaults to scrollable width fit and can fit the screen at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.route("**/demo/openapi.json", async route => {
      const response = await route.fetch();
      const spec = await response.json();
      spec.info.description =
        "```mermaid\nflowchart TD\n" +
        Array.from({ length: 18 }, (_, i) => `n${i}[단계 ${i}] --> n${i + 1}[단계 ${i + 1}]`).join("\n") +
        "\n```";
      await route.fulfill({ json: spec });
    });
    await page.goto("/");
    await page.getByRole("button", { name: "API 소개", exact: true }).click();
    const trigger = page.getByRole("button", { name: "Mermaid 다이어그램 보기", exact: true });
    await trigger.click();
    const dialog = page.locator("dialog.api-diagram-dialog");
    await expect(dialog.locator("svg")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "너비 맞추기", exact: true })).toHaveAttribute("aria-pressed", "true");
    const viewport = dialog.getByLabel("다이어그램 스크롤 영역");
    await expect.poll(() => viewport.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
    await viewport.hover();
    await page.mouse.wheel(0, 500);
    await expect.poll(() => viewport.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    await dialog.getByRole("button", { name: "화면 맞추기", exact: true }).click();
    await expect.poll(() => viewport.evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    await expect(viewport.evaluate(el => el.scrollTop)).resolves.toBe(0);
    await page.setViewportSize({ width, height: 600 });
    await expect.poll(() => viewport.evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    await dialog.getByRole("button", { name: "너비 맞추기", exact: true }).click();
    await expect.poll(() => viewport.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
    await dialog.getByRole("button", { name: "확대", exact: true }).click();
    await expect(dialog.getByLabel("확대 비율")).toHaveText("120%");
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await trigger.click();
    await expect(dialog.getByLabel("확대 비율")).toHaveText("100%");
    await expect(dialog.getByRole("button", { name: "너비 맞추기", exact: true })).toHaveAttribute("aria-pressed", "true");
    await dialog.getByRole("button", { name: "닫기", exact: true }).click();
    await expect(dialog).not.toBeVisible();
  });
}
