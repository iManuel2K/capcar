import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const source = readFileSync(new URL("../offer-clipper/popup.js", import.meta.url), "utf8");
const manifest = JSON.parse(readFileSync(new URL("../offer-clipper/manifest.json", import.meta.url)));
async function clip(url) {
  let handler, opened, closed = false;
  const status = { textContent: "" };
  const button = { disabled: false, addEventListener: (_, fn) => { handler = fn; } };
  vm.runInNewContext(source, {
    URL, URLSearchParams,
    document: { querySelector: selector => selector === "#review" ? button : status },
    chrome: { tabs: { query: async () => [{ url }], create: async ({ url }) => { opened = new URL(url); } } },
    window: { close: () => { closed = true; } },
  });
  await handler();
  return { opened, closed, status, button };
}
test("uses least-privilege MV3 permissions", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ["activeTab"]);
  for (const key of ["host_permissions", "optional_host_permissions", "background", "content_scripts"]) assert.equal(manifest[key], undefined);
  for (const [size, path] of Object.entries(manifest.icons)) {
    const png = readFileSync(new URL("../offer-clipper/" + path, import.meta.url));
    assert.equal(png.readUInt32BE(16), Number(size));
    assert.equal(png.readUInt32BE(20), Number(size));
  }
});
for (const [input, expected] of [
  ["https://www.ebay.de/itm/123456789012?var=123456&tracking=secret#private", "https://www.ebay.de/itm/123456789012?var=123456"],
  ["https://example.com/offer?var=123&session=secret#private", "https://example.com/offer"],
  ["https://ebay.de/itm/123456789012?var=not-a-number", "https://ebay.de/itm/123456789012"],
  ["https://ebay.de.example.com/path?var=123", "https://ebay.de.example.com/path"],
]) {
  test("sanitizes " + input.split("?")[0], async () => {
    const result = await clip(input);
    assert.equal(result.opened.origin, "https://capcar.dev");
    assert.equal(result.opened.pathname, "/marketplace");
    assert.equal(result.opened.searchParams.get("view"), "saved");
    assert.equal(new URLSearchParams(result.opened.hash.slice(1)).get("offer"), expected);
    assert.equal(result.closed, true);
  });
}
for (const input of ["http://example.com", "https://user:pass@example.com", "chrome://extensions", undefined, "https://example.com/" + "x".repeat(2048)]) {
  test("rejects invalid or sensitive link " + String(input).slice(0, 30), async () => {
    const result = await clip(input);
    assert.equal(result.opened, undefined);
    assert.equal(result.button.disabled, false);
    assert.match(result.status.textContent, /Could not open/);
  });
}
