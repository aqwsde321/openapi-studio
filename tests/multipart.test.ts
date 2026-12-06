import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMultipart } from "../src/core/multipart";
import { parseScenario, stringifyScenario } from "../src/core/shared/scenario";
test("multipart preserves YAML fields and builds text, attached and generated uploads", async () => {
  const scenario = parseScenario(`name: upload
server: backend
steps:
  - api: 'POST /upload'
    multipart:
      - kind: text
        name: title
        value: hello
      - kind: file
        name: file
        file:
          name: sample.txt
          type: text/plain
          source:
            kind: inline
            base64: aGVsbG8=
      - kind: file
        name: generated
        file:
          name: sample.json
          type: application/json
          source:
            kind: generated
            format: json
            size: 10
`);
  const restored = parseScenario(stringifyScenario(scenario));
  assert.deepEqual(restored.steps[0].request.multipart, scenario.steps[0].request.multipart);
  const { body, trace } = buildMultipart(restored.steps[0].request.multipart!);
  assert.equal(body.get("title"), "hello");
  assert.equal(await (body.get("file") as File).text(), "hello");
  const generated = body.get("generated") as File;
  assert.equal(generated.size, 10);
  assert.equal(JSON.parse(await generated.text()), 0);
  assert.equal(trace[1].size, 5);
  assert.equal("base64" in trace[1], false);
});
test("multipart rejects incompatible bodies and oversized generated files", () => {
  assert.throws(() => parseScenario("name: upload\nserver: backend\nsteps:\n  - api: 'POST /upload'\n    body: {}\n    multipart: []"));
  assert.throws(() => buildMultipart([{ kind: "file", name: "file", file: { name: "large.txt", type: "text/plain", source: { kind: "generated", format: "txt", size: 5242881 } } }]));
});
test("attachment budget includes base64 and every step while generated files stay compact", async () => {
  const { checkMultipartSize } = await import("../src/ui/features/api-testing/edit-scenario/model/multipart-size");
  const scenario = parseScenario("name: upload\nserver: backend\nsteps:\n  - api: 'POST /upload'");
  const step = scenario.steps[0];
  const attached = (size: number) => [{ kind: "file" as const, name: "file", file: { name: "sample.txt", type: "text/plain", source: { kind: "inline" as const, base64: "a".repeat(size) } } }];
  assert.doesNotThrow(() => checkMultipartSize(scenario, step.id, attached(1000)));
  assert.throws(() => checkMultipartSize(scenario, step.id, attached(1_000_000)), /1MB/);
  const other = { ...step, id: "other", request: { multipart: attached(600_000) } };
  assert.throws(() => checkMultipartSize({ ...scenario, steps: [step, other] }, step.id, attached(600_000)), /1MB/);
  assert.doesNotThrow(() => checkMultipartSize(scenario, step.id, [{ kind: "file", name: "file", file: { name: "large.txt", type: "text/plain", source: { kind: "generated", format: "txt", size: 5242880 } } }]));
});
