import { test } from "node:test";
import assert from "node:assert/strict";
import { parseScenario } from "../src/core/shared/scenario";
import { failureReport } from "../src/ui/entities/api-testing/lib/failure-report";
import type { ApiScenarioResult } from "../src/core/shared/workspace";

const scenario = parseScenario(`name: 주문
server: api
steps:
  - name: 로그인
    api: POST /login
  - name: 상품 조회
    api: GET /items/1
    expect:
      - { source: body, pointer: /name, operator: equals, value: 사과 }
`);
const result: ApiScenarioResult = {
  status: "failed",
  variables: {},
  steps: [
    {
      id: scenario.steps[0].id,
      name: "로그인",
      status: "passed",
      httpStatus: 200,
      durationMs: 5,
      request: {
        method: "POST",
        url: "http://x/login",
        headers: { Authorization: "Bearer abc", "Content-Type": "application/json" },
        body: { username: "demo", password: "demo1234" },
      },
      body: { accessToken: "SECRET-TOKEN", id: 1 },
      headers: { "set-cookie": "sid=1" },
    },
    {
      id: scenario.steps[1].id,
      name: "상품 조회",
      status: "failed",
      httpStatus: 200,
      durationMs: 7,
      checks: [{ expect: 0, passed: false, actual: "배" }],
      request: { method: "GET", url: "http://x/items/1", headers: {} },
      body: { name: "배" },
    },
  ],
};

test("the report names the failing step, the failed check with its actual value, and the request and response", () => {
  const text = failureReport(scenario, result);
  assert.match(text, /주문/);
  assert.match(text, /2단계 · 상품 조회/);
  assert.match(text, /GET http:\/\/x\/items\/1/);
  assert.match(text, /실제 배/);
  assert.match(text, /"name": "배"/);
});

test("steps before the failure are summarised and secrets are masked everywhere", () => {
  const text = failureReport(scenario, {
    ...result,
    steps: [
      result.steps[0],
      {
        ...result.steps[1],
        status: "failed",
        error: "서버 오류",
        request: {
          method: "POST",
          url: "http://x/login",
          headers: { Authorization: "Bearer abc" },
          body: { password: "demo1234", note: "ok" },
        },
      },
    ],
  });
  assert.match(text, /1단계 · 로그인.*200/);
  for (const secret of ["Bearer abc", "demo1234", "SECRET-TOKEN", "sid=1"]) assert.ok(!text.includes(secret), secret);
  assert.match(text, /"note": "ok"/);
  assert.match(text, /서버 오류/);
});

test("a long response is cut and a passing run has nothing to report", () => {
  const long = { ...result.steps[1], body: { data: "x".repeat(10_000) } };
  assert.ok(failureReport(scenario, { ...result, steps: [result.steps[0], long] }).length < 6_000);
  assert.equal(
    failureReport(scenario, { ...result, status: "passed", steps: result.steps.map(step => ({ ...step, status: "passed", checks: [] })) }),
    "",
  );
});
