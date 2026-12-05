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

function setup(granted = true) {
  let listener;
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
    tabs: {
      create: vi.fn(async () => ({ id: 7 })),
      get: vi.fn(async (id) => ({ id, url: google, status: "complete" })),
      update: vi.fn(async () => {}),
      onRemoved: { addListener: vi.fn() },
    },
    scripting: { executeScript: vi.fn(async () => [{ result: "inserted" }]) },
  };
  const ctx = vm.createContext({
    chrome,
    URL,
    crypto: { randomUUID: () => nonce },
    Date,
    setTimeout: () => {},
  });
  vm.runInContext(worker, ctx);
  const sender = (path, tab) => ({
    id: "example",
    url: extension + path,
    tab: tab ? { id: tab } : undefined,
  });
  const send = (message, from) =>
    new Promise((resolve) => listener(message, from, resolve));
  return { ctx, chrome, send, sender };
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
    args: [image],
  });
});
function simulateUpload({
  wrongPage = false,
  alreadySelected = false,
  obscured = false,
} = {}) {
  const { ctx } = setup();
  const uploaded = [],
    events = [];
  let opened = false,
    now = 0;
  const control = (label) => ({
    disabled: false,
    getAttribute: (name) => (name === "aria-label" ? label : null),
    getBoundingClientRect: () => ({ x: 10, y: 10, width: 100, height: 30 }),
    contains: () => false,
    click: () => {
      opened = true;
    },
  });
  const search = control("Search by image"),
    upload = control("Upload a file");
  const input = {
    disabled: false,
    isConnected: true,
    files: alreadySelected ? [{ name: "other.jpg" }] : [],
    dispatchEvent: (e) => events.push(e.type),
  };
  Object.assign(ctx, {
    Date: { now: () => (now += 1000) },
    setTimeout: (fn) => fn(),
    location: {
      origin: wrongPage ? "https://example.com" : "https://www.google.com",
      pathname: "/imghp",
    },
    document: {
      querySelectorAll: (selector) =>
        selector === "button,[role=button]"
          ? opened
            ? [upload]
            : [search]
          : opened
            ? [input]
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
  expect(await result).toBe("inserted");
  expect(uploaded).toHaveLength(1);
  expect(uploaded[0].type).toBe("image/jpeg");
  expect(Buffer.from(await uploaded[0].arrayBuffer()).toString("base64")).toBe(
    image.split(",")[1],
  );
  expect(events).toEqual(["input", "change"]);
});
test.each([
  [{ wrongPage: true }, "wrong-page"],
  [{ alreadySelected: true }, "already-selected"],
  [{ obscured: true }, "unavailable"],
])(
  "does not insert on an unexpected, prefilled or obscured upload control: %j",
  async (options, expected) => {
    const { result, uploaded, events } = simulateUpload(options);
    expect(await result).toBe(expected);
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
