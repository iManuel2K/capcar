// Parts Lens capture: local only, user-initiated, no new host permissions.
// All work is bounded; a page-local watchdog restores scrolling if the popup closes.
/* eslint-disable @typescript-eslint/no-unused-vars -- Helpers are used by the following classic script, lens.js. */
const LENS_TILE_LIMIT = 24;
const LENS_CAPTURE_DELAY = 650;

function lensAxisStops(length, viewport) {
  if (
    !Number.isFinite(length) ||
    !Number.isFinite(viewport) ||
    viewport < 1 ||
    length < viewport
  )
    throw Error("Page dimensions unavailable.");
  const count = Math.ceil(length / viewport);
  if (count > LENS_TILE_LIMIT)
    throw Error(
      "Page is too long for full capture. Select a visible area instead.",
    );
  return Array.from({ length: count }, (_, i) =>
    Math.min(i * viewport, length - viewport),
  );
}

function lensPageTiles(metrics) {
  const xs = lensAxisStops(metrics.width, metrics.viewWidth);
  const ys = lensAxisStops(metrics.height, metrics.viewHeight);
  if (xs.length * ys.length > LENS_TILE_LIMIT)
    throw Error(
      "Page is too large for a full capture. Select a visible area instead (maximum 24 screens).",
    );
  return ys.flatMap((y, row) =>
    xs.map((x, col) => {
      // The final viewport can overlap the preceding one. Keep only new pixels.
      const left = col ? xs[col - 1] + metrics.viewWidth : 0;
      const top = row ? ys[row - 1] + metrics.viewHeight : 0;
      return {
        x,
        y,
        left,
        top,
        right: x + metrics.viewWidth,
        bottom: y + metrics.viewHeight,
      };
    }),
  );
}

function lensCropRect(a, b) {
  const clamp = (n) => Math.max(0, Math.min(100, Number.isFinite(n) ? n : 0));
  const x1 = clamp(a.x),
    x2 = clamp(b.x),
    y1 = clamp(a.y),
    y2 = clamp(b.y);
  const x = Math.min(99, Math.min(x1, x2)),
    y = Math.min(99, Math.min(y1, y2));
  return {
    x,
    y,
    w: Math.min(100 - x, Math.max(1, Math.abs(x1 - x2))),
    h: Math.min(100 - y, Math.max(1, Math.abs(y1 - y2))),
  };
}

// Serialized into the active tab's isolated world. No reads of page text,
// forms, account data or cookies; only viewport/scroll dimensions.
function lensPageControl(action, session, x = 0, y = 0) {
  const key = "__capcarLensCaptureV1";
  const root = document.scrollingElement;
  if (!root) return action === "start" ? { error: "no-scroll-root" } : null;
  const metrics = () => ({
    width: Math.max(root.scrollWidth, root.clientWidth),
    height: Math.max(root.scrollHeight, root.clientHeight),
    viewWidth: root.clientWidth,
    viewHeight: root.clientHeight,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    x: window.scrollX,
    y: window.scrollY,
    scale: window.visualViewport?.scale ?? 1,
  });
  if (action === "start") {
    if (window.location?.protocol !== "https:") return { error: "https-only" };
    if (globalThis[key]) return { error: "already-running" };
    const original = metrics();
    const state = { session, original, timer: null, last: original };
    globalThis[key] = state;
    state.restore = () => {
      if (globalThis[key] !== state) return;
      clearTimeout(state.timer);
      delete globalThis[key];
      // A manual scroll after cancellation should not be overwritten.
      if (
        Math.abs(window.scrollX - state.last.x) <= 1 &&
        Math.abs(window.scrollY - state.last.y) <= 1
      )
        window.scrollTo({
          left: original.x,
          top: original.y,
          behavior: "instant",
        });
    };
    // Backup restoration if the extension popup is closed mid-capture.
    state.timer = setTimeout(state.restore, 25000);
    return original;
  }
  const state = globalThis[key];
  if (!state || state.session !== session) return null;
  if (action === "restore") {
    state.restore();
    return true;
  }
  if (action === "scroll") {
    window.scrollTo({ left: x, top: y, behavior: "instant" });
    state.last = metrics();
  }
  clearTimeout(state.timer);
  state.timer = setTimeout(state.restore, 25000);
  return metrics();
}

// Visible capture is deliberately independent of listing parsing. Chrome/Edge
// may withhold tab.url on the start page or after a side panel is opened.
// When the URL is absent, the browser's activeTab permission still decides.
// Never capture incognito, known settings, extension or other privileged pages.
function lensVisibleUrl(url) {
  return (
    !url ||
    /^https:\/\//.test(url) ||
    /^(?:edge|chrome):\/\/newtab(?:[/?#]|$)/i.test(url)
  );
}
async function lensActiveTab() {
  const query = async (scope) =>
    (await chrome.tabs.query({ active: true, ...scope }))[0];
  let tab = await query({ currentWindow: true });
  if (!Number.isInteger(tab?.id) || !Number.isInteger(tab?.windowId))
    tab = await query({ lastFocusedWindow: true });
  return tab;
}
async function captureLensScreenshot(
  mode,
  {
    cancelled = () => false,
    progress = () => {},
    delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    decode,
  },
) {
  const tab = await lensActiveTab();
  if (!Number.isInteger(tab?.id) || !Number.isInteger(tab?.windowId))
    throw Error(
      "No active browser tab found. Open a website and click the CapCar toolbar icon.",
    );
  if (tab.incognito)
    throw Error(
      "Private browsing is not captured. Use a permitted public HTTPS page.",
    );
  if (!lensVisibleUrl(tab.url))
    throw Error(
      "This browser page is restricted. Open a normal website or paste a screenshot you have permission to share.",
    );
  if (mode === "full" && tab.url && !/^https:\/\//.test(tab.url))
    throw Error(
      "Full-page scrolling is unavailable on the browser start page. Use Select area or paste a screenshot.",
    );
  const originalUrl = tab.url;
  let switched = false;
  const activation = (info) => {
    if (info.windowId === tab.windowId && info.tabId !== tab.id)
      switched = true;
  };
  const navigation = (id, change) => {
    if (
      id === tab.id &&
      (change.status === "loading" ||
        (change.url && change.url !== originalUrl))
    )
      switched = true;
  };
  chrome.tabs.onActivated?.addListener?.(activation);
  chrome.tabs.onUpdated?.addListener?.(navigation);
  async function assertTab() {
    if (cancelled() || switched)
      throw Error("Capture cancelled because the tab changed.");
    const [active] = await chrome.tabs.query({
      active: true,
      windowId: tab.windowId,
    });
    if (
      active?.id !== tab.id ||
      active?.windowId !== tab.windowId ||
      (originalUrl && active?.url !== originalUrl) ||
      !lensVisibleUrl(active?.url) ||
      (mode === "full" && active?.url && !/^https:\/\//.test(active.url)) ||
      active.incognito
    )
      throw Error("Capture cancelled because the page changed.");
  }
  const session = crypto.randomUUID();
  let started = false;
  async function page(action, x = 0, y = 0) {
    let entry;
    try {
      [entry] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: lensPageControl,
        args: [action, session, x, y],
      });
    } catch {
      throw Error(
        "Full-page access is unavailable. Click the CapCar toolbar icon on the website, or paste an Edge full-page screenshot.",
      );
    }
    const result = entry?.result;
    // Structured, allowlisted errors survive executeScript serialization.
    if (result?.error === "https-only")
      throw Error(
        "Full page is limited to HTTPS websites. Use Select area or paste a screenshot.",
      );
    if (result?.error === "already-running")
      throw Error(
        "Another capture is already running. Wait for it to finish or cancel it, then retry.",
      );
    if (result?.error === "no-scroll-root")
      throw Error(
        "This page has no accessible scroll area. Use Select area or paste a screenshot.",
      );
    if (result?.error || !result)
      throw Error(
        "Page changed or scroll access is unavailable. Reopen CapCar on the page.",
      );
    return result;
  }
  async function snapshot() {
    await assertTab();
    let data;
    try {
      data = await chrome.tabs.captureVisibleTab(tab.windowId, {
        format: "jpeg",
        quality: 92,
      });
    } catch {
      throw Error(
        "Screenshot access is unavailable. Click the CapCar toolbar icon on the target tab, or use Upload / paste.",
      );
    }
    await assertTab();
    const image = await decode(data);
    await assertTab();
    return image;
  }
  try {
    await assertTab();
    if (mode !== "full") return await snapshot();
    const initial = await page("start");
    started = true;
    try {
      return await stitch(initial);
    } catch (error) {
      if (error.code !== "layout-changed") throw error;
      await assertTab();
      // One bounded retry after lazy-loaded content changes document dimensions.
      progress(0, 0);
      await delay(900);
      try {
        return await stitch(await page("measure"));
      } catch (retryError) {
        if (retryError.code === "layout-changed")
          throw Error(
            "This page keeps changing while scrolling. Select an area or paste a full-page screenshot from Edge.",
          );
        throw retryError;
      }
    }
  } finally {
    chrome.tabs.onActivated?.removeListener?.(activation);
    chrome.tabs.onUpdated?.removeListener?.(navigation);
    if (started) {
      try {
        await page("restore");
      } catch {
        /* Page was closed/navigated; watchdog restores otherwise. */
      }
    }
  }
  async function stitch(initial) {
    const tiles = lensPageTiles(initial);
    if (initial.scale !== 1 || initial.width > 40000 || initial.height > 40000)
      throw Error(
        "Page size or pinch zoom is unsupported. Select a visible area instead.",
      );
    const consistent = (m) =>
      [
        "width",
        "height",
        "viewWidth",
        "viewHeight",
        "innerWidth",
        "innerHeight",
        "scale",
      ].every((k) => m[k] === initial[k]);
    const assertPosition = (m, tile) => {
      if (Math.abs(m.x - tile.x) > 1 || Math.abs(m.y - tile.y) > 1)
        throw Error(
          "Scroll position changed. Keep this panel open and do not scroll during capture.",
        );
      if (!consistent(m)) {
        const error = Error("Page layout changed.");
        error.code = "layout-changed";
        throw error;
      }
    };
    const canvas = document.createElement("canvas");
    // Bound memory while retaining detail for crops; do not stretch or omit tiles.
    const scale = Math.min(
      1,
      2000 / initial.width,
      12000 / initial.height,
      Math.sqrt(12000000 / (initial.width * initial.height)),
    );
    canvas.width = Math.max(1, Math.round(initial.width * scale));
    canvas.height = Math.max(1, Math.round(initial.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Image processing unavailable.");
    for (const [index, tile] of tiles.entries()) {
      progress(index + 1, tiles.length);
      await assertTab();
      await page("scroll", tile.x, tile.y);
      // Wait for scrolling/paint and respect the browser's screenshot rate limit.
      await delay(LENS_CAPTURE_DELAY);
      await assertTab();
      assertPosition(await page("measure"), tile);
      const image = await snapshot();
      assertPosition(await page("measure"), tile);
      const sx = image.naturalWidth / initial.innerWidth,
        sy = image.naturalHeight / initial.innerHeight;
      if (!(sx > 0 && sy > 0))
        throw Error("Could not read screenshot dimensions.");
      const w = tile.right - tile.left,
        h = tile.bottom - tile.top;
      const dx = Math.round(tile.left * scale),
        dy = Math.round(tile.top * scale);
      ctx.drawImage(
        image,
        (tile.left - tile.x) * sx,
        (tile.top - tile.y) * sy,
        w * sx,
        h * sy,
        dx,
        dy,
        Math.round(tile.right * scale) - dx,
        Math.round(tile.bottom * scale) - dy,
      );
    }
    await assertTab();
    return canvas;
  }
}
