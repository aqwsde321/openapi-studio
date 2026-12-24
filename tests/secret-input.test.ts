import { test } from "node:test";
import assert from "node:assert/strict";
import { isSecretInput } from "../src/ui/features/api-testing/submit-run-input/lib/secret-input";

test("비밀번호·토큰류 입력은 가리고, 평범한 이름은 그대로 보인다", () => {
  for (const name of ["password", "userPassword", "passwd", "pwd", "apiSecret", "accessToken", "비밀번호"])
    assert.equal(isSecretInput({ name }), true, name);
  assert.equal(isSecretInput({ name: "x", label: "관리자 비밀번호" }), true);
  for (const name of ["username", "passenger", "productName", "tokenizer", "price"]) assert.equal(isSecretInput({ name }), false, name);
});

test("줄임말·키·인증서류 이름과 여러 표기법을 알아보고, 비슷한 단어는 가리지 않는다", () => {
  for (const name of [
    "userPw",
    "mbrPW",
    "PASSWORD",
    "userpassword",
    "passphrase",
    "refresh_token",
    "accesstoken",
    "X-Auth-Token",
    "idTokenHint",
    "jwt",
    "apiKey",
    "APIKey",
    "x-api-key",
    "secretKey",
    "privateKey",
    "clientSecret",
    "credentials",
    "패스워드",
    "API 키",
    "인증키",
  ])
    assert.equal(isSecretInput({ name }), true, name);
  for (const name of [
    "totalTokens",
    "keyword",
    "primaryKey",
    "publicKey",
    "idempotencyKey",
    "passport",
    "compass",
    "secretary",
    "주문번호",
  ])
    assert.equal(isSecretInput({ name }), false, name);
});
