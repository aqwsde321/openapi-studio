import { test } from "node:test";
import assert from "node:assert/strict";
import { parseJson } from "../src/core/shared/json";

test("integers a JavaScript number would round are read as their exact digits", () => {
  assert.deepEqual(parseJson('{"id":1234567890123456789,"list":[-9007199254740993, 7],"nested":{"id":9007199254740993}}'), {
    id: "1234567890123456789",
    list: ["-9007199254740993", 7],
    nested: { id: "9007199254740993" },
  });
  assert.equal(parseJson("1234567890123456789"), "1234567890123456789");
});

test("everything else reads as JSON.parse does, including digits inside text and keys", () => {
  for (const text of [
    "9007199254740991",
    "10000000000000000",
    "0.12345678901234567",
    "1234567890123456789.5",
    "1e300",
    '"1234567890123456789"',
    '{"1234567890123456789":1,"a\\"":"\\\\ \\" 1234567890123456789, 1234567890123456789"}',
    "[]",
    "null",
  ])
    assert.deepEqual(parseJson(text), JSON.parse(text), text);
  for (const text of ["", "{", "01234567890123456789", '{"id":1234567890123456789,}'])
    assert.throws(() => parseJson(text), SyntaxError, text);
});

test("a response of several megabytes with one big id is read whole", () => {
  const data = "가\n".repeat(1_500_000);
  assert.deepEqual(parseJson(`{"data":${JSON.stringify(data)},"id":1234567890123456789}`), { data, id: "1234567890123456789" });
});
