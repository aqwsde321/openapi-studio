import { test } from "node:test";
import assert from "node:assert/strict";
import { isSensitiveKey } from "../src/core/shared/sensitive";
import { docInputFromRequest } from "../src/core/shared/doc-inputs";

test("secret-looking names are sensitive in every common spelling", () => {
  for (const key of [
    "Authorization", "authorization", "Cookie", "Set-Cookie", "password", "passwd", "userPassword", "PASSWORD", "user_password",
    "token", "accessToken", "refresh_token", "X-Auth-Token", "csrftoken", "idToken",
    "secret", "clientSecret", "x-api-key", "apiKey", "api_key", "APIKEY", "credential", "credentials",
    "sessionId", "session_id", "JSESSIONID", "sid_session",
    "otp", "OTP", "otpCode", "otp_code", "oneTimeOtp", "OTPCode", "mfaOtp", "mfa-otp", "otp1",
  ]) assert.equal(isSensitiveKey(key), true, key);
});

test("ordinary names that merely contain the letters of a keyword are not sensitive", () => {
  for (const key of ["footprint", "hotpot", "carbonFootprint", "possession", "possessionDate", "name", "loginId", "qty", "X-Trace", "theme", "page", "description"])
    assert.equal(isSensitiveKey(key), false, key);
});

test("remembered docs inputs keep ordinary fields and blank out only the secret ones", () => {
  const input = docInputFromRequest({
    query: { footprint: "12", otp: "123456" },
    body: { possession: "car", sessionId: "abc", nested: { carbonFootprint: 3, otpCode: "9" } },
  });
  assert.deepEqual(input, { query: { footprint: "12" }, body: { possession: "car", sessionId: "", nested: { carbonFootprint: 3, otpCode: "" } } });
});
