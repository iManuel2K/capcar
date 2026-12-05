/* global $, hoverSitePattern, hoverScriptId, hoverAllPattern, hoverAllId, capcarHiddenSites, capcarDefaultExcludes */
(() => {
  // The image handoff is a search screen, not a website permission prompt.
  if (location.hash.startsWith("#hover=")) return;
  const HOVER_ALL_PATTERN = hoverAllPattern(),
    HOVER_ALL_ID = hoverAllId();
  let chosen = null,
    enabled = false,
    globalEnabled = false,
    busy = false,
    epoch = 0;
  const region = $("hover-settings"),
    button = $("hover-toggle"),
    status = $("hover-site-status");
  const globalButton = $("hover-global-toggle"),
    globalStatus = $("hover-global-status");
  const files = ["image-hover-shared.js", "image-hover.js"];
  function display() {
    region.hidden = false;
    button.hidden = !chosen || globalEnabled;
    status.hidden = button.hidden;
    button.disabled = busy || !chosen || globalEnabled;
    button.textContent = enabled
      ? "Disable image Lens here"
      : "Show Lens on images";
    button.setAttribute("aria-pressed", String(enabled));
    globalButton.disabled = busy;
    globalButton.textContent = globalEnabled
      ? "Disable Lens on all websites"
      : "Enable Lens on all websites";
    globalButton.setAttribute("aria-pressed", String(globalEnabled));
  }
  function hasScript(scripts, id, pattern) {
    return scripts.some(
      (script) => script.id === id && script.matches?.includes(pattern),
    );
  }
  function scriptFor(id, pattern, exclusions = []) {
    return {
      id,
      matches: [pattern],
      js: files,
      allFrames: false,
      runAt: "document_idle",
      persistAcrossSessions: true,
      ...(id === HOVER_ALL_ID
        ? {
            excludeMatches: [...capcarDefaultExcludes(), ...exclusions],
          }
        : {}),
    };
  }
  async function refresh() {
    if (busy) return;
    const version = ++epoch;
    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      const pattern = tab?.incognito ? null : hoverSitePattern(tab?.url);
      const id = pattern ? hoverScriptId(pattern) : null;
      const scripts = await chrome.scripting.getRegisteredContentScripts({
        ids: [HOVER_ALL_ID, ...(id ? [id] : [])],
      });
      const globalGranted = await chrome.permissions.contains({
        origins: [HOVER_ALL_PATTERN],
      });
      const localGranted =
        pattern && (await chrome.permissions.contains({ origins: [pattern] }));
      if (version !== epoch || busy) return;
      globalEnabled =
        globalGranted && hasScript(scripts, HOVER_ALL_ID, HOVER_ALL_PATTERN);
      chosen =
        pattern && Number.isInteger(tab.id)
          ? { pattern, id, tabId: tab.id }
          : null;
      enabled = !!(chosen && localGranted && hasScript(scripts, id, pattern));
      if (chosen)
        status.textContent =
          (enabled ? "Enabled on " : "Enable only on ") +
          new URL(pattern).hostname +
          ". No image is sent until you choose a search.";
      globalStatus.textContent = globalEnabled
        ? "Enabled on supported HTTPS websites. Turn off to use individual sites."
        : "Optional access to all HTTPS websites for hover buttons. No image is sent until you choose a search.";
      display();
    } catch {
      if (version === epoch) {
        chosen = null;
        region.hidden = true;
      }
    }
  }
  async function injectActive(pattern, expectedTabId) {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    if (
      !tab ||
      tab.incognito ||
      !Number.isInteger(tab.id) ||
      (expectedTabId !== undefined && tab.id !== expectedTabId)
    )
      return;
    const current = hoverSitePattern(tab.url);
    const { capcarExclusions } =
      (await chrome.storage?.local?.get?.("capcarExclusions")) || {};
    if (capcarHiddenSites(capcarExclusions).includes(current)) return;
    if (current && (pattern === HOVER_ALL_PATTERN || current === pattern))
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files,
      });
  }
  async function stopInjected(pattern) {
    const tabs = await chrome.tabs.query({ url: [pattern] });
    await Promise.allSettled(
      tabs
        .filter((tab) => Number.isInteger(tab.id) && !tab.incognito)
        .map((tab) =>
          chrome.tabs.sendMessage(tab.id, { type: "image-hover-disable" }),
        ),
    );
  }
  button.addEventListener("click", async () => {
    if (!chosen || busy || globalEnabled) return;
    const site = chosen;
    busy = true;
    ++epoch;
    display();
    try {
      if (enabled) {
        await chrome.scripting.unregisterContentScripts({ ids: [site.id] });
        enabled = false;
        await stopInjected(site.pattern);
        const removed = await chrome.permissions.remove({
          origins: [site.pattern],
        });
        status.textContent = removed
          ? "Image buttons disabled here. Site access removed."
          : "Image buttons disabled here. Review site access in browser extension settings.";
      } else {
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
        if (!hasScript(existing, site.id, site.pattern))
          await chrome.scripting.registerContentScripts([
            scriptFor(site.id, site.pattern),
          ]);
        enabled = true;
        try {
          await injectActive(site.pattern, site.tabId);
        } catch {
          status.textContent =
            "Enabled. Refresh this website to show the badge.";
          return;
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
  globalButton.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    ++epoch;
    display();
    try {
      if (globalEnabled) {
        await chrome.scripting.unregisterContentScripts({
          ids: [HOVER_ALL_ID],
        });
        globalEnabled = false;
        // Stop already-loaded global overlays before releasing their grant.
        // Prior exact-site registrations are deliberately preserved.
        try {
          await stopInjected(HOVER_ALL_PATTERN);
        } catch {
          /* permission may already be revoked */
        }
        const removed = await chrome.permissions.remove({
          origins: [HOVER_ALL_PATTERN],
        });
        // Exact-site grants may be removed by the browser with the wildcard.
        // Recover only where an existing site-specific choice and grant remain.
        if (chosen) {
          const registered = await chrome.scripting.getRegisteredContentScripts(
            { ids: [chosen.id] },
          );
          enabled =
            hasScript(registered, chosen.id, chosen.pattern) &&
            (await chrome.permissions.contains({ origins: [chosen.pattern] }));
          status.textContent =
            (enabled ? "Enabled on " : "Enable only on ") +
            new URL(chosen.pattern).hostname +
            ". No image is sent until you choose a search.";
          if (enabled)
            try {
              await injectActive(chosen.pattern, chosen.tabId);
            } catch {
              /* refresh site */
            }
        }
        globalStatus.textContent = removed
          ? "All-sites mode disabled. Earlier individual sites can be re-enabled if access was removed. Refresh open tabs if needed."
          : "All-sites mode disabled. Review broad site access in browser extension settings.";
      } else {
        // The one dedicated, clearly labeled click is the only call site
        // requesting wildcard host access. Browser approval is required.
        const allowed = await chrome.permissions.request({
          origins: [HOVER_ALL_PATTERN],
        });
        if (!allowed) {
          globalStatus.textContent =
            "All-sites access declined. Individual site activation still works.";
          return;
        }
        const scripts = await chrome.scripting.getRegisteredContentScripts({
          ids: [HOVER_ALL_ID],
        });
        if (!hasScript(scripts, HOVER_ALL_ID, HOVER_ALL_PATTERN)) {
          try {
            await chrome.scripting.registerContentScripts([
              scriptFor(
                HOVER_ALL_ID,
                HOVER_ALL_PATTERN,
                capcarHiddenSites(
                  (await chrome.storage?.local?.get?.("capcarExclusions"))
                    ?.capcarExclusions,
                ),
              ),
            ]);
          } catch (error) {
            // If setup fails, do not leave unnecessary wildcard access behind.
            try {
              await chrome.permissions.remove({ origins: [HOVER_ALL_PATTERN] });
            } catch {
              /* user can revoke */
            }
            throw error;
          }
        }
        globalEnabled = true;
        try {
          await injectActive(HOVER_ALL_PATTERN);
        } catch {
          /* existing tab may require refresh */
        }
        globalStatus.textContent =
          "Enabled on supported HTTPS sites. Hover over a photo; refresh already-open tabs once if needed.";
      }
    } catch {
      globalStatus.textContent =
        "Could not change all-sites access. Check extension site access and try again.";
    } finally {
      busy = false;
      display();
    }
  });
  chrome.tabs.onActivated?.addListener(() => void refresh());
  chrome.tabs.onUpdated?.addListener((_id, change, tab) => {
    if (tab?.active && (change.url || change.status === "complete"))
      void refresh();
  });
  chrome.permissions.onRemoved?.addListener(() => void refresh());
  void refresh();
})();
