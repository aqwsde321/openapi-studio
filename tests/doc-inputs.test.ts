import { test } from "node:test";
import assert from "node:assert/strict";
import { docInputFromRequest } from "../src/core/shared/doc-inputs";

test("docs inputs keep every typed value, including ones named like secrets, and skip blanks", () => {
  assert.deepEqual(
    docInputFromRequest({
      pathParams: { id: 7 },
      query: { page: 2, accessToken: "q-value", empty: "" },
      headers: { "X-Trace": "abc", "x-api-key": "k-value" },
      cookies: { sessionId: "c-value", theme: "dark" },
      body: { loginId: "tester", password: "b-value", profile: { nick: "a", refreshToken: "r-value" }, items: [{ otpCode: "1", qty: 2 }] },
    }),
    {
      pathParams: { id: 7 },
      query: { page: 2, accessToken: "q-value" },
      headers: { "X-Trace": "abc", "x-api-key": "k-value" },
      cookies: { sessionId: "c-value", theme: "dark" },
      body: { loginId: "tester", password: "b-value", profile: { nick: "a", refreshToken: "r-value" }, items: [{ otpCode: "1", qty: 2 }] },
    },
  );
  assert.equal(docInputFromRequest({ query: {}, headers: { "X-Empty": "" } }), undefined);
});

test("the Authorization header is not remembered, since request auth supplies it and the runner rejects both", () => {
  assert.deepEqual(docInputFromRequest({ headers: { Authorization: "Bearer x", "X-Trace": "abc" }, query: { page: 1 } }), {
    headers: { "X-Trace": "abc" },
    query: { page: 1 },
  });
  assert.equal(docInputFromRequest({ headers: { authorization: "Bearer x" } }), undefined);
});

test("an oversized body is not remembered", () => {
  assert.deepEqual(docInputFromRequest({ query: { a: 1 }, body: { text: "x".repeat(100_001) } }), { query: { a: 1 } });
});
