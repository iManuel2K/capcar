// User-initiated, optional Google Lens handoff.
importScripts(
  "google-lens-worker.js",
  "image-hover-shared.js",
  "image-hover-worker.js",
  "pair-worker.js",
);
// Keep private credentials and browser preferences out of content-script storage access.
try {
  void chrome.storage.local.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" }).catch(() => {});
} catch { /* older browser; pairing also enforces trusted access */ }
// Optional account alert polling; never reads tabs or marketplace pages.
const NAME = "capcar-price-alerts";
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== NAME) return;
  try {
    const state = await chrome.storage.local.get([
      "capcarClipperToken",
      "clipperNotifySince",
    ]);
    const token = state.capcarClipperToken,
      since = state.clipperNotifySince;
    if (
      !token ||
      !since ||
      !(await chrome.permissions.contains({ permissions: ["notifications"] }))
    ) {
      await chrome.alarms.clear(NAME);
      return;
    }
    const response = await fetch("https://capcar.dev/api/clipper/alerts", {
      headers: { Authorization: "Bearer " + token },
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (response.status === 401) {
      await chrome.alarms.clear(NAME);
      await chrome.storage.local.remove("clipperNotifySince");
      return;
    }
    if (!response.ok) return;
    const result = await response.json();
    const latest = await chrome.storage.local.get([
      "capcarClipperToken",
      "clipperNotifySince",
    ]);
    if (
      latest.capcarClipperToken !== token ||
      latest.clipperNotifySince !== since
    )
      return;
    let newest = since;
    for (const alert of (Array.isArray(result.alerts)
      ? result.alerts
      : []
    ).slice(0, 20)) {
      if (
        typeof alert.at !== "string" ||
        !Number.isFinite(Date.parse(alert.at)) ||
        Date.parse(alert.at) <= Date.parse(since)
      )
        continue;
      if (
        !/^[a-f0-9]{64}$/.test(alert.key) ||
        !["EUR", "GBP", "USD"].includes(alert.currency) ||
        !Number.isFinite(alert.price)
      )
        continue;
      const title =
        alert.kind === "target"
          ? "CapCar: target reached"
          : "CapCar: price drop";
      await chrome.notifications.create(
        "capcar-" + alert.key + "-" + Date.parse(alert.at),
        {
          type: "basic",
          iconUrl: "icons/icon-128.png",
          title,
          message:
            String(alert.title).slice(0, 100) +
            " · " +
            new Intl.NumberFormat(undefined, {
              style: "currency",
              currency: alert.currency,
            }).format(alert.price) +
            " · observed " +
            new Date(alert.at).toLocaleDateString(),
        },
      );
      if (Date.parse(alert.at) > Date.parse(newest)) newest = alert.at;
    }
    const current = await chrome.storage.local.get("capcarClipperToken");
    if (current.capcarClipperToken === token)
      await chrome.storage.local.set({ clipperNotifySince: newest });
  } catch {
    /* retry on next permitted alarm */
  }
});

chrome.runtime.onStartup.addListener(async () => {
  try {
    const state = await chrome.storage.local.get([
      "capcarClipperToken",
      "clipperNotifySince",
    ]);
    if (
      state.capcarClipperToken &&
      state.clipperNotifySince &&
      (await chrome.permissions.contains({ permissions: ["notifications"] })) &&
      !(await chrome.alarms.get(NAME))
    )
      await chrome.alarms.create(NAME, { periodInMinutes: 360 });
  } catch {}
});

chrome.commands?.onCommand.addListener((command, tab) => {
  if (command === "open-parts-lens" && !tab?.incognito)
    void chrome.tabs
      .create({ url: chrome.runtime.getURL("panel.html#lens") })
      .catch(() => {});
});
