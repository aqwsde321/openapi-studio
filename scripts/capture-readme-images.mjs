// Regenerates the README GIFs from the running Spring demo (http://localhost:8080/api-studio.html).
// Usage: PLAYWRIGHT_BROWSERS_PATH=0 node scripts/capture-readme-images.mjs   (start examples/spring-demo and `npm run build` first)
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const base = process.env.STUDIO_URL ?? "http://localhost:8080/api-studio.html";
const out = new URL("../docs/images/", import.meta.url).pathname;
const python = new URL("./frames-to-gif.py", import.meta.url).pathname;
const size = { width: 1000, height: 640 };
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Screenshots a page continuously while `action` runs, then holds the last frame so the result can be read. */
async function record(name, page, action, hold = 1800) {
  const frames = [];
  let running = true;
  let last = Date.now();
  const loop = (async () => {
    while (running) {
      const buffer = await page.screenshot();
      const now = Date.now();
      frames.push({ buffer, ms: Math.min(now - last, 700) });
      last = now;
    }
  })();
  await action();
  running = false;
  await loop;
  frames.push({ buffer: await page.screenshot(), ms: hold });
  assemble(name, frames);
}
function assemble(name, frames) {
  const dir = join(tmpdir(), `readme-frames-${name}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  frames.forEach((frame, index) => writeFileSync(join(dir, `${String(index).padStart(4, "0")}.png`), frame.buffer));
  writeFileSync(join(dir, "durations.json"), JSON.stringify(frames.map(frame => Math.max(frame.ms, 60))));
  execFileSync("python3", [python, dir, `${out}${name}.gif`], { stdio: "inherit" });
}
const newPage = async () => (await browser.newContext({ viewport: size })).newPage();
const pick = async (page, name) => {
  await page.getByRole("complementary", { name: "저장된 시나리오" }).getByRole("button", { name, exact: true }).click();
  return page.getByRole("article", { name, exact: true });
};

// 1. A scenario run: steps turn green one after another (API calls are slowed a little so progress is visible).
{
  const page = await newPage();
  await page.route("**/api/**", async route => {
    await sleep(450);
    await route.continue();
  });
  await page.goto(base);
  await page.getByRole("tab", { name: /시나리오/ }).click();
  await record("scenario-run", page, async () => {
    const detail = await pick(page, "로그인 후 상품 주문(카드)");
    await sleep(700);
    await detail.getByRole("button", { name: "실행", exact: true }).click();
    await page.locator(".api-scn-result-badge.is-passed").waitFor();
    await sleep(400);
  });
  await page.context().close();
}

// 2. A failing run: the input dialogs, the failed step and the copy button.
{
  const page = await newPage();
  await page.goto(base);
  await page.getByRole("tab", { name: /시나리오/ }).click();
  await record(
    "scenario-failure",
    page,
    async () => {
      const detail = await pick(page, "아이디·비밀번호 입력해서 로그인");
      await sleep(600);
      await detail.getByRole("button", { name: "실행", exact: true }).click();
      for (const value of ["demo", "wrong-pw"]) {
        const input = page.getByRole("dialog").locator("input").first();
        await input.waitFor();
        await sleep(350);
        await input.pressSequentially(value, { delay: 110 });
        await sleep(250);
        await input.press("Enter");
      }
      await page.getByRole("button", { name: "실패 내용 복사" }).waitFor();
      await sleep(500);
    },
    2200,
  );
  await page.context().close();
}

// 3. API docs: the intro, then a search.
{
  const page = await newPage();
  await page.goto(base);
  await record(
    "api-docs",
    page,
    async () => {
      await sleep(500);
      await page.getByRole("button", { name: "API 소개" }).click();
      await sleep(1300);
      await page.getByRole("button", { name: "API 소개" }).click();
      await sleep(500);
      const search = page.getByRole("textbox", { name: "API 문서 검색" });
      await search.click();
      await search.pressSequentially("주문", { delay: 180 });
      await sleep(900);
    },
    2000,
  );
  await page.context().close();
}

// 4. The `run` command, revealed like a terminal from its real output.
{
  let output;
  try {
    execFileSync(
      "node",
      [
        "dist/openapi-studio-cli.mjs",
        "run",
        "examples/spring-demo/src/main/resources/static/api-scenarios/input/login-with-credentials.yaml",
        "--base-url",
        "http://localhost:8080",
      ],
      {
        env: { ...process.env, OPENAPI_STUDIO_INPUT_username: "demo", OPENAPI_STUDIO_INPUT_password: "wrong-password" },
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
  } catch (error) {
    output = error.stderr || error.stdout;
  }
  const command = "npx openapi-studio run login-with-credentials.yaml --base-url http://localhost:8080";
  const lines = output.trim().split("\n");
  const esc = text => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const color = line =>
    line.startsWith("✗")
      ? `<span style="color:#fca5a5">${esc(line)}</span>`
      : line.startsWith("✓")
        ? `<span style="color:#86efac">${esc(line)}</span>`
        : esc(line);
  const page = await newPage();
  const draw = (typed, shown) =>
    page.setContent(
      `<body style="margin:0;background:#0f172a"><pre style="margin:0;padding:28px 32px;height:584px;overflow:hidden;color:#e2e8f0;font:14px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap"><span style="color:#7dd3fc">$ ${esc(typed)}</span>${shown.length ? "\n" + shown.map(color).join("\n") : ""}</pre></body>`,
    );
  const frames = [];
  const grab = async ms => frames.push({ buffer: await page.screenshot(), ms });
  for (let i = 0; i <= command.length; i += 5) {
    await draw(command.slice(0, i), []);
    await grab(70);
  }
  await draw(command, []);
  await grab(500);
  for (let n = 1; n <= lines.length; n++) {
    await draw(command, lines.slice(0, n));
    await grab(lines[n - 1] === "" ? 60 : 160);
  }
  frames[frames.length - 1].ms = 2600;
  assemble("cli-run", frames);
  await page.context().close();
}
await browser.close();
