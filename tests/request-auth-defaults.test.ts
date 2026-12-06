import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultTokenChoice, DEFAULT_TOKEN_NAME } from "../src/ui/features/api-testing/configure-request-auth/lib/defaults";

const strings = (...names: string[]) => names.map(name => ({ name, type: "string", displayValue: "x" }));

test("a connected variable stays selected", () => {
  assert.equal(defaultTokenChoice(strings("a", "b"), "b"), "b");
});

test("a lone string variable is preselected", () => {
  assert.equal(defaultTokenChoice(strings("accessToken"), null), "accessToken");
  assert.equal(defaultTokenChoice(strings("userId"), null), "userId");
});

test("with several, a single token-like name is preselected, otherwise nothing is guessed", () => {
  assert.equal(defaultTokenChoice(strings("userId", "accessToken"), null), "accessToken");
  assert.equal(defaultTokenChoice(strings("accessToken", "refreshToken"), null), "");
  assert.equal(defaultTokenChoice(strings("userId", "region"), null), "");
});

test("no string variables means entering a new token, named like the scenario login stores it", () => {
  assert.equal(defaultTokenChoice([], null), null);
  assert.equal(defaultTokenChoice([{ name: "n", type: "number", displayValue: "1" }], null), null);
  assert.equal(DEFAULT_TOKEN_NAME, "accessToken");
});
