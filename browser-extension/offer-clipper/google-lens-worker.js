// User-triggered handoff to Google's visible file-upload control.
// No undocumented upload endpoint, background page browsing, clipboard reads,
// public image URLs, or persistent screenshot storage.
const GOOGLE_LENS_PAGE = "https://www.google.com/imghp?hl=en";
const GOOGLE_LENS_ORIGIN = "https://www.google.com/*";
const googleLensPending = new Map();
const googleLensActive = new Set();
const googleLensTabs = new Map();

function validGoogleLensCrop(image) {
  return (
    typeof image === "string" &&
    image.length <= 180000 &&
    image.length > 24 &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image)
  );
}
function isGoogleLensPage(url) {
  try {
    const page = new URL(url);
    return (
      page.origin === "https://www.google.com" && page.pathname === "/imghp"
    );
  } catch {
    return false;
  }
}

// Serialized by scripting.executeScript in the newly opened, explicitly
// permissioned Google Images tab. Only use the observed upload control.
async function insertGoogleLensCrop(image) {
  const exactPage = () =>
    location.origin === "https://www.google.com" &&
    location.pathname === "/imghp";
  if (!exactPage()) return "wrong-page";
  const visible = (el) => {
    if (!el || el.disabled || el.getAttribute("aria-disabled") === "true")
      return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const target = document.elementFromPoint(
      r.x + r.width / 2,
      r.y + r.height / 2,
    );
    return !!target && (target === el || el.contains(target));
  };
  const label = (el) =>
    (el.getAttribute("aria-label") || el.textContent || "")
      .trim()
      .toLowerCase();
  let opened = false;
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline && exactPage()) {
    const controls = Array.from(
      document.querySelectorAll("button,[role=button]"),
    );
    const uploadButtons = controls.filter(
      (el) => label(el) === "upload a file" && visible(el),
    );
    const inputs = Array.from(
      document.querySelectorAll('input[type="file"][name="encoded_image"]'),
    ).filter((el) => !el.disabled && el.isConnected);
    // Do not interact with an obscured control or dismiss Google's consent UI.
    if (uploadButtons.length === 1 && inputs.length === 1) {
      const input = inputs[0];
      if (input.files?.length) return "already-selected";
      const bytes = Uint8Array.from(atob(image.split(",")[1]), (c) =>
        c.charCodeAt(0),
      );
      const file = new File([bytes], "capcar-part.jpg", { type: "image/jpeg" });
      const transfer = new DataTransfer();
      transfer.items.add(file);
      input.files = transfer.files;
      if (input.files?.length !== 1 || input.files[0].name !== file.name)
        return "unavailable";
      // The standard file selection path; Google alone handles upload/search.
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      return "inserted";
    }
    if (!opened) {
      const buttons = controls.filter(
        (el) => label(el) === "search by image" && visible(el),
      );
      if (buttons.length === 1) {
        buttons[0].click();
        opened = true;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return "unavailable";
}

async function googleLensHandoff(image, senderTab, dependencies = chrome) {
  if (
    !(await dependencies.permissions.contains({
      origins: [GOOGLE_LENS_ORIGIN],
    }))
  )
    return { status: "permission" };
  const tab = await dependencies.tabs.create({
    url: GOOGLE_LENS_PAGE,
    active: true,
  });
  if (!Number.isInteger(tab.id)) return { status: "unavailable" };
  const started = Date.now();
  const result = () => ({ status: "unavailable", tabId: tab.id });
  while (Date.now() - started < 18000) {
    // If the handoff was closed, do not upload its screenshot later.
    try {
      await dependencies.tabs.get(senderTab);
    } catch {
      return result();
    }
    let current;
    try {
      current = await dependencies.tabs.get(tab.id);
    } catch {
      return result();
    }
    if (isGoogleLensPage(current.url) && current.status === "complete") {
      try {
        const [entry] = await dependencies.scripting.executeScript({
          target: { tabId: tab.id },
          func: insertGoogleLensCrop,
          args: [image],
        });
        if (entry?.result === "inserted")
          return { status: "inserted", tabId: tab.id };
        if (entry?.result === "already-selected")
          return { status: "already-selected", tabId: tab.id };
      } catch {
        // Navigation during Google's own upload is possible. Never retry the
        // file insertion automatically; the user can check the Google tab.
      }
      return result();
    }
    // Only the originally opened Google Images path is ever scriptable here.
    // A consent page may return to it; leave consent to the user.
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return result();
}
function googleLensSender(sender, paths) {
  if (sender.id !== chrome.runtime.id) return false;
  try {
    const url = new URL(sender.url);
    const root = new URL(chrome.runtime.getURL("/"));
    return (
      url.protocol === root.protocol &&
      url.hostname === root.hostname &&
      paths.includes(url.pathname)
    );
  } catch {
    return false;
  }
}
// Only the isolated, top-level CapCar Marketplace content script can
// originate a website handoff. No external extension messaging is exposed.
function googleLensSiteSender(sender) {
  try {
    const url = new URL(sender.url);
    return (
      sender.id === chrome.runtime.id &&
      sender.frameId === 0 &&
      Number.isInteger(sender.tab?.id) &&
      sender.tab.incognito !== true &&
      url.origin === "https://capcar.dev" &&
      ["/marketplace", "/marketplace/"].includes(url.pathname)
    );
  } catch {
    return false;
  }
}
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (
    !message ||
    ![
      "google-lens-stage",
      "google-lens-stage-from-site",
      "google-lens-take",
      "google-lens-upload",
      "google-lens-focus",
    ].includes(message.type)
  )
    return false;
  void (async () => {
    if (
      message.type === "google-lens-stage" ||
      message.type === "google-lens-stage-from-site"
    ) {
      const allowed =
        message.type === "google-lens-stage"
          ? googleLensSender(sender, ["/popup.html", "/panel.html"])
          : googleLensSiteSender(sender);
      if (!allowed || !validGoogleLensCrop(message.image))
        return { status: "invalid" };
      // An opaque, one-use nonce rather than an image in a URL or storage.
      for (const [key, value] of googleLensPending)
        if (value.expires < Date.now()) googleLensPending.delete(key);
      if (googleLensPending.size >= 4) return { status: "busy" };
      const nonce = crypto.randomUUID();
      googleLensPending.set(nonce, {
        image: message.image,
        expires: Date.now() + 60000,
      });
      setTimeout(() => googleLensPending.delete(nonce), 60000);
      try {
        await chrome.tabs.create({
          url: chrome.runtime.getURL("google-lens.html#" + nonce),
          active: true,
        });
      } catch {
        googleLensPending.delete(nonce);
        return { status: "unavailable" };
      }
      return { status: "opened" };
    }
    if (
      !googleLensSender(sender, ["/google-lens.html"]) ||
      !Number.isInteger(sender.tab?.id)
    )
      return { status: "invalid" };
    if (message.type === "google-lens-take") {
      const nonce = message.nonce;
      const hash = new URL(sender.url).hash.slice(1);
      if (
        typeof nonce !== "string" ||
        !/^[a-f0-9-]{36}$/.test(nonce) ||
        (hash && hash !== nonce)
      )
        return { status: "invalid" };
      const pending = googleLensPending.get(nonce);
      googleLensPending.delete(nonce);
      if (!pending || pending.expires < Date.now())
        return { status: "expired" };
      return { status: "ready", image: pending.image };
    }
    if (message.type === "google-lens-focus") {
      const tabId = googleLensTabs.get(sender.tab.id);
      if (Number.isInteger(tabId)) {
        await chrome.tabs.update(tabId, { active: true });
        return { status: "focused" };
      }
      return { status: "unavailable" };
    }
    if (
      !validGoogleLensCrop(message.image) ||
      googleLensActive.has(sender.tab.id)
    )
      return { status: "invalid" };
    googleLensActive.add(sender.tab.id);
    try {
      const result = await googleLensHandoff(message.image, sender.tab.id);
      if (Number.isInteger(result.tabId))
        googleLensTabs.set(sender.tab.id, result.tabId);
      return result;
    } finally {
      googleLensActive.delete(sender.tab.id);
    }
  })().then(sendResponse, () => sendResponse({ status: "unavailable" }));
  return true;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  googleLensTabs.delete(tabId);
  for (const [owner, target] of googleLensTabs)
    if (target === tabId) googleLensTabs.delete(owner);
});
