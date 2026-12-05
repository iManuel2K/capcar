#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

const names = ["capcar-offer-clipper.zip", "capcar-offer-clipper-v3-preview.zip"];
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const invalid = { Authorization: "Bearer deliberately-invalid" };
const json = { "Content-Type": "application/json" };
const crossSite = { ...json, Origin: "https://untrusted.example" };
const wishlist = JSON.stringify({
  action: "save",
  entries: [{
    id: "33333333-3333-4333-8333-333333333333",
    kind: "wishlist", payload: { title: "Release smoke fixture" },
  }],
});

export async function runClipperSmoke({
  baseUrl = "https://capcar.dev",
  fetchImpl = globalThis.fetch,
  readPackage = (name) => readFile(new URL("../public/extensions/" + name, import.meta.url)),
  report = console.log,
} = {}) {
  const base = new URL(baseUrl);
  if (!["http:", "https:"].includes(base.protocol) || base.username || base.password)
    throw new Error("Provide an HTTP(S) deployment origin without credentials.");
  const results = [];
  const request = (path, init = {}) => fetchImpl(new URL(path, base.origin), {
    ...init, redirect: "manual", signal: AbortSignal.timeout(15_000),
  });
  async function check(label, verify) {
    try {
      await verify();
      results.push({ label, ok: true });
      report("PASS " + label);
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Unknown error";
      results.push({ label, ok: false, reason });
      report("FAIL " + label + ": " + reason);
    }
  }

  for (const name of names) {
    await check("Published archive matches repository: " + name, async () => {
      const expected = await readPackage(name);
      const response = await request("/extensions/" + name);
      if (response.status !== 200) throw new Error("HTTP " + response.status);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.subarray(0, 4).toString("hex") !== "504b0304")
        throw new Error("Missing ZIP signature");
      if (sha256(bytes) !== sha256(expected))
        throw new Error("Published ZIP differs from checked-out release artifact");
    });
  }
  await check("Extension privacy policy", async () => {
    const response = await request("/extensions/offer-clipper-privacy.html");
    const body = await response.text();
    if (response.status !== 200 || !/capcar/i.test(body) || !/privacy/i.test(body))
      throw new Error("Expected published CapCar privacy notice");
  });

  // No account cookies, genuine credentials, provider requests, or successful writes.
  const probes = [
    ["/api/clipper/account", {}, 401],
    ["/api/clipper/session", { headers: invalid }, 401],
    ["/api/clipper/workspace", { headers: invalid }, 401],
    ["/api/clipper/research", {}, 401],
    ["/api/clipper/research", { headers: invalid }, 401],
    ["/api/clipper/research", { method: "POST", headers: { ...json, ...invalid }, body: wishlist }, 401],
    ["/api/clipper/research", { method: "POST", headers: crossSite, body: wishlist }, 403],
    ["/api/clipper/catalog", { method: "POST", headers: { ...json, ...invalid }, body: '{"partNumber":"12345678"}' }, 401],
    ["/api/clipper/catalog", { method: "POST", headers: crossSite, body: '{"partNumber":"12345678"}' }, 403],
  ];
  for (const [index, [path, init, expected]] of probes.entries()) {
    await check((init.method ?? "GET") + " " + path + " #" + (index + 1) + " rejects unauthorized access (" + expected + ")", async () => {
      const response = await request(path, init);
      if (response.status !== expected)
        throw new Error("Expected HTTP " + expected + ", received " + response.status);
      if (!(response.headers.get("cache-control") ?? "").includes("no-store"))
        throw new Error("Private response must not be cacheable");
      const body = await response.json();
      if (typeof body?.error !== "string" || Object.keys(body).some((key) =>
        /token|offers|items|garage|records|scopes/i.test(key)))
        throw new Error("Expected safe error without private data");
    });
  }
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const results = await runClipperSmoke({ baseUrl: process.argv[2] });
  const failures = results.filter((result) => !result.ok).length;
  console.log("Clipper release smoke: " + (results.length - failures) + "/" + results.length + " passed.");
  process.exitCode = failures ? 1 : 0;
}
