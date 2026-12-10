import { test, expect } from "@playwright/test";

async function openScenario(page: import("@playwright/test").Page) {
  await page.goto("/");
  await page.getByRole("tab", { name: /시나리오/ }).click();
  await page
    .getByRole("complementary", { name: "저장된 시나리오" })
    .getByRole("button", { name: "로그인 후 항목 생성·조회", exact: true })
    .click();
  return page.getByRole("article", { name: "로그인 후 항목 생성·조회", exact: true });
}

test("one step list keeps expanded steps and shows value flow plus settings/request/response tabs", async ({ page }) => {
  const detail = await openScenario(page);
  const steps = detail.locator(".api-scn-step");
  const first = steps.nth(0);
  const firstHead = first.getByRole("button", { name: /^1단계/ });
  await firstHead.click();
  await expect(first).toContainText("전역변수 accessToken");
  await steps
    .nth(2)
    .getByRole("button", { name: /^3단계/ })
    .click();
  await expect(steps.nth(2).locator(".api-scn-step-flow")).toContainText("2단계 응답");
  const marker = await firstHead.evaluate(element => {
    element.setAttribute("data-test-kept", "yes");
    return "yes";
  });
  await detail.getByRole("button", { name: "실행", exact: true }).click();
  await expect(steps.filter({ has: page.locator(".api-scn-step-meta.is-passed") })).toHaveCount(3);
  await expect(firstHead).toHaveAttribute("data-test-kept", marker);
  await expect(firstHead).toHaveAttribute("aria-expanded", "true");
  await expect(detail.getByRole("region", { name: "시나리오 단계" })).toHaveCount(1);
  await expect(first.getByRole("tab", { name: "응답", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(first.getByRole("tabpanel", { name: "응답", exact: true })).toContainText("accessToken");
  await first.getByRole("tab", { name: "요청", exact: true }).click();
  await expect(first.getByRole("tabpanel", { name: "요청", exact: true })).toContainText("/auth/login");
  await first.getByRole("tab", { name: "설정", exact: true }).click();
  await expect(first.getByRole("tabpanel", { name: "설정", exact: true })).toBeVisible();
  await first.getByRole("tab", { name: "설정", exact: true }).press("ArrowRight");
  await expect(first.getByRole("tab", { name: "요청", exact: true })).toBeFocused();
  await expect(first.getByRole("tabpanel", { name: "요청", exact: true })).toBeVisible();
});

test("failed steps automatically show their response, and later skipped steps stay clear", async ({ page }) => {
  await page.route("**/demo-api/items", route => route.fulfill({ status: 500, json: { message: "sample failure" } }));
  const detail = await openScenario(page);
  await detail.getByRole("button", { name: "실행", exact: true }).click();
  const failed = detail.locator(".api-scn-step.is-failed");
  await expect(failed.getByRole("button", { name: /^2단계/ })).toHaveAttribute("aria-expanded", "true");
  await expect(failed.getByRole("tab", { name: "응답", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(failed.getByRole("tabpanel", { name: "응답", exact: true })).toContainText("sample failure");
  const skipped = detail.locator(".api-scn-step.is-skipped");
  await skipped.getByRole("button", { name: /^3단계/ }).click();
  await expect(skipped).toContainText("앞 단계가 실패");
  await expect(skipped.getByRole("tablist")).toHaveCount(0);
});

test("a failed run offers a copyable failure report without credentials", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.route("**/demo-api/items", route => route.fulfill({ status: 500, json: { message: "sample failure" } }));
  const detail = await openScenario(page);
  await expect(detail.getByRole("button", { name: "실패 내용 복사" })).toHaveCount(0);
  await detail.getByRole("button", { name: "실행", exact: true }).click();
  await detail.getByRole("button", { name: "실패 내용 복사" }).click();
  await expect(detail.getByRole("button", { name: "복사됨" })).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain("2단계에서 실패");
  expect(text).toContain("sample failure");
});
