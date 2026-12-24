import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { ApiRunner, type RunOptions } from "../src/core/execution";
import { parseScenario, scenarioSchema } from "../src/core/shared/scenario";
import { atPointer, resolve } from "../src/core/variables";

test("body checks retain default success status unless status is explicitly checked", async () => {
  const server = createServer((_req, res) => {
    res.statusCode = 400;
    res.setHeader("content-type", "application/json");
    res.end('{"message":"error"}');
  });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  try {
    const scenario = scenarioSchema.parse({
      version: 1,
      id: "status-default",
      name: "기본 검증",
      steps: [
        {
          id: "first",
          name: "조회",
          server: "api",
          api: { method: "GET", path: "/" },
          expect: [{ source: "body", pointer: "/message", operator: "exists" }],
        },
      ],
    });
    const options = {
      projectId: "test",
      environment: "dev",
      servers: { api: { baseUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}` } },
    };
    const failed = await new ApiRunner().run(scenario, options);
    assert.equal(failed.status, "failed");
    // Every check is reported, not just the first failure: automatic 2xx failed, /message passed.
    assert.deepEqual(failed.steps[0].checks, [
      { passed: false, actual: "400" },
      { expect: 0, passed: true },
    ]);
    scenario.steps[0].expect!.push({ source: "status", operator: "equals", value: 400 });
    scenario.steps[0].expect!.push({ source: "body", pointer: "/message", operator: "equals", value: "ok" });
    const mixed = await new ApiRunner().run(scenario, options);
    assert.equal(mixed.status, "failed");
    assert.deepEqual(mixed.steps[0].checks, [
      { expect: 0, passed: true },
      { expect: 1, passed: true },
      { expect: 2, passed: false, actual: '"error"' },
    ]);
    scenario.steps[0].expect!.pop();
    assert.equal((await new ApiRunner().run(scenario, options)).status, "passed");
  } finally {
    await new Promise<void>(r => server.close(() => r()));
  }
});

test("YAML validation and typed references", () => {
  assert.throws(() => parseScenario("version: 1\nversion: 2"));
  assert.throws(() => parseScenario("version: 9"));
  const ctx = { inputs: {}, vars: { id: 42, nested: [1, true] }, globals: {} };
  assert.equal(resolve("{{vars.id}}", ctx), 42);
  assert.deepEqual(resolve("{{vars.nested}}", ctx), [1, true]);
  assert.throws(() => resolve("{{vars.missing}}", ctx));
  assert.throws(() => resolve("prefix {{vars.nested}}", ctx));
  assert.equal(atPointer({ "a/b": { "~": null } }, "/a~1b/~0"), null);
  assert.equal(atPointer({}, "/missing"), undefined);
});

test("scenario bearer default, step override and no-auth use current globals", async () => {
  const observed: Array<string | undefined> = [];
  const server = createServer((req, res) => {
    observed.push(req.headers.authorization);
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ token: "fresh-token" }));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const scenario = parseScenario(
      `name: 인증 혼합\nserver: api\nauth: globals.memberToken\nsteps:\n  - api: GET /member\n  - api: GET /admin\n    auth: globals.adminToken\n  - api: GET /public\n    auth: none\n  - api: GET /refresh\n    auth: none\n    extract:\n      - { source: body, pointer: /token, target: globals.memberToken }\n  - api: GET /member-again\n`,
    );
    const runner = new ApiRunner();
    runner.globals.commit("auth-test", { memberToken: "old-token", adminToken: "admin-token" });
    const options = {
      projectId: "auth-test",
      environment: "dev",
      servers: { api: { baseUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}` } },
    };
    assert.equal((await runner.run(scenario, options)).status, "passed");
    assert.deepEqual(observed, ["Bearer old-token", "Bearer admin-token", undefined, undefined, "Bearer fresh-token"]);
    scenario.steps[0].request.headers = { Authorization: "manual" };
    assert.equal((await runner.run(scenario, options)).steps[0].status, "failed");
    scenario.steps[0].request.headers = undefined;
    runner.globals.delete("auth-test", "memberToken");
    assert.equal((await runner.run(scenario, options)).steps[0].status, "blocked");
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

test("two servers, step 2 to step 6, global reuse and project isolation", async () => {
  const seen: string[] = [];
  const server = (role: string) =>
    createServer(async (req, res) => {
      seen.push(`${role} ${req.method} ${req.url}`);
      res.setHeader("content-type", "application/json");
      if (req.url === "/auth/login") {
        res.end(JSON.stringify({ accessToken: `${role}-secret` }));
        return;
      }
      assert.equal(req.headers.authorization, `Bearer ${role}-secret`);
      if (req.method === "POST") {
        res.statusCode = 201;
        res.end(JSON.stringify({ id: 42 }));
      } else res.end(JSON.stringify({ answer: { content: "테스트 답변입니다" } }));
    });
  const member = server("member"),
    admin = server("admin");
  await Promise.all([member, admin].map(s => new Promise<void>(r => s.listen(0, "127.0.0.1", r))));
  const address = (s: typeof member) => `http://127.0.0.1:${(s.address() as { port: number }).port}`;
  try {
    const scenario = parseScenario(readFileSync(new URL("./fixtures/two-server.yaml", import.meta.url), "utf8"));
    const runner = new ApiRunner();
    const options = {
      projectId: "shop",
      environment: "dev",
      servers: { member: { baseUrl: address(member) }, admin: { baseUrl: address(admin) } },
      inputs: { memberLoginId: "a", memberPassword: "secret", adminLoginId: "b", adminPassword: "secret" },
    };
    const result = await runner.run(scenario, options);
    assert.equal(result.status, "passed");
    assert.equal(result.steps.length, 6);
    assert.ok(seen.includes("admin POST /inquiries/42/answers"));
    assert.ok(seen.includes("member GET /inquiries/42"));
    assert.equal(JSON.stringify(result).includes("secret"), false);
    const single = scenarioSchema.parse({
      version: 1,
      id: "reuse",
      name: "재사용",
      steps: [
        {
          id: "read",
          name: "조회",
          server: "member",
          api: { method: "GET", path: "/inquiries" },
          request: { headers: { Authorization: "Bearer {{globals.memberAccessToken}}" } },
        },
      ],
    });
    assert.equal((await runner.run(single, options)).status, "passed");
    assert.equal((await runner.run(single, { ...options, projectId: "other" })).status, "blocked");
    assert.equal((await runner.run(single, { ...options, environment: "stg" })).status, "passed");
    single.steps[0].request.pathParams = { id: "{{vars.inquiryId}}" };
    assert.equal((await runner.run(single, options)).status, "blocked");
    const bad = scenarioSchema.parse({
      ...single,
      steps: [
        {
          id: "login",
          name: "로그인",
          server: "member",
          api: { method: "POST", path: "/auth/login" },
          extract: [
            { source: "body", pointer: "/accessToken", target: "globals.partial" },
            { source: "body", pointer: "/absent", target: "vars.absent" },
          ],
        },
      ],
    });
    assert.equal((await runner.run(bad, options)).status, "failed");
    assert.equal(runner.globals.snapshot("shop").partial, undefined);
  } finally {
    await Promise.all(
      [member, admin].map(
        s =>
          new Promise<void>((resolve, reject) => {
            s.closeAllConnections();
            s.close(e => (e ? reject(e) : resolve()));
          }),
      ),
    );
  }
});

test("step input waits for a value and exposes it only through vars", async t => {
  const seen: string[] = [];
  let now = Date.now();
  const server = createServer(async (req, res) => {
    seen.push(`${req.method} ${req.url}`);
    res.setHeader("content-type", "application/json");
    if (req.url === "/send") {
      now += 25;
      res.end(JSON.stringify({ sent: true }));
      return;
    }
    let body = "";
    for await (const chunk of req) body += chunk;
    assert.deepEqual(JSON.parse(body), { code: "123456" });
    now += 40;
    res.end(JSON.stringify({ verified: true }));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const clock = t.mock.method(Date, "now", () => now);
  try {
    const scenario = scenarioSchema.parse({
      version: 1,
      id: "otp",
      name: "SMS 인증",
      steps: [
        { id: "send", name: "인증번호 발송", server: "api", api: { method: "POST", path: "/send" } },
        {
          id: "verify",
          name: "인증번호 확인",
          server: "api",
          api: { method: "POST", path: "/verify" },
          input: { name: "phoneCode", label: "SMS 인증번호" },
          request: { body: { code: "{{vars.phoneCode}}" } },
        },
      ],
    });
    const prompts: string[] = [];
    const result = await new ApiRunner().run(scenario, {
      projectId: "otp-project",
      environment: "local",
      runId: "otp-run",
      servers: { api: { baseUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}` } },
      // Advance only the measured clock; real HTTP timers and machine load do not affect this assertion.
      requestInput: async request => {
        prompts.push(`${request.stepId}:${request.name}`);
        now += 30_000;
        return "123456";
      },
    });
    assert.equal(result.status, "passed");
    assert.deepEqual(
      result.steps.map(step => step.durationMs),
      [25, 40],
    );
    assert.deepEqual(prompts, ["verify:phoneCode"]);
    assert.deepEqual(seen, ["POST /send", "POST /verify"]);
    assert.deepEqual(result.steps[1].input, { name: "phoneCode", provided: true });
  } finally {
    clock.mock.restore();
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

test("a step can wait for multiple runtime inputs", async () => {
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    assert.deepEqual(JSON.parse(body), { loginId: "user@example.com", password: "one-time" });
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ verified: true }));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const scenario = scenarioSchema.parse({
      version: 1,
      id: "multiple-inputs",
      name: "여러 입력",
      steps: [
        {
          id: "login",
          name: "로그인",
          server: "api",
          api: { method: "POST", path: "/login" },
          inputs: [
            { name: "loginId", label: "로그인 ID" },
            { name: "password", label: "비밀번호" },
          ],
          request: { body: { loginId: "{{vars.loginId}}", password: "{{vars.password}}" } },
        },
      ],
    });
    const prompts: string[] = [];
    const result = await new ApiRunner().run(scenario, {
      projectId: "multiple-inputs",
      environment: "local",
      runId: "multiple-inputs-run",
      servers: { api: { baseUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}` } },
      requestInput: async request => {
        prompts.push(request.name);
        return request.name === "loginId" ? "user@example.com" : "one-time";
      },
    });
    assert.equal(result.status, "passed");
    assert.deepEqual(prompts, ["loginId", "password"]);
    assert.deepEqual(result.steps[0].inputs, [
      { name: "loginId", provided: true },
      { name: "password", provided: true },
    ]);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

test("scenario bindings can reuse request and response values from any earlier step", async () => {
  const server = createServer(async (req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url?.startsWith("/seed")) {
      res.setHeader("x-trace", "trace-value");
      res.end(JSON.stringify({ token: "response-value" }));
      return;
    }
    assert.equal(req.url, "/consume?seed=request-value");
    assert.equal(req.headers["x-token"], "response-value");
    assert.equal(req.headers["x-trace"], "trace-value");
    res.end(JSON.stringify({ ok: true }));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const scenario = scenarioSchema.parse({
      version: 1,
      id: "all-sources",
      name: "요청·응답 재사용",
      valueBindings: [
        { name: "seed", step: "seed", source: "request", area: "query", pointer: "/seed" },
        { name: "token", step: "seed", source: "response", area: "body", pointer: "/token" },
        { name: "trace", step: "seed", source: "response", area: "header", header: "X-Trace" },
      ],
      steps: [
        {
          id: "seed",
          name: "값 준비",
          server: "api",
          api: { method: "GET", path: "/seed" },
          request: { query: { seed: "request-value" } },
        },
        {
          id: "consume",
          name: "값 사용",
          server: "api",
          api: { method: "GET", path: "/consume" },
          request: { query: { seed: "{{vars.seed}}" }, headers: { "X-Token": "{{vars.token}}", "X-Trace": "{{vars.trace}}" } },
        },
      ],
    });
    const result = await new ApiRunner().run(scenario, {
      projectId: "all-sources",
      environment: "local",
      servers: { api: { baseUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}` } },
    });
    assert.equal(result.status, "passed");
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

test("resolved requests are reported and body binding type errors explain the selected path", async () => {
  let verifyCalls = 0;
  const server = createServer(async (req, res) => {
    if (req.url === "/login") {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ data: { challengeToken: "challenge-value" } }));
      return;
    }
    verifyCalls++;
    res.end(JSON.stringify({ ok: true }));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const scenario = scenarioSchema.parse({
      version: 1,
      id: "request-trace",
      name: "요청 추적",
      valueBindings: [{ name: "challengeToken", step: "login", source: "response", area: "body", pointer: "/data" }],
      steps: [
        { id: "login", name: "로그인", server: "api", api: { method: "GET", path: "/login" } },
        {
          id: "verify",
          name: "확인",
          server: "api",
          api: { operationId: "verify" },
          request: { body: { challengeToken: "{{vars.challengeToken}}" } },
        },
      ],
    });
    const traces: Array<{ method: string; url: string; body?: unknown }> = [];
    const result = await new ApiRunner().run(scenario, {
      projectId: "request-trace",
      environment: "local",
      servers: { api: { baseUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}` } },
      resolveOperation: (_server, api) =>
        "operationId" in api
          ? {
              method: "POST",
              path: "/verify",
              bodySchema: { type: "object", properties: { challengeToken: { type: "string" } }, required: ["challengeToken"] },
            }
          : api,
      onRequest: request => traces.push({ method: request.method, url: request.url, body: request.body }),
    });
    assert.equal(result.status, "failed");
    assert.equal(verifyCalls, 0);
    assert.equal(traces.length, 2);
    assert.equal(traces[1].method, "POST");
    assert.deepEqual(traces[1].body, { challengeToken: { challengeToken: "challenge-value" } });
    assert.match(result.steps[1].error!, /body\.challengeToken는 string이어야 하지만 현재 object/);
    assert.match(result.steps[1].error!, /\/data\/challengeToken/);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

test("cancellation, timeout and stop/continue do not dispatch dependent requests", async () => {
  let calls = 0;
  const server = createServer((_req, res) => {
    calls++;
    res.writeHead(200);
    res.flushHeaders();
  });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  const options = {
    projectId: "p",
    environment: "dev",
    timeoutMs: 30,
    servers: { api: { baseUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}` } },
  };
  const scenario = scenarioSchema.parse({
    version: 1,
    id: "slow",
    name: "시간 초과",
    steps: [1, 2].map(i => ({ id: String(i), name: "단계", server: "api", api: { method: "GET", path: "/" } })),
  });
  try {
    const runner = new ApiRunner();
    const result = await runner.run(scenario, options);
    assert.deepEqual(
      result.steps.map(s => s.status),
      ["failed", "skipped"],
    );
    assert.equal(calls, 1);
    assert.equal((await runner.run(scenario, { ...options, signal: AbortSignal.abort() })).status, "cancelled");
    assert.equal(calls, 1);
    const release = runner.globals.acquire("p");
    await assert.rejects(runner.run(scenario, options), /이미 실행/);
    // Globals are project-wide, so another environment of the same project is blocked too.
    await assert.rejects(runner.run(scenario, { ...options, environment: "stg" }), /이미 실행/);
    release();
    scenario.onFailure = "continue";
    scenario.steps[1].request.query = { id: "{{vars.absent}}" };
    assert.deepEqual(
      (await runner.run(scenario, options)).steps.map(s => s.status),
      ["failed", "blocked"],
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>(r => server.close(() => r()));
  }
});

test("a body left on a GET step fails with a clear message before any request", async () => {
  let hits = 0;
  const server = createServer((_req, res) => {
    hits++;
    res.end("{}");
  });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  try {
    const scenario = scenarioSchema.parse({
      version: 1,
      id: "get-body",
      name: "본문 남음",
      steps: [{ id: "first", name: "조회", server: "api", api: { method: "GET", path: "/" }, request: { body: { loginId: "a" } } }],
    });
    const result = await new ApiRunner().run(scenario, {
      projectId: "test",
      environment: "dev",
      servers: { api: { baseUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}` } },
    });
    assert.equal(result.steps[0].status, "failed");
    assert.match(result.steps[0].error ?? "", /GET 요청에는 본문을 보낼 수 없습니다/);
    assert.equal(hits, 0);
  } finally {
    await new Promise<void>(r => server.close(() => r()));
  }
});

test("a value missing for a response save says where it was looked for", async () => {
  const server = createServer((_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end('{"data":{}}');
  });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  try {
    const scenario = scenarioSchema.parse({
      version: 1,
      id: "extract-missing",
      name: "저장 실패",
      steps: [
        {
          id: "first",
          name: "조회",
          server: "api",
          api: { method: "GET", path: "/" },
          extract: [{ source: "body", pointer: "/data/token", target: "globals.token" }],
        },
      ],
    });
    const result = await new ApiRunner().run(scenario, {
      projectId: "test",
      environment: "dev",
      servers: { api: { baseUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}` } },
    });
    assert.equal(result.steps[0].status, "failed");
    assert.equal(result.steps[0].error, "응답 저장 실패: 응답 본문 /data/token에 값이 없어 전역변수 token에 저장하지 못했습니다.");
  } finally {
    await new Promise<void>(r => server.close(() => r()));
  }
});

test("a 401 or 403 says what the step's authentication setting likely means", async () => {
  const server = createServer((req, res) => {
    res.statusCode = req.url === "/forbidden" ? 403 : 401;
    res.setHeader("content-type", "application/json");
    res.end("{}");
  });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  try {
    const options = {
      projectId: "auth-hint",
      environment: "dev",
      servers: { api: { baseUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}` } },
    };
    const run = async (auth: string | undefined, path = "/") => {
      const runner = new ApiRunner();
      runner.globals.commit("auth-hint", { token: "abc" });
      const scenario = scenarioSchema.parse({
        version: 1,
        id: "auth-hint",
        name: "인증",
        ...(auth ? { auth } : {}),
        steps: [{ id: "only", server: "api", api: { method: "GET", path } }],
      });
      return (await runner.run(scenario, options)).steps[0].error;
    };
    assert.equal(
      await run(undefined),
      "HTTP 401 응답 (2xx 아님) · 이 단계에 인증이 없습니다. 시나리오 기본 인증이나 단계 인증을 설정하세요",
    );
    assert.equal(await run("globals.token"), "HTTP 401 응답 (2xx 아님) · 인증 토큰(token)이 만료됐거나 맞지 않을 수 있습니다");
    assert.equal(await run("globals.token", "/forbidden"), "HTTP 403 응답 (2xx 아님) · 이 계정에 권한이 없을 수 있습니다");
  } finally {
    await new Promise<void>(r => server.close(() => r()));
  }
});

test("progress reports sequential starts and final failed, skipped and cancelled states", async () => {
  const scenario = scenarioSchema.parse({
    version: 1,
    id: "progress",
    name: "진행",
    steps: [1, 2].map(i => ({ id: `step${i}`, server: "api", api: { method: "GET", path: "/" } })),
  });
  const events: Array<{ completed: number; total: number; currentId: string | null; statuses: string[] }> = [];
  const options = {
    projectId: "progress",
    environment: "dev",
    servers: {},
    onProgress: (event: { completed: number; total: number; currentId: string | null; steps: Array<{ status: string }> }) => {
      events.push({
        completed: event.completed,
        total: event.total,
        currentId: event.currentId,
        statuses: event.steps.map(step => step.status),
      });
    },
  };
  await new ApiRunner().run(scenario, options);
  assert.deepEqual(events, [
    { completed: 0, total: 2, currentId: "step1", statuses: [] },
    { completed: 2, total: 2, currentId: null, statuses: ["blocked", "skipped"] },
  ]);
  events.length = 0;
  await new ApiRunner().run(scenario, { ...options, signal: AbortSignal.abort() });
  assert.deepEqual(events, [{ completed: 2, total: 2, currentId: null, statuses: ["cancelled", "cancelled"] }]);
});

test("a timeout says the server did not answer in time, not that the request could not be sent", async () => {
  const server = createServer((_req, res) => {
    res.writeHead(200);
    res.flushHeaders();
  });
  const silent = createServer(() => {
    /* never answers */
  });
  await Promise.all([server, silent].map(s => new Promise<void>(r => s.listen(0, "127.0.0.1", r))));
  const port = (s: typeof server) => (s.address() as { port: number }).port;
  const scenario = scenarioSchema.parse({
    version: 1,
    id: "slow",
    name: "시간 초과",
    steps: [{ id: "1", server: "api", api: { method: "GET", path: "/" } }],
  });
  try {
    for (const target of [server, silent]) {
      const result = await new ApiRunner().run(scenario, {
        projectId: "p",
        environment: "dev",
        timeoutMs: 30,
        servers: { api: { baseUrl: `http://127.0.0.1:${port(target)}` } },
      });
      assert.equal(result.steps[0].status, "failed");
      assert.match(result.steps[0].error ?? "", /30ms 안에 응답이 끝나지 않았습니다/);
    }
  } finally {
    for (const s of [server, silent]) {
      s.closeAllConnections();
      await new Promise<void>(r => s.close(() => r()));
    }
  }
});

test("missing or mistyped scenario inputs block the run instead of throwing", async () => {
  let hits = 0;
  const server = createServer((_req, res) => {
    hits++;
    res.end("{}");
  });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  try {
    const scenario = scenarioSchema.parse({
      version: 1,
      id: "inputs",
      name: "입력",
      inputs: { amount: { type: "number", required: true } },
      steps: [1, 2].map(i => ({ id: String(i), server: "api", api: { method: "GET", path: "/" } })),
    });
    const options = {
      projectId: "p",
      environment: "dev",
      servers: { api: { baseUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}` } },
    };
    for (const inputs of [{}, { amount: "1" }] as Array<Record<string, string>>) {
      const result = await new ApiRunner().run(scenario, { ...options, inputs });
      assert.equal(result.status, "blocked");
      assert.deepEqual(
        result.steps.map(s => s.status),
        ["blocked", "skipped"],
      );
      assert.equal(result.steps[0].failure?.kind, "input");
      assert.match(result.steps[0].error ?? "", /amount/);
    }
    assert.equal(hits, 0);
  } finally {
    await new Promise<void>(r => server.close(() => r()));
  }
});

/** Runs YAML against canned responses and keeps the requests exactly as they were sent. */
async function runAgainst(source: string, responses: string[], options: Partial<RunOptions> = {}) {
  const sent: Array<{ url: string; headers: Headers; body: unknown }> = [];
  const result = await new ApiRunner().run(parseScenario(source), {
    projectId: "sent",
    environment: "dev",
    servers: { api: { baseUrl: "http://api.test" } },
    fetch: (async (url: URL, init: RequestInit) => {
      sent.push({ url: String(url), headers: new Headers(init.headers), body: init.body });
      return new Response(responses.shift() ?? "{}");
    }) as typeof fetch,
    ...options,
  });
  return { result, sent };
}

test("an id too big for a JavaScript number reaches the next request and check with every digit", async () => {
  const id = "1234567890123456789";
  const { result, sent } = await runAgainst(
    `name: 큰 번호
server: api
steps:
  - api: POST /items
  - api: PUT /items/{id}
    pathParams: { id: "{{steps.1.response.body./id}}" }
    query: { ref: "{{steps.1.response.body./id}}", typed: ${id} }
    body:
      id: "{{steps.1.response.body./id}}"
      ids: ["{{steps.1.response.body./id}}", 7]
      byName: { a: ${id} }
      code: "{{steps.1.response.body./id}}"
      note: "번호 {{steps.1.response.body./id}}"
    expect:
      - { source: body, pointer: /id, operator: equals, value: ${id} }
      - { source: body, pointer: /id, operator: equals, value: 1234567890123456788 }
`,
    [`{"id":${id}}`, `{"id":${id}}`],
    {
      resolveRef: ref => (ref === "#/Id" ? { type: "integer", format: "int64" } : undefined),
      resolveOperation: (_server, api) => {
        assert.ok("method" in api);
        const properties = {
          id: { $ref: "#/Id" },
          ids: { type: "array", items: { $ref: "#/Id" } },
          byName: { type: "object", additionalProperties: { type: "integer" } },
          code: { type: "string" },
        };
        return { ...api, ...(api.method === "PUT" ? { bodySchema: { type: "object", properties } } : {}) };
      },
    },
  );
  assert.equal(sent[1].url, `http://api.test/items/${id}?ref=${id}&typed=${id}`);
  // A number where the spec asks for one, text where it asks for text.
  assert.equal(sent[1].body, `{"id":${id},"ids":[${id},7],"byName":{"a":${id}},"code":"${id}","note":"번호 ${id}"}`);
  // The neighbouring id used to pass: both were rounded to the same number.
  assert.deepEqual(result.steps[1].checks, [
    { passed: true },
    { expect: 0, passed: true },
    { expect: 1, passed: false, actual: `"${id}"` },
  ]);
});

test("an optional input left blank leaves its field out and the run goes on", async () => {
  const { result, sent } = await runAgainst(
    `name: 선택 입력
server: api
steps:
  - api: POST /items
    inputs:
      - { name: memo, required: false }
      - { name: count, type: number, required: false }
    query: { tag: "{{inputs.memo}}", page: 1 }
    headers: { X-Memo: "{{inputs.memo}}" }
    body: { name: 사과, memo: "{{inputs.memo}}", count: "{{inputs.count}}", note: "메모: {{inputs.memo}}", tags: [a, "{{inputs.memo}}"] }
    expect:
      - { source: body, pointer: /memo, operator: equals, value: "{{inputs.memo}}" }
      - { source: body, pointer: /name, operator: equals, value: 사과 }
  - api: GET /items/1
    expect:
      - { source: body, pointer: /memo, operator: equals, value: "{{steps.1.request.body./memo}}" }
  - api: POST /files
    multipart:
      - { kind: text, name: memo, value: "{{inputs.memo}}" }
      - { kind: text, name: title, value: "제목 {{inputs.memo}}" }
`,
    ['{"name":"사과","memo":null}', '{"memo":null}'],
    { requestInput: async request => (request.type === "number" ? null : "  ") },
  );
  assert.equal(result.status, "passed");
  assert.equal(sent[0].url, "http://api.test/items?page=1");
  assert.equal(sent[0].headers.has("x-memo"), false);
  assert.deepEqual(JSON.parse(String(sent[0].body)), { name: "사과", note: "메모: ", tags: ["a"] });
  // Comparing with a blank input checks nothing, so it is not reported as a passed check.
  assert.deepEqual(result.steps[0].checks, [{ passed: true }, { expect: 1, passed: true }]);
  assert.deepEqual(result.steps[1].checks, [{ passed: true }]);
  assert.deepEqual([...(sent[2].body as FormData).entries()], [["title", "제목 "]]);
});

test("numbers and booleans linked into multipart text parts are sent as text", async () => {
  const { result, sent } = await runAgainst(
    `name: 첨부 등록
server: api
steps:
  - api: POST /items
    inputs: [{ name: count, type: number }]
    body: { name: 사과 }
  - api: POST /files
    multipart:
      - { kind: text, name: itemId, value: "{{steps.1.response.body./id}}" }
      - { kind: text, name: bigId, value: "{{steps.1.response.body./bigId}}" }
      - { kind: text, name: hidden, value: "{{steps.1.response.body./hidden}}" }
      - { kind: text, name: count, value: "{{inputs.count}}" }
      - { kind: text, name: title, value: "상품 {{steps.1.response.body./id}}" }
`,
    ['{"id":42,"bigId":1234567890123456789,"hidden":false}'],
    { requestInput: async () => 0 },
  );
  assert.equal(result.status, "passed");
  assert.deepEqual(
    [...(sent[1].body as FormData).entries()],
    [
      ["itemId", "42"],
      ["bigId", "1234567890123456789"],
      ["hidden", "false"],
      ["count", "0"],
      ["title", "상품 42"],
    ],
  );
});

test("an object, list or null linked into a multipart text part is named before anything is uploaded", async () => {
  for (const value of ['{"a":1}', "[1]", "null"]) {
    const { result, sent } = await runAgainst(
      `name: 첨부 등록
server: api
steps:
  - api: GET /items/1
  - api: POST /files
    multipart:
      - { kind: text, name: owner, value: "{{steps.1.response.body./owner}}" }
`,
      [`{"owner":${value}}`],
    );
    assert.notEqual(result.status, "passed", value);
    assert.equal(sent.length, 1, value);
    assert.match(result.steps[1].error ?? "", /multipart 항목 'owner'에는 객체·배열·null을 넣을 수 없습니다/, value);
  }
});

test("a blank optional input still blocks a step that needs it in the address, and a given value is used", async () => {
  const source = `name: 경로 입력
server: api
steps:
  - api: GET /items/{id}
    inputs: [{ name: id, required: false }]
    pathParams: { id: "{{inputs.id}}" }
`;
  const blank = await runAgainst(source, []);
  assert.equal(blank.result.status, "blocked");
  assert.equal(blank.sent.length, 0);
  const given = await runAgainst(source, [], { requestInput: async () => "7" });
  assert.equal(given.result.status, "passed");
  assert.equal(given.sent[0].url, "http://api.test/items/7");
});

test("double braces that are not references are sent and compared as written", async () => {
  const template = "{{name}}님, {{#if vip}}감사합니다{{/if}}";
  const { result, sent } = await runAgainst(
    `name: 알림 문구
server: api
steps:
  - api: GET /templates/1
  - api: POST /templates
    body: { text: "${template}", copied: "{{steps.1.response.body./text}}", quoted: "앞 {{steps.1.response.body./text}} 뒤", raw: '{"a":{"b":1}}' }
    expect:
      - { source: body, pointer: /text, operator: equals, value: "${template}" }
`,
    [JSON.stringify({ text: "{{code}}" }), JSON.stringify({ text: template })],
  );
  assert.equal(result.status, "passed");
  assert.deepEqual(JSON.parse(String(sent[1].body)), {
    text: template,
    copied: "{{code}}",
    quoted: "앞 {{code}} 뒤",
    raw: '{"a":{"b":1}}',
  });
});
