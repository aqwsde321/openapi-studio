import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDotenv } from "../src/core/shared/dotenv";

test("dotenv paste accepts comments, export, quotes, equals and literal references as strings", () => {
  assert.deepEqual(
    parseDotenv(
      "\uFEFF# comment\r\nexport accessToken=abc== # note\r\nuserId=123\nflag=true\nempty=\nquoted=\" a#b \"\nsingle='${HOME}\\n'\nurl=https://example.com?a=b",
    ),
    {
      accessToken: "abc==",
      userId: "123",
      flag: "true",
      empty: "",
      quoted: " a#b ",
      single: "${HOME}\\n",
      url: "https://example.com?a=b",
    },
  );
  assert.deepEqual(parseDotenv('value="first\\nsecond\\\"quote"\nmultiline=\'one\ntwo\''), {
    value: 'first\nsecond"quote',
    multiline: "one\ntwo",
  });
});
test("invalid dotenv rejects the entire input without including values in errors", () => {
  for (const source of [
    "",
    "# only",
    "valid=secret\nbad-name=secret",
    "dup=one\ndup=secret",
    'value="secret',
    'value="secret"extra',
    "1name=secret",
  ]) {
    assert.throws(
      () => parseDotenv(source),
      error => error instanceof Error && !error.message.includes("secret"),
    );
  }
  assert.throws(() => parseDotenv("value=" + "x".repeat(1_000_000)), /1MB/);
});
