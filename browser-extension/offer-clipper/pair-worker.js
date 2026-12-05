const pairKey = "capcarPendingPair";
const pairOrigin = "https://capcar.dev";
const pairPath = "/marketplace/clipper-connect";
const publicPairCode = /^[a-f0-9-]{36}$/i;
let startingPair = false;
function pairTrustedExtensionPage(sender) {
  try {
    const url = new URL(sender.url);
    return (
      sender.id === chrome.runtime.id &&
      url.origin === new URL(chrome.runtime.getURL("/")).origin &&
      url.protocol === new URL(chrome.runtime.getURL("/")).protocol &&
      url.hostname === chrome.runtime.id &&
      ["/popup.html", "/panel.html", "/options.html"].includes(url.pathname) &&
      !sender.tab?.incognito
    );
  } catch {
    return false;
  }
}
async function startPair() {
  if (startingPair) return { ok: false };
  startingPair = true;
  try {
    const nonce = crypto.randomUUID();
    const token =
      "cc_" +
      btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
        .replace(/=/g, "")
        .replace(/\+/g, "-")
        .replace(/\//g, "_");
    const bytes = new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)),
    );
    const hash = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
      "",
    );
    const tab = await chrome.tabs.create({ url: "about:blank", active: true });
    if (!Number.isInteger(tab.id) || tab.incognito) return { ok: false };
    await chrome.storage.session.set({
      [pairKey]: {
        nonce,
        token,
        hash,
        tabId: tab.id,
        expiresAt: Date.now() + 10 * 60000,
      },
    });
    await chrome.tabs.update(tab.id, {
      url: pairOrigin + pairPath + "#pair=" + nonce,
    });
    return { ok: true };
  } finally {
    startingPair = false;
  }
}
async function pairAtWebsite(message, sender) {
  if (
    sender.id !== chrome.runtime.id ||
    sender.frameId !== 0 ||
    !Number.isInteger(sender.tab?.id) ||
    sender.tab.incognito ||
    typeof message.nonce !== "string" ||
    !publicPairCode.test(message.nonce)
  )
    return { ok: false };
  const page = new URL(sender.url);
  if (
    page.origin !== pairOrigin ||
    page.pathname.replace(/\/$/, "") !== pairPath
  )
    return { ok: false };
  const record = (await chrome.storage.session.get(pairKey))[pairKey];
  if (
    !record ||
    record.nonce !== message.nonce ||
    record.tabId !== sender.tab.id ||
    record.expiresAt <= Date.now()
  )
    return { ok: false };
  if (message.type === "capcar-pair-prepare")
    return { ok: true, hash: record.hash };
  const response = await fetch(pairOrigin + "/api/clipper/session", {
    headers: { Authorization: "Bearer " + record.token },
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) return { ok: false };
  const latest = (await chrome.storage.session.get(pairKey))[pairKey];
  if (latest?.nonce !== record.nonce || record.expiresAt <= Date.now())
    return { ok: false };
  await chrome.storage.local.setAccessLevel?.({
    accessLevel: "TRUSTED_CONTEXTS",
  });
  await chrome.storage.local.set({ capcarClipperToken: record.token });
  await chrome.storage.local.remove("clipperNotifySince");
  await chrome.alarms?.clear("capcar-price-alerts");
  await chrome.storage.session.remove(pairKey);
  return { ok: true };
}
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  let operation;
  if (message?.type === "capcar-pair-start" && pairTrustedExtensionPage(sender))
    operation = startPair();
  if (["capcar-pair-prepare", "capcar-pair-complete"].includes(message?.type))
    operation = pairAtWebsite(message, sender);
  if (!operation) return false;
  void operation.then(reply, () => reply({ ok: false }));
  return true;
});
