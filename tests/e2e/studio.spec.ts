import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseScenario } from "../../src/core/shared/scenario";

const yaml = readFileSync(new URL("../../demo/scenario.yaml", import.meta.url), "utf8");
const iconAssets = "https://studio-assets.example.test/npm/openapi-studio@9.8.7/dist/";
async function openFaviconPage(page: Page, icons = "") {
  await page.route(`${iconAssets}**`, route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1)!;
    const contentType = file.endsWith(".js")
      ? "application/javascript; charset=utf-8"
      : file.endsWith(".svg")
        ? "image/svg+xml"
        : "image/png";
    return route.fulfill({ contentType, body: readFileSync(new URL(`../../dist/${file}`, import.meta.url)) });
  });
  await page.route("**/favicon-test.html", route =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><head><meta charset="UTF-8">${icons}</head><body>
      <openapi-studio spec-url="/demo/openapi.json"></openapi-studio>
      <script src="${iconAssets}openapi-studio.standalone.js"></script>
    </body></html>`,
    }),
  );
  await page.goto("/favicon-test.html");
}
const projectSources = new WeakMap<Page, string[]>();
async function loadScenarioFromFiles(page: Page, source: string) {
  let sources = projectSources.get(page);
  if (!sources) {
    sources = [];
    projectSources.set(page, sources);
    const registered = sources;
    await page.route("**/demo/api-scenarios/index.json", route =>
      route.fulfill({ json: { version: 1, scenarios: registered.map((_, i) => ({ file: `test-${i}.yaml` })) } }),
    );
    await page.route("**/demo/api-scenarios/test-*.yaml", route => {
      const index = Number(new URL(route.request().url()).pathname.match(/test-(\d+)\.yaml$/)![1]);
      return route.fulfill({ contentType: "application/yaml", body: registered[index] });
    });
  }
  sources.push(source);
  await page.getByRole("tab", { name: /시나리오/ }).click();
  await page.getByRole("button", { name: "시나리오 새로고침" }).click();
  await selectScenario(page, parseScenario(source).name);
}
const sidebar = (page: Page) => page.getByRole("complementary", { name: "저장된 시나리오" });
async function selectScenario(page: Page, name: string) {
  await sidebar(page).getByRole("button", { name: name, exact: true }).click();
  await expect(page.getByRole("article", { name, exact: true })).toBeVisible();
}
async function downloadedYaml(page: Page) {
  const downloaded = page.waitForEvent("download");
  await page.getByRole("article").getByRole("button", { name: "YAML 내보내기", exact: true }).click();
  const download = await downloaded;
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(chunk);
  return { filename: download.suggestedFilename(), text: Buffer.concat(chunks).toString("utf8") };
}
test("standalone script loads with contained styles and no Node RPC", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", request => calls.push(request.url()));
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/standalone.html");
  await expect(page.getByRole("heading", { name: "Demo Backend API 1.0.0", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Authorize/ }).first()).toBeVisible();
  await page.evaluate(() => {
    const button = document.createElement("button");
    button.id = "host-test";
    button.textContent = "host";
    document.body.prepend(button);
  });
  expect(await page.locator("#host-test").evaluate(el => getComputedStyle(el).borderRadius)).not.toBe("4px");
  expect(calls.some(url => url.includes("__api-testing"))).toBe(false);
  expect(errors).toEqual([]);
});
test("<openapi-studio> tag mounts from attributes alone and unmounts on removal", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/element.html");
  await expect(page.getByRole("heading", { name: "Demo Backend API 1.0.0", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "API 소개" }).click();
  await page.getByRole("button", { name: "Mermaid 다이어그램 보기" }).click();
  await expect(page.locator("dialog.api-diagram-dialog svg")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("openapi-studio").evaluate(element => element.remove());
  await expect.poll(() => page.locator("style[data-openapi-studio]").count()).toBe(0);
  expect(errors).toEqual([]);
});
test("replacing a custom element cancels its pending spec load and mounts the next Studio", async ({ page }) => {
  await page.addInitScript(() => {
    const fetch = window.fetch.bind(window);
    window.fetch = (input, options) => {
      if (String(input).endsWith("/demo/openapi.json")) {
        document.body.dataset.specLoad = "pending";
        return new Promise<Response>((_, reject) => {
          options?.signal?.addEventListener("abort", () => {
            document.body.dataset.specLoad = "aborted";
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      }
      return fetch(input, options);
    };
  });
  await page.goto("/element.html");
  await expect(page.locator("body")).toHaveAttribute("data-spec-load", "pending");
  await page.locator("openapi-studio").evaluate(previous => {
    const next = document.createElement("openapi-studio");
    next.setAttribute("spec-url", "/demo/openapi.json?replacement");
    previous.replaceWith(next);
  });
  await expect(page.locator("body")).toHaveAttribute("data-spec-load", "aborted");
  await expect(page.getByRole("heading", { name: "Demo Backend API 1.0.0", exact: true })).toBeVisible();
  await expect(page.locator("style[data-openapi-studio]")).toHaveCount(1);
});

test("a custom element inserted before removing the mounted Studio takes over", async ({ page }) => {
  await page.goto("/element.html");
  const heading = page.getByRole("heading", { name: "Demo Backend API 1.0.0", exact: true });
  await expect(heading).toBeVisible();
  await page.locator("openapi-studio").evaluate(previous => {
    const next = document.createElement("openapi-studio");
    next.setAttribute("spec-url", "/demo/openapi.json");
    previous.after(next);
    previous.remove();
  });
  await expect(heading).toBeVisible();
  await expect(page.locator("style[data-openapi-studio]")).toHaveCount(1);
});

test("automatic icons use the script's CDN version and are removed and recreated with Studio", async ({ page }) => {
  await openFaviconPage(page);
  await expect(page.getByRole("heading", { name: "Demo Backend API 1.0.0", exact: true })).toBeVisible();
  const icons = page.locator('head link[data-openapi-studio="favicon"]');
  await expect(icons).toHaveCount(2);
  await expect(page.locator('head link[data-openapi-studio="favicon"][rel="icon"]')).toHaveAttribute("href", `${iconAssets}favicon.svg`);
  await expect(page.locator('head link[rel="apple-touch-icon"]')).toHaveAttribute("href", `${iconAssets}apple-touch-icon.png`);
  await page.locator("openapi-studio").evaluate(element => element.remove());
  await expect(icons).toHaveCount(0);
  await page.evaluate(() => {
    const studio = document.createElement("openapi-studio");
    studio.setAttribute("spec-url", "/demo/openapi.json");
    document.body.append(studio);
  });
  await expect(page.getByRole("heading", { name: "Demo Backend API 1.0.0", exact: true })).toBeVisible();
  await expect(icons).toHaveCount(2);
});
for (const rel of ["shortcut ICON", "apple-touch-icon", "mask-icon"]) {
  test(`automatic icons preserve the host's ${rel} icon without adding mixed branding`, async ({ page }) => {
    await openFaviconPage(page, `<link rel="${rel}" href="/host-icon.svg" data-host-icon>`);
    await expect(page.getByRole("heading", { name: "Demo Backend API 1.0.0", exact: true })).toBeVisible();
    await expect(page.locator("head link[data-host-icon]")).toHaveAttribute("href", "/host-icon.svg");
    await expect(page.locator('head link[data-openapi-studio="favicon"]')).toHaveCount(0);
    await page.locator("openapi-studio").evaluate(element => element.remove());
    await expect(page.locator("style[data-openapi-studio]")).toHaveCount(0);
    await expect(page.locator("head link[data-host-icon]")).toHaveCount(1);
  });
}
test("a failed Studio initialization does not add icons to the host page", async ({ page }) => {
  await page.route("**/demo/openapi.json", route => route.fulfill({ status: 503, body: "Unavailable" }));
  await openFaviconPage(page);
  await expect(page.getByRole("alert")).toHaveText("명세를 불러오지 못했습니다 (HTTP 503)");
  await expect(page.locator('head link[data-openapi-studio="favicon"]')).toHaveCount(0);
});
test("Mermaid is off by default and descriptions keep the diagram source as code", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", request => calls.push(request.url()));
  await page.goto("/standalone.html");
  await page.getByRole("button", { name: "API 소개" }).click();
  await expect(page.locator(".info code").filter({ hasText: "flowchart LR" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Mermaid 다이어그램 보기" })).toHaveCount(0);
  expect(calls.some(url => url.includes("openapi-studio.mermaid.js"))).toBe(false);
});
test("mermaid option loads the separate bundle on demand and renders the diagram", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", request => calls.push(request.url()));
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/standalone.html?mermaid");
  await page.getByRole("button", { name: "API 소개" }).click();
  const trigger = page.getByRole("button", { name: "Mermaid 다이어그램 보기" });
  await expect(trigger).toBeVisible();
  expect(calls.some(url => url.includes("openapi-studio.mermaid.js"))).toBe(false);
  await trigger.click();
  const dialog = page.locator("dialog.api-diagram-dialog");
  await expect(dialog.locator("svg")).toBeVisible();
  await expect(dialog).toContainText("항목 생성");
  expect(calls.filter(url => url.includes("/dist/openapi-studio.mermaid.js"))).toHaveLength(1);
  expect(errors).toEqual([]);
});
test("search matches paths and descriptions and tags expand/collapse", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("textbox", { name: /검색/ }).first();
  await search.fill("POST /items");
  await expect(page.locator(".opblock")).toHaveCount(1);
  await expect(page.locator(".opblock")).toContainText("항목 생성");
  await search.fill("");
  await page.getByRole("button", { name: "태그 모두 펼치기" }).click();
  await expect(page.locator(".opblock")).toHaveCount(6);
  await page.getByRole("button", { name: "태그 모두 접기" }).click();
  await expect(page.locator(".opblock")).toHaveCount(0);
});
test("YAML login → token → create → linked id → get runs and survives reload", async ({ page }) => {
  await page.goto("/");
  await loadScenarioFromFiles(page, yaml);
  const row = page.getByRole("article", { name: "로그인 후 항목 생성·조회" });
  await row.getByRole("button", { name: "실행", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "로그인 후 항목 생성·조회 · 통과" })).toBeVisible();
  await expect(page.locator(".api-scn-step-list")).toContainText("HTTP 201");
  await page.reload();
  await page.getByRole("tab", { name: /시나리오/ }).click();
  await selectScenario(page, "로그인 후 항목 생성·조회");
  await expect(row).toBeVisible();
  await page.getByRole("button", { name: /전역변수/ }).click();
  await expect(page.getByRole("dialog", { name: /전역변수/ })).toContainText("accessToken");
});
test("browser cookies support login and required cookie calls", async ({ page }) => {
  await page.goto("/");
  await loadScenarioFromFiles(
    page,
    "name: 쿠키 로그인\nserver: backend\nsteps:\n  - api: POST /auth/login\n  - api: GET /session\n    expect:\n      - { source: body, pointer: /authenticated, operator: equals, value: true }\n",
  );
  await page.getByRole("article", { name: "쿠키 로그인" }).getByRole("button", { name: "실행", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "쿠키 로그인 · 통과" })).toBeVisible();
});
test("run input pauses the next request and cancel stops subsequent calls", async ({ page }) => {
  await page.goto("/");
  await loadScenarioFromFiles(
    page,
    "name: 입력 테스트\nserver: backend\nsteps:\n  - api: POST /auth/login\n    inputs: [{ name: verification, label: 확인값 }]\n    body: { code: '{{inputs.verification}}' }\n",
  );
  await page.getByRole("article", { name: "입력 테스트" }).getByRole("button", { name: "실행", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "확인값" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("확인값", { exact: true }).fill("1234");
  await dialog.getByRole("button", { name: "입력 완료 · 계속" }).click();
  await expect(page.getByRole("status").filter({ hasText: "입력 테스트 · 통과" })).toBeVisible();
  await page.getByRole("article", { name: "입력 테스트", exact: true }).getByRole("button", { name: "다시 실행", exact: true }).click();
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("tab", { name: /API 문서/ })).toBeDisabled();
  await expect(sidebar(page).getByRole("button", { name: "입력 테스트", exact: true })).toBeDisabled();
  await dialog.getByRole("button", { name: "실행 중단", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "입력 테스트 · 취소" })).toBeVisible();
  await loadScenarioFromFiles(page, "name: 중단 테스트\nserver: backend\nsteps:\n  - api: GET /slow\n  - api: POST /auth/login\n");
  let loginCalls = 0;
  page.on("request", req => {
    if (req.url().endsWith("/auth/login")) loginCalls++;
  });
  await page.getByRole("article", { name: "중단 테스트" }).getByRole("button", { name: "실행", exact: true }).click();
  await page.getByRole("button", { name: "실행 중단", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "중단 테스트 · 취소" })).toBeVisible();
  expect(loginCalls).toBe(0);
});
test("storage keys isolate independent embeds on the same backend", async ({ page }) => {
  await page.goto("/");
  await loadScenarioFromFiles(page, yaml);
  await page.goto("/standalone.html");
  await page.getByRole("tab", { name: /시나리오/ }).click();
  await expect(page.getByText("연결된 시나리오가 없습니다.", { exact: true })).toBeVisible();
});
test("unavailable spec renders a clear error without initializing a workspace", async ({ page }) => {
  await page.route("**/demo/openapi.json", route => route.fulfill({ status: 503, body: "Unavailable" }));
  await page.goto("/");
  await expect(page.getByRole("alert")).toHaveText("명세를 불러오지 못했습니다 (HTTP 503)");
});
test("Authorize token drives individual Swagger calls and persists in the browser", async ({ page }) => {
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
  await page.getByRole("textbox", { name: "API 문서 검색" }).fill("POST /items");
  const item = page.locator(".opblock");
  await item.locator(".opblock-summary-control").click();
  await item.getByRole("button", { name: "Try it out", exact: true }).click();
  await item.getByRole("button", { name: "Execute", exact: true }).click();
  await expect(item.getByRole("region", { name: "API 응답", exact: true })).toContainText("201");
  await page.reload();
  await page
    .getByRole("button", { name: /Authorize/ })
    .first()
    .click();
  await expect(page.getByRole("dialog", { name: "API 요청 인증" })).toContainText("연결됨 · accessToken");
});
test("scenario sidebar searches names, descriptions, and APIs and opens the selected flow", async ({ page }) => {
  await page.goto("/");
  await loadScenarioFromFiles(page, yaml.replace("server: backend", "description: 항목 등록 회귀 검증\nserver: backend"));
  await loadScenarioFromFiles(page, "name: 세션 확인\nserver: backend\nsteps:\n  - api: POST /auth/login\n  - api: GET /session\n");
  const tree = sidebar(page);
  const search = tree.getByLabel("시나리오 검색", { exact: true });
  await expect(tree.locator(".api-sidebar-entry")).toHaveCount(2);
  await search.fill("항목 등록 회귀");
  await expect(tree.locator(".api-sidebar-entry")).toHaveCount(1);
  await expect(tree.locator(".api-sidebar-entry")).toContainText("로그인 후 항목 생성·조회");
  await search.fill("세션 확인");
  await expect(tree.locator(".api-sidebar-entry")).toHaveCount(1);
  await expect(tree.locator(".api-sidebar-entry")).toContainText("세션 확인");
  await search.fill("GET /session");
  await expect(tree.locator(".api-sidebar-entry")).toHaveCount(1);
  await expect(tree.locator(".api-sidebar-entry")).toContainText("세션 확인");
  await search.fill("없는 시나리오");
  await expect(tree.getByText("조건에 맞는 시나리오가 없습니다.", { exact: true })).toBeVisible();
  await search.fill("");
  await selectScenario(page, "로그인 후 항목 생성·조회");
  const detail = page.getByRole("article", { name: "로그인 후 항목 생성·조회", exact: true });
  await expect(detail.locator(".api-scn-step-path code").filter({ hasText: /^\/items$/ })).toBeVisible();
  await expect(detail.locator(".api-scn-step-path code").filter({ hasText: /^\/items\/\{id\}$/ })).toBeVisible();
  await selectScenario(page, "세션 확인");
  await expect(
    page
      .getByRole("article", { name: "세션 확인", exact: true })
      .locator(".api-scn-step-path code")
      .filter({ hasText: /^\/session$/ }),
  ).toBeVisible();
  await expect(page.getByRole("article", { name: "로그인 후 항목 생성·조회", exact: true })).toHaveCount(0);
});

test("recent run results stay attached to their scenario when switching the sidebar", async ({ page }) => {
  await page.goto("/");
  await loadScenarioFromFiles(page, yaml);
  await page.getByRole("article", { name: "로그인 후 항목 생성·조회" }).getByRole("button", { name: "실행", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "로그인 후 항목 생성·조회 · 통과" })).toBeVisible();
  await loadScenarioFromFiles(page, "name: 별도 로그인\nserver: backend\nsteps:\n  - api: POST /auth/login\n");
  const login = page.getByRole("article", { name: "별도 로그인", exact: true });
  await expect(login.locator(".api-scn-step.is-passed")).toHaveCount(0);
  await login.getByRole("button", { name: "실행", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "별도 로그인 · 통과" })).toBeVisible();
  await expect(login.locator(".api-scn-step-list")).toContainText("HTTP 200");
  await expect(login.locator(".api-scn-step-list")).not.toContainText("HTTP 201");
  await selectScenario(page, "로그인 후 항목 생성·조회");
  const items = page.getByRole("article", { name: "로그인 후 항목 생성·조회", exact: true });
  await expect(items.locator(".api-scn-step-list")).toContainText("HTTP 201");
  await expect(items.getByRole("button", { name: "다시 실행", exact: true })).toBeEnabled();
  await selectScenario(page, "별도 로그인");
  await expect(login.locator(".api-scn-step-list")).not.toContainText("HTTP 201");
});

test("saving a missing global refreshes selected scenario validation and enables execution", async ({ page }) => {
  await page.goto("/");
  await loadScenarioFromFiles(
    page,
    "name: 전역변수 인증\nserver: backend\nsteps:\n  - api: POST /items\n    auth: globals.savedToken\n    body: { name: 변수로 생성 }\n",
  );
  const detail = page.getByRole("article", { name: "전역변수 인증", exact: true });
  await expect(detail.getByRole("button", { name: "실행", exact: true })).toBeDisabled();
  await expect(detail).toContainText("savedToken");
  await page.getByRole("button", { name: "{ } 전역변수", exact: true }).click();
  const globals = page.getByRole("dialog", { name: /전역변수/ });
  await globals.getByRole("button", { name: "+ 변수 추가", exact: true }).click();
  await globals.getByRole("textbox", { name: "전역변수 이름", exact: true }).fill("savedToken");
  await globals.getByRole("textbox", { name: "전역변수 값", exact: true }).fill("demo-access-token");
  await globals.getByRole("button", { name: "전역변수 저장", exact: true }).click();
  await expect(globals.locator(".api-global-row")).toContainText("savedToken");
  await page.keyboard.press("Escape");
  await expect(globals).toBeHidden();
  await expect(detail.getByRole("button", { name: "실행", exact: true })).toBeEnabled();
  await detail.getByRole("button", { name: "실행", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "전역변수 인증 · 통과" })).toBeVisible();
  await expect(detail.locator(".api-scn-step-list")).toContainText("HTTP 201");
});

for (const openapi of ["3.0.0", "3.1.0"]) {
  test(`API introduction folds without repeating title and version for ${openapi}`, async ({ page }) => {
    const spec = JSON.parse(readFileSync(new URL("../../demo/openapi.json", import.meta.url), "utf8"));
    spec.openapi = openapi;
    spec.info.description = "인증과 항목 관리를 제공하는 API입니다.";
    await page.route("**/demo/openapi.json", route => route.fulfill({ json: spec }));
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Demo Backend API 1.0.0", exact: true })).toHaveCount(1);
    await expect(page.locator(".swagger-ui .info .title")).not.toBeVisible();
    const introduction = page.getByRole("button", { name: "API 소개", exact: true });
    await expect(introduction).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByText(spec.info.description, { exact: true })).not.toBeVisible();
    await introduction.click();
    await expect(page.getByText(spec.info.description, { exact: true })).toBeVisible();
    await introduction.click();
    await expect(page.getByText(spec.info.description, { exact: true })).not.toBeVisible();
  });
}

test("API introduction is omitted when the spec has no additional info", async ({ page }) => {
  const spec = JSON.parse(readFileSync(new URL("../../demo/openapi.json", import.meta.url), "utf8"));
  spec.info = { title: "Demo Backend API", version: "1.0.0" };
  await page.route("**/demo/openapi.json", route => route.fulfill({ json: spec }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Demo Backend API 1.0.0", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "API 소개", exact: true })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "API 문서 검색" })).toBeVisible();
});

test("work tabs follow the tab pattern: tablist, linked panel and arrow keys", async ({ page }) => {
  await page.goto("/");
  const tablist = page.getByRole("tablist", { name: "작업 탭" });
  const docs = tablist.getByRole("tab", { name: /API 문서/ });
  const scenarios = tablist.getByRole("tab", { name: /시나리오/ });
  await expect(docs).toHaveAttribute("aria-selected", "true");
  await expect(docs).toHaveAttribute("tabindex", "0");
  await expect(scenarios).toHaveAttribute("tabindex", "-1");
  const panelId = await docs.getAttribute("aria-controls");
  expect(panelId).toBeTruthy();
  await expect(page.locator(`#${panelId}`)).toHaveAttribute("role", "tabpanel");
  await docs.focus();
  await page.keyboard.press("ArrowRight");
  await expect(scenarios).toBeFocused();
  await expect(scenarios).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(`#${await scenarios.getAttribute("aria-controls")}`)).toHaveAttribute("role", "tabpanel");
  await page.keyboard.press("ArrowLeft");
  await expect(docs).toBeFocused();
  await expect(docs).toHaveAttribute("aria-selected", "true");
});

test("docs calls, runs and diagrams work on a plain http address, where crypto.randomUUID does not exist", async ({ page, baseURL }) => {
  const origin = "http://studio.example.test";
  await page.route(`${origin}/**`, async route => {
    const { pathname, search } = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: `${baseURL}${pathname}${search}` }) });
  });
  await page.goto(`${origin}/`);
  expect(await page.evaluate(() => [isSecureContext, typeof crypto.randomUUID])).toEqual([false, "undefined"]);
  await page.getByRole("button", { name: "API 소개" }).click();
  await page.getByRole("button", { name: "Mermaid 다이어그램 보기" }).click();
  await expect(page.locator("dialog.api-diagram-dialog svg")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByLabel("API 문서 검색", { exact: true }).fill("POST /auth/login");
  const block = page.locator('.opblock[data-studio-path="/auth/login"]');
  await block.locator(".opblock-summary-control").click();
  await block.getByRole("button", { name: "Try it out", exact: true }).click();
  await block.getByRole("button", { name: "Execute", exact: true }).click();
  await expect(block.getByRole("region", { name: "API 응답", exact: true })).toContainText("demo-access-token");
  await loadScenarioFromFiles(page, yaml);
  await page.getByRole("article", { name: "로그인 후 항목 생성·조회" }).getByRole("button", { name: "실행", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "로그인 후 항목 생성·조회 · 통과" })).toBeVisible();
});

test("the reason a run could not finish stays on screen until the next run", async ({ page }) => {
  await page.goto("/");
  await loadScenarioFromFiles(page, "name: 저장 실패\nserver: backend\nsteps:\n  - api: POST /auth/login\n");
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = () => {
      IDBObjectStore.prototype.put = put;
      throw new Error("저장 공간이 부족합니다");
    };
  });
  const article = page.getByRole("article", { name: "저장 실패" });
  const run = article.getByRole("button", { name: "실행", exact: true });
  await run.click();
  // Enabled again only after the check that follows every run, which used to wipe the message.
  await expect(article.getByRole("alert")).toHaveText("저장 공간이 부족합니다");
  await expect(run).toBeEnabled();
  await expect(article.getByRole("alert")).toHaveText("저장 공간이 부족합니다");
  await run.click();
  await expect(page.getByRole("status").filter({ hasText: "저장 실패 · 통과" })).toBeVisible();
  await expect(article.getByRole("alert")).toHaveCount(0);
});

test("a file chosen in the docs is uploaded with its other fields", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("API 문서 검색", { exact: true }).fill("POST /upload");
  const block = page.locator('.opblock[data-studio-path="/upload"]');
  await block.locator(".opblock-summary-control").click();
  await block.getByRole("button", { name: "Try it out", exact: true }).click();
  await block.locator('input[type="file"]').setInputFiles({ name: "메모.txt", mimeType: "text/plain", buffer: Buffer.from("안녕하세요") });
  await block.locator('tr[data-property-name="description"] input[type="text"]').fill("첫 파일");
  await block.getByRole("button", { name: "Execute", exact: true }).click();
  const response = block.getByRole("region", { name: "API 응답", exact: true });
  await expect(response).toContainText('"filename": "메모.txt"');
  await expect(response).toContainText('"size": 15');
  await expect(response).toContainText('"description": "첫 파일"');
  await expect(block.locator(".curl-command")).toContainText("-F 'file=@메모.txt;type=text/plain'");
  await expect(block.locator(".curl-command")).toContainText("-F 'description=첫 파일'");
});

test("an untouched example body is sent, and clearing it sends none", async ({ page }) => {
  await page.route("**/demo/openapi.json", async route => {
    const spec = await (await route.fetch()).json();
    spec.paths["/auth/login"].post.requestBody = {
      content: { "application/json": { schema: { type: "object", properties: { code: { type: "string", example: "1234" } } } } },
    };
    await route.fulfill({ json: spec });
  });
  await page.goto("/");
  await page.getByLabel("API 문서 검색", { exact: true }).fill("POST /auth/login");
  const block = page.locator('.opblock[data-studio-path="/auth/login"]');
  await block.locator(".opblock-summary-control").click();
  await block.getByRole("button", { name: "Try it out", exact: true }).click();
  const execute = async () => {
    const sent = page.waitForRequest("**/demo-api/auth/login");
    await block.getByRole("button", { name: "Execute", exact: true }).click();
    return (await sent).postData();
  };
  expect(JSON.parse((await execute())!)).toEqual({ code: "1234" });
  await expect(block.getByRole("region", { name: "API 응답", exact: true })).toContainText("demo-access-token");
  await block.getByLabel("요청 본문 JSON").fill("");
  expect(await execute()).toBeNull();
});

test("an optional run input can be left blank: its field is not sent and the run goes on", async ({ page }) => {
  await page.goto("/");
  await loadScenarioFromFiles(
    page,
    "name: 선택 입력\nserver: backend\nsteps:\n  - api: POST /auth/login\n    inputs: [{ name: memo, label: 메모, required: false }]\n    body: { code: '1234', memo: '{{inputs.memo}}' }\n",
  );
  const sent = page.waitForRequest("**/demo-api/auth/login");
  await page.getByRole("article", { name: "선택 입력" }).getByRole("button", { name: "실행", exact: true }).click();
  await page.getByRole("dialog", { name: "메모" }).getByRole("button", { name: "입력 완료 · 계속" }).click();
  expect((await sent).postDataJSON()).toEqual({ code: "1234" });
  await expect(page.getByRole("status").filter({ hasText: "선택 입력 · 통과" })).toBeVisible();
});
