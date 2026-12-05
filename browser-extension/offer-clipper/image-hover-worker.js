/* global hoverSitePattern, hoverOrigin, hoverPublicImageUrl, hoverScriptId, hoverValidJpeg, hoverAllPattern, hoverAllId */
// Only one selected image (or its source URL) per explicit image-button or
// native image-menu click. Memory-only and consumed by the private Lens tab.
const HOVER_ALL_PATTERN = hoverAllPattern();
const HOVER_ALL_ID = hoverAllId();
const hoverPending = new Map();
const HOVER_MENU_ID = "capcar-open-image-lens";

function hoverPayload(message) {
  const intent = [
    "google",
    "ebay",
    "ai",
    "wishlist",
    "fitment",
    "inspiration",
  ].includes(message.intent)
    ? message.intent
    : undefined;
  if (hoverValidJpeg(message.image) && !message.url)
    return { image: message.image, ...(intent ? { intent } : {}) };
  if (!message.image) {
    const url = hoverPublicImageUrl(message.url);
    if (url) return { url, ...(intent ? { intent } : {}) };
  }
  return null;
}

async function stageHoverPhoto(payload, tab) {
  if (!payload || !Number.isInteger(tab?.id) || tab.incognito)
    return { status: "invalid" };
  for (const [key, value] of hoverPending)
    if (value.expires <= Date.now()) hoverPending.delete(key);
  if (hoverPending.size >= 4) return { status: "busy" };
  const nonce = crypto.randomUUID();
  hoverPending.set(nonce, { ...payload, expires: Date.now() + 60000 });
  setTimeout(() => hoverPending.delete(nonce), 60000);
  try {
    await chrome.tabs.create({
      url: chrome.runtime.getURL("panel.html#hover=" + nonce),
      active: true,
      openerTabId: tab.id,
      ...(Number.isInteger(tab.windowId) ? { windowId: tab.windowId } : {}),
    });
    return { status: "opened" };
  } catch {
    hoverPending.delete(nonce);
    return { status: "unavailable" };
  }
}

async function hoverStageFromSite(message, sender) {
  if (
    sender.id !== chrome.runtime.id ||
    sender.frameId !== 0 ||
    !Number.isInteger(sender.tab?.id) ||
    sender.tab.incognito
  )
    return { status: "invalid" };
  const pattern = hoverSitePattern(sender.url);
  if (!pattern || !(await chrome.permissions.contains({ origins: [pattern] })))
    return { status: "disabled" };
  const { capcarExclusions } =
    (await chrome.storage?.local?.get?.("capcarExclusions")) || {};
  if (Array.isArray(capcarExclusions) && capcarExclusions.includes(pattern))
    return { status: "disabled" };
  // Optional host access alone (including a previously granted image CDN)
  // never enables hovering. Require an explicit local or global registration.
  const registered = await chrome.scripting.getRegisteredContentScripts({
    ids: [hoverScriptId(pattern), HOVER_ALL_ID],
  });
  const local = registered.some(
    (script) =>
      script.id === hoverScriptId(pattern) && script.matches?.includes(pattern),
  );
  const global =
    registered.some(
      (script) =>
        script.id === HOVER_ALL_ID &&
        script.matches?.includes(HOVER_ALL_PATTERN),
    ) && (await chrome.permissions.contains({ origins: [HOVER_ALL_PATTERN] }));
  if (!local && !global) return { status: "disabled" };
  return stageHoverPhoto(hoverPayload(message), sender.tab);
}

function takeHoverPhoto(message, sender) {
  if (
    sender.id !== chrome.runtime.id ||
    !Number.isInteger(sender.tab?.id) ||
    sender.tab.incognito
  )
    return { status: "invalid" };
  try {
    const page = new URL(sender.url),
      root = new URL(chrome.runtime.getURL("/"));
    if (
      page.protocol !== root.protocol ||
      page.hostname !== root.hostname ||
      page.pathname !== "/panel.html" ||
      (page.hash && page.hash !== "#hover=" + message.nonce) ||
      typeof message.nonce !== "string" ||
      !/^[a-f0-9-]{36}$/i.test(message.nonce)
    )
      return { status: "invalid" };
  } catch {
    return { status: "invalid" };
  }
  const pending = hoverPending.get(message.nonce);
  hoverPending.delete(message.nonce);
  if (!pending || pending.expires <= Date.now()) return { status: "expired" };
  return {
    status: "ready",
    ...(pending.intent ? { intent: pending.intent } : {}),
    ...(pending.image ? { image: pending.image } : { url: pending.url }),
  };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type === "image-hover-excluded") {
    const site =
      sender.id === chrome.runtime.id &&
      sender.frameId === 0 &&
      hoverSitePattern(sender.url);
    Promise.resolve(chrome.storage?.local?.get?.("capcarExclusions")).then(
      (data) =>
        respond(Boolean(site && data?.capcarExclusions?.includes?.(site))),
      () => respond(true),
    );
    return true;
  }
  if (message?.type === "image-hover-stage") {
    void hoverStageFromSite(message, sender).then(respond, () =>
      respond({ status: "unavailable" }),
    );
    return true;
  }
  if (message?.type === "image-hover-take") {
    respond(takeHoverPhoto(message, sender));
    return false;
  }
  return false;
});

// Accessible alternative when a site is not opted in or an image is too
// small/covered by site UI. User chooses a native browser-menu action.
chrome.runtime.onInstalled.addListener(() => {
  try {
    chrome.contextMenus.create(
      {
        id: HOVER_MENU_ID,
        title: "Search image with CapCar Lens",
        contexts: ["image"],
        documentUrlPatterns: ["https://*/*"],
        targetUrlPatterns: ["https://*/*"],
      },
      () => {
        void chrome.runtime.lastError;
      },
    ); // ID may already exist after update.
  } catch {
    /* browser context-menu API unavailable */
  }
});
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (
    info.menuItemId !== HOVER_MENU_ID ||
    (info.frameId ?? 0) !== 0 ||
    !hoverOrigin(info.pageUrl || tab?.url)
  )
    return;
  const payload = hoverPayload({ url: info.srcUrl });
  if (payload) void stageHoverPhoto(payload, tab);
});

// If broad access is revoked directly in browser settings, stop future global
// injection. Existing tabs cannot stage an image without the checked grant.
chrome.permissions.onRemoved?.addListener(() => {
  void (async () => {
    try {
      if (await chrome.permissions.contains({ origins: [HOVER_ALL_PATTERN] }))
        return;
      const scripts = await chrome.scripting.getRegisteredContentScripts({
        ids: [HOVER_ALL_ID],
      });
      if (scripts.some((script) => script.id === HOVER_ALL_ID))
        await chrome.scripting.unregisterContentScripts({
          ids: [HOVER_ALL_ID],
        });
    } catch {
      /* browser access may already have been revoked */
    }
  })();
});
