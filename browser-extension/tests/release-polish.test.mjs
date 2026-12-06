// @vitest-environment node
import { test, expect, vi } from "vitest";
import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
const dir = new URL("../offer-clipper/", import.meta.url);
const read = (name) => readFileSync(new URL(name, dir), "utf8");
const tick = () => new Promise((resolve) => setTimeout(resolve, 20));
const scopedCode = "cc_" + "A".repeat(43);
async function popup({ hash = "", preferences = {}, connected = false } = {}) {
  const dom = new JSDOM(read("popup.html"), { url: "https://example.com/popup.html" + hash, runScripts: "outside-only" });
  const w = dom.window, el = (id) => w.document.getElementById(id);
  const data = { ...(connected ? { capcarClipperToken: scopedCode } : {}), ...preferences };
  const local = "https://example.com/item/demo";
  let failCompare = false;
  const req = vi.fn(async (url) => {
    if (url.endsWith("/compare")) {
      if (failCompare) throw new TypeError("internal-network-detail");
      return { ok: true, json: async () => ({ liveStatus: "live", live: [], saved: [] }) };
    }
    return { ok: true, json: async () => url.endsWith("/save") ? { saved: true, key: "example" } : { connected: true } };
  });
  const permissions = vi.fn(async () => false);
  w.fetch = req;
  w.AbortSignal = AbortSignal;
  w.chrome = {
    tabs: { query: async () => [{ id: 7, windowId: 4, url: local }], create: async () => ({}) },
    storage: { local: { get: async () => ({ ...data }), set: async (values) => Object.assign(data, values), remove: async (k) => { delete data[k]; }, setAccessLevel: async () => {} } },
    permissions: { request: permissions },
    scripting: { executeScript: async () => [{ result: { url: local, title: "Demo alloy wheel", price: "100", currency: "EUR", structuredQuote: true } }] },
  };
  w.eval(["clipper.js", "popup.js"].map(read).join("\n"));
  await tick();
  return { dom, w, el, data, req, permissions, fail: (flag) => { failCompare = flag; } };
}
test("three-step tour is dismissible, local only, and never asks for site permissions", async () => {
  const h = await popup();
  expect(h.el("quick-tour").hidden).toBe(false);
  expect(h.el("tour-progress").textContent).toContain("1 OF 3");
  h.el("tour-next").click();
  expect(h.el("tour-progress").textContent).toContain("2 OF 3");
  h.el("tour-back").click();
  expect(h.el("tour-progress").textContent).toContain("1 OF 3");
  h.el("tour-next").click();
  h.el("tour-next").click();
  expect(h.el("tour-progress").textContent).toContain("3 OF 3");
  h.el("tour-next").click();
  await tick();
  expect(h.el("quick-tour").hidden).toBe(true);
  expect(h.data.capcarOnboardingDone).toBe(true);
  expect(h.req).not.toHaveBeenCalled();
  expect(h.permissions).not.toHaveBeenCalled();
  h.dom.window.close();
});
test("tour skip persists; completed and direct Lens entry never block the selected media", async () => {
  const h = await popup();
  h.el("tour-skip").click();
  await tick();
  expect(h.data.capcarOnboardingDone).toBe(true);
  h.dom.window.close();
  for (const cfg of [{ preferences: { capcarOnboardingDone: true } }, { hash: "#lens" }, { hash: "#hover=example" }, { connected: true }]) {
    const x = await popup(cfg);
    expect(x.el("quick-tour").hidden).toBe(true);
    x.dom.window.close();
  }
});
test("network failure is actionable and retry returns a positive comparison state", async () => {
  const h = await popup({ connected: true });
  h.el("title").value = "BMW alloy wheel";
  h.el("title").dispatchEvent(new h.w.Event("input"));
  h.fail(true);
  h.el("compare").click();
  await tick();
  expect(h.el("compare-status").getAttribute("data-feedback")).toBe("error");
  expect(h.el("compare-status").textContent).toContain("Check your connection");
  expect(h.el("compare-status").textContent).not.toContain("internal-network-detail");
  expect(h.el("compare").disabled).toBe(false);
  expect(h.el("compare").getAttribute("aria-busy")).toBe("false");
  h.fail(false);
  h.el("compare").click();
  await tick();
  expect(h.el("compare-status").getAttribute("data-feedback")).toBe("success");
  h.dom.window.close();
});
test("saved feedback is reset when the listing draft changes", async () => {
  const h = await popup({ connected: true });
  h.el("read").click();
  await tick();
  expect(h.el("status").getAttribute("data-feedback")).toBe("success");
  h.el("review").click();
  await tick();
  expect(h.el("review").textContent).toBe("Saved ✓");
  expect(h.el("status").getAttribute("data-feedback")).toBe("success");
  h.el("price").value = "125";
  h.el("price").dispatchEvent(new h.w.Event("input"));
  expect(h.el("review").textContent).toBe("Save listing");
  expect(h.el("status").textContent).toContain("Changes not saved");
  h.dom.window.close();
});
test("release permissions are scoped and the bundled notice describes the real local-only guide", () => {
  const manifest = JSON.parse(read("manifest.json"));
  expect(manifest.permissions).toEqual(["activeTab","scripting","storage","sidePanel","alarms","contextMenus"]);
  expect(manifest.host_permissions).toEqual(["https://capcar.dev/*"]);
  expect(manifest.optional_permissions).toEqual(["notifications"]);
  expect(manifest.optional_host_permissions).toEqual(["https://*/*"]);
  expect(manifest.externally_connectable).toBeUndefined();
  expect(read("background.js")).toContain('accessLevel: "TRUSTED_CONTEXTS"');
  expect(read("privacy.html")).toContain("quick-start");
  expect(read("options.html")).toContain('href="privacy.html"');
});
