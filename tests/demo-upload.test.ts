import { test } from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { demoBackend } from "../demo/backend";

test("demo upload parses browser multipart and rejects missing files", async () => {
  let middleware: any;
  const plugin = demoBackend();
  (plugin.configureServer as Function)({
    middlewares: {
      use(handler: any) {
        middleware = handler;
      },
    },
  });
  const send = async (form: FormData) => {
    const request = new Request("http://localhost/demo-api/upload", { method: "POST", body: form });
    const incoming = Object.assign(Readable.from([Buffer.from(await request.arrayBuffer())]), {
      url: "/demo-api/upload",
      method: "POST",
      headers: { "content-type": request.headers.get("content-type") },
    });
    let status = 200;
    let result: any;
    await middleware(
      incoming,
      {
        setHeader() {},
        set statusCode(value: number) {
          status = value;
        },
        end(value: string) {
          result = JSON.parse(value);
        },
      },
      () => assert.fail("unexpected next"),
    );
    return { status, result };
  };
  const form = new FormData();
  form.append("file", new Blob(["hello"], { type: "text/plain" }), "sample.txt");
  form.append("description", "업로드 확인");
  assert.deepEqual(await send(form), {
    status: 200,
    result: { filename: "sample.txt", type: "text/plain", size: 5, description: "업로드 확인" },
  });
  assert.equal((await send(new FormData())).status, 400);
});
