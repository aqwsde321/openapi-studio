import { test } from "node:test";
import assert from "node:assert/strict";
import { runScenarioSource } from "../src/cli/run";

const spec = JSON.stringify({
  openapi: "3.0.3",
  info: { title: "t", version: "1" },
  paths: {
    "/login": {
      post: {
        requestBody: { content: { "application/json": { schema: { type: "object", properties: { id: { type: "string" } } } } } },
        responses: { "200": { description: "OK" } },
      },
    },
    "/items/{n}": {
      get: {
        parameters: [{ name: "n", in: "path", required: true, schema: { type: "integer" } }],
        responses: { "200": { description: "OK" } },
      },
    },
    "/me": { get: { responses: { "200": { description: "OK" } } } },
  },
});
const yaml = `name: 흐름
server: api
auth: globals.token
steps:
  - name: 로그인
    api: POST /login
    auth: none
    body: { id: demo }
    extract: [{ pointer: /token, target: globals.token }]
  - name: 상품
    api: GET /items/{n}
    pathParams: { n: 1 }
    expect: [{ source: body, pointer: /name, operator: equals, value: 사과 }]
`;
type Call = { url: string; headers: Headers };
function server(responses: Array<() => Response>, calls: Call[] = []) {
  let index = 0;
  const impl = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), headers: new Headers(init?.headers) });
    return responses[index++]!();
  }) as typeof fetch;
  return { impl, calls };
}
const json =
  (body: unknown, init: ResponseInit = {}) =>
  () =>
    Response.json(body, init);
const base = { spec, baseUrl: "http://localhost:8080" };

test("a passing run calls the API in order, carries extracted globals and reports success", async () => {
  const { impl, calls } = server([json({ token: "abc" }), json({ name: "사과" })]);
  const result = await runScenarioSource({ ...base, source: yaml, fetch: impl });
  assert.equal(result.ok, true);
  assert.match(result.report, /통과/);
  assert.match(result.report, /2단계 · 상품/);
  assert.deepEqual(
    calls.map(call => call.url),
    ["http://localhost:8080/login", "http://localhost:8080/items/1"],
  );
  assert.equal(calls[1].headers.get("authorization"), "Bearer abc");
});

test("a failed check returns the failure report with the actual value and no secrets", async () => {
  const { impl } = server([json({ token: "abc" }), json({ name: "배" })]);
  const result = await runScenarioSource({ ...base, source: yaml, fetch: impl });
  assert.equal(result.ok, false);
  assert.match(result.report, /2단계에서 실패/);
  assert.match(result.report, /실제 "배"/);
  assert.ok(!result.report.includes("Bearer abc"));
});

test("only local hosts are called unless the host is allowed, including after redirects", async () => {
  const none = server([]);
  await assert.rejects(runScenarioSource({ ...base, baseUrl: "https://api.example.com", source: yaml, fetch: none.impl }), /허용/);
  assert.equal(none.calls.length, 0);
  const allowed = server([json({ token: "t" }), json({ name: "사과" })]);
  assert.equal(
    (
      await runScenarioSource({
        ...base,
        baseUrl: "https://api.example.com",
        allowHosts: ["api.example.com"],
        source: yaml,
        fetch: allowed.impl,
      })
    ).ok,
    true,
  );
  const redirect = server([() => new Response(null, { status: 302, headers: { location: "https://evil.test/x" } })]);
  const result = await runScenarioSource({ ...base, source: yaml, fetch: redirect.impl });
  assert.equal(result.ok, false);
  assert.equal(redirect.calls.length, 1);
  assert.match(result.report, /허용되지 않은 호스트입니다: evil\.test.*--allow-host evil\.test/);
});

test("a redirect loop is reported as such", async () => {
  const loop = (async () => new Response(null, { status: 302, headers: { location: "/me" } })) as typeof fetch;
  const result = await runScenarioSource({ ...base, source: `name: 반복\nserver: api\nsteps:\n  - api: GET /me\n`, fetch: loop });
  assert.equal(result.ok, false);
  assert.match(result.report, /리다이렉트가 너무 많습니다/);
});

test("the token follows redirects within an origin but is dropped once the origin changes", async () => {
  const to = (location: string) => () => new Response(null, { status: 307, headers: { location } });
  const { impl, calls } = server([to("/moved"), to("http://other.test/x"), to("http://localhost:8080/back"), json({})]);
  const result = await runScenarioSource({
    ...base,
    source: `name: 이동\nserver: api\nauth: globals.token\nsteps:\n  - api: GET /me\n    headers: { X-Trace: a }\n`,
    allowHosts: ["other.test"],
    globals: { token: "g" },
    fetch: impl,
  });
  assert.equal(result.ok, true, result.report);
  assert.deepEqual(
    calls.map(call => call.headers.get("authorization")),
    ["Bearer g", "Bearer g", null, null],
  );
  assert.ok(calls.every(call => call.headers.get("x-trace") === "a"));
});

test("missing globals and unknown APIs are reported before any request is sent", async () => {
  const none = server([]);
  const noLogin = yaml.replace(/  - name: 로그인[\s\S]*?(?=  - name: 상품)/, "");
  const result = await runScenarioSource({ ...base, source: noLogin, fetch: none.impl });
  assert.equal(result.ok, false);
  assert.match(result.report, /token/);
  assert.equal(none.calls.length, 0);
  const unknown = await runScenarioSource({ ...base, source: yaml.replace("GET /items/{n}", "GET /nope"), fetch: none.impl });
  assert.match(unknown.report, /GET \/nope/);
  assert.equal(none.calls.length, 0);
});

test("globals and inputs from the command line are typed by their declaration", async () => {
  const { impl, calls } = server([json({ name: "사과" })]);
  const source = `name: 입력
server: api
auth: globals.token
steps:
  - api: GET /items/{n}
    inputs: [{ name: n, type: number }]
    pathParams: { n: "{{inputs.n}}" }
`;
  const result = await runScenarioSource({ ...base, source, fetch: impl, globals: { token: "g" }, inputs: { n: "7" } });
  assert.equal(result.ok, true, result.report);
  assert.equal(calls[0].url, "http://localhost:8080/items/7");
  assert.equal(calls[0].headers.get("authorization"), "Bearer g");
  const big = server([json({})]);
  await runScenarioSource({ ...base, source, fetch: big.impl, globals: { token: "g" }, inputs: { n: "1234567890123456789" } });
  assert.equal(big.calls[0].url, "http://localhost:8080/items/1234567890123456789");
  const missing = await runScenarioSource({ ...base, source, fetch: server([]).impl, globals: { token: "g" } });
  assert.equal(missing.ok, false);
  assert.match(missing.report, /n/);
});

test("an undeclared --input name is reported before any request; unrelated environment inputs are ignored", async () => {
  const source = `name: 입력
server: api
steps:
  - api: GET /items/{n}
    inputs: [{ name: n, type: number }]
    pathParams: { n: "{{inputs.n}}" }
`;
  const none = server([]);
  const typo = await runScenarioSource({ ...base, source, fetch: none.impl, inputs: { n: "7", nn: "8" } });
  assert.equal(typo.ok, false);
  assert.match(typo.report, /'nn'.*선언되지 않은.*사용할 수 있는 이름: n/);
  assert.equal(none.calls.length, 0);
  const { impl, calls } = server([json({}), json({})]);
  assert.equal((await runScenarioSource({ ...base, source, fetch: impl, envInputs: { n: "7", other: "x" } })).ok, true);
  assert.equal((await runScenarioSource({ ...base, source, fetch: impl, envInputs: { n: "7" }, inputs: { n: "9" } })).ok, true);
  assert.deepEqual(
    calls.map(call => call.url),
    ["http://localhost:8080/items/7", "http://localhost:8080/items/9"],
  );
});

test("cookies from one response are sent on the next request to the same host", async () => {
  const { impl, calls } = server([() => new Response("{}", { headers: { "set-cookie": "sid=xyz; Path=/; HttpOnly" } }), json({})]);
  const source = `name: 쿠키\nserver: api\nsteps:\n  - api: POST /login\n    body: { id: a }\n  - api: GET /me\n`;
  assert.equal((await runScenarioSource({ ...base, source, fetch: impl })).ok, true);
  assert.equal(calls[1].headers.get("cookie"), "sid=xyz");
});

test("a run never replaces the global fetch, so concurrent runs and other code are unaffected", async () => {
  const original = globalThis.fetch;
  const seen: Array<typeof fetch> = [];
  const impl = (async () => {
    seen.push(globalThis.fetch);
    return Response.json({ token: "t", name: "사과" });
  }) as typeof fetch;
  const report = await runScenarioSource({ source: yaml, spec, baseUrl: "http://localhost:8080", fetch: impl });
  assert.equal(report.ok, true);
  assert.equal(seen.length, 2);
  assert.ok(seen.every(current => current === original));
  assert.equal(globalThis.fetch, original);
});

test("a malformed auth global is reported before any request, like on the screen", async () => {
  const none = server([]);
  const source = `name: 토큰
server: api
auth: globals.token
steps:
  - api: GET /me
`;
  const result = await runScenarioSource({ ...base, source, fetch: none.impl, globals: { token: "Bearer abc" } });
  assert.equal(result.ok, false);
  assert.match(result.report, /실행 전에 보완이 필요합니다/);
  assert.match(result.report, /인증 전역변수 'token'는 Bearer 접두사 없는 토큰 문자열이어야 합니다/);
  assert.equal(none.calls.length, 0);
});
