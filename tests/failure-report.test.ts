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

test("a secret is hidden wherever it appears: address, headers, form fields, checks and tokens under other names", () => {
  const reset = parseScenario(`name: 재설정
server: api
steps:
  - api: POST /reset/{resetToken}/items/{id}
    expect:
      - { source: body, pointer: /data/accessToken, operator: equals, value: EXPECTED-1 }
      - { source: header, header: X-Auth-Token, operator: equals, value: EXPECTED-2 }
      - { source: body, pointer: /data, operator: equals, value: { password: EXPECTED-3, name: 사과 } }
      - { source: body, pointer: /data/name, operator: equals, value: 포도 }
      - { source: body, pointer: /secretKey, operator: exists }
`);
  const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl";
  const text = failureReport(reset, {
    status: "failed",
    variables: {},
    steps: [
      {
        id: reset.steps[0].id,
        name: "재설정",
        status: "failed",
        httpStatus: 200,
        durationMs: 1,
        checks: [
          { expect: 0, passed: false, actual: '"ACTUAL-1"' },
          { expect: 1, passed: false, actual: '"ACTUAL-2"' },
          { expect: 2, passed: false, actual: '{"accessToken":"ACTUAL-1","name":"배"}' },
          { expect: 3, passed: false, actual: '"배"' },
          { expect: 4, passed: false, actual: "없음" },
        ],
        request: {
          method: "POST",
          url: "http://x/base/reset/PATH-1/items/7?apiKey=QUERY-1&page=2&filter%5Btoken%5D=QUERY-2",
          headers: { "X-Auth-Token": "HEADER-1", "x-api-key": "HEADER-2", cookie: "sid=HEADER-3", accept: "text/plain" },
          body: [
            { name: "userPw", value: "FORM-1" },
            { name: "memo", value: "안녕" },
          ],
        },
        body: { data: { accessToken: "ACTUAL-1", name: "배" }, clientSecret: "BODY-1", session: jwt },
      },
    ],
  });
  for (const secret of ["EXPECTED", "ACTUAL", "PATH", "QUERY", "HEADER", "FORM", "BODY", jwt])
    assert.ok(!text.includes(secret), `${secret}\n${text}`);
  for (const shown of [
    "http://x/base/reset/●●●●/items/7?apiKey=●●●●&page=2&filter%5Btoken%5D=●●●●",
    '"accept":"text/plain"',
    "안녕",
    '{"password":"●●●●","name":"사과"} (실제 {"accessToken":"●●●●","name":"배"})',
    '포도 (실제 "배")',
    "/secretKey 존재하는지 (실제 없음)",
  ])
    assert.ok(text.includes(shown), `${shown}\n${text}`);
});
