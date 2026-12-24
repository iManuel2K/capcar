// @vitest-environment node
import { test } from "vitest";
import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const dir = new URL("../offer-clipper/", import.meta.url);
const helper = readFileSync(new URL("clipper.js", dir), "utf8");
const popup = readFileSync(new URL("popup.js", dir), "utf8");
const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir)));
function context(extra = {}) {
  const ctx = vm.createContext({ URL, URLSearchParams, Intl, ...extra });
  vm.runInContext(helper, ctx);
  return ctx;
}
const pure = context();
test("uses active-tab scripts, local token storage and optional per-site handoff permission", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, [
    "activeTab",
    "scripting",
    "storage",
    "sidePanel",
    "alarms",
    "contextMenus",
  ]);
  assert.deepEqual(manifest.optional_permissions, ["notifications"]);
  assert.equal(manifest.side_panel.default_path, "panel.html");
  assert.deepEqual(manifest.host_permissions, ["https://capcar.dev/*"]);
  assert.deepEqual(manifest.optional_host_permissions, ["https://*/*"]);
  assert.deepEqual(manifest.content_scripts, [
    {
      matches: ["https://capcar.dev/*"],
      js: ["google-lens-bridge.js"],
      run_at: "document_idle",
    },
    {
      matches: ["https://capcar.dev/marketplace/clipper-connect*"],
      js: ["pair-bridge.js"],
      run_at: "document_idle",
    },
  ]);
  assert.equal(manifest.externally_connectable, undefined);
  for (const [size, path] of Object.entries(manifest.icons)) {
    const png = readFileSync(new URL(path, dir));
    assert.equal(png.readUInt32BE(16), Number(size));
    assert.equal(png.readUInt32BE(20), Number(size));
  }
});
for (const [input, expected] of [
  [
    "https://www.ebay.de/itm/123456789012?var=123456&tracking=secret#private",
    "https://www.ebay.de/itm/123456789012?var=123456",
  ],
  [
    "https://example.com/offer?var=123&session=secret#private",
    "https://example.com/offer",
  ],
  [
    "https://ebay.de/itm/123456789012?var=not-a-number",
    "https://ebay.de/itm/123456789012",
  ],
  [
    "https://ebay.de.example.com/path?var=123",
    "https://ebay.de.example.com/path",
  ],
]) {
  test("sanitizes " + input.split("?")[0], () => {
    assert.equal(pure.cleanListingUrl(input), expected);
  });
}
for (const input of [
  "http://example.com",
  "https://user:pass@example.com",
  "chrome://extensions",
  undefined,
  "https://example.com/" + "x".repeat(2048),
  "https://192.168.1.2/admin",
  "https://foo.localhost/",
  "https://foo.localhost./",
  "https://0.0.0.0/",
  "https://100.64.0.1/",
  "https://metadata.google.internal/",
  "https://172.16.2.1/",
  "https://[::1]/",
  "https://[::ffff:192.168.1.2]/",
  "https://2130706433/",
  "https://8.8.8.8/",
  "https://www.ebay.de:8443/itm/123",
  "https://foo.local/",
  "https://router.home.arpa/",
]) {
  test("rejects invalid or local link " + String(input).slice(0, 30), () => {
    assert.throws(() => pure.cleanListingUrl(input));
  });
}
test("only normalized draft details are transferred in fragment", () => {
  const target = new URL(
    pure.reviewUrl("https://example.com/offer?tracking=secret", {
      title: "  BMW  wheels ",
      currency: "eur",
      price: "99,99",
      shipping: "0",
      note: "secret",
    }),
  );
  assert.equal(target.origin, "https://capcar.dev");
  assert.equal(target.pathname, "/marketplace");
  assert.equal(target.search, "?view=saved");
  assert.deepEqual(
    Object.fromEntries(new URLSearchParams(target.hash.slice(1))),
    {
      offer: "https://example.com/offer",
      title: "BMW wheels",
      currency: "EUR",
      price: "99.99",
      shipping: "0",
    },
  );
});
test("never sends prices with unknown currency or invalid amounts", () => {
  for (const fields of [
    { price: "100", currency: "JPY" },
    { price: "1.00,00", currency: "EUR" },
    { price: "-1", currency: "EUR" },
    { price: "1000001", currency: "EUR" },
  ]) {
    assert.equal(
      new URLSearchParams(
        new URL(pure.reviewUrl("https://example.com/a", fields)).hash.slice(1),
      ).has("price"),
      false,
    );
  }
});
test("comparison sends only the selected search title", () => {
  const target = new URL(pure.comparisonUrl("  BMW  E90 & alloy wheels "));
  assert.equal(target.origin, "https://capcar.dev");
  assert.equal(target.searchParams.get("view"), "offers");
  assert.equal(target.searchParams.get("q"), "BMW E90 & alloy wheels");
  assert.equal(pure.comparisonUrl("ab"), "");
});
function metadata(nodes, tags = {}, title = "Fallback") {
  const ctx = context({
    location: { href: "https://example.com/offer" },
    document: {
      title,
      querySelectorAll: () => nodes.map((textContent) => ({ textContent })),
      querySelector: (selector) => {
        const name = selector.match(/"([^"]+)"/)?.[1];
        return tags[name] ? { getAttribute: () => tags[name] } : null;
      },
    },
  });
  return ctx.readListingMetadata();
}
const product = (offers) =>
  JSON.stringify({ "@type": "Product", name: "BMW E90 wheels", offers });
test("reads a single product JSON-LD quote", () => {
  const result = metadata([
    product({ "@type": "Offer", price: 299.99, priceCurrency: "EUR" }),
  ]);
  assert.equal(result.title, "BMW E90 wheels");
  assert.equal(result.price, "299.99");
  assert.equal(result.currency, "EUR");
});
test("reads nested car and structured meta fallback", () => {
  const result = metadata([
    JSON.stringify({
      "@graph": [
        {
          "@type": "Car",
          name: "BMW 318i",
          offers: { "@type": "Offer", price: "4200", priceCurrency: "EUR" },
        },
      ],
    }),
  ]);
  assert.equal(result.price, "4200");
  const fallback = metadata(["bad JSON"], {
    "og:title": "BMW seat",
    price: "170",
    priceCurrency: "EUR",
  });
  assert.equal(fallback.title, "BMW seat");
  assert.equal(fallback.price, "170");
  assert.equal(fallback.currency, "EUR");
});
test("uses a complete metadata quote when its price matches the offer without a currency", () => {
  const productWithoutCurrency = product({ "@type": "Offer", price: 250 });
  const result = metadata([productWithoutCurrency], {
    "product:price:amount": "250.00",
    "product:price:currency": "EUR",
  });
  assert.equal(result.price, "250.00");
  assert.equal(result.currency, "EUR");
  assert.equal(result.structuredQuote, false);

  for (const amount of ["260", "250,000"]) {
    const conflicting = metadata([productWithoutCurrency], {
      "product:price:amount": amount,
      "product:price:currency": "EUR",
    });
    assert.equal(conflicting.currency, "");
  }
});

test("does not accept multi-offer, aggregate or unrelated mixed metadata", () => {
  const meta = {
    "product:price:amount": "100",
    "product:price:currency": "EUR",
  };
  for (const nodes of [
    [
      product([
        { price: 100, priceCurrency: "EUR" },
        { price: 200, priceCurrency: "EUR" },
      ]),
    ],
    [
      product({
        "@type": "AggregateOffer",
        lowPrice: 100,
        highPrice: 200,
        price: 100,
      }),
    ],
    [product({ price: 100 }), product({ price: 200 })],
  ])
    assert.equal(metadata(nodes, meta).price, "");
  assert.equal(
    metadata([], { "product:price:amount": "100", "og:price:currency": "EUR" })
      .price,
    "",
  );
});
async function popupHarness(
  url = "https://example.com/offer?tracking=1",
  data = {},
  account = {},
) {
  let opened,
    closed = false,
    activeUrl = url,
    scriptCalls = 0,
    storageListener;
  const requests = [],
    events = [];
  const storage = {
    ...(account.token ? { capcarClipperToken: account.token } : {}),
  };
  const elements = new Map();
  function el(id) {
    if (!elements.has(id))
      elements.set(id, {
        value: "",
        textContent: "",
        disabled: true,
        handler: {},
        children: [],
        append(...nodes) {
          this.children.push(...nodes);
        },
        replaceChildren() {
          this.children = [];
        },
        addEventListener(event, fn) {
          this.handler[event] = fn;
        },
      });
    return elements.get(id);
  }
  const ctx = context({
    AbortSignal,
    Event,
    CustomEvent,
    document: {
      getElementById: el,
      addEventListener() {},
      createElement: (tag) => ({
        tag,
        children: [],
        append(...nodes) {
          this.children.push(...nodes);
        },
      }),
    },
    fetch: async (url, options) => {
      requests.push({ url, options });
      return account.fetch
        ? account.fetch(url, options)
        : new Response(
            JSON.stringify(
              url.endsWith("/save")
                ? { saved: true }
                : url.endsWith("/compare")
                  ? {
                      live: [
                        {
                          title: "eBay wheels",
                          url: "https://www.ebay.de/itm/123",
                          price: 250,
                          currency: "EUR",
                          shipping: 10,
                          retailer: "eBay",
                        },
                      ],
                      saved: [
                        {
                          entry: {
                            title: "Kleinanzeigen wheels",
                            url: "https://www.kleinanzeigen.de/s-anzeige/wheels/123-1-2",
                            price: 200,
                            currency: "EUR",
                            shipping: null,
                            retailer: "Kleinanzeigen",
                          },
                        },
                      ],
                      liveStatus: "live",
                      providers: [],
                    }
                  : { connected: true },
            ),
            { status: 200 },
          );
    },
    chrome: {
      storage: {
        onChanged: { addListener: (listener) => (storageListener = listener) },
        local: {
          get: async () => ({ ...storage }),
          set: async (data) => Object.assign(storage, data),
          remove: async (key) => {
            delete storage[key];
          },
          setAccessLevel: async () => {},
        },
      },
      tabs: {
        query: async () => [{ id: 7, url: activeUrl }],
        create: async ({ url }) => {
          opened = new URL(url);
        },
      },
      scripting: {
        executeScript: async () => {
          scriptCalls++;
          const result = typeof data === "function" ? data(activeUrl) : data;
          if (result.fail) throw Error();
          return [{ result: { url: activeUrl, ...result } }];
        },
      },
    },
    window: {
      capcarShopping: account.shopping,
      dispatchEvent: (event) => events.push(event),
      close: () => {
        closed = true;
      },
    },
  });
  vm.runInContext(popup, ctx);
  await new Promise(setImmediate);
  return {
    el,
    requests,
    events,
    storage,
    changeToken: async (newValue) => {
      const oldValue = storage.capcarClipperToken;
      if (newValue) storage.capcarClipperToken = newValue;
      else delete storage.capcarClipperToken;
      storageListener({ capcarClipperToken: { oldValue, newValue } }, "local");
      await new Promise(setImmediate);
    },
    connect: () => el("connect").handler.click(),
    disconnect: () => el("disconnect").handler.click(),
    submit: () => el("offer-form").handler.submit({ preventDefault() {} }),
    read: () => el("read").handler.click(),
    compare: () => el("compare").handler.click(),
    setUrl: (url) => {
      activeUrl = url;
    },
    opened: () => opened,
    closed: () => closed,
    scriptCalls: () => scriptCalls,
  };
}
test("popup reads only on click and hands draft off to CapCar", async () => {
  const h = await popupHarness(undefined, {
    title: "BMW wheels",
    price: "199.90",
    currency: "EUR",
  });
  assert.equal(h.scriptCalls(), 0);
  assert.equal(h.el("review").disabled, false);
  await h.read();
  assert.equal(h.scriptCalls(), 1);
  assert.equal(h.el("title").value, "BMW wheels");
  assert.equal(h.el("price").value, "199.90");
  h.el("shipping").value = "10";
  h.el("shipping").handler.input();
  assert.match(h.el("total").textContent, /209\.90/);
  await h.submit();
  assert.equal(h.closed(), true);
  assert.equal(
    new URLSearchParams(h.opened().hash.slice(1)).get("shipping"),
    "10",
  );
});
test("manual fallback survives a denied extraction and rejects a changed page", async () => {
  const h = await popupHarness(undefined, { fail: true });
  await h.read();
  assert.match(h.el("status").textContent, /manually/);
  assert.equal(h.el("review").disabled, false);
  h.setUrl("https://example.com/another");
  await h.submit();
  assert.equal(h.opened(), undefined);
  assert.equal(h.el("review").disabled, false);
});
test("popup comparison opens a search without saving the offer", async () => {
  const h = await popupHarness();
  h.el("title").value = "BMW E90 brakes";
  h.el("title").handler.input();
  await h.compare();
  assert.equal(h.opened().searchParams.get("q"), "BMW E90 brakes");
  assert.equal(h.opened().hash, "");
});

const accountToken = "cc_" + "a".repeat(43);
test("connected user saves directly without opening a tab", async () => {
  const h = await popupHarness(
    undefined,
    { title: "BMW wheels", price: "299.99", currency: "EUR" },
    { token: accountToken },
  );
  await h.read();
  await h.submit();
  assert.equal(h.opened(), undefined);
  assert.equal(h.closed(), false);
  const req = h.requests.find((r) => r.url.endsWith("/save"));
  assert.equal(req.options.headers.Authorization, "Bearer " + accountToken);
  assert.equal(req.options.credentials, "omit");
  assert.equal(JSON.parse(req.options.body).price, "299.99");
  assert.match(h.el("status").textContent, /Saved to your CapCar account/);
});
test("a delayed listing save never reports success for a newly paired account", async () => {
  let finishSave;
  const response = new Promise((resolve) => (finishSave = resolve));
  const replacement = "cc_" + "b".repeat(43);
  const h = await popupHarness(
    "https://www.ebay.de/itm/123456789012",
    { title: "BMW wheels", price: "299.99", currency: "EUR" },
    {
      token: accountToken,
      fetch: async (url) =>
        url.endsWith("/save") ? response : Response.json({ connected: true }),
    },
  );
  const saving = h.submit();
  await new Promise(setImmediate);
  assert.equal(
    h.requests.at(-1).options.headers.Authorization,
    "Bearer " + accountToken,
  );
  assert.match(h.el("status").textContent, /Saving to your account/);
  await h.changeToken(replacement);
  assert.equal(h.el("review").textContent, "Save listing");
  finishSave(Response.json({ saved: true, key: "old-account-offer" }));
  await saving;
  assert.equal(h.el("review").textContent, "Save listing");
  assert.match(h.el("status").textContent, /connection changed/i);
  assert.ok(!h.events.some((event) => event.type === "clipper-saved"));
  assert.equal(h.storage.capcarClipperToken, replacement);

  // Switching during the async listing check must not start a new save either.
  const saveCount = h.requests.filter((r) => r.url.endsWith("/save")).length;
  const retry = h.submit();
  await h.changeToken(accountToken);
  await retry;
  assert.equal(
    h.requests.filter((r) => r.url.endsWith("/save")).length,
    saveCount,
  );
  assert.match(h.el("status").textContent, /connection changed/i);
});
test("connects a scoped code and clears it only after revocation", async () => {
  const h = await popupHarness();
  h.el("token").value = accountToken;
  await h.connect();
  assert.equal(h.storage.capcarClipperToken, accountToken);
  assert.equal(h.el("token").value, "");
  await h.disconnect();
  assert.equal(h.storage.capcarClipperToken, undefined);
  assert.equal(h.requests.at(-1).options.method, "DELETE");
});
test("pairs through the CapCar approval tab and saves the reopened eBay listing", async () => {
  const local = {};
  const session = {};
  const tabId = 12;
  const id = "fixture-extension";
  let listen, approvalUrl, approvedHash, savedOffer;
  const storageArea = (state) => ({
    get: async (key) => ({ [key]: state[key] }),
    set: async (data) => Object.assign(state, data),
    remove: async (key) => delete state[key],
  });
  const fetchAccount = async (url, { method, headers, body }) => {
    const token = headers.Authorization.slice("Bearer ".length);
    assert.ok(approvedHash);
    assert.equal(
      createHash("sha256").update(token).digest("hex"),
      approvedHash,
    );
    if (url === "https://capcar.dev/api/clipper/session") {
      return Response.json({ connected: true });
    }
    assert.equal(url, "https://capcar.dev/api/clipper/save");
    assert.equal(method, "POST");
    savedOffer = JSON.parse(body);
    return Response.json({ saved: true, key: "fixture-saved-offer" });
  };
  vm.runInNewContext(readFileSync(new URL("pair-worker.js", dir), "utf8"), {
    URL,
    AbortSignal,
    TextEncoder,
    btoa,
    crypto: webcrypto,
    fetch: fetchAccount,
    chrome: {
      runtime: {
        id,
        getURL: (path) => `chrome-extension://${id}${path}`,
        onMessage: { addListener: (handler) => (listen = handler) },
      },
      storage: { local: storageArea(local), session: storageArea(session) },
      tabs: {
        create: async () => ({ id: tabId }),
        update: async (id, { url }) => {
          assert.equal(id, tabId);
          approvalUrl = new URL(url);
        },
      },
    },
  });
  const send = (message, sender) =>
    new Promise((resolve) =>
      assert.equal(listen(message, sender, resolve), true),
    );
  const started = await send(
    { type: "capcar-pair-start" },
    { id, url: `chrome-extension://${id}/popup.html` },
  );
  assert.equal(started.ok, true);
  assert.equal(approvalUrl.origin, "https://capcar.dev");
  assert.equal(approvalUrl.pathname, "/marketplace/clipper-connect");
  const sender = { id, url: approvalUrl.href, frameId: 0, tab: { id: tabId } };
  const nonce = new URLSearchParams(approvalUrl.hash.slice(1)).get("pair");
  const prepared = await send({ type: "capcar-pair-prepare", nonce }, sender);
  assert.equal(prepared.ok, true);
  approvedHash = prepared.hash;
  const completed = await send({ type: "capcar-pair-complete", nonce }, sender);
  assert.equal(completed.ok, true);
  assert.ok(local.capcarClipperToken);
  assert.deepEqual(session, {});

  const listing = "https://www.ebay.de/itm/123456789012";
  const h = await popupHarness(
    listing + "?tracking=fixture",
    { title: "BMW E90 wheels", price: "250.00", currency: "EUR" },
    { token: local.capcarClipperToken, fetch: fetchAccount },
  );
  assert.equal(savedOffer, undefined);
  await h.submit();
  assert.match(h.el("status").textContent, /Saved to your CapCar account/);
  assert.equal(savedOffer.url, listing);
  assert.equal(savedOffer.price, "250.00");
  assert.equal(savedOffer.currency, "EUR");
});
test("connected comparison renders live and private captured observations without redirect", async () => {
  const h = await popupHarness(undefined, {}, { token: accountToken });
  h.el("title").value = "BMW wheels";
  await h.compare();
  assert.equal(h.opened(), undefined);
  assert.equal(h.el("comparison-results").hidden, false);
  assert.ok(
    h
      .el("matches")
      .children.some((item) => item.textContent === "Your saved observations"),
  );
  assert.ok(
    h
      .el("matches")
      .children.some((item) =>
        item.children?.some(
          (child) => child.textContent === "Kleinanzeigen wheels",
        ),
      ),
  );
  assert.equal(JSON.parse(h.requests.at(-1).options.body).query, "BMW wheels");
});
test("expired token falls back to disconnected mode", async () => {
  const h = await popupHarness(
    undefined,
    {},
    {
      token: accountToken,
      fetch: async () =>
        new Response(JSON.stringify({ error: "Expired" }), { status: 401 }),
    },
  );
  assert.equal(h.storage.capcarClipperToken, undefined);
  assert.equal(h.el("account-badge").textContent, "Connect");
});
test("identifies known and unknown retailer domains without guessing affiliation", () => {
  assert.equal(pure.marketplaceLabel("www.kleinanzeigen.de"), "Kleinanzeigen");
  assert.equal(pure.marketplaceLabel("suchen.mobile.de"), "mobile.de");
  assert.equal(pure.marketplaceLabel("www.autoscout24.de"), "AutoScout24");
  assert.equal(pure.marketplaceLabel("www.amazon.de"), "Amazon");
  assert.equal(pure.marketplaceLabel("www.autodoc.de"), "AUTODOC");
  assert.equal(
    pure.marketplaceLabel("ebay.de.example.com"),
    "ebay.de.example.com",
  );
});
test("price risk is based on sufficient comparable currency observations, not fraud claims", () => {
  const items = [100, 110, 120, 130, 140].map((price) => ({
    price,
    currency: "EUR",
  }));
  assert.match(
    pure.priceComparisonHint(30, "EUR", items),
    /not evidence of fraud/,
  );
  assert.equal(pure.priceComparisonHint(30, "USD", items), "");
  assert.equal(pure.priceComparisonHint(30, "EUR", items.slice(0, 3)), "");
});

test("exact eBay item is read on open and only explicitly saved by its cleaned URL", async () => {
  const h = await popupHarness(
    "https://www.ebay.com/itm/178441887780?tracking=1",
    { title: "BMW 7 Series i7 X3 wheels", price: "2997.00", currency: "EUR" },
    { token: accountToken },
  );
  assert.equal(h.scriptCalls(), 1);
  assert.equal(h.el("title").value, "BMW 7 Series i7 X3 wheels");
  assert.equal(
    h.requests.filter(
      (r) => r.url.endsWith("/save") || r.url.endsWith("/compare"),
    ).length,
    0,
  );
  await h.submit();
  const req = h.requests.find((r) => r.url.endsWith("/save"));
  assert.equal(
    JSON.parse(req.options.body).url,
    "https://www.ebay.com/itm/178441887780",
  );
  await h.compare();
  assert.equal(
    JSON.parse(h.requests.find((r) => r.url.endsWith("/compare")).options.body)
      .query,
    "BMW 7 Series i7 X3 wheels",
  );
});

test("refreshing the side panel clears the previous listing's fitment part number", async () => {
  const first = "https://www.ebay.de/itm/123456789012";
  const second = "https://www.ebay.de/itm/234567890123";
  const h = await popupHarness(
    first,
    (url) => ({
      title: url === first ? "BMW E90 first part" : "BMW E90 second part",
      price: "30",
      currency: "EUR",
      partNumber: url === first ? "FIRST-123" : "SECOND-456",
    }),
    {
      shopping: {
        partNumber: (value) => value,
        directLinks() {},
        maybeCompare() {},
      },
    },
  );

  assert.equal(h.el("part-number").value, "FIRST-123");
  h.el("part-number").value = "MANUAL-789";
  await h.read();
  assert.equal(h.el("part-number").value, "MANUAL-789");

  h.setUrl(second);
  await h.read();
  assert.equal(h.el("part-number").value, "SECOND-456");

  h.setUrl("edge://newtab/");
  await h.read();
  assert.equal(h.el("part-number").value, "");
});

test("unsupported browser page has a compact empty state with no save action", async () => {
  const h = await popupHarness("edge://newtab/");
  assert.equal(h.el("listing-empty").hidden, false);
  assert.equal(h.el("review").hidden, true);
  assert.equal(h.el("offer-details").hidden, true);
  assert.equal(h.el("title-label").textContent, "Search parts");
  assert.equal(h.el("offer-form").hidden, true);
  h.el("show-manual-search").handler.click();
  assert.equal(h.el("offer-form").hidden, false);
  h.el("title").value = "BMW E90 wheels";
  h.el("title").handler.input();
  assert.equal(h.el("compare").disabled, false);
  await h.compare();
  assert.equal(h.opened().searchParams.get("q"), "BMW E90 wheels");
});

test("accepts valid localized decimal and grouped amounts, rejects malformed or excessive values", () => {
  for (const [raw, normalized] of [
    ["1.234,50", "1234.50"],
    ["1,000.50", "1000.50"],
    ["12,5", "12.5"],
    ["1.000.000,00", "1000000.00"],
    ["1,000,000.00", "1000000.00"],
    ["1 234,50", "1234.50"],
    ["1\u202f234,50", "1234.50"],
    ["1.234", "1234"],
    ["0", "0"],
  ])
    assert.equal(pure.normalizeAmount(raw), normalized, raw);
  for (const raw of [
    "1.23,45",
    "12,34.5",
    "1,23,456",
    "1.000.001",
    "1.000.000,01",
    "0.123",
    "1e3",
    "-20",
    "EUR 12",
    "1,234.567",
    "2.3.4",
  ])
    assert.equal(pure.normalizeAmount(raw), "", raw);
});

test("grouped amounts render a total and are normalized before direct save", async () => {
  const h = await popupHarness(
    "https://www.ebay.de/itm/123",
    { title: "BMW wheels", price: "1234.50", currency: "EUR" },
    { token: accountToken },
  );
  h.el("price").value = "1.234,50";
  h.el("shipping").value = "1,000.50";
  h.el("extraCosts").value = "12,5";
  h.el("price").handler.input();
  assert.equal(
    h.el("total").textContent,
    new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: "EUR",
    }).format(2247.5),
  );
  await h.submit();
  const posted = JSON.parse(
    h.requests.find((r) => r.url.endsWith("/save")).options.body,
  );
  assert.equal(posted.price, "1234.50");
  assert.equal(posted.shipping, "1000.50");
  assert.equal(posted.extraCosts, "12.5");
  h.el("shipping").value = "12,34.5";
  h.el("shipping").handler.input();
  assert.equal(h.el("total").textContent, "—");
  assert.match(h.el("total-note").textContent, /Check the entered amounts/);
});
