import { test } from "node:test";
import assert from "node:assert/strict";
import { readOpenApi } from "../src/core/openapi";

function bodyExample(schemas: Record<string, unknown>, body: unknown, version = "3.0.3") {
  const catalog = readOpenApi(
    JSON.stringify({
      openapi: version,
      info: { title: "t", version: "1" },
      paths: {
        "/x": { post: { requestBody: { content: { "application/json": { schema: body } } }, responses: { "200": { description: "OK" } } } },
      },
      components: { schemas },
    }),
  );
  return catalog.operations[0].bodyExample;
}

test("allOf merges every part, including parts reached through $ref", () => {
  const example = bodyExample(
    {
      Base: { type: "object", properties: { id: { type: "integer" }, name: { type: "string", example: "홍길동" } } },
      Extra: { type: "object", properties: { active: { type: "boolean" } } },
    },
    {
      allOf: [
        { $ref: "#/components/schemas/Base" },
        { $ref: "#/components/schemas/Extra" },
        { type: "object", properties: { note: { type: "string" } } },
      ],
    },
  );
  assert.deepEqual(example, { id: 0, name: "홍길동", active: false, note: "" });
});

test("allOf keeps the schema's own properties beside the merged parts", () => {
  const example = bodyExample(
    { Base: { type: "object", properties: { id: { type: "integer" } } } },
    { allOf: [{ $ref: "#/components/schemas/Base" }], properties: { memo: { type: "string" } } },
  );
  assert.deepEqual(example, { id: 0, memo: "" });
});

test("oneOf and anyOf use the first option", () => {
  const schemas = {
    Cat: { type: "object", properties: { meow: { type: "boolean" } } },
    Dog: { type: "object", properties: { bark: { type: "boolean" } } },
  };
  assert.deepEqual(bodyExample(schemas, { oneOf: [{ $ref: "#/components/schemas/Cat" }, { $ref: "#/components/schemas/Dog" }] }), {
    meow: false,
  });
  assert.deepEqual(bodyExample(schemas, { anyOf: [{ $ref: "#/components/schemas/Dog" }, { $ref: "#/components/schemas/Cat" }] }), {
    bark: false,
  });
});

test("a composition inside a property is expanded too", () => {
  const example = bodyExample(
    { Money: { type: "object", properties: { amount: { type: "number" } } } },
    {
      type: "object",
      properties: {
        price: { allOf: [{ $ref: "#/components/schemas/Money" }] },
        kind: { oneOf: [{ type: "string", enum: ["a", "b"] }, { type: "integer" }] },
      },
    },
  );
  assert.deepEqual(example, { price: { amount: 0 }, kind: "a" });
});

test("OpenAPI 3.1 type arrays use the first non-null type", () => {
  const example = bodyExample(
    {},
    {
      type: "object",
      properties: {
        a: { type: ["null", "integer"] },
        b: { type: ["string", "null"] },
        c: { type: ["array", "null"], items: { type: "string" } },
        d: { type: "null" },
      },
    },
    "3.1.0",
  );
  assert.deepEqual(example, { a: 0, b: "", c: [], d: null });
});

test("an explicit example or default still wins over composition", () => {
  assert.deepEqual(bodyExample({}, { allOf: [{ type: "object", properties: { id: { type: "integer" } } }], example: { id: 7 } }), {
    id: 7,
  });
  assert.deepEqual(bodyExample({}, { type: "object", properties: { id: { oneOf: [{ type: "integer" }], default: 5 } } }), { id: 5 });
});

test("read-only fields are left out of composed examples", () => {
  const example = bodyExample(
    { Base: { type: "object", properties: { id: { type: "integer", readOnly: true }, name: { type: "string" } } } },
    { allOf: [{ $ref: "#/components/schemas/Base" }] },
  );
  assert.deepEqual(example, { name: "" });
});

test("recursive schemas stop at the depth limit instead of failing the whole spec", () => {
  const example = bodyExample(
    { Node: { type: "object", properties: { value: { type: "string" }, child: { allOf: [{ $ref: "#/components/schemas/Node" }] } } } },
    { $ref: "#/components/schemas/Node" },
  ) as Record<string, unknown>;
  assert.equal(example.value, "");
  assert.ok(typeof example.child === "object");
});
