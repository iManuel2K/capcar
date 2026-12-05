/* global $, hoverSitePattern, hoverScriptId */
(() => {
  let chosen = null,
    enabled = false,
    busy = false,
    epoch = 0;
  const region = $("hover-settings"),
    button = $("hover-toggle"),
    status = $("hover-site-status");
  function display() {
    region.hidden = !chosen;
    button.disabled = busy || !chosen;
    button.textContent = enabled
      ? "Disable image Lens here"
      : "Show Lens on images";
    button.setAttribute("aria-pressed", String(enabled));
  }
  async function refresh() {
    if (busy) return;
    const version = ++epoch;
    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      const pattern = tab.incognito ? null : hoverSitePattern(tab.url);
      if (version !== epoch || busy) return;
      if (!pattern || !Number.isInteger(tab.id)) {
        chosen = null;
        display();
        return;
      }
      const id = hoverScriptId(pattern);
      const scripts = await chrome.scripting.getRegisteredContentScripts({
        ids: [id],
      });
      const granted = await chrome.permissions.contains({ origins: [pattern] });
      if (version !== epoch || busy) return;
      chosen = { pattern, id, tabId: tab.id };
      enabled =
        granted &&
        scripts.some(
          (script) => script.id === id && script.matches?.includes(pattern),
        );
      status.textContent =
        (enabled ? "Enabled on " : "Enable only on ") +
        new URL(pattern).hostname +
        ". No image is sent until you choose a search.";
      display();
    } catch {
      if (version === epoch) {
        chosen = null;
        display();
      }
    }
  }
  button.addEventListener("click", async () => {
    if (!chosen || busy) return;
    const site = chosen;
    busy = true;
    ++epoch;
    display();
    try {
      if (enabled) {
        await chrome.scripting.unregisterContentScripts({ ids: [site.id] });
        enabled = false;
        // Existing script instances are not removed by unregistering.
        const tabs = await chrome.tabs.query({ url: [site.pattern] });
        await Promise.allSettled(
          tabs
            .filter((tab) => Number.isInteger(tab.id))
            .map((tab) =>
              chrome.tabs.sendMessage(tab.id, { type: "image-hover-disable" }),
            ),
        );
        // Explicit disable also removes this optional host grant (may require
        // re-granting it later if loading a photo hosted on that domain).
        const removed = await chrome.permissions.remove({
          origins: [site.pattern],
        });
        status.textContent = removed
          ? "Image buttons disabled here. Site access removed."
          : "Image buttons disabled here. Review site access in browser extension settings.";
      } else {
        // Direct click gesture. The browser requests only the displayed site,
        // despite the manifest being able to declare other optional HTTPS hosts.
        const allowed = await chrome.permissions.request({
          origins: [site.pattern],
        });
        if (!allowed) {
          status.textContent =
            "Site access declined. You can still use manual capture or the image menu.";
          return;
        }
        const existing = await chrome.scripting.getRegisteredContentScripts({
          ids: [site.id],
        });
        if (!existing.length)
          await chrome.scripting.registerContentScripts([
            {
              id: site.id,
              matches: [site.pattern],
              js: ["image-hover-shared.js", "image-hover.js"],
              allFrames: false,
              runAt: "document_idle",
              persistAcrossSessions: true,
            },
          ]);
        enabled = true;
        const [tab] = await chrome.tabs.query({
          active: true,
          currentWindow: true,
        });
        if (
          tab?.id === site.tabId &&
          !tab.incognito &&
          hoverSitePattern(tab.url) === site.pattern
        ) {
          try {
            await chrome.scripting.executeScript({
              target: { tabId: site.tabId },
              files: ["image-hover-shared.js", "image-hover.js"],
            });
          } catch {
            status.textContent =
              "Enabled. Refresh this website to show the badge.";
            return;
          }
        }
        status.textContent = "Enabled. Hover over a photo to see CapCar Lens.";
      }
    } catch {
      status.textContent =
        "Could not change image buttons. Reload the extension and try again.";
    } finally {
      busy = false;
      display();
    }
  });
  // The side panel can remain open while the user navigates to another site.
  chrome.tabs.onActivated?.addListener(() => void refresh());
  chrome.tabs.onUpdated?.addListener((_id, change, tab) => {
    if (tab?.active && (change.url || change.status === "complete"))
      void refresh();
  });
  chrome.permissions.onRemoved?.addListener(() => void refresh());
  void refresh();
})();
