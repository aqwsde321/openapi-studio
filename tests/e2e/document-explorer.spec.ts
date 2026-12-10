import { test, expect } from "@playwright/test";

for (const width of [1440, 829, 390]) {
  test(`single-column Swagger document supports search and API details at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    await page.goto("/");
    await expect(page.getByLabel("API 문서 검색", { exact: true })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "API 문서 탐색" })).toHaveCount(0);
    await page.getByLabel("API 문서 검색", { exact: true }).fill("POST /items");
    const block = page.locator('.opblock[data-studio-path="/items"][data-studio-method="post"]');
    await block.locator(".opblock-summary-control").click();
    await expect(block).toHaveClass(/is-open/);
    await expect(block.getByRole("button", { name: "Try it out", exact: true })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "POST /items 예시", exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await page.getByLabel("API 문서 검색", { exact: true }).fill("POST /auth/login");
    await expect(page.locator(".opblock")).toHaveCount(1);
    await expect(page.locator(".opblock")).toContainText("/auth/login");
  });
}

test("Swagger authentication and individual API execution remain available", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: /Authorize/ })
    .first()
    .click();
  const auth = page.getByRole("dialog", { name: "API 요청 인증" });
  await auth.getByLabel("새 API 인증 토큰").fill("demo-access-token");
  await auth.getByRole("button", { name: "저장 후 연결" }).click();
  await expect(auth).toContainText("연결됨");
  await auth.getByRole("button", { name: "인증 설정 닫기" }).click();
  await page.getByLabel("API 문서 검색", { exact: true }).fill("POST /items");
  const block = page.locator('.opblock[data-studio-path="/items"][data-studio-method="post"]');
  await block.locator(".opblock-summary-control").click();
  await block.getByRole("button", { name: "Try it out", exact: true }).click();
  await block.getByRole("button", { name: "Execute", exact: true }).click();
  await expect(block.getByRole("region", { name: "API 응답", exact: true })).toContainText("201");
});

test("Swagger multi-group operation links survive reload", async ({ page }) => {
  await page.route("**/demo/openapi.json", async route => {
    const response = await route.fetch();
    const spec = await response.json();
    spec.paths["/auth/login"].post.tags = ["인증", "공통"];
    await route.fulfill({ json: spec });
  });
  await page.goto("/");
  // A small spec starts with its tags open, so the group's operation is already listed.
  const block = page.locator('.opblock[data-studio-deep-link-tag="공통"]');
  await block.locator(".opblock-summary-control").click();
  await expect(block).toHaveClass(/is-open/);
  await expect(page).toHaveURL(/#\//);
  await page.reload();
  await expect(page.locator('.opblock[data-studio-deep-link-tag="공통"]')).toHaveClass(/is-open/);
});

test("each operation's parameter input is labeled, even when parameters share a name", async ({ page }) => {
  await page.route("**/demo/openapi.json", async route => {
    const response = await route.fetch();
    const spec = await response.json();
    spec.paths["/orders/{id}"] = {
      get: {
        tags: ["항목"],
        summary: "주문 조회",
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
        responses: { "200": { description: "OK" } },
      },
    };
    await route.fulfill({ json: spec });
  });
  await page.goto("/");
  await page.getByLabel("API 문서 검색", { exact: true }).fill("{id}");
  for (const path of ["/items/{id}", "/orders/{id}"]) {
    const block = page.locator(`.opblock[data-studio-path="${path}"][data-studio-method="get"]`);
    await block.locator(".opblock-summary-control").click();
    await block.getByRole("button", { name: "Try it out", exact: true }).click();
  }
  for (const path of ["/items/{id}", "/orders/{id}"]) {
    const block = page.locator(`.opblock[data-studio-path="${path}"][data-studio-method="get"]`);
    await expect(block.locator('tr[data-param-name="id"] input')).toHaveAttribute("aria-label", "path id");
  }
});
