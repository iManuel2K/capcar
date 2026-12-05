// @vitest-environment node
import { test, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { JSDOM } from "jsdom";

const dir = new URL("../offer-clipper/", import.meta.url);
const worker = readFileSync(new URL("google-lens-worker.js", dir), "utf8");
const handoffPage = readFileSync(new URL("google-lens-page.js", dir), "utf8");
const html = readFileSync(new URL("google-lens.html", dir), "utf8");
const image = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2Q==";
const google = "https://www.google.com/imghp?hl=en";
const extension = "chrome-extension://example/";
const nonce = "f61522cd-6486-475c-a427-af9d223a6200";

function setup(granted = true, session = {}) {
  let listener,
    removed,
    clock = 100000;
  const chrome = {
    runtime: {
      id: "example",
      getURL: (path) => extension + path.replace(/^\//, ""),
      onMessage: {
        addListener: (fn) => {
          listener = fn;
        },
      },
    },
    permissions: { contains: vi.fn(async () => granted) },
    storage: {
      session: {
        get: vi.fn(async (key) =>
          key === null ? { ...session } : { [key]: session[key] },
        ),
        set: vi.fn(async (entries) => Object.assign(session, entries)),
        remove: vi.fn(async (keys) => {
          for (const key of [].concat(keys)) delete session[key];
        }),
      },
    },
    tabs: {
      create: vi.fn(async () => ({ id: 7 })),
      get: vi.fn(async (id) => ({ id, url: google, status: "complete" })),
      update: vi.fn(async (id) => ({ id, url: google, status: "complete" })),
      onRemoved: {
        addListener: vi.fn((fn) => {
          removed = fn;
        }),
      },
    },
    scripting: {
      executeScript: vi.fn(async () => [
        {
          result: {
            status: "inserted",
            counts: {
              search: 1,
              upload: 1,
              namedInputs: 1,
              imageInputs: 1,
              opened: true,
            },
          },
        },
      ]),
    },
  };
  const ctx = vm.createContext({
    chrome,
    URL,
    crypto: { randomUUID: () => nonce },
    Date: { now: () => clock },
    // Advance bounded poll waits immediately, but not the stage expiry timer.
    setTimeout: (fn, ms) => {
      if (ms < 60000) {
        clock += ms;
        queueMicrotask(fn);
      }
    },
    console: { info: vi.fn() },
  });
  vm.runInContext(worker, ctx);
  const sender = (path, tab) => ({
    id: "example",
    url: extension + path,
    tab: tab ? { id: tab } : undefined,
  });
  const send = (message, from) =>
    new Promise((resolve) => listener(message, from, resolve));
  return {
    ctx,
    chrome,
    send,
    sender,
    session,
    removed: (id) => removed(id),
    now: () => clock,
  };
}
test("one-use local crop handoff contains no image in URL and rejects untrusted senders", async () => {
  const { chrome, send, sender } = setup();
  expect(
    await send(
      { type: "google-lens-stage", image },
      { id: "external", url: "https://example.com" },
    ),
  ).toEqual({ status: "invalid" });
  expect(
    await send(
      { type: "google-lens-stage", image: "data:image/png;base64,abc" },
      sender("popup.html"),
    ),
  ).toEqual({ status: "invalid" });
  expect(
    await send({ type: "google-lens-stage", image }, sender("popup.html")),
  ).toEqual({ status: "opened" });
  expect(chrome.tabs.create).toHaveBeenCalledWith({
    active: true,
    url: extension + "google-lens.html#" + nonce,
  });
  expect(
    await send(
      { type: "google-lens-take", nonce },
      sender("google-lens.html#other", 6),
    ),
  ).toEqual({ status: "invalid" });
  expect(
    await send(
      { type: "google-lens-take", nonce },
      sender("google-lens.html", 6),
    ),
  ).toEqual({ status: "ready", image });
  expect(
    await send(
      { type: "google-lens-take", nonce },
      sender("google-lens.html", 6),
    ),
  ).toEqual({ status: "expired" });
});
test("no permission means no Google tab or screenshot injection", async () => {
  const { chrome, send, sender } = setup(false);
  expect(
    await send(
      { type: "google-lens-upload", image },
      sender("google-lens.html", 6),
    ),
  ).toEqual({ status: "permission" });
  expect(chrome.tabs.create).not.toHaveBeenCalled();
  expect(chrome.scripting.executeScript).not.toHaveBeenCalled();
});
test("granted handoff opens dedicated Google tab and passes exactly selected JPEG", async () => {
  const { chrome, send, sender } = setup();
  expect(
    await send(
      { type: "google-lens-upload", image },
      sender("google-lens.html", 6),
    ),
  ).toEqual({ status: "inserted", tabId: 7 });
  expect(chrome.tabs.create).toHaveBeenCalledWith({
    url: google,
    active: true,
  });
  expect(chrome.scripting.executeScript).toHaveBeenCalledWith({
    target: { tabId: 7 },
    func: expect.any(Function),
    args: [image, 12000],
  });
});
function simulateUpload({
  wrongPage = false,
  alreadySelected = false,
  obscured = false,
  localized = false,
  fallback = false,
  ambiguous = false,
  unrelated = false,
} = {}) {
  const { ctx } = setup();
  const uploaded = [],
    events = [];
  let opened = false,
    now = 0;
  const control = (label) => ({
    disabled: false,
    getAttribute: (name) =>
      name === (localized ? "title" : "aria-label") ? label : null,
    getBoundingClientRect: () => ({ x: 10, y: 10, width: 100, height: 30 }),
    contains: () => false,
    click: () => {
      opened = true;
    },
  });
  const search = control(
      localized ? "Suche anhand von Bildern" : "Search by image",
    ),
    upload = control(localized ? "lade eine Datei hoch" : "Upload a file");
  const input = {
    disabled: false,
    isConnected: true,
    getAttribute: (name) =>
      name === "name"
        ? fallback
          ? "image-file"
          : "encoded_image"
        : name === "accept"
          ? "image/avif,image/bmp,image/heic,image/heif,image/jpeg,image/png,image/tiff,image/webp,.heic,.heif"
          : null,
    files: alreadySelected ? [{ name: "other.jpg" }] : [],
    dispatchEvent: (e) => events.push(e.type),
  };
  upload.closest = () => ({
    contains: (el) => !unrelated && (el === input || ambiguous),
  });
  Object.assign(ctx, {
    Date: { now: () => (now += 1000) },
    setTimeout: (fn) => fn(),
    location: {
      origin: wrongPage ? "https://example.com" : "https://www.google.com",
      pathname: "/imghp",
    },
    document: {
      querySelectorAll: (selector) =>
        selector.startsWith("button,")
          ? opened
            ? [upload]
            : [search]
          : opened
            ? ambiguous
              ? [input, { ...input, files: [] }]
              : [input]
            : [],
      elementFromPoint: () => (obscured ? {} : opened ? upload : search),
    },
    atob,
    Uint8Array,
    File,
    Event,
    DataTransfer: class {
      files = [];
      items = {
        add: (file) => {
          this.files.push(file);
          uploaded.push(file);
        },
      };
    },
  });
  return {
    result: vm.runInContext(
      "insertGoogleLensCrop(" + JSON.stringify(image) + ")",
      ctx,
    ),
    uploaded,
    events,
  };
}
test("opens visible image search, inserts the exact file and triggers native change once", async () => {
  const { result, uploaded, events } = simulateUpload();
  expect(await result).toMatchObject({
    status: "inserted",
    counts: {
      search: 0,
      upload: 1,
      namedInputs: 1,
      imageInputs: 1,
      opened: true,
    },
  });
  expect(uploaded).toHaveLength(1);
  expect(uploaded[0].type).toBe("image/jpeg");
  expect(Buffer.from(await uploaded[0].arrayBuffer()).toString("base64")).toBe(
    image.split(",")[1],
  );
  expect(events).toEqual(["input", "change"]);
});
test.each([
  [{ wrongPage: true }, "wrong-page"],
  [{ ambiguous: true }, "not-ready"],
  [{ fallback: true, unrelated: true }, "not-ready"],
  [{ alreadySelected: true }, "already-selected"],
  [{ obscured: true }, "not-ready"],
])(
  "does not insert on an unexpected, prefilled or obscured upload control: %j",
  async (options, expected) => {
    const { result, uploaded, events } = simulateUpload(options);
    expect(await result).toMatchObject({ status: expected });
    expect(uploaded).toHaveLength(0);
    expect(events).toHaveLength(0);
  },
);
test.each([false, true])(
  "handoff page asks only on first use (permission already granted: %s)",
  async (granted) => {
    const dom = new JSDOM(html, {
      url: extension + "google-lens.html#" + nonce,
      runScripts: "outside-only",
    });
    const w = dom.window;
    const send = vi.fn(async (msg) =>
      msg.type === "google-lens-take"
        ? { status: "ready", image }
        : { status: "inserted", tabId: 7 },
    );
    const request = vi.fn(async () => true);
    w.chrome = {
      runtime: { sendMessage: send },
      permissions: { contains: async () => granted, request },
    };
    w.eval(handoffPage);
    await new Promise((r) => setTimeout(r, 10));
    const allow = w.document.getElementById("google-allow");
    expect(allow.hidden).toBe(granted);
    if (!granted) {
      expect(send).toHaveBeenCalledTimes(1);
      allow.click();
      await new Promise((r) => setTimeout(r, 10));
      expect(request).toHaveBeenCalledTimes(1);
    } else expect(request).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledWith({ type: "google-lens-upload", image });
    expect(w.document.getElementById("google-status").textContent).toContain(
      "Image inserted",
    );
    dom.window.close();
  },
);

test("website stage accepts only the top-level CapCar Marketplace content script", async () => {
  const { chrome, send } = setup();
  const message = { type: "google-lens-stage-from-site", image };
  const sender = {
    id: "example",
    url: "https://capcar.dev/marketplace?view=lens",
    frameId: 0,
    tab: { id: 6 },
  };
  for (const invalid of [
    { ...sender, url: "https://capcar.dev.evil.example/marketplace" },
    { ...sender, url: "https://capcar.dev/account" },
    { ...sender, id: "external" },
    { ...sender, frameId: 1 },
    { ...sender, tab: { id: 6, incognito: true } },
  ])
    expect(await send(message, invalid)).toEqual({ status: "invalid" });
  expect(chrome.tabs.create).not.toHaveBeenCalled();
  expect(await send(message, sender)).toEqual({ status: "opened" });
  expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
});

test("site bridge ignores programmatic clicks and other pages, handing off only the visible selected preview", async () => {
  const source = readFileSync(new URL("google-lens-bridge.js", dir), "utf8");
  const dom = new JSDOM(
    '<section data-capcar-lens-panel><img data-capcar-lens-preview src="' +
      image +
      '"><button data-capcar-google-lens="test"><span>Search</span></button></section><img src="data:image/jpeg;base64,OTHER">',
    { url: "https://capcar.dev/", runScripts: "outside-only" },
  );
  const w = dom.window;
  const messages = [];
  const send = vi.fn(async () => ({ status: "opened" }));
  w.chrome = { runtime: { sendMessage: send } };
  w.postMessage = (data, origin) => messages.push({ data, origin });
  const original = w.document.addEventListener.bind(w.document);
  let click;
  w.document.addEventListener = (type, fn, ...args) => {
    if (type === "click") click = fn;
    original(type, fn, ...args);
  };
  w.eval(source);
  expect(
    w.document.documentElement.getAttribute("data-capcar-google-lens-bridge"),
  ).toBe("1");
  const button = w.document.querySelector("button");
  click({ isTrusted: true, target: button });
  expect(send).not.toHaveBeenCalled();
  w.history.pushState(null, "", "/marketplace?view=lens");
  button.click(); // Real browser programmatic click has isTrusted false.
  expect(send).not.toHaveBeenCalled();
  button.disabled = true;
  click({ isTrusted: true, target: button });
  expect(send).not.toHaveBeenCalled();
  button.disabled = false;
  click({ isTrusted: true, target: button.querySelector("span") });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(send).toHaveBeenCalledExactlyOnceWith({
    type: "google-lens-stage-from-site",
    image,
  });
  expect(messages).toEqual([
    {
      data: { type: "capcar-google-lens-status", id: "test", status: "opened" },
      origin: "https://capcar.dev",
    },
  ]);
  dom.window.close();
});

test("German title labels and a unique image-only field inside the upload dialog work without exact encoded_image name", async () => {
  const { result, uploaded } = simulateUpload({
    localized: true,
    fallback: true,
  });
  expect(await result).toMatchObject({
    status: "inserted",
    counts: { upload: 1, namedInputs: 0, imageInputs: 1 },
  });
  expect(uploaded).toHaveLength(1);
});

test("recognizes actual Lens navigation but not a cookie, sign-in or ordinary search redirect", async () => {
  const { chrome, send, sender, ctx } = setup();
  chrome.tabs.get.mockImplementation(async (id) => ({
    id,
    status: "complete",
    url:
      id === 7 && chrome.scripting.executeScript.mock.calls.length
        ? "https://www.google.com/search?udm=26&vsrid=fixture"
        : google,
  }));
  expect(
    await send(
      { type: "google-lens-upload", image },
      sender("google-lens.html", 6),
    ),
  ).toEqual({ status: "submitted", tabId: 7 });
  expect(chrome.scripting.executeScript).toHaveBeenCalledTimes(1);
  for (const url of [
    "https://consent.google.com/m",
    "https://accounts.google.com/signin",
    "https://www.google.com/search?q=car",
    "https://evil.example/search?udm=26",
    "https://www.google.com/imghp",
    "https://www.google.com.evil.example/search?udm=26",
  ])
    expect(ctx.isGoogleLensResult(url)).toBe(false);
  expect(
    ctx.isGoogleLensResult("https://lens.google.com/search?p=fixture"),
  ).toBe(true);
  // Only counts & outcomes, never image or URL, are logged.
  const logs = JSON.stringify(ctx.console.info.mock.calls);
  expect(logs).toContain("namedInputs");
  expect(logs).not.toContain(image);
  expect(logs).not.toContain("vsrid=fixture");
});

test("can wait beyond 18 seconds for user consent and has a bounded 60 second timeout", async () => {
  const first = setup();
  let checks = 0;
  first.chrome.tabs.get.mockImplementation(async (id) => ({
    id,
    status: "complete",
    url: id === 7 && ++checks <= 35 ? undefined : google,
  }));
  expect(
    await first.send(
      { type: "google-lens-upload", image },
      first.sender("google-lens.html", 6),
    ),
  ).toEqual({ status: "inserted", tabId: 7 });
  expect(first.now()).toBeGreaterThan(118000);
  expect(first.chrome.scripting.executeScript).toHaveBeenCalledTimes(1);
  const second = setup();
  second.chrome.tabs.get.mockImplementation(async (id) => ({
    id,
    status: "complete",
    url: id === 7 ? undefined : google,
  }));
  expect(
    await second.send(
      { type: "google-lens-upload", image },
      second.sender("google-lens.html", 6),
    ),
  ).toEqual({ status: "timeout", tabId: 7 });
  expect(second.now()).toBeGreaterThanOrEqual(160000);
  expect(second.now()).toBeLessThan(161000);
  expect(second.chrome.scripting.executeScript).not.toHaveBeenCalled();
});

test("return-to-Google survives worker restart using session-only tab IDs, then removes closed mapping", async () => {
  const a = setup();
  await a.send(
    { type: "google-lens-upload", image },
    a.sender("google-lens.html", 6),
  );
  expect(a.session["capcarGoogleLensTab:6"]).toMatchObject({ tabId: 7 });
  expect(JSON.stringify(a.session)).not.toContain(image);
  const b = setup(true, a.session);
  expect(
    await b.send(
      { type: "google-lens-focus" },
      b.sender("google-lens.html", 6),
    ),
  ).toEqual({ status: "focused" });
  expect(b.chrome.tabs.update).toHaveBeenCalledWith(7, { active: true });
  b.removed(7);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(a.session["capcarGoogleLensTab:6"]).toBeUndefined();
  expect(
    await b.send(
      { type: "google-lens-focus" },
      b.sender("google-lens.html", 6),
    ),
  ).toEqual({ status: "unavailable" });
});

test("explicit retry reuses the prior Google Images tab instead of creating another", async () => {
  const a = setup();
  await a.send(
    { type: "google-lens-upload", image },
    a.sender("google-lens.html", 6),
  );
  const b = setup(true, a.session);
  expect(
    await b.send(
      { type: "google-lens-upload", image },
      b.sender("google-lens.html", 6),
    ),
  ).toMatchObject({ status: "inserted", tabId: 7 });
  expect(b.chrome.tabs.create).not.toHaveBeenCalled();
  expect(b.chrome.tabs.update).toHaveBeenCalledWith(7, { active: true });
});

test.each([
  ["submitted", "results page opened", true],
  ["inserted", "has not confirmed a results page", true],
  ["timeout", "press Try again", false],
  ["unconfirmed", "Automatic search was not confirmed", false],
])(
  "handoff page distinguishes %s and keeps manual fallback visible",
  async (outcome, message, retryHidden) => {
    const dom = new JSDOM(html, {
      url: extension + "google-lens.html#" + nonce,
      runScripts: "outside-only",
    });
    const w = dom.window;
    w.chrome = {
      runtime: {
        sendMessage: async (msg) =>
          msg.type === "google-lens-take"
            ? { status: "ready", image }
            : { status: outcome, tabId: 7 },
      },
      permissions: { contains: async () => true },
    };
    w.eval(handoffPage);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const $ = (id) => w.document.getElementById(id);
    expect($("google-status").textContent).toContain(message);
    expect($("google-fallback").open).toBe(true);
    expect($("google-fallback").hidden).toBe(false);
    expect($("google-focus").hidden).toBe(false);
    expect($("google-retry").hidden).toBe(retryHidden);
    dom.window.close();
  },
);

test("same-page consent overlays can clear within the 60 second budget without duplicating an insertion", async () => {
  const a = setup();
  let attempts = 0;
  a.chrome.scripting.executeScript.mockImplementation(async () => [
    {
      result: {
        status: ++attempts <= 30 ? "not-ready" : "inserted",
        counts: {
          search: 0,
          upload: 0,
          namedInputs: 0,
          imageInputs: 0,
          opened: false,
        },
      },
    },
  ]);
  expect(
    await a.send(
      { type: "google-lens-upload", image },
      a.sender("google-lens.html", 6),
    ),
  ).toEqual({ status: "inserted", tabId: 7 });
  expect(a.now()).toBeGreaterThan(118000);
  expect(attempts).toBe(31);
});

test("ambiguous script failure does not trigger a second image insertion", async () => {
  const a = setup();
  a.chrome.scripting.executeScript.mockRejectedValue(
    new Error("execution interrupted"),
  );
  expect(
    await a.send(
      { type: "google-lens-upload", image },
      a.sender("google-lens.html", 6),
    ),
  ).toEqual({ status: "unconfirmed", tabId: 7 });
  expect(a.chrome.scripting.executeScript).toHaveBeenCalledTimes(1);
});
