import { test } from "node:test";
import assert from "node:assert/strict";
import { runClipperSmoke } from "./capcar-clipper-release-smoke.mjs";

const zip = Buffer.from("504b0304ff", "hex");
const error = (status, cache = "no-store") =>
  Response.json({ error: "Denied" }, { status, headers: { "Cache-Control": cache } });
function fixtureFetch(url, init) {
  assert.equal(init.redirect, "manual");
  assert.equal(url.origin, "https://capcar.dev");
  if (url.pathname.endsWith(".zip")) return new Response(zip);
  if (url.pathname.endsWith(".html")) return new Response("CapCar privacy notice");
  return error(init.headers?.Origin === "https://untrusted.example" ? 403 : 401);
}
const run = (fetchImpl = fixtureFetch, readPackage = async () => zip) =>
  runClipperSmoke({ fetchImpl, readPackage, report: () => {} });

test("passes all twelve expected read-only release probes", async () => {
  const results = await run();
  assert.equal(results.length, 12);
  assert.ok(results.every((item) => item.ok));
});

test("rejects archive mismatch", async () => {
  const results = await run(fixtureFetch, async () => Buffer.from("504b030400", "hex"));
  assert.equal(results.filter((item) => !item.ok).length, 2);
});

test("rejects missing routes, public caching, or unexpected private data", async () => {
  const results = await run((url, init) => {
    if (url.pathname === "/api/clipper/workspace") return error(404);
    if (url.pathname === "/api/clipper/account") return error(401, "public");
    if (url.pathname === "/api/clipper/research" && !init.headers)
      return Response.json({ error: "Denied", items: [] }, {
        status: 401, headers: { "Cache-Control": "no-store" },
      });
    return fixtureFetch(url, init);
  });
  assert.equal(results.filter((item) => !item.ok).length, 3);
});

test("network failures cannot silently pass", async () => {
  const results = await run((url, init) => {
    if (url.pathname === "/api/clipper/session") throw new Error("Unavailable");
    return fixtureFetch(url, init);
  });
  assert.equal(results.filter((item) => !item.ok).length, 1);
});
