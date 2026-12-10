import { test } from "node:test";
import assert from "node:assert/strict";
import { CookieJar } from "../src/cli/cookies";

const url = (href: string) => new URL(href);
const now = Date.parse("2026-01-01T00:00:00Z");

test("a cookie is sent back to the same host and replaced by a newer value", () => {
  const jar = new CookieJar();
  jar.store(url("http://localhost:8080/login"), ["sid=a=b; Path=/; HttpOnly"], now);
  assert.equal(jar.header(url("http://localhost:8080/me"), now), "sid=a=b");
  jar.store(url("http://localhost:8080/login"), ["sid=c; Path=/"], now);
  assert.equal(jar.header(url("http://localhost:8080/me"), now), "sid=c");
  // Cookies belong to the host, not the port.
  assert.equal(jar.header(url("http://localhost:9090/me"), now), "sid=c");
  assert.equal(jar.header(url("http://127.0.0.1:8080/me"), now), "");
});

test("an Expires date in the past or Max-Age of zero or less removes the cookie", () => {
  const jar = new CookieJar();
  jar.store(url("http://localhost/login"), ["a=1; Path=/", "b=2; Path=/", "c=3; Path=/"], now);
  jar.store(
    url("http://localhost/logout"),
    ["a=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT", "b=; Path=/; Max-Age=0", "c=; Path=/; Max-Age=-1"],
    now,
  );
  assert.equal(jar.header(url("http://localhost/me"), now), "");
});

test("a cookie stops being sent once its lifetime ends; Max-Age wins over Expires", () => {
  const jar = new CookieJar();
  jar.store(
    url("http://localhost/login"),
    ["short=1; Path=/; Max-Age=60; Expires=Fri, 01 Jan 2100 00:00:00 GMT", "dated=1; Path=/; Expires=Thu, 01 Jan 2026 00:02:00 GMT"],
    now,
  );
  assert.equal(jar.header(url("http://localhost/me"), now + 59_000), "short=1; dated=1");
  assert.equal(jar.header(url("http://localhost/me"), now + 61_000), "dated=1");
  assert.equal(jar.header(url("http://localhost/me"), now + 121_000), "");
});

test("a cookie is sent only under its path; without Path it uses the request's directory", () => {
  const jar = new CookieJar();
  jar.store(url("http://localhost/auth/login"), ["scoped=1; Path=/items", "implicit=2"], now);
  assert.equal(jar.header(url("http://localhost/items"), now), "scoped=1");
  assert.equal(jar.header(url("http://localhost/items/7"), now), "scoped=1");
  assert.equal(jar.header(url("http://localhost/itemsx"), now), "");
  assert.equal(jar.header(url("http://localhost/auth/me"), now), "implicit=2");
  assert.equal(jar.header(url("http://localhost/me"), now), "");
});

test("the same name under different paths is kept apart, more specific path first", () => {
  const jar = new CookieJar();
  jar.store(url("http://localhost/"), ["sid=root; Path=/", "sid=api; Path=/api"], now);
  assert.equal(jar.header(url("http://localhost/api/me"), now), "sid=api; sid=root");
  assert.equal(jar.header(url("http://localhost/me"), now), "sid=root");
});

test("a Domain cookie reaches subdomains; a host-only one does not; a foreign Domain is ignored", () => {
  const jar = new CookieJar();
  jar.store(
    url("http://api.shop.test/login"),
    ["wide=1; Path=/; Domain=.shop.test", "own=2; Path=/", "foreign=3; Path=/; Domain=other.test"],
    now,
  );
  assert.equal(jar.header(url("http://api.shop.test/me"), now), "wide=1; own=2");
  assert.equal(jar.header(url("http://shop.test/me"), now), "wide=1");
  assert.equal(jar.header(url("http://admin.shop.test/me"), now), "wide=1");
  assert.equal(jar.header(url("http://other.test/me"), now), "");
});
