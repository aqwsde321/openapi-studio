import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMultipart } from "../src/core/multipart";
import { readOpenApi } from "../src/core/openapi";
import { buildRequest, displayRequest } from "../src/ui/pages/api-testing/lib/swagger-request";
import type { SwaggerSystem } from "../src/ui/pages/api-testing/model/swagger-types";

const catalog = readOpenApi(
  JSON.stringify({
    openapi: "3.0.3",
    info: { title: "t", version: "1" },
    paths: {
      "/items": {
        post: {
          requestBody: {
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Item" },
                example: { id: 1, name: "예시" },
              },
              "multipart/form-data": { schema: { type: "object", properties: { file: { type: "string", format: "binary" } } } },
            },
          },
          responses: {},
        },
      },
    },
    components: {
      schemas: { Item: { type: "object", properties: { id: { type: "integer" }, name: { type: "string" } } } },
    },
  }),
);
const selection = { path: "/items", method: "post" };
/** Swagger's state for one operation: what the editor or form holds, and which content type is chosen. */
function swagger(
  contentType: string,
  bodyValue: unknown,
  { sendEmpty = [], encoding = {} }: { sendEmpty?: string[]; encoding?: Record<string, string> } = {},
): SwaggerSystem {
  const map = (value: Record<string, unknown>) => new Map(Object.entries(value));
  const parts = map(Object.fromEntries(Object.entries(encoding).map(([name, type]) => [name, map({ contentType: type })])));
  return {
    specSelectors: {
      parameterValues: () => map({}),
      operationWithMeta: () => map({ requestBody: map({ content: map({ [contentType]: map({ encoding: parts }) }) }) }),
    },
    oas3Selectors: {
      requestBodyValue: () => bodyValue,
      requestContentType: () => contentType,
      requestBodyInclusionSetting: () => new Map(sendEmpty.map(name => [name, true])),
    },
  } as unknown as SwaggerSystem;
}
const form = (fields: Record<string, unknown>) => Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, { value }]));

test("the docs send what the JSON editor holds; a cleared editor sends no body instead of the example", async () => {
  const typed = await buildRequest(catalog, selection, swagger("application/json", '{"name":"배"}'));
  assert.deepEqual(typed.request.body, { name: "배" });
  // Swagger reports an emptied editor as null.
  for (const cleared of [null, "", "  \n"]) {
    const { request } = await buildRequest(catalog, selection, swagger("application/json", cleared));
    assert.equal(Object.hasOwn(request, "body"), false);
    assert.equal(Object.hasOwn(displayRequest(catalog, selection, "http://x/items", request), "body"), false);
  }
  await assert.rejects(buildRequest(catalog, selection, swagger("application/json", "{")), /JSON 문법/);
});

test("a big integer typed in the docs keeps its digits and shows as the number that is sent", async () => {
  const { request } = await buildRequest(catalog, selection, swagger("application/json", '{"id":1234567890123456789,"name":"배"}'));
  assert.equal(displayRequest(catalog, selection, "http://x/items", request).body, '{\n  "id": 1234567890123456789,\n  "name": "배"\n}');
});

test("a docs form becomes multipart: files, repeated values and typed fields; empty fields only on request", async () => {
  const bytes = Uint8Array.from({ length: 70_000 }, (_, index) => index % 256);
  const system = swagger(
    "multipart/form-data",
    form({
      file: new File([bytes], "사진.png", { type: "image/png" }),
      tags: ["a", "b"],
      count: 3,
      note: "안녕",
      data: '{"title":"제목"}',
      empty: "",
      missing: undefined,
      none: [],
      blank: "",
    }),
    { sendEmpty: ["blank"], encoding: { data: "application/json", note: "text/plain" } },
  );
  const { request, form: shown } = await buildRequest(catalog, selection, system);
  assert.equal(request.body, undefined);
  const { body } = buildMultipart(request.multipart!);
  assert.deepEqual([...body.keys()], ["file", "tags", "tags", "count", "note", "data", "blank"]);
  const file = body.get("file") as File;
  assert.deepEqual([file.name, file.type], ["사진.png", "image/png"]);
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()), bytes);
  assert.deepEqual([body.getAll("tags"), body.get("count"), body.get("note"), body.get("blank")], [["a", "b"], "3", "안녕", ""]);
  const data = body.get("data") as File;
  assert.deepEqual([data.type, await data.text()], ["application/json", '{"title":"제목"}']);
  // Swagger prints -F lines for exactly this header and a body it can iterate.
  const displayed = displayRequest(catalog, selection, "http://x/items", { ...request, headers: { "Content-Type": "x" } }, shown);
  assert.deepEqual(displayed.headers, { "content-type": "multipart/form-data" });
  assert.equal((displayed.body as FormData).get("data"), '{"title":"제목"};type=application/json');
  assert.equal((displayed.body as FormData).get("note"), "안녕");
});

test("docs uploads accept up to 5MB per file and 20 parts, and say so beyond that", async () => {
  const send = (fields: Record<string, unknown>) => buildRequest(catalog, selection, swagger("multipart/form-data", form(fields)));
  const largest = await send({ file: new File([new Uint8Array(5 * 1024 * 1024)], "5mb.bin") });
  assert.equal((buildMultipart(largest.request.multipart!).body.get("file") as File).size, 5 * 1024 * 1024);
  await assert.rejects(send({ file: new File([new Uint8Array(5 * 1024 * 1024 + 1)], "over.bin") }), /파일은 5MB 이하만 지원합니다/);
  assert.equal((await send({ tags: Array(20).fill("a") })).request.multipart?.length, 20);
  await assert.rejects(send({ tags: Array(21).fill("a") }), /20개까지/);
  // Nothing filled in: an optional form is simply not sent.
  assert.deepEqual(await send({ note: "" }), { request: { pathParams: {}, query: {}, headers: {}, cookies: {} } });
});
