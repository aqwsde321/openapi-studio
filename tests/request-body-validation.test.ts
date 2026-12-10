import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { ApiRunner } from "../src/core/execution";
import { readOpenApi } from "../src/core/openapi";
import { scenarioSchema, type Json } from "../src/core/shared/scenario";
import { atPointer } from "../src/core/variables";

/** Runs one POST step whose body schema comes from a real spec; `sent` counts requests that reached HTTP. */
async function run(t: TestContext, schemas: Record<string, unknown>, bodySchema: unknown, body: Json, version = "3.0.3") {
  const catalog = readOpenApi(
    JSON.stringify({
      openapi: version,
      info: { title: "t", version: "1" },
      paths: {
        "/x": {
          post: { requestBody: { content: { "application/json": { schema: bodySchema } } }, responses: { "200": { description: "OK" } } },
        },
      },
      components: { schemas },
    }),
  );
  let sent = 0;
  t.mock.method(globalThis, "fetch", async () => {
    sent++;
    return new Response("{}", { status: 200 });
  });
  const scenario = scenarioSchema.parse({
    version: 1,
    id: "body",
    name: "본문",
    steps: [{ id: "s", server: "api", api: { method: "POST", path: "/x" }, request: { body } }],
  });
  const result = await new ApiRunner().run(scenario, {
    projectId: "p",
    environment: "e",
    servers: { api: { baseUrl: "http://127.0.0.1:9" } },
    resolveOperation: () => catalog.operations[0],
    resolveRef: ref => (ref.startsWith("#/") ? atPointer(catalog.spec!, ref.slice(1)) : undefined),
  });
  return { status: result.steps[0].status, error: result.steps[0].error ?? "", sent };
}
const passes = async (t: TestContext, schemas: Record<string, unknown>, bodySchema: unknown, body: Json, version?: string) => {
  const result = await run(t, schemas, bodySchema, body, version);
  assert.equal(result.status, "passed", result.error);
  assert.equal(result.sent, 1);
};
const rejects = async (
  t: TestContext,
  schemas: Record<string, unknown>,
  bodySchema: unknown,
  body: Json,
  message: RegExp,
  version?: string,
) => {
  const result = await run(t, schemas, bodySchema, body, version);
  assert.equal(result.status, "failed");
  assert.match(result.error, message);
  assert.equal(result.sent, 0);
};

const address = { type: "object", required: ["zip"], properties: { zip: { type: "string" }, city: { type: "string" } } };

test("nested objects are checked for required fields and types, including through $ref", async t => {
  const schemas = { Address: address };
  const schema = { type: "object", required: ["address"], properties: { address: { $ref: "#/components/schemas/Address" } } };
  await passes(t, schemas, schema, { address: { zip: "04524" } });
  await rejects(t, schemas, schema, { address: {} }, /필수 요청값 누락: body\.address\.zip/);
  await rejects(t, schemas, schema, { address: { zip: 4524 } }, /body\.address\.zip는 string이어야 하지만 현재 number/);
  await rejects(t, schemas, schema, { address: "서울" }, /body\.address는 object이어야 하지만 현재 string/);
});

test("array items are checked one by one with their index in the path", async t => {
  const schema = {
    type: "object",
    properties: {
      tags: { type: "array", items: { type: "string" } },
      lines: {
        type: "array",
        items: { type: "object", required: ["sku"], properties: { sku: { type: "string" }, qty: { type: "integer" } } },
      },
    },
  };
  await passes(t, {}, schema, { tags: ["a", "b"], lines: [{ sku: "x", qty: 1 }, { sku: "y" }] });
  await rejects(t, {}, schema, { tags: ["a", 2] }, /body\.tags\[1\]는 string이어야 하지만 현재 number/);
  await rejects(t, {}, schema, { lines: [{ sku: "x" }, { qty: 1 }] }, /필수 요청값 누락: body\.lines\[1\]\.sku/);
  await rejects(t, {}, schema, { lines: [{ sku: "x", qty: 1.5 }] }, /body\.lines\[0\]\.qty는 integer이어야 하지만 현재 number/);
  await rejects(t, {}, { type: "array", items: { type: "integer" } }, [1, "2"], /body\[1\]는 integer이어야 하지만 현재 string/);
});

test("enum values are enforced and the allowed values are shown", async t => {
  const schema = {
    type: "object",
    properties: {
      status: { type: "string", enum: ["draft", "published"] },
      nested: { type: "object", properties: { level: { type: "integer", enum: [1, 2] } } },
    },
  };
  await passes(t, {}, schema, { status: "draft", nested: { level: 2 } });
  await rejects(t, {}, schema, { status: "archived" }, /body\.status.*draft.*published/);
  await rejects(t, {}, schema, { nested: { level: 3 } }, /body\.nested\.level.*1.*2/);
});

test("allOf parts contribute their properties and required fields", async t => {
  const schemas = {
    Base: { type: "object", required: ["id"], properties: { id: { type: "integer" } } },
    Extra: { type: "object", required: ["name"], properties: { name: { type: "string" } } },
  };
  const schema = { allOf: [{ $ref: "#/components/schemas/Base" }, { $ref: "#/components/schemas/Extra" }] };
  await passes(t, schemas, schema, { id: 1, name: "a" });
  await rejects(t, schemas, schema, { name: "a" }, /필수 요청값 누락: body\.id/);
  await rejects(t, schemas, schema, { id: 1 }, /필수 요청값 누락: body\.name/);
  await rejects(t, schemas, schema, { id: "1", name: "a" }, /body\.id는 integer이어야 하지만 현재 string/);
});

test("nullable fields, 3.1 type arrays and read-only required fields do not cause false failures", async t => {
  const schema = {
    type: "object",
    required: ["readOnlyId", "note"],
    properties: {
      readOnlyId: { type: "integer", readOnly: true },
      note: { type: "string", nullable: true },
      inner: {
        type: "object",
        required: ["serverId"],
        properties: { serverId: { type: "string", readOnly: true }, label: { type: "string", nullable: true } },
      },
    },
  };
  await passes(t, {}, schema, { note: null, inner: { label: null } });
  await rejects(t, {}, schema, { note: "x", inner: { label: 1 } }, /body\.inner\.label는 string이어야 하지만 현재 number/);
  const modern = { type: "object", properties: { a: { type: ["string", "null"] }, b: { type: ["integer", "null"] } } };
  await passes(t, {}, modern, { a: null, b: 3 }, "3.1.0");
  await rejects(t, {}, modern, { a: 1 }, /body\.a/, "3.1.0");
});

test("oneOf, anyOf and untyped schemas are not guessed at", async t => {
  const schemas = {
    A: { type: "object", required: ["a"], properties: { a: { type: "string" } } },
    B: { type: "object", required: ["b"], properties: { b: { type: "integer" } } },
  };
  const schema = {
    type: "object",
    properties: {
      pick: { oneOf: [{ $ref: "#/components/schemas/A" }, { $ref: "#/components/schemas/B" }] },
      any: { anyOf: [{ type: "string" }, { type: "integer" }] },
      free: {},
    },
  };
  await passes(t, schemas, schema, { pick: { b: 2 }, any: 5, free: { whatever: [1, "x"] } });
  await passes(t, schemas, schema, { pick: { zzz: 1 }, any: "s", free: null });
});

test("recursive schemas validate as deep as they are described without looping", async t => {
  const schemas = {
    Node: { type: "object", required: ["value"], properties: { value: { type: "string" }, child: { $ref: "#/components/schemas/Node" } } },
  };
  const schema = { $ref: "#/components/schemas/Node" };
  await passes(t, schemas, schema, { value: "a", child: { value: "b", child: { value: "c" } } });
  await rejects(t, schemas, schema, { value: "a", child: { value: 1 } }, /body\.child\.value는 string이어야 하지만 현재 number/);
});

test("a top-level type error keeps its message", async t => {
  const schema = { type: "object", properties: { name: { type: "string" } } };
  const result = await run(t, {}, schema, { name: 5 });
  assert.match(result.error, /body\.name는 string이어야 하지만 현재 number/);
});
