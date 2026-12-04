// @vitest-environment node
import { test, expect } from "vitest";
import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
const dir = new URL("../offer-clipper/", import.meta.url);
const text = (f) => readFileSync(new URL(f, dir), "utf8");
const tick = () => new Promise((resolve) => setTimeout(resolve, 10));
const token = "cc_" + "A".repeat(43),
  key = "a".repeat(64);
const clip = {
  offer_key: key,
  entry: {
    title: "E90 wheels",
    price: 99,
    currency: "EUR",
    shipping: 10,
    target: 90,
    url: "https://www.ebay.de/itm/123",
    history: [
      { price: 120, at: "2026-12-01T00:00:00Z" },
      { price: 99, at: "2026-12-04T00:00:00Z" },
    ],
  },
  extra_costs: null,
  watch_enabled: true,
};
test("real popup DOM supports independent search, side panel and scoped saved workspace", async () => {
  const dom = new JSDOM(text("popup.html"), {
    url: "https://example.com/popup.html",
    runScripts: "outside-only",
  });
  const w = dom.window,
    requests = [],
    opened = [];
  w.chrome = {
    tabs: {
      query: async () => [
        { id: 1, windowId: 4, url: "https://www.ebay.de/itm/123" },
      ],
      create: async (args) => opened.push(args),
    },
    storage: {
      local: {
        get: async () => ({ capcarClipperToken: token }),
        setAccessLevel: async () => {},
        set: async () => {},
        remove: async () => {},
      },
    },
    sidePanel: { open: async (args) => opened.push(args) },
    scripting: {
      executeScript: async () => [
        {
          result: {
            url: "https://www.ebay.de/itm/123",
            title: "E90 wheels",
            price: "99",
            currency: "EUR",
          },
        },
      ],
    },
    alarms: { clear: async () => {}, create: async () => {} },
    permissions: { request: async () => false },
  };
  w.AbortSignal = AbortSignal;
  w.fetch = async (url, opts) => {
    requests.push({ url, opts });
    let body = { connected: true };
    if (url.endsWith("/workspace"))
      body = {
        scopes: { garageAccess: true, aiAccess: false },
        offers: [clip],
        garage: {
          vehicles: [
            {
              id: "v1",
              make: "BMW",
              model: "318i",
              platform: "E90",
              productionYear: 2011,
            },
          ],
          builds: [
            {
              id: "b1",
              vehicleId: "v1",
              name: "Road setup",
              items: [
                {
                  id: "i1",
                  title: "Wheels",
                  estimatedCost: 500,
                  estimatedCostKnown: true,
                },
              ],
            },
          ],
        },
      };
    if (url.endsWith("/compare"))
      body = { saved: [clip], live: [], liveStatus: "unavailable" };
    if (url.endsWith("/watch")) body = { configured: true };
    if (url.endsWith("/build")) body = { queued: true };
    return { ok: true, json: async () => body };
  };
  w.eval(["clipper.js", "popup.js", "assistant.js"].map(text).join("\n"));
  await tick();
  const $ = (id) => w.document.getElementById(id);
  $("search-query").value = "BMW brakes";
  $("search-query").dispatchEvent(new w.Event("input"));
  $("compare").click();
  await tick();
  expect(
    requests.some(
      (x) =>
        x.url.endsWith("/compare") &&
        JSON.parse(x.opts.body).query === "BMW brakes",
    ),
  ).toBe(true);
  $("load-workspace").click();
  await tick();
  expect($("workspace-content").hidden).toBe(false);
  $("saved-select").value = key;
  $("saved-select").dispatchEvent(new w.Event("change"));
  expect($("saved-detail").textContent).toContain(
    "Recorded item-price history (2)",
  );
  $("garage-select").value = "v1";
  $("garage-select").dispatchEvent(new w.Event("change"));
  expect($("build-select").options.length).toBe(2);
  expect($("ai-review").disabled).toBe(true);
  $("watch-target").value = "80";
  $("watch-save").click();
  await tick();
  expect(
    requests.some(
      (x) => x.url.endsWith("/watch") && JSON.parse(x.opts.body).target === 80,
    ),
  ).toBe(true);
  dom.window.close();
});
test("side panel markup has identical controls and no duplicate ids", () => {
  for (const file of ["popup.html", "panel.html"]) {
    const dom = new JSDOM(text(file));
    const ids = [...dom.window.document.querySelectorAll("[id]")].map(
      (x) => x.id,
    );
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("garage-select");
    expect(ids).toContain("search-query");
    dom.window.close();
  }
});
