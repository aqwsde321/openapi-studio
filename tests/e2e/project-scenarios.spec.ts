import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const yaml = readFileSync(new URL("../../demo/scenario.yaml", import.meta.url), "utf8");
async function projectPage(page: Page) {
  await page.goto("/tests/fixtures/project-scenarios.html");
  await page.getByRole("tab", { name: /시나리오/ }).click();
}
const list = (page: Page) => page.getByRole("complementary", { name: "저장된 시나리오" });

test("project YAML is read-only, runs on demand and refreshes", async ({ page }) => {
  let source = yaml;
  let files = ["flow.yaml"];
  let calls = 0;
  await page.route("**/test-scenarios/index.json", route =>
    route.fulfill({ json: { version: 1, scenarios: files.map(file => ({ file })) } }),
  );
  await page.route("**/test-scenarios/flow.yaml", route => route.fulfill({ contentType: "application/yaml", body: source }));
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/demo-api/")) calls++;
  });
  await projectPage(page);
  const name = "로그인 후 항목 생성·조회";
  await list(page).getByText(name, { exact: true }).click();
  let detail = page.getByRole("article", { name, exact: true });
  await expect(detail.getByRole("button", { name: "실행", exact: true })).toBeEnabled();
  expect(calls).toBe(0);
  await expect(detail.getByRole("button", { name: "수정", exact: true })).toHaveCount(0);
  await expect(detail.getByRole("button", { name: "삭제", exact: true })).toHaveCount(0);
  await detail.getByRole("button", { name: "실행", exact: true }).click();
  await expect(detail.getByRole("status")).toContainText("통과");
  expect(calls).toBe(3);
  await expect(detail.getByRole("button", { name: "YAML 내보내기" })).toHaveCount(0);
  for (const name of ["수정", "삭제", "복제", "브라우저 사본 만들기", "프로젝트에 저장"]) {
    await expect(detail.getByRole("button", { name, exact: true })).toHaveCount(0);
  }
  for (const name of ["+ 새 시나리오", "YAML 가져오기", "로컬 폴더 연결"]) {
    await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  }
  source = yaml.replace(name, "파일에서 수정한 흐름");
  await page.getByRole("button", { name: "시나리오 새로고침" }).click();
  detail = page.getByRole("article", { name: "파일에서 수정한 흐름", exact: true });
  await expect(detail).toBeVisible();
  await expect(detail.locator(".api-scn-step.is-passed")).toHaveCount(0);
  await page.reload();
  await page.getByRole("tab", { name: /시나리오/ }).click();
  await expect(list(page).getByText("파일에서 수정한 흐름", { exact: true })).toBeVisible();
  files = [];
  await page.getByRole("button", { name: "시나리오 새로고침" }).click();
  await expect(list(page).getByText("파일에서 수정한 흐름", { exact: true })).toHaveCount(0);
});

test("project file errors keep API docs available and allow retry without losing the last list", async ({ page }) => {
  let fail = true;
  await page.route("**/test-scenarios/index.json", route => route.fulfill({ json: { version: 1, scenarios: [{ file: "flow.yaml" }] } }));
  await page.route("**/test-scenarios/flow.yaml", route =>
    route.fulfill(fail ? { status: 404, body: "missing" } : { contentType: "application/yaml", body: yaml }),
  );
  await projectPage(page);
  await expect(page.getByRole("alert")).toContainText("flow.yaml: HTTP 404");
  await page.getByRole("tab", { name: /API 문서/ }).click();
  await expect(page.getByRole("textbox", { name: "API 문서 검색" })).toBeVisible();
  await page.getByRole("tab", { name: /시나리오/ }).click();
  fail = false;
  await page.getByRole("button", { name: "시나리오 새로고침" }).click();
  await expect(list(page).getByText("로그인 후 항목 생성·조회", { exact: true })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  fail = true;
  await page.getByRole("button", { name: "시나리오 새로고침" }).click();
  await expect(page.getByRole("alert")).toContainText("이전 내용 유지");
  await expect(list(page).getByText("로그인 후 항목 생성·조회", { exact: true })).toBeVisible();
});

for (const width of [829, 390]) {
  test(`scenario workspace stays focused and usable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 969 });
    await page.route("**/test-scenarios/index.json", route => route.fulfill({ json: { version: 1, scenarios: [{ file: "flow.yaml" }] } }));
    await page.route("**/test-scenarios/flow.yaml", route => route.fulfill({ contentType: "application/yaml", body: yaml }));
    await projectPage(page);
    await list(page).getByRole("button", { name: "로그인 후 항목 생성·조회", exact: true }).click();
    const detail = page.getByRole("article", { name: "로그인 후 항목 생성·조회", exact: true });
    await expect(detail.getByRole("button", { name: "실행", exact: true })).toBeEnabled();
    await expect(page.getByText("프로젝트 YAML", { exact: true })).toHaveCount(0);
    await expect(page.getByText(/시나리오는 프로젝트의 YAML/)).toHaveCount(0);
    await expect(page.getByText(/웹에서는 조회·실행만/)).toHaveCount(0);
    const refresh = page.getByRole("button", { name: "시나리오 새로고침", exact: true });
    await expect(refresh).toBeVisible();
    const refreshBox = await refresh.boundingBox();
    expect(refreshBox!.width).toBeLessThanOrEqual(36);
    expect(await page.locator(".studio-scenarios").evaluate(el => getComputedStyle(el).borderTopWidth)).toBe("0px");
    const geometry = await page.evaluate(() => {
      const title = document.querySelector(".studio-header h1")!.getBoundingClientRect();
      const globals = document.querySelector(".studio-header .shared-popover > button")!.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth > innerWidth,
        overlap: title.left < globals.right && title.right > globals.left && title.top < globals.bottom && title.bottom > globals.top,
      };
    });
    expect(geometry).toEqual({ overflow: false, overlap: false });
    await detail.getByText("YAML 보기", { exact: true }).click();
    await expect(detail.getByRole("link", { name: "원본 보기" })).toHaveCount(0);
    await detail.getByRole("button", { name: "실행", exact: true }).click();
    await expect(detail.getByRole("status")).toContainText("통과");
  });
}

test("refresh retains the selected view while loading and on failure", async ({ page }) => {
  let release: (() => void) | undefined;
  let slow = false;
  let fail = false;
  await page.route("**/test-scenarios/index.json", async route => {
    if (slow)
      await new Promise<void>(resolve => {
        release = resolve;
      });
    await route.fulfill(fail ? { status: 500 } : { json: { version: 1, scenarios: [{ file: "flow.yaml" }] } });
  });
  await page.route("**/test-scenarios/flow.yaml", route => route.fulfill({ contentType: "application/yaml", body: yaml }));
  await projectPage(page);
  await list(page).getByText("로그인 후 항목 생성·조회", { exact: true }).click();
  const detail = page.getByRole("article", { name: "로그인 후 항목 생성·조회", exact: true });
  await expect(detail.getByRole("button", { name: "실행", exact: true })).toBeEnabled();
  await detail.getByText("YAML 보기", { exact: true }).click();
  const before = await detail.boundingBox();
  slow = true;
  const refresh = page.getByRole("button", { name: "시나리오 새로고침" });
  await refresh.click();
  await expect(refresh).toHaveAttribute("aria-busy", "true");
  await expect(detail.locator("details.api-scenario-yaml")).toHaveAttribute("open", "");
  expect((await detail.boundingBox())!.y).toBe(before!.y);
  await expect(detail.getByText("시나리오를 확인하는 중…")).toHaveCount(0);
  await expect.poll(() => Boolean(release)).toBe(true);
  release!();
  await expect(refresh).toBeEnabled();
  await expect(detail.locator("details.api-scenario-yaml")).toHaveAttribute("open", "");
  fail = true;
  release = undefined;
  await refresh.click();
  await expect.poll(() => Boolean(release)).toBe(true);
  release!();
  await expect(page.getByRole("alert")).toContainText("기존 목록을 유지");
  await expect(detail).toBeVisible();
});

test("sequential execution shows completed, current and waiting steps then final results", async ({ page }) => {
  await page.route("**/test-scenarios/index.json", route => route.fulfill({ json: { version: 1, scenarios: [{ file: "flow.yaml" }] } }));
  await page.route("**/test-scenarios/flow.yaml", route => route.fulfill({ contentType: "application/yaml", body: yaml }));
  let release: (() => void) | undefined;
  await page.route("**/demo-api/items", async route => {
    await new Promise<void>(resolve => {
      release = resolve;
    });
    await route.continue();
  });
  await projectPage(page);
  await list(page).getByText("로그인 후 항목 생성·조회", { exact: true }).click();
  const detail = page.getByRole("article", { name: "로그인 후 항목 생성·조회", exact: true });
  await detail.getByRole("button", { name: "실행", exact: true }).click();
  await expect(detail.getByRole("status").filter({ hasText: "1/3 단계 완료" })).toBeVisible();
  await expect(detail.locator(".api-scn-step").nth(1)).toHaveClass(/is-running/);
  await expect(detail.locator(".api-scn-step").nth(0)).toHaveClass(/is-passed/);
  await expect(detail.locator(".api-scn-step").nth(1)).toContainText("실행 중");
  await expect(detail.locator(".api-scn-step").nth(2)).toContainText("대기");
  release!();
  await expect(detail.getByRole("region", { name: "시나리오 단계" })).toBeVisible();
  await expect(detail.locator(".api-scn-step.is-passed")).toHaveCount(3);
  await expect(detail.locator(".api-scn-step.is-running")).toHaveCount(0);
});
