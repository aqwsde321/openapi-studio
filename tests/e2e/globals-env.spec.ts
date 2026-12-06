import { test, expect } from "@playwright/test";

test("dotenv paste merges string variables, rejects invalid input and persists after reload", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "{ } 전역변수", exact: true }).click();
  let dialog = page.getByRole("dialog", { name: /전역변수/ });
  await dialog.getByRole("button", { name: ".env 붙여넣기", exact: true }).click();
  await dialog.getByRole("textbox", { name: ".env 내용", exact: true }).fill('keep=retained\nuserId=123');
  await dialog.getByRole("button", { name: "일괄 저장", exact: true }).click();
  await expect(dialog.getByRole("status")).toHaveText("2개 변수를 저장했습니다.");
  await dialog.getByRole("button", { name: ".env 붙여넣기", exact: true }).click();
  await dialog.getByRole("textbox", { name: ".env 내용", exact: true }).fill('userId=456\nnewValue="a#b"');
  await expect(dialog).toContainText("추가 1개 · 덮어쓰기 1개");
  await dialog.getByRole("button", { name: "일괄 저장", exact: true }).click();
  await dialog.getByRole("button", { name: ".env 붙여넣기", exact: true }).click();
  await dialog.getByRole("textbox", { name: ".env 내용", exact: true }).fill("partial=secret\nbad-name=secret");
  await expect(dialog.getByRole("alert")).toContainText("2번째 줄");
  await expect(dialog.getByRole("button", { name: "일괄 저장", exact: true })).toBeDisabled();
  await page.reload();
  await page.getByRole("button", { name: "{ } 전역변수", exact: true }).click();
  dialog = page.getByRole("dialog", { name: /전역변수/ });
  const rows = dialog.locator(".api-global-row");
  await expect(rows).toHaveCount(3);
  await expect(rows.filter({ hasText: "keep" })).toContainText("retained");
  await expect(rows.filter({ hasText: "userId" })).toContainText("456");
  await expect(rows.filter({ hasText: "userId" })).toContainText("문자열");
  await expect(rows.filter({ hasText: "newValue" })).toContainText("a#b");
});
