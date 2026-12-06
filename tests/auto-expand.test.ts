import { test } from "node:test";
import assert from "node:assert/strict";
import { shouldExpandTags } from "../src/ui/pages/api-testing/lib/auto-expand";

test("small specs open their tags at first, large ones stay folded", () => {
  assert.equal(shouldExpandTags(0), false);
  assert.equal(shouldExpandTags(1), true);
  assert.equal(shouldExpandTags(12), true);
  assert.equal(shouldExpandTags(13), false);
});
