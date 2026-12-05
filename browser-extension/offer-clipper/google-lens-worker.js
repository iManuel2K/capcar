// User-triggered handoff to Google's visible file-upload control.
// No undocumented upload endpoint, background page browsing, clipboard reads,
// public image URLs, or persistent screenshot storage.
const GOOGLE_LENS_PAGE = "https://www.google.com/imghp?hl=en";
const GOOGLE_LENS_ORIGIN = "https://www.google.com/*";
const GOOGLE_LENS_TAB_PREFIX = "capcarGoogleLensTab:";
const googleLensPending = new Map();
const googleLensActive = new Set();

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
function isGoogleLensResult(url) {
  try {
    const page = new URL(url);
    // A departure from /imghp is not evidence of search (e.g. consent,
    // login, a normal text search). Only recognize Lens-specific routes.
    return (
      (page.origin === "https://lens.google.com" &&
        page.pathname === "/search") ||
      (page.origin === "https://www.google.com" &&
        page.pathname === "/search" &&
        (page.searchParams.get("udm") === "26" ||
          page.searchParams.has("vsrid") ||
          page.searchParams.has("lns_mode")))
    );
  } catch {
    return false;
  }
}
const googleLensTabKey = (owner) => GOOGLE_LENS_TAB_PREFIX + owner;
async function rememberGoogleLensTab(owner, target, dependencies = chrome) {
  try {
    await dependencies.storage.session.set({
      [googleLensTabKey(owner)]: {
        tabId: target,
        expires: Date.now() + 2 * 60 * 60 * 1000,
      },
    });
  } catch {
    console.info("[CapCar Lens] Tab recovery storage unavailable.");
  }
}
async function rememberedGoogleLensTab(owner, dependencies = chrome) {
  try {
    const key = googleLensTabKey(owner);
    const value = (await dependencies.storage.session.get(key))[key];
    if (Number.isInteger(value?.tabId) && value.expires > Date.now()) {
      try {
        return await dependencies.tabs.get(value.tabId);
      } catch {
        /* closed */
      }
    }
    await dependencies.storage.session.remove(key);
  } catch {
    /* unsupported or cleared storage */
  }
  return null;
}

// Serialized into Google's page. Only interact with narrowly identified,
// unobscured controls. An input can legitimately be hidden behind a button.
async function insertGoogleLensCrop(image, waitMs = 12000) {
  const exactPage = () =>
    location.origin === "https://www.google.com" &&
    location.pathname === "/imghp";
  const counts = {
    search: 0,
    upload: 0,
    namedInputs: 0,
    imageInputs: 0,
    opened: false,
  };
  const result = (status) => ({ status, counts: { ...counts } });
  if (!exactPage()) return result("wrong-page");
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
  const labels = (el) =>
    [
      el.getAttribute("aria-label"),
      el.getAttribute("title"),
      el.getAttribute("data-tooltip"),
      el.textContent,
    ]
      .filter(Boolean)
      .map((value) => value.trim().replace(/\s+/g, " ").toLowerCase());
  const searchLabels = new Set([
    "search by image",
    "search with google lens",
    "search with an image",
    "bildersuche",
    "mit google lens suchen",
    "nach bild suchen",
    "mit einem bild suchen",
    "suche anhand von bildern",
    "anhand eines bildes suchen",
  ]);
  const uploadLabels = new Set([
    "upload a file",
    "upload an image",
    "upload image",
    "datei hochladen",
    "eine datei hochladen",
    "lade eine datei hoch",
    "bild hochladen",
    "ein bild hochladen",
    "lade ein bild hoch",
  ]);
  const imageAccept = (input) => {
    const formats = (input.getAttribute("accept") || "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    return (
      formats.length > 0 &&
      formats.every(
        (format) =>
          /^image\/(?:[a-z0-9.+-]+|\*)$/i.test(format) ||
          /^\.(?:jpe?g|png|webp|gif|bmp|avif|heic|heif|tiff?)$/i.test(format),
      )
    );
  };
  const related = (upload, input) => {
    const id = input.getAttribute("id");
    if (id && upload.getAttribute("for") === id) return true;
    const dialog = upload.closest?.('[role="dialog"],dialog,form');
    return !!dialog && dialog.contains(input);
  };
  const deadline = Date.now() + Math.min(12000, Math.max(250, waitMs));
  while (Date.now() < deadline && exactPage()) {
    const controls = Array.from(
      document.querySelectorAll(
        "button,[role=button],[aria-label][tabindex],[title][tabindex],label[for]",
      ),
    );
    const uploads = controls.filter(
      (el) =>
        labels(el).some((label) => uploadLabels.has(label)) && visible(el),
    );
    const searches = controls.filter(
      (el) =>
        labels(el).some((label) => searchLabels.has(label)) && visible(el),
    );
    const inputs = Array.from(
      document.querySelectorAll('input[type="file"]'),
    ).filter((el) => !el.disabled && el.isConnected);
    const named = inputs.filter(
      (input) => input.getAttribute("name") === "encoded_image",
    );
    const imageInputs = inputs.filter(imageAccept);
    counts.search = searches.length;
    counts.upload = uploads.length;
    counts.namedInputs = named.length;
    counts.imageInputs = imageInputs.length;
    // Fallback is limited to image-only fields explicitly related to one
    // visible upload control, never arbitrary hidden inputs. Fail on ambiguity.
    const eligible = named.length
      ? named
      : uploads.length === 1
        ? imageInputs.filter((input) => related(uploads[0], input))
        : [];
    if (uploads.length === 1 && eligible.length === 1) {
      const input = eligible[0];
      if (input.files?.length) return result("already-selected");
      const bytes = Uint8Array.from(atob(image.split(",")[1]), (c) =>
        c.charCodeAt(0),
      );
      const file = new File([bytes], "capcar-part.jpg", { type: "image/jpeg" });
      const transfer = new DataTransfer();
      transfer.items.add(file);
      input.files = transfer.files;
      if (input.files?.length !== 1 || input.files[0].name !== file.name)
        return result("unavailable");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      return result("inserted");
    }
    if (!counts.opened && searches.length === 1 && uploads.length === 0) {
      searches[0].click();
      counts.opened = true;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  // No insertion was attempted. The caller can safely wait for an overlay
  // or consent page to clear before trying the visible controls again.
  return result(exactPage() ? "not-ready" : "wrong-page");
}

async function googleLensHandoff(image, senderTab, dependencies = chrome) {
  if (
    !(await dependencies.permissions.contains({
      origins: [GOOGLE_LENS_ORIGIN],
    }))
  )
    return { status: "permission" };
  // Reuse a prior unsubmitted Google Images page after the user finishes
  // consent and explicitly retries. Never retry automatically after insertion.
  const previous = await rememberedGoogleLensTab(senderTab, dependencies);
  const tab =
    previous && isGoogleLensPage(previous.url)
      ? await dependencies.tabs.update(previous.id, { active: true })
      : await dependencies.tabs.create({ url: GOOGLE_LENS_PAGE, active: true });
  if (!Number.isInteger(tab?.id)) return { status: "unavailable" };
  await rememberGoogleLensTab(senderTab, tab.id, dependencies);
  const result = (status) => ({ status, tabId: tab.id });
  const getTab = async () => {
    try {
      await dependencies.tabs.get(senderTab);
      return await dependencies.tabs.get(tab.id);
    } catch {
      return null;
    }
  };
  // Extension API calls keep the worker active only during the bounded
  // user-requested handoff. Google's consent choice is never automated.
  const started = Date.now();
  while (Date.now() - started < 60000) {
    const current = await getTab();
    if (!current) return result("unavailable");
    if (isGoogleLensPage(current.url) && current.status === "complete") {
      let outcome;
      try {
        const [entry] = await dependencies.scripting.executeScript({
          target: { tabId: tab.id },
          func: insertGoogleLensCrop,
          args: [
            image,
            Math.min(12000, Math.max(250, 60000 - (Date.now() - started))),
          ],
        });
        outcome = entry?.result;
        // Privacy-safe diagnostics: no URL, file, screenshot, input values,
        // page labels, account data or cookies in the console.
        const c = outcome?.counts;
        console.info("[CapCar Lens] Upload control candidates", {
          search: Number(c?.search) || 0,
          upload: Number(c?.upload) || 0,
          namedInputs: Number(c?.namedInputs) || 0,
          imageInputs: Number(c?.imageInputs) || 0,
          opened: c?.opened === true,
          outcome: [
            "inserted",
            "already-selected",
            "unavailable",
            "wrong-page",
            "not-ready",
          ].includes(outcome?.status)
            ? outcome.status
            : "unknown",
        });
        if (outcome?.status === "already-selected")
          return result("already-selected");
        if (
          outcome?.status === "not-ready" ||
          outcome?.status === "wrong-page"
        ) {
          // Explicit pre-insertion outcome only. Do not repeat an ambiguous
          // failed submission. Allows same-page consent overlays to clear.
          await new Promise((resolve) => setTimeout(resolve, 800));
          continue;
        }
        if (outcome?.status !== "inserted") return result("unavailable");
      } catch {
        // Navigation during Google's own upload may interrupt script response.
        // Never resubmit the screenshot automatically.
        console.info(
          "[CapCar Lens] Upload response unavailable; checking for a results page.",
        );
      }
      const until = Date.now() + 10000;
      while (Date.now() < until) {
        const latest = await getTab();
        if (!latest) break;
        if (latest.status === "complete" && isGoogleLensResult(latest.url)) {
          console.info("[CapCar Lens] Lens results navigation observed.");
          return result("submitted");
        }
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
      console.info(
        "[CapCar Lens] No recognizable results navigation; upload not confirmed.",
      );
      return result(
        outcome?.status === "inserted" ? "inserted" : "unconfirmed",
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 800));
  }
  console.info("[CapCar Lens] Google Images readiness timed out.");
  return result("timeout");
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
      const tab = await rememberedGoogleLensTab(sender.tab.id);
      if (Number.isInteger(tab?.id)) {
        await chrome.tabs.update(tab.id, { active: true });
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
      return await googleLensHandoff(message.image, sender.tab.id);
    } finally {
      googleLensActive.delete(sender.tab.id);
    }
  })().then(sendResponse, () => sendResponse({ status: "unavailable" }));
  return true;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  // Only tab identifiers live in session storage; remove closed mappings.
  void (async () => {
    try {
      const entries = await chrome.storage.session.get(null);
      const keys = Object.entries(entries)
        .filter(
          ([key, value]) =>
            key.startsWith(GOOGLE_LENS_TAB_PREFIX) &&
            (key === googleLensTabKey(tabId) ||
              value?.tabId === tabId ||
              value?.expires <= Date.now()),
        )
        .map(([key]) => key);
      if (keys.length) await chrome.storage.session.remove(keys);
    } catch {
      /* session storage unavailable */
    }
  })();
});
