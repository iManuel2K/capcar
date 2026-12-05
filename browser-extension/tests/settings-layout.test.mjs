// @vitest-environment node
import { test, expect, vi } from "vitest";
import { JSDOM } from "jsdom";
import { readFileSync, existsSync } from "node:fs";
const dir = new URL("../offer-clipper/", import.meta.url);
const read = (name) => readFileSync(new URL(name, dir), "utf8");
const tick = () => new Promise((resolve) => setTimeout(resolve, 15));
const token = "cc_" + "A".repeat(43);

test("primary pages keep account setup in Settings and default Garage controls to hidden", () => {
  for (const file of ["popup.html", "panel.html"]) {
    const dom = new JSDOM(read(file));
    const doc = dom.window.document;
    expect(doc.querySelectorAll("#pair-account,#connect,#disconnect,#token").length).toBe(0);
    expect(doc.querySelector(".settings-link").getAttribute("href")).toBe("options.html");
    expect(doc.querySelector("#view-listing").textContent).toContain("Shopping");
    expect(doc.querySelector("#garage-select").closest("[data-garage-feature]").hidden).toBe(true);
    expect(doc.querySelector("#build-select").closest("[data-garage-feature]").hidden).toBe(true);
    expect(doc.querySelector("#lens-fitment").hidden).toBe(true);
    expect(doc.querySelector("#saved-select").closest("[data-garage-feature]")).toBeNull();
    expect(doc.querySelector("#retailer-links").closest("details").open).toBe(false);
    expect(doc.querySelector("#hover-settings").closest("details").open).toBe(false);
    dom.window.close();
  }
});
test("Settings connects, starts browser pairing, persists Garage preference, and revokes the scoped code", async () => {
  const dom = new JSDOM(read("options.html"), { url: "https://example.com/options.html", runScripts: "outside-only" });
  const w = dom.window, data = {};
  const el = (id) => w.document.getElementById(id);
  const request = vi.fn(async (url, init) => {
    expect(url).toBe("https://capcar.dev/api/clipper/session");
    expect(init.headers.Authorization).toBe("Bearer " + token);
    expect(init.credentials).toBe("omit");
    return { ok: true, json: async () => ({ connected: true }) };
  });
  const pair = vi.fn(async () => ({ ok: true }));
  w.AbortSignal = AbortSignal;
  w.fetch = request;
  w.chrome = {
    storage: { local: {
      get: async () => ({ ...data }), set: async (value) => Object.assign(data, value),
      remove: async (key) => { delete data[key]; }, setAccessLevel: async () => {},
    }},
    runtime: { sendMessage: pair },
    alarms: { clear: async () => {} },
  };
  const files = ["image-hover-shared.js", "shopping-shared.js", "research.js", "options.js"].filter((name) => existsSync(new URL(name, dir)));
  w.eval(files.map(read).join("\n"));
  await tick();
  expect(el("show-garage").checked).toBe(false);
  expect(request).not.toHaveBeenCalled();
  el("pair-account").click();
  await tick();
  expect(pair).toHaveBeenCalledExactlyOnceWith({ type: "capcar-pair-start" });
  el("show-garage").checked = true;
  el("show-garage").dispatchEvent(new w.Event("change"));
  await tick();
  expect(data.capcarShowGarage).toBe(true);
  expect(data.capcarClipperToken).toBeUndefined();
  el("token").value = token;
  el("connect").click();
  await tick();
  expect(data.capcarClipperToken).toBe(token);
  expect(el("token").value).toBe("");
  expect(el("connect-details").hidden).toBe(true);
  expect(el("disconnect").hidden).toBe(false);
  el("disconnect").click();
  await tick();
  expect(data.capcarClipperToken).toBeUndefined();
  expect(data.capcarShowGarage).toBe(true);
  expect(request.mock.calls.at(-1)[1].method).toBe("DELETE");
  expect(el("connect-details").hidden).toBe(false);
  dom.window.close();
});
test("popup applies the stored Garage toggle and clears selection when disabled", async () => {
  const dom = new JSDOM(read("popup.html"), { url: "https://example.com/popup.html", runScripts: "outside-only" });
  const w = dom.window, el = (id) => w.document.getElementById(id);
  let listener;
  w.chrome = {
    tabs: { query: async () => [{ id: 1, windowId: 1, url: "https://example.com/item" }] },
    storage: { local: { get: async () => ({ capcarShowGarage: true }), setAccessLevel: async () => {} },
      onChanged: { addListener: (fn) => { listener = fn; } } },
  };
  w.eval(["clipper.js","popup.js"].map(read).join("\n"));
  await tick();
  expect(el("garage-select").closest("[data-garage-feature]").hidden).toBe(false);
  const option = w.document.createElement("option");
  option.value = "vehicle-1";
  el("garage-select").append(option);
  el("garage-select").value = "vehicle-1";
  listener({ capcarShowGarage: { newValue: false } }, "local");
  expect(el("garage-select").closest("[data-garage-feature]").hidden).toBe(true);
  expect(el("garage-select").value).toBe("");
  expect(el("lens-fitment").hidden).toBe(true);
  dom.window.close();
});
