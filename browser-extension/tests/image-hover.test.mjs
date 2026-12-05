// @vitest-environment node
import { test, expect, vi } from "vitest";
import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const dir = new URL("../offer-clipper/", import.meta.url);
const text = (name) => readFileSync(new URL(name, dir), "utf8");
const image = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2Q==";
const nonce = "f61522cd-6486-475c-a427-af9d223a6200";
const site = "https://www.ebay.de/itm/123";
const pattern = "https://www.ebay.de/*";
const source = "https://i.ebayimg.com/images/wheel.jpg?size=large";
const tick = () => new Promise((resolve) => setTimeout(resolve, 10));

function workerHarness({ permission = true, registered = true } = {}) {
  let listener, onMenu, onInstall;
  const chrome = {
    runtime: {
      id: "fixture",
      getURL: (path) => "chrome-extension://fixture/" + path.replace(/^\//, ""),
      onMessage: { addListener: (fn) => (listener = fn) },
      onInstalled: { addListener: (fn) => (onInstall = fn) },
    },
    permissions: { contains: vi.fn(async () => permission) },
    scripting: {
      getRegisteredContentScripts: vi.fn(async ({ ids }) =>
        registered ? [{ id: ids[0], matches: [pattern] }] : [],
      ),
    },
    tabs: { create: vi.fn(async () => ({ id: 8 })) },
    contextMenus: {
      create: vi.fn(),
      onClicked: { addListener: (fn) => (onMenu = fn) },
    },
  };
  const ctx = vm.createContext({
    chrome,
    URL,
    Date,
    crypto: { randomUUID: () => nonce },
    setTimeout: () => {},
  });
  vm.runInContext(
    text("image-hover-shared.js") + "\n" + text("image-hover-worker.js"),
    ctx,
  );
  const send = (message, sender) =>
    new Promise((resolve) => listener(message, sender, resolve));
  const sender = {
    id: "fixture",
    url: site,
    frameId: 0,
    tab: { id: 5, incognito: false },
  };
  const panel = {
    id: "fixture",
    url: "chrome-extension://fixture/panel.html#hover=" + nonce,
    tab: { id: 8 },
  };
  return { ctx, chrome, send, sender, panel, onMenu, onInstall };
}

test("stages only one explicitly selected image on an opted-in site; one-use opaque token", async () => {
  const h = workerHarness();
  expect(await h.send({ type: "image-hover-stage", image }, h.sender)).toEqual({
    status: "opened",
  });
  expect(h.chrome.permissions.contains).toHaveBeenCalledWith({
    origins: [pattern],
  });
  expect(h.chrome.tabs.create).toHaveBeenCalledWith({
    url: "chrome-extension://fixture/panel.html#hover=" + nonce,
    active: true,
    openerTabId: 5,
  });
  expect(JSON.stringify(h.chrome.tabs.create.mock.calls)).not.toContain(image);
  expect(
    await h.send(
      { type: "image-hover-take", nonce },
      { ...h.panel, url: "chrome-extension://fixture/popup.html" },
    ),
  ).toEqual({ status: "invalid" });
  expect(await h.send({ type: "image-hover-take", nonce }, h.panel)).toEqual({
    status: "ready",
    image,
  });
  expect(await h.send({ type: "image-hover-take", nonce }, h.panel)).toEqual({
    status: "expired",
  });
});
test.each([{ permission: false }, { registered: false }])(
  "does not stage on sites without both opt-in and permission: %j",
  async (opts) => {
    const h = workerHarness(opts);
    expect(
      await h.send({ type: "image-hover-stage", image }, h.sender),
    ).toEqual({ status: "disabled" });
    expect(h.chrome.tabs.create).not.toHaveBeenCalled();
  },
);
test("rejects wrong senders, private frames, invalid sources and mixed image payloads", async () => {
  const h = workerHarness();
  for (const sender of [
    { ...h.sender, id: "other" },
    { ...h.sender, frameId: 1 },
    { ...h.sender, tab: { id: 5, incognito: true } },
    { ...h.sender, url: "https://capcar.dev/garage" },
    { ...h.sender, url: "https://www.google.com/imghp" },
  ]) {
    expect(
      (await h.send({ type: "image-hover-stage", image }, sender)).status,
    ).not.toBe("opened");
  }
  for (const url of [
    "http://image.example/wheel.jpg",
    "https://localhost/a",
    "https://100.64.1.2/x",
    "https://a.localhost/x",
    "https://metadata.google.internal/x",
    "https://user:pw@x.example/a",
    "javascript:alert(1)",
    "blob:https://x.example/a",
    "https://x.example:8080/photo",
  ]) {
    expect(await h.send({ type: "image-hover-stage", url }, h.sender)).toEqual({
      status: "invalid",
    });
  }
  expect(
    await h.send({ type: "image-hover-stage", image, url: source }, h.sender),
  ).toEqual({ status: "invalid" });
  expect(h.chrome.tabs.create).not.toHaveBeenCalled();
});
test("cross-origin source remains in local one-time memory; never appears in the new tab URL", async () => {
  const h = workerHarness();
  expect(
    await h.send({ type: "image-hover-stage", url: source }, h.sender),
  ).toEqual({ status: "opened" });
  expect(JSON.stringify(h.chrome.tabs.create.mock.calls)).not.toContain(source);
  expect(await h.send({ type: "image-hover-take", nonce }, h.panel)).toEqual({
    status: "ready",
    url: source,
  });
});
test("native image menu opens selected public photo without enabling overlay", async () => {
  const h = workerHarness({ permission: false, registered: false });
  h.onInstall();
  expect(h.chrome.contextMenus.create).toHaveBeenCalledWith(
    expect.objectContaining({
      contexts: ["image"],
      title: "Search image with CapCar Lens",
    }),
    expect.any(Function),
  );
  h.onMenu(
    {
      menuItemId: "capcar-open-image-lens",
      srcUrl: source,
      pageUrl: site,
      frameId: 0,
    },
    { id: 5 },
  );
  await tick();
  expect(h.chrome.tabs.create).toHaveBeenCalledTimes(1);
  expect(h.chrome.permissions.contains).not.toHaveBeenCalled();
  expect(await h.send({ type: "image-hover-take", nonce }, h.panel)).toEqual({
    status: "ready",
    url: source,
  });
});

function hoverHarness({
  collision = false,
  tainted = false,
  small = false,
  video = false,
  excluded = false,
} = {}) {
  const dom = new JSDOM(
    "<img id='wheel' src='" +
      source +
      "'><img id='other' src='https://other.example/other.jpg'><button id='buffer'>Buffer</button><p id='elsewhere'>Other content</p><video id='movie'></video>",
    { url: site, runScripts: "outside-only" },
  );
  const w = dom.window,
    doc = w.document,
    img = doc.getElementById("wheel"),
    other = doc.getElementById("other");
  const listeners = {},
    buttons = new Map();
  const original = w.EventTarget.prototype.addEventListener;
  w.EventTarget.prototype.addEventListener = function (type, fn, opts) {
    if (this === doc) listeners[type] = fn;
    if (this instanceof w.HTMLButtonElement && type === "click")
      buttons.set(this, fn);
    return original.call(this, type, fn, opts);
  };
  let shadow;
  const attach = w.Element.prototype.attachShadow;
  w.Element.prototype.attachShadow = function (options) {
    shadow = attach.call(this, options);
    return shadow;
  };
  const rect = {
    left: 10,
    top: 20,
    right: 610,
    bottom: 520,
    width: 600,
    height: 500,
  };
  for (const photo of [img, other]) {
    Object.defineProperties(photo, {
      naturalWidth: { value: small ? 80 : 600 },
      naturalHeight: { value: 500 },
      complete: { value: true },
    });
    photo.getBoundingClientRect = () => rect;
  }
  const movie = doc.getElementById("movie");
  Object.defineProperties(movie, {
    videoWidth: { value: 600 },
    videoHeight: { value: 500 },
    paused: { value: true, configurable: true },
    readyState: { value: 2 },
  });
  movie.getBoundingClientRect = () => rect;
  doc.elementFromPoint = (x, y) =>
    collision && x > 450 && y > 440
      ? doc.getElementById("buffer")
      : video
        ? movie
        : img;
  w.HTMLCanvasElement.prototype.getContext = () => ({
    fillRect() {},
    drawImage: vi.fn(),
  });
  w.HTMLCanvasElement.prototype.toDataURL = () => {
    if (tainted) throw Error("Tainted canvas");
    return image;
  };
  let messageListener;
  const send = vi.fn(async (m) =>
    m.type === "image-hover-excluded" ? excluded : { status: "opened" },
  );
  w.chrome = {
    ...(excluded ? { storage: {} } : {}),
    runtime: {
      sendMessage: send,
      onMessage: {
        addListener: (fn) => (messageListener = fn),
        removeListener: vi.fn(),
      },
    },
  };
  w.eval(text("image-hover-shared.js") + "\n" + text("image-hover.js"));
  const host = doc.querySelector("[data-capcar-image-hover]"),
    hover = (photo = video ? movie : img) =>
      listeners.pointermove({ isTrusted: true, composedPath: () => [photo] }),
    trusted = (target) =>
      buttons.get(target)({
        isTrusted: true,
        preventDefault() {},
        stopPropagation() {},
      }),
    open = () => trusted(shadow.querySelector("button")),
    click = (choice = 0) => {
      if (shadow.querySelector(".menu").hidden) open();
      return trusted(shadow.querySelectorAll(".menu button")[choice]);
    };
  return {
    dom,
    w,
    doc,
    img,
    movie,
    open,
    other,
    host,
    shadow,
    send,
    hover,
    click,
    listeners,
    disable: () => messageListener({ type: "image-hover-disable" }),
  };
}
test("hover badge appears bottom-right, performs no search or network until click, then hides when disabled", async () => {
  const h = hoverHarness();
  expect(h.host.style.display).toBe("none");
  h.hover();
  expect(h.host.style.display).toBe("block");
  expect(h.host.style.left).toBe("458px");
  expect(h.shadow.querySelector("button").textContent).toContain("CapCar Lens");
  expect(h.shadow.querySelector("button").getAttribute("aria-label")).toContain(
    "Open this image",
  );
  expect(h.send).not.toHaveBeenCalled();
  h.shadow.querySelector("button").click(); // untrusted programmatic click
  expect(h.send).not.toHaveBeenCalled();
  h.open();
  expect(h.shadow.querySelector(".menu").hidden).toBe(false);
  expect(h.send).not.toHaveBeenCalled();
  await h.click();
  expect(h.send).toHaveBeenCalledExactlyOnceWith({
    type: "image-hover-stage",
    intent: "google",
    image,
  });
  h.disable();
  expect(h.doc.querySelector("[data-capcar-image-hover]")).toBeNull();
  h.dom.window.close();
});
test("badge moves to bottom-left instead of covering another extension's bottom-right button", () => {
  const h = hoverHarness({ collision: true });
  h.hover();
  expect(h.host.style.display).toBe("block");
  expect(h.host.style.left).toBe("18px");
  expect(h.host.style.top).toBe("468px");
  expect(h.send).not.toHaveBeenCalled();
  h.dom.window.close();
});
test("small images and non-image targets never get an intrusive badge", () => {
  const small = hoverHarness({ small: true });
  small.hover();
  expect(small.host.style.display).toBe("none");
  small.dom.window.close();
  const h = hoverHarness();
  h.hover();
  h.hover(h.doc.getElementById("elsewhere"));
  expect(h.host.style.display).toBe("none");
  expect(h.send).not.toHaveBeenCalled();
  h.dom.window.close();
});
test("tainted image stages only its selected source, not other images or the page", async () => {
  const h = hoverHarness({ tainted: true });
  h.hover();
  await h.click();
  expect(h.send).toHaveBeenCalledExactlyOnceWith({
    type: "image-hover-stage",
    intent: "google",
    url: source,
  });
  expect(JSON.stringify(h.send.mock.calls)).not.toContain("other.example");
  h.dom.window.close();
});
test("one-time site opt-in requests exact origin, registers persisted isolated script and disable removes it", async () => {
  const dom = new JSDOM(
    "<div id='hover-settings' hidden><button id='hover-toggle'></button><p id='hover-site-status'></p><button id='hover-global-toggle'></button><p id='hover-global-status'></p></div>",
    {
      url: "chrome-extension://fixture/popup.html",
      runScripts: "outside-only",
    },
  );
  const w = dom.window;
  let granted = false,
    reg = [];
  w.$ = (id) => w.document.getElementById(id);
  const chrome = {
    tabs: {
      query: vi.fn(async () => [{ id: 5, url: site }]),
      sendMessage: vi.fn(async () => {}),
    },
    permissions: {
      contains: vi.fn(async () => granted),
      request: vi.fn(async () => {
        granted = true;
        return true;
      }),
      remove: vi.fn(async () => {
        granted = false;
        return true;
      }),
    },
    scripting: {
      getRegisteredContentScripts: vi.fn(async () => reg),
      registerContentScripts: vi.fn(async (entries) => {
        reg = entries;
      }),
      executeScript: vi.fn(async () => []),
      unregisterContentScripts: vi.fn(async () => {
        reg = [];
      }),
    },
  };
  w.chrome = chrome;
  w.eval(
    ["image-hover-shared.js", "shopping-shared.js", "image-hover-settings.js"]
      .map(text)
      .join("\n"),
  );
  await tick();
  expect(w.$("hover-settings").hidden).toBe(false);
  expect(w.$("hover-toggle").textContent).toBe("Show Lens on images");
  expect(chrome.permissions.request).not.toHaveBeenCalled();
  w.$("hover-toggle").click();
  await tick();
  expect(chrome.permissions.request).toHaveBeenCalledExactlyOnceWith({
    origins: [pattern],
  });
  expect(chrome.scripting.registerContentScripts).toHaveBeenCalledWith([
    expect.objectContaining({
      matches: [pattern],
      persistAcrossSessions: true,
      allFrames: false,
      js: ["image-hover-shared.js", "image-hover.js"],
    }),
  ]);
  expect(chrome.scripting.executeScript).toHaveBeenCalledWith({
    target: { tabId: 5 },
    files: ["image-hover-shared.js", "image-hover.js"],
  });
  expect(w.$("hover-toggle").textContent).toBe("Disable image Lens here");
  w.$("hover-toggle").click();
  await tick();
  expect(chrome.scripting.unregisterContentScripts).toHaveBeenCalledTimes(1);
  expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(5, {
    type: "image-hover-disable",
  });
  expect(chrome.permissions.remove).toHaveBeenCalledExactlyOnceWith({
    origins: [pattern],
  });
  dom.window.close();
});

function panelHarness(payload, remoteGranted = false) {
  const dom = new JSDOM(text("panel.html"), {
    url: "chrome-extension://fixture/panel.html#hover=" + nonce,
    runScripts: "outside-only",
  });
  const w = dom.window;
  let granted = remoteGranted;
  const send = vi.fn(async (msg) =>
    msg.type === "image-hover-take"
      ? { status: "ready", ...payload }
      : { status: "opened" },
  );
  w.chrome = {
    tabs: {
      query: async () => [{ id: 8, windowId: 1, url: w.location.href }],
      create: async () => ({}),
    },
    runtime: { sendMessage: send },
    storage: {
      local: { setAccessLevel: async () => {}, get: async () => ({}) },
    },
    permissions: {
      contains: vi.fn(async () => granted),
      request: vi.fn(async () => {
        granted = true;
        return true;
      }),
    },
  };
  w.AbortSignal = AbortSignal;
  w.fetch = vi.fn(
    async () =>
      new Response(new Uint8Array([1, 2, 3, 4]), {
        headers: { "Content-Type": "image/jpeg" },
      }),
  );
  w.URL.createObjectURL = () => "blob:fixture";
  w.URL.revokeObjectURL = vi.fn();
  w.Image = class {
    naturalWidth = 600;
    naturalHeight = 500;
    async decode() {}
  };
  w.HTMLCanvasElement.prototype.getContext = () => ({
    fillRect() {},
    drawImage() {},
  });
  w.HTMLCanvasElement.prototype.toDataURL = () => image;
  w.eval(
    [
      "clipper.js",
      "popup.js",
      "assistant.js",
      "capture.js",
      "image-hover-shared.js",
      "video-sampling.js",
      "lens.js",
      "research.js",
      "shopping-shared.js",
      "deals.js",
      "shopping.js",
      "catalog.js",
      "inspiration.js",
    ]
      .map(text)
      .join("\n"),
  );
  return { dom, w, send, $: (id) => w.document.getElementById(id) };
}
test("private Lens panel opens with clicked image selected and never auto-uploads", async () => {
  const h = panelHarness({ image });
  await tick();
  expect(h.$("lens-view").hidden).toBe(false);
  expect(h.$("listing-view").hidden).toBe(true);
  expect(h.$("lens-count").textContent).toBe("1 / 4 images");
  expect(h.$("lens-google").disabled).toBe(false);
  expect(h.$("lens-visual").open).toBe(true);
  expect(h.w.fetch).not.toHaveBeenCalled();
  expect(h.send).toHaveBeenCalledExactlyOnceWith({
    type: "image-hover-take",
    nonce,
  });
  h.$("lens-google").click();
  await tick();
  expect(h.send).toHaveBeenLastCalledWith({ type: "google-lens-stage", image });
  h.dom.window.close();
});
test("cross-origin photo asks for its exact host before fetching, loads locally without cookies", async () => {
  const h = panelHarness({ url: source });
  await tick();
  expect(h.$("hover-remote").hidden).toBe(false);
  expect(h.$("hover-load-remote").textContent).toContain("i.ebayimg.com");
  expect(h.w.fetch).not.toHaveBeenCalled();
  expect(h.w.chrome.permissions.request).not.toHaveBeenCalled();
  h.$("hover-load-remote").click();
  await tick();
  expect(h.w.chrome.permissions.request).toHaveBeenCalledExactlyOnceWith({
    origins: ["https://i.ebayimg.com/*"],
  });
  expect(h.w.fetch).toHaveBeenCalledExactlyOnceWith(
    source,
    expect.objectContaining({
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
    }),
  );
  expect(h.$("lens-count").textContent).toBe("1 / 4 images");
  expect(h.$("hover-remote").hidden).toBe(true);
  expect(h.$("lens-google").disabled).toBe(false);
  expect(h.send).toHaveBeenCalledTimes(1);
  h.dom.window.close();
});

test("a changed image source requires a fresh click instead of searching the stale photo", async () => {
  const h = hoverHarness({ tainted: true });
  h.hover();
  h.img.src = "https://images.example.com/new-wheel.jpg";
  await h.click();
  expect(h.send).not.toHaveBeenCalled();
  await h.click();
  expect(h.send).toHaveBeenCalledExactlyOnceWith({
    type: "image-hover-stage",
    intent: "google",
    url: "https://images.example.com/new-wheel.jpg",
  });
  h.dom.window.close();
});
test("denied image-host permission keeps manual screenshot fallback without network access", async () => {
  const h = panelHarness({ url: source });
  h.w.chrome.permissions.request.mockResolvedValue(false);
  await tick();
  h.$("hover-load-remote").click();
  await tick();
  expect(h.w.fetch).not.toHaveBeenCalled();
  expect(h.$("lens-import").open).toBe(true);
  expect(h.$("lens-status").textContent).toContain("permission declined");
  expect(h.$("lens-count").textContent).toBe("0 / 4 images");
  h.dom.window.close();
});
test("non-image or excessive remote responses never become selected photos", async () => {
  for (const response of [
    new Response("not image", { headers: { "Content-Type": "text/html" } }),
    new Response(new Uint8Array([1, 2]), {
      headers: {
        "Content-Type": "image/jpeg",
        "Content-Length": String(21 * 1024 * 1024),
      },
    }),
  ]) {
    const h = panelHarness({ url: source });
    h.w.fetch.mockResolvedValue(response);
    await tick();
    h.$("hover-load-remote").click();
    await tick();
    expect(h.$("lens-count").textContent).toBe("0 / 4 images");
    expect(h.$("lens-import").open).toBe(true);
    expect(h.$("lens-status").textContent).toContain(
      "blocked loading or returned an unsupported photo",
    );
    expect(h.send).toHaveBeenCalledTimes(1);
    h.dom.window.close();
  }
});

const allPattern = "https://*/*",
  allId = "capcar-image-hover-all-sites";
test("global registration with broad permission permits a newly visited HTTPS site", async () => {
  const h = workerHarness({ registered: false });
  h.chrome.scripting.getRegisteredContentScripts.mockResolvedValue([
    { id: allId, matches: [allPattern] },
  ]);
  h.chrome.permissions.contains.mockResolvedValue(true);
  const sender = { ...h.sender, url: "https://parts.example.com/new-image" };
  expect(await h.send({ type: "image-hover-stage", image }, sender)).toEqual({
    status: "opened",
  });
  expect(h.chrome.permissions.contains).toHaveBeenCalledWith({
    origins: ["https://parts.example.com/*"],
  });
  expect(h.chrome.permissions.contains).toHaveBeenCalledWith({
    origins: [allPattern],
  });
  expect(await h.send({ type: "image-hover-take", nonce }, h.panel)).toEqual({
    status: "ready",
    image,
  });
});
test("global registration alone is not enough after wildcard permission has been revoked", async () => {
  const h = workerHarness({ registered: false });
  h.chrome.scripting.getRegisteredContentScripts.mockResolvedValue([
    { id: allId, matches: [allPattern] },
  ]);
  h.chrome.permissions.contains.mockImplementation(
    async ({ origins }) => origins[0] !== allPattern,
  );
  expect(await h.send({ type: "image-hover-stage", image }, h.sender)).toEqual({
    status: "disabled",
  });
  expect(h.chrome.tabs.create).not.toHaveBeenCalled();
});
test("global mode still rejects internal, Google, CapCar, private and framed pages", async () => {
  const h = workerHarness({ registered: false });
  h.chrome.scripting.getRegisteredContentScripts.mockResolvedValue([
    { id: allId, matches: [allPattern] },
  ]);
  for (const sender of [
    { ...h.sender, url: "https://www.google.com/imghp" },
    { ...h.sender, url: "https://capcar.dev/garage" },
    { ...h.sender, url: "https://router.home.arpa/photo" },
    { ...h.sender, url: "https://127.0.0.1/photo" },
    { ...h.sender, tab: { id: 5, incognito: true } },
    { ...h.sender, frameId: 1 },
  ])
    expect(
      (await h.send({ type: "image-hover-stage", image }, sender)).status,
    ).not.toBe("opened");
  expect(h.chrome.tabs.create).not.toHaveBeenCalled();
});
function globalSettingsHarness({
  allow = true,
  local = false,
  global = false,
  activeUrl = site,
  failRegister = false,
} = {}) {
  const dom = new JSDOM(text("popup.html"), {
    url: "chrome-extension://fixture/popup.html",
    runScripts: "outside-only",
  });
  const w = dom.window;
  w.$ = (id) => w.document.getElementById(id);
  const regs = new Map(),
    grants = new Set();
  const localId = "capcar-image-hover-www_ebay_de";
  if (local) {
    regs.set(localId, { id: localId, matches: [pattern] });
    grants.add(pattern);
  }
  if (global) {
    regs.set(allId, { id: allId, matches: [allPattern] });
    grants.add(allPattern);
  }
  const chrome = {
    tabs: {
      query: vi.fn(async (query) =>
        query.url
          ? [
              { id: 5, url: site },
              { id: 6, url: "https://other.example/photo" },
            ]
          : [{ id: 5, url: activeUrl }],
      ),
      sendMessage: vi.fn(async () => {}),
    },
    permissions: {
      contains: vi.fn(async ({ origins }) =>
        origins.every(
          (origin) =>
            grants.has(origin) ||
            (origin !== allPattern && grants.has(allPattern)),
        ),
      ),
      request: vi.fn(async ({ origins }) => {
        if (allow) {
          origins.forEach((origin) => grants.add(origin));
          return true;
        }
        return false;
      }),
      remove: vi.fn(async ({ origins }) => {
        origins.forEach((origin) => grants.delete(origin));
        return true;
      }),
    },
    scripting: {
      getRegisteredContentScripts: vi.fn(async ({ ids }) =>
        ids.flatMap((id) => (regs.has(id) ? [regs.get(id)] : [])),
      ),
      registerContentScripts: vi.fn(async (entries) => {
        if (failRegister) throw Error("registration failed");
        entries.forEach((script) => regs.set(script.id, script));
      }),
      unregisterContentScripts: vi.fn(async ({ ids }) =>
        ids.forEach((id) => regs.delete(id)),
      ),
      executeScript: vi.fn(async () => []),
    },
  };
  w.chrome = chrome;
  w.eval(
    ["image-hover-shared.js", "shopping-shared.js", "image-hover-settings.js"]
      .map(text)
      .join("\n"),
  );
  return { dom, w, chrome, regs, grants, $: w.$, localId };
}
test("global activation asks only on explicit click and independently preserves per-site settings", async () => {
  const h = globalSettingsHarness({ local: true });
  await tick();
  expect(h.chrome.permissions.request).not.toHaveBeenCalled();
  expect(h.$("hover-toggle").textContent).toBe("Disable image Lens here");
  expect(h.$("hover-global-toggle").textContent).toBe(
    "Enable Lens on all websites",
  );
  h.$("hover-global-toggle").click();
  await tick();
  expect(h.chrome.permissions.request).toHaveBeenCalledExactlyOnceWith({
    origins: [allPattern],
  });
  expect(h.chrome.scripting.registerContentScripts).toHaveBeenCalledWith([
    expect.objectContaining({
      id: allId,
      matches: [allPattern],
      allFrames: false,
      persistAcrossSessions: true,
      excludeMatches: expect.arrayContaining([
        "https://capcar.dev/*",
        "https://*.google.com/*",
      ]),
    }),
  ]);
  expect(h.$("hover-toggle").hidden).toBe(true);
  expect(h.$("hover-global-toggle").textContent).toBe(
    "Disable Lens on all websites",
  );
  expect(h.chrome.scripting.executeScript).toHaveBeenCalledTimes(1);
  h.$("hover-global-toggle").click();
  await tick();
  expect(
    h.chrome.scripting.unregisterContentScripts,
  ).toHaveBeenCalledExactlyOnceWith({ ids: [allId] });
  expect(h.chrome.permissions.remove).toHaveBeenCalledExactlyOnceWith({
    origins: [allPattern],
  });
  expect(h.regs.has(h.localId)).toBe(true);
  expect(h.chrome.tabs.sendMessage).toHaveBeenCalledWith(5, {
    type: "image-hover-disable",
  });
  expect(h.chrome.tabs.sendMessage).toHaveBeenCalledWith(6, {
    type: "image-hover-disable",
  });
  expect(h.$("hover-toggle").hidden).toBe(false);
  expect(h.$("hover-toggle").textContent).toBe("Disable image Lens here");
  h.dom.window.close();
});
test("declining global permission leaves individual site activation available", async () => {
  const h = globalSettingsHarness({ allow: false });
  await tick();
  h.$("hover-global-toggle").click();
  await tick();
  expect(h.chrome.scripting.registerContentScripts).not.toHaveBeenCalled();
  expect(h.$("hover-global-status").textContent).toContain("declined");
  expect(h.$("hover-toggle").disabled).toBe(false);
  h.dom.window.close();
});
test("global setup failure releases newly requested broad access", async () => {
  const h = globalSettingsHarness({ failRegister: true });
  await tick();
  h.$("hover-global-toggle").click();
  await tick();
  expect(h.grants.has(allPattern)).toBe(false);
  expect(h.chrome.permissions.remove).toHaveBeenCalledWith({
    origins: [allPattern],
  });
  expect(h.$("hover-global-toggle").textContent).toBe(
    "Enable Lens on all websites",
  );
  h.dom.window.close();
});
test("global mode is visible and reversible even on browser new tab", async () => {
  const h = globalSettingsHarness({
    global: true,
    activeUrl: "edge://newtab/",
  });
  await tick();
  expect(h.$("hover-settings").hidden).toBe(false);
  expect(h.$("hover-toggle").hidden).toBe(true);
  expect(h.$("hover-global-toggle").textContent).toBe(
    "Disable Lens on all websites",
  );
  expect(h.chrome.permissions.request).not.toHaveBeenCalled();
  h.$("hover-global-toggle").click();
  await tick();
  expect(h.grants.has(allPattern)).toBe(false);
  h.dom.window.close();
});

test("multiple matching registrations do not duplicate the image badge", () => {
  const h = hoverHarness();
  h.w.eval(text("image-hover-shared.js") + "\n" + text("image-hover.js"));
  expect(h.doc.querySelectorAll("[data-capcar-image-hover]")).toHaveLength(1);
  h.dom.window.close();
});
test("the content script itself never renders an incognito badge", () => {
  const dom = new JSDOM("<img src='https://parts.example.com/photo.jpg'>", {
    url: site,
    runScripts: "outside-only",
  });
  const w = dom.window;
  w.chrome = { extension: { inIncognitoContext: true } };
  w.eval(text("image-hover-shared.js") + "\n" + text("image-hover.js"));
  expect(w.document.querySelector("[data-capcar-image-hover]")).toBeNull();
  w.close();
});

test("paused on-page videos stage pixels, never a video source URL", async () => {
  const h = hoverHarness({ video: true });
  h.hover();
  expect(h.shadow.querySelector("button").textContent).toContain(
    "Lens this frame",
  );
  await h.click(2);
  await tick();
  expect(h.send).toHaveBeenCalledExactlyOnceWith({
    type: "image-hover-stage",
    intent: "ai",
    image,
  });
  Object.defineProperty(h.movie, "paused", { value: false });
  h.listeners.play({ target: h.movie });
  h.hover();
  expect(h.host.style.display).toBe("block");
  expect(h.shadow.querySelector("button").textContent).toContain("Pause for Lens");
  expect(h.shadow.querySelector(".menu").hidden).toBe(true);
  h.dom.window.close();
});

test("a hidden website never gets the badge even with an injected script", async () => {
  const h = hoverHarness({ excluded: true });
  await tick();
  h.hover();
  expect(h.host.style.display).toBe("none");
  expect(h.send).toHaveBeenCalledExactlyOnceWith({
    type: "image-hover-excluded",
  });
  h.dom.window.close();
});

test("wishlist intent opens a named local save without sending the image", async () => {
  const h = panelHarness({ image, intent: "wishlist" });
  const put = vi.fn(async () => {});
  h.w.chrome.storage.local.set = put;
  await tick();
  expect(h.$("lens-quick").open).toBe(true);
  h.$("wishlist-title").value = "BMW 193 wheel";
  h.$("wishlist-form").dispatchEvent(
    new h.w.Event("submit", { cancelable: true }),
  );
  await tick();
  expect(put).toHaveBeenCalledExactlyOnceWith({
    capcarWishlist: [{ title: "BMW 193 wheel" }],
  });
  expect(h.w.fetch).not.toHaveBeenCalled();
  expect(h.send).toHaveBeenCalledTimes(1);
  h.dom.window.close();
});

test("YouTube-style sibling controls keep the badge anchored even without a video in the hit stack", async () => {
  const h = hoverHarness({ video: true });
  const player = h.doc.createElement("div");
  player.className = "html5-video-player";
  h.doc.body.append(player);
  player.append(h.movie);
  const overlay = h.doc.createElement("div");
  overlay.className = "ytp-chrome-bottom";
  player.append(overlay);
  const control = h.doc.createElement("button");
  control.textContent = "Play";
  overlay.append(control);
  h.doc.elementFromPoint = () => overlay;
  h.doc.elementsFromPoint = () => [overlay, player];
  const move = (target) => h.listeners.pointermove({
    isTrusted: true, clientX: 300, clientY: 250,
    composedPath: () => [target, overlay, player, h.doc.body],
  });
  move(overlay);
  expect(h.host.style.display).toBe("block");
  expect(h.host.style.left).toBe("458px");
  move(control);
  expect(h.host.style.display).toBe("block");
  h.listeners.focusin({ target: control, composedPath: () => [control, overlay, player] });
  expect(h.host.style.display).toBe("block");
  h.open();
  expect(h.shadow.querySelector(".menu").hidden).toBe(false);
  move(control);
  expect(h.shadow.querySelector(".menu").hidden).toBe(false);
  expect(h.send).not.toHaveBeenCalled();
  h.hover(h.doc.getElementById("elsewhere"));
  expect(h.host.style.display).toBe("none");
  h.dom.window.close();
});

test("the badge stays available during playback, but only a trusted click pauses the video and opens actions", async () => {
  const h = hoverHarness({ video: true });
  Object.defineProperty(h.movie, "paused", { value: false, configurable: true });
  h.movie.pause = vi.fn(() => {
    Object.defineProperty(h.movie, "paused", { value: true, configurable: true });
    h.listeners.pause({ target: h.movie });
  });
  h.hover();
  expect(h.host.style.display).toBe("block");
  expect(h.shadow.querySelector("button").textContent).toContain("Pause for Lens");
  expect(h.shadow.querySelector(".menu").hidden).toBe(true);
  expect(h.movie.pause).not.toHaveBeenCalled();
  h.shadow.querySelector("button").click();
  expect(h.movie.pause).not.toHaveBeenCalled();
  expect(h.send).not.toHaveBeenCalled();
  h.open();
  expect(h.movie.pause).toHaveBeenCalledTimes(1);
  expect(h.shadow.querySelector("button").textContent).toContain("Lens this frame");
  expect(h.shadow.querySelector(".menu").hidden).toBe(false);
  expect(h.send).not.toHaveBeenCalled();
  await h.click(2);
  expect(h.send).toHaveBeenCalledExactlyOnceWith({
    type: "image-hover-stage", intent: "ai", image,
  });
  h.dom.window.close();
});

test("video seek keeps badge available but disables actions until a decoded paused frame exists", () => {
  const h = hoverHarness({ video: true });
  h.hover();
  h.open();
  Object.defineProperty(h.movie, "seeking", { value: true, configurable: true });
  h.listeners.seeking({ target: h.movie });
  expect(h.host.style.display).toBe("block");
  expect(h.shadow.querySelector("button").disabled).toBe(true);
  expect(h.shadow.querySelector(".menu").hidden).toBe(true);
  expect(h.shadow.querySelector("button").textContent).toContain("Wait for frame");
  Object.defineProperty(h.movie, "seeking", { value: false, configurable: true });
  h.listeners.seeked({ target: h.movie });
  expect(h.shadow.querySelector("button").disabled).toBe(false);
  expect(h.shadow.querySelector("button").textContent).toContain("Lens this frame");
  expect(h.send).not.toHaveBeenCalled();
  h.dom.window.close();
});

test("video avoids existing player buttons and preserves the normal image collision behavior", () => {
  const h = hoverHarness({ video: true });
  const player = h.doc.createElement("div");
  player.className = "html5-video-player";
  h.doc.body.append(player);
  player.append(h.movie);
  const control = h.doc.createElement("button");
  player.append(control);
  h.doc.elementFromPoint = (x, y) => x > 450 && y < 75 ? control : h.movie;
  h.hover();
  expect(h.host.style.display).toBe("block");
  expect(h.host.style.left).toBe("18px");
  expect(h.send).not.toHaveBeenCalled();
  h.dom.window.close();
});

test("the overlay moves into fullscreen player and returns to the document on exit", () => {
  const h = hoverHarness({ video: true });
  const player = h.doc.createElement("div");
  player.className = "html5-video-player";
  h.doc.body.append(player);
  player.append(h.movie);
  h.hover();
  Object.defineProperty(h.doc, "fullscreenElement", { value: player, configurable: true });
  h.listeners.fullscreenchange();
  expect(h.host.parentElement).toBe(player);
  expect(h.host.style.display).toBe("block");
  Object.defineProperty(h.doc, "fullscreenElement", { value: null, configurable: true });
  h.listeners.fullscreenchange();
  expect(h.host.parentElement).toBe(h.doc.body);
  expect(h.host.style.display).toBe("block");
  h.dom.window.close();
});

test("blocked video frame never falls back to the video source URL", async () => {
  const h = hoverHarness({ video: true, tainted: true });
  h.movie.src = "https://example.com/private-video.mp4";
  h.hover();
  await h.click(2);
  expect(h.send).not.toHaveBeenCalled();
  expect(h.shadow.querySelector("button").textContent).toContain("Capture instead");
  expect(h.host.style.display).toBe("block");
  h.dom.window.close();
});
