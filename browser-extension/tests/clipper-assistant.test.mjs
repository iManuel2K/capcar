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
    opened = [],
    offers = [];
  let storedToken = token;
  const storageListeners = [];
  w.chrome = {
    tabs: {
      query: async () => [
        { id: 1, windowId: 4, url: "https://www.ebay.de/itm/123" },
      ],
      create: async (args) => opened.push(args),
    },
    storage: {
      onChanged: { addListener: (listener) => storageListeners.push(listener) },
      local: {
        get: async () => ({ capcarClipperToken: storedToken }),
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
    if (url.endsWith("/save")) {
      offers.push(clip);
      body = { saved: true, key };
    }
    if (url.endsWith("/workspace"))
      body = {
        scopes: { garageAccess: true, aiAccess: false },
        offers,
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
  expect($("workspace-content").hidden).toBe(true);
  $("review").click();
  await tick();
  expect($("status").textContent).toContain("Saved to your CapCar account");
  $("load-workspace").click();
  await tick();
  expect($("workspace-content").hidden).toBe(false);
  expect($("saved-select").value).toBe(key);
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
  $("saved-select").value = "";
  $("saved-select").dispatchEvent(new w.Event("change"));
  $("load-workspace").click();
  await tick();
  expect($("saved-select").value).toBe("");
  // Another extension view can disconnect while this panel stays open.
  storedToken = undefined;
  for (const listener of storageListeners)
    listener({ capcarClipperToken: { oldValue: token } }, "local");
  await tick();
  expect($("account-badge").textContent).toBe("Connect");
  expect($("workspace-content").hidden).toBe(true);
  expect($("saved-select").options.length).toBe(1);
  expect($("garage-select").options.length).toBe(1);
  expect($("review").textContent).toContain("Review listing");
  // Re-pairing from the other view restores the correct save action, not old data.
  const replacement = "cc_" + "B".repeat(43);
  storedToken = replacement;
  for (const listener of storageListeners)
    listener({ capcarClipperToken: { newValue: replacement } }, "local");
  await tick();
  expect($("account-badge").textContent).toBe("Connected");
  expect($("review").textContent).toBe("Save listing");
  expect($("workspace-content").hidden).toBe(true);
  expect(requests.at(-1).opts.headers.Authorization).toBe(
    "Bearer " + replacement,
  );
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

test("Parts Lens sends only a selected crop after consent and clears it on disconnect", async () => {
  const dom = new JSDOM(text("popup.html"), {
    url: "https://example.com/popup.html",
    runScripts: "outside-only",
  });
  const w = dom.window,
    requests = [],
    handoffs = [];
  const token = "cc_" + "A".repeat(43);
  w.chrome = {
    runtime: {
      sendMessage: async (message) => {
        handoffs.push(message);
        return { status: "opened" };
      },
    },
    tabs: {
      query: async () => [
        { id: 1, windowId: 4, url: "https://example.com/car.jpg" },
      ],
      captureVisibleTab: async () => "data:image/jpeg;base64,SCREENSHOT",
      create: async () => {},
    },
    storage: {
      local: {
        get: async () => ({ capcarClipperToken: token }),
        setAccessLevel: async () => {},
        set: async () => {},
        remove: async () => {},
      },
    },
    scripting: {
      executeScript: async () => [
        { result: { url: "https://example.com/car.jpg", title: "Car" } },
      ],
    },
    alarms: { clear: async () => {}, create: async () => {} },
  };
  w.AbortSignal = AbortSignal;
  w.Image = class {
    constructor() {
      this.naturalWidth = 1200;
      this.naturalHeight = 800;
    }
    async decode() {}
  };
  const draw = w.HTMLCanvasElement.prototype;
  draw.getContext = () => ({ fillRect() {}, drawImage() {} });
  draw.toDataURL = () => "data:image/jpeg;base64,ONLYCROP";
  w.HTMLMediaElement.prototype.pause = () => {};
  w.HTMLMediaElement.prototype.load = () => {};
  w.fetch = async (url, options) => {
    requests.push({ url, options });
    return {
      ok: true,
      json: async () =>
        url.endsWith("/workspace")
          ? { scopes: { garageAccess: false, aiAccess: true }, offers: [] }
          : url.endsWith("/visual-search")
            ? {
                source: "ebay",
                checkedAt: "2026-12-04T12:00:00.000Z",
                items: [
                  {
                    title: "Visual fixture wheel",
                    price: 220,
                    currency: "EUR",
                    shipping: null,
                    url: "https://www.ebay.de/itm/123",
                    affiliate: false,
                  },
                ],
              }
            : url.endsWith("/parts-lens")
              ? {
                  provider: "gemini",
                  review: {
                    summary: "Wheel",
                    findings: [
                      {
                        name: "Alloy wheel",
                        frames: [1],
                        confidence: "likely",
                        evidence: "Spokes",
                        markings: "",
                        alternatives: "Similar wheels",
                        checks: ["Check dimensions"],
                      },
                    ],
                    limitations: ["No fitment"],
                  },
                }
              : { connected: true },
    };
  };
  w.eval(
    ["clipper.js", "popup.js", "assistant.js", "capture.js", "lens.js"]
      .map(text)
      .join("\n"),
  );
  const $ = (id) => w.document.getElementById(id);
  await tick();
  expect($("lens-view").hidden).toBe(true);
  $("view-lens").click();
  expect($("listing-view").hidden).toBe(true);
  expect($("lens-view").hidden).toBe(false);
  $("lens-capture-tab").click();
  await tick();
  expect($("lens-crop").hidden).toBe(false);
  // Keyboard-operable percentage fallback works and selected preview remains local.
  $("lens-crop-w").value = "45";
  $("lens-crop-w").dispatchEvent(new w.Event("input"));
  expect($("lens-selection").style.width).toBe("45%");
  const stage = $("lens-source-stage");
  stage.getBoundingClientRect = () => ({
    left: 10,
    top: 20,
    width: 200,
    height: 100,
  });
  const pointer = (type, x, y) => {
    const event = new w.MouseEvent(type, {
      clientX: x,
      clientY: y,
      button: 0,
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(event, "pointerId", { value: 1 });
    stage.dispatchEvent(event);
  };
  pointer("pointerdown", 30, 30);
  pointer("pointermove", 130, 80);
  pointer("pointerup", 130, 80);
  expect($("lens-crop-x").value).toBe("10.00");
  expect($("lens-crop-w").value).toBe("50.00");
  expect($("lens-crop-h").value).toBe("50.00");
  expect(requests.filter((r) => r.url.endsWith("/parts-lens"))).toHaveLength(0);
  $("lens-crop-add").click();
  expect($("lens-count").textContent).toBe("1 / 4 images");
  expect($("lens-crop").hidden).toBe(true);
  expect($("lens-more-region").hidden).toBe(false);
  expect($("lens-scan").disabled).toBe(true);
  expect($("lens-visual-run").disabled).toBe(true);
  expect($("lens-visual-download").getAttribute("href")).toBe(
    "data:image/jpeg;base64,ONLYCROP",
  );
  expect($("lens-google").disabled).toBe(false);
  expect($("lens-google").closest("details")).toBeNull();
  expect(handoffs).toHaveLength(0);
  $("lens-google").click();
  await tick();
  expect(handoffs).toEqual([
    { type: "google-lens-stage", image: "data:image/jpeg;base64,ONLYCROP" },
  ]);
  expect($("lens-visual-consent").checked).toBe(false);
  $("lens-visual-consent").click();
  $("lens-visual-run").click();
  await tick();
  const visual = requests.find((r) => r.url.endsWith("/visual-search"));
  expect(JSON.parse(visual.options.body)).toEqual({
    consent: true,
    image: "data:image/jpeg;base64,ONLYCROP",
  });
  expect($("lens-visual-results").textContent).toContain(
    "Visual fixture wheel",
  );
  expect(requests.filter((r) => r.url.endsWith("/parts-lens"))).toHaveLength(0);
  expect($("lens-visual-consent").checked).toBe(false);
  expect($("lens-scan").disabled).toBe(true);
  $("lens-target").value = "BMW E90 2011";
  $("lens-target").dispatchEvent(new w.Event("input"));
  $("lens-consent").click();
  $("lens-scan").click();
  await tick();
  const scan = requests.find((r) => r.url.endsWith("/parts-lens"));
  expect(JSON.parse(scan.options.body)).toEqual({
    consent: true,
    locale: "en",
    frames: [{ image: "data:image/jpeg;base64,ONLYCROP" }],
    target: "BMW E90 2011",
  });
  expect($("lens-results").textContent).toContain("Alloy wheel");
  expect($("lens-consent").checked).toBe(false);

  // Native screenshot fallback: an explicitly pasted local image opens the
  // editor rather than transmitting/capturing it automatically.
  const revoked = [];
  w.URL.createObjectURL = () => "blob:local-screenshot";
  w.URL.revokeObjectURL = (url) => revoked.push(url);
  const pasted = new w.File(["fixture"], "screen.png", { type: "image/png" });
  const paste = new w.Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(paste, "clipboardData", { value: { files: [pasted] } });
  $("lens-paste").dispatchEvent(paste);
  await tick();
  expect($("lens-crop").hidden).toBe(false);
  expect($("lens-source-preview").getAttribute("src")).toBe(
    "blob:local-screenshot",
  );
  expect(requests.filter((r) => r.url.endsWith("/parts-lens"))).toHaveLength(1);
  // Regression: Google is available directly after paste, without adding it.
  expect($("lens-crop-google").disabled).toBe(false);
  expect($("lens-crop-google").closest("details")).toBeNull();
  expect(handoffs).toHaveLength(1);
  draw.toDataURL = () => "data:image/jpeg;base64,PASTEDCROP";
  $("lens-crop-w").value = "40";
  $("lens-crop-w").dispatchEvent(new w.Event("input"));
  $("lens-crop-google").click();
  await tick();
  expect(handoffs.at(-1)).toEqual({
    type: "google-lens-stage",
    image: "data:image/jpeg;base64,PASTEDCROP",
  });
  expect($("lens-count").textContent).toBe("1 / 4 images");
  $("lens-crop-add").click();
  expect($("lens-count").textContent).toBe("2 / 4 images");
  expect($("lens-visual-frame").value).toBe("1");
  expect($("lens-scan").disabled).toBe(true);
  w.dispatchEvent(new w.Event("clipper-disconnected"));
  expect(revoked).toContain("blob:local-screenshot");
  expect($("lens-count").textContent).toBe("0 / 4 images");
  expect($("lens-results").textContent).toBe("");
  dom.window.close();
});

test("popup has a fixed intrinsic size, separate from responsive side panel", () => {
  const popup = new JSDOM(text("popup.html"));
  const panel = new JSDOM(text("panel.html"));
  expect(
    popup.window.document.documentElement.classList.contains("clipper-popup"),
  ).toBe(true);
  expect(
    panel.window.document.documentElement.classList.contains("clipper-panel"),
  ).toBe(true);
  expect(text("popup.css")).toMatch(
    /html\.clipper-popup\s*\{[^}]*min-width:\s*332px/,
  );
  expect(text("popup.css")).not.toContain("max-width: 100vw");
  expect(text("popup.css")).toContain("@media (max-width: 260px)");
  popup.window.close();
  panel.window.close();
});
