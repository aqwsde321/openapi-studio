import { test } from "node:test";
import assert from "node:assert/strict";
import { isSecretInput } from "../src/ui/features/api-testing/submit-run-input/lib/secret-input";

test("비밀번호·토큰류 입력은 가리고, 평범한 이름은 그대로 보인다", () => {
  for (const name of ["password", "userPassword", "passwd", "pwd", "apiSecret", "accessToken", "비밀번호"])
    assert.equal(isSecretInput({ name }), true, name);
  assert.equal(isSecretInput({ name: "x", label: "관리자 비밀번호" }), true);
  for (const name of ["username", "passenger", "productName", "tokenizer", "price"]) assert.equal(isSecretInput({ name }), false, name);
});
