/* global hoverSitePattern, hoverAllId, capcarHiddenSites, capcarDefaultExcludes */
const el = (key) => document.getElementById(key);
const store = chrome.storage.local;
const keys = [
  "capcarExclusions",
  "capcarHistoryEnabled",
  "capcarRecentSearches",
  "capcarWishlist",
  "capcarAutoCompare",
  "capcarCloudHistoryAccount",
  "capcarClipperToken",
];
const report = (message) => {
  el("settings-status").textContent = message;
};
function list(id, values, placeholder, actionLabel, remove) {
  const root = el(id);
  root.replaceChildren();
  if (!values.length) {
    const item = document.createElement("li");
    item.textContent = placeholder;
    root.append(item);
  }
  values.forEach((value, i) => {
    const item = document.createElement("li");
    item.append(value.label ?? value);
    if (actionLabel) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "secondary";
      button.textContent = actionLabel;
      button.addEventListener("click", () => void run(() => remove(i)));
      item.append(" ", button);
    }
    root.append(item);
  });
}
async function setExclusions(sites) {
  const registered = await chrome.scripting.getRegisteredContentScripts({
    ids: [hoverAllId()],
  });
  if (registered.length)
    await chrome.scripting.updateContentScripts([
      {
        id: hoverAllId(),
        excludeMatches: [...capcarDefaultExcludes(), ...sites],
      },
    ]);
  await store.set({ capcarExclusions: sites });
  const targets = sites.length ? await chrome.tabs.query({ url: sites }) : [];
  await Promise.allSettled(
    targets.map((tab) =>
      chrome.tabs.sendMessage(tab.id, { type: "image-hover-disable" }),
    ),
  );
}
async function render() {
  const data = await store.get(keys);
  const hidden = capcarHiddenSites(data.capcarExclusions);
  const wishlist = Array.isArray(data.capcarWishlist)
    ? data.capcarWishlist
    : [];
  const recent = Array.isArray(data.capcarRecentSearches)
    ? data.capcarRecentSearches
    : [];
  el("auto").checked = data.capcarAutoCompare === true;
  el("history").checked = data.capcarHistoryEnabled === true;
  el("sync-history").checked = Boolean(
    data.capcarHistoryEnabled &&
    data.capcarCloudHistoryAccount &&
    data.capcarCloudHistoryAccount ===
      (await capcarAccountFingerprint(data.capcarClipperToken)),
  );
  list(
    "exclusions",
    hidden.map((site) => new URL(site).hostname),
    "No websites hidden.",
    "Allow",
    (i) => setExclusions(hidden.filter((_, n) => n !== i)),
  );
  list(
    "wishlist",
    wishlist.map((item) => item.title),
    "No parts saved yet.",
    "Remove",
    (i) => store.set({ capcarWishlist: wishlist.filter((_, n) => n !== i) }),
  );
  list(
    "recent",
    recent.map(
      (item) =>
        new Date(item.at).toLocaleDateString() +
        " · " +
        item.action +
        (item.query ? " · " + item.query : ""),
    ),
    "No history on this browser.",
  );
}
async function run(task) {
  try {
    await task();
    await render();
    report("Settings saved.");
  } catch (e) {
    report(
      e.message ||
        "Could not save this change. Check extension settings and try again.",
    );
    await render().catch(() => {});
  }
}
el("hide-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = el("host");
  const raw = input.value.trim();
  const site = hoverSitePattern(raw.includes("://") ? raw : "https://" + raw);
  if (!site) {
    report("Enter a supported public HTTPS website.");
    return;
  }
  void run(async () => {
    const { capcarExclusions } = await store.get("capcarExclusions");
    await setExclusions(
      capcarHiddenSites([site, ...capcarHiddenSites(capcarExclusions)]),
    );
    input.value = "";
  });
});
for (const [id, key] of [
  ["auto", "capcarAutoCompare"],
  ["history", "capcarHistoryEnabled"],
]) {
  el(id).addEventListener(
    "change",
    () =>
      void run(() =>
        store.set({
          [key]: el(id).checked,
          ...(id === "history" && !el(id).checked
            ? { capcarRecentSearches: [], capcarCloudHistoryAccount: "" }
            : {}),
        }),
      ),
  );
}
el("clear").addEventListener(
  "click",
  () => void run(() => store.set({ capcarRecentSearches: [] })),
);
chrome.storage.onChanged?.addListener((changes) => {
  if (changes.capcarClipperToken) {
    el("cloud-wishlist").replaceChildren();
    el("cloud-history").replaceChildren();
    el("cloud-status").textContent = "Refresh for the current account.";
  }
  void render();
});
void render();

/* global capcarResearch, capcarAccountFingerprint */
async function renderCloud() {
  try {
    const { capcarClipperToken } = await store.get("capcarClipperToken");
    const { items } = await capcarResearch(
      "GET",
      undefined,
      capcarClipperToken,
    );
    const wishes = items.filter((i) => i.kind === "wishlist");
    const history = items.filter((i) => i.kind === "history");
    list(
      "cloud-wishlist",
      wishes.map((i) => i.payload.title),
      "No account wishlist items.",
      "Remove",
      (i) =>
        capcarResearch(
          "POST",
          { action: "remove", id: wishes[i].id },
          capcarClipperToken,
        ).then(renderCloud),
    );
    list(
      "cloud-history",
      history.map(
        (i) =>
          i.payload.action + (i.payload.query ? " · " + i.payload.query : ""),
      ),
      "No account history.",
      "Remove",
      (i) =>
        capcarResearch(
          "POST",
          { action: "remove", id: history[i].id },
          capcarClipperToken,
        ).then(renderCloud),
    );
    el("cloud-status").textContent =
      "Private account: " +
      wishes.length +
      " wishlist items · " +
      history.length +
      " searches";
  } catch (e) {
    el("cloud-status").textContent = e.message;
  }
}
el("cloud-refresh").addEventListener("click", () => void renderCloud());
el("sync-history").addEventListener(
  "change",
  () =>
    void run(async () => {
      if (!el("sync-history").checked) {
        await store.remove("capcarCloudHistoryAccount");
        return;
      }
      const { capcarClipperToken } = await store.get("capcarClipperToken");
      await capcarResearch("GET", undefined, capcarClipperToken);
      await store.set({
        capcarHistoryEnabled: true,
        capcarCloudHistoryAccount:
          await capcarAccountFingerprint(capcarClipperToken),
      });
    }),
);
el("cloud-history-clear").addEventListener(
  "click",
  () =>
    void run(async () => {
      await capcarResearch("POST", { action: "clearHistory" });
      await renderCloud();
    }),
);
el("wishlist-upload").addEventListener(
  "click",
  () =>
    void run(async () => {
      const { capcarWishlist, capcarClipperToken } = await store.get([
        "capcarWishlist",
        "capcarClipperToken",
      ]);
      const { items } = await capcarResearch(
        "GET",
        undefined,
        capcarClipperToken,
      );
      const existing = new Set(
        items
          .filter((i) => i.kind === "wishlist")
          .map((i) => i.payload.title.toLowerCase()),
      );
      const entries = [];
      for (const wish of (capcarWishlist || []).slice(0, 60)) {
        if (
          typeof wish.title !== "string" ||
          !wish.title.trim() ||
          existing.has(wish.title.toLowerCase())
        )
          continue;
        existing.add(wish.title.toLowerCase());
        entries.push({
          id: crypto.randomUUID(),
          kind: "wishlist",
          payload: { title: wish.title.slice(0, 120) },
        });
      }
      for (let i = 0; i < entries.length; i += 30)
        await capcarResearch(
          "POST",
          { action: "save", entries: entries.slice(i, i + 30) },
          capcarClipperToken,
        );
      await renderCloud();
    }),
);

// Account pairing is deliberately confined to the extension settings page.
(() => {
  const key = "capcarClipperToken";
  let active = "";
  let revision = 0;
  const status = el("account-status");
  const badge = el("account-badge");
  function accountFeedback(message, state = "info") {
    status.textContent = message;
    status.setAttribute("data-feedback", state);
  }
  function display(token, message, state = "info") {
    active = token;
    badge.textContent = token ? (state === "loading" ? "Checking…" : state === "error" ? "Unverified" : "Connected") : "Not connected";
    badge.classList.toggle("connected", Boolean(token));
    el("connect-details").hidden = Boolean(token);
    el("disconnect").hidden = !token;
    accountFeedback(message, state);
  }
  async function session(method, token) {
    let response;
    try { response = await fetch("https://capcar.dev/api/clipper/session", {
      method, credentials: "omit", redirect: "error", cache: "no-store",
      headers: { Authorization: "Bearer " + token },
      signal: AbortSignal.timeout(25000),
    }); } catch { throw Error("Could not reach CapCar. Check your connection and try again."); }
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const error = Error(body?.error || "CapCar service unavailable.");
      error.status = response.status;
      throw error;
    }
    if (!body || typeof body !== "object") throw Error("CapCar returned an unexpected response. Try again.");
    return body;
  }
  async function clearToken(expected) {
    const data = await store.get(key);
    if (data[key] !== expected) return;
    await store.remove(key);
    await store.remove("clipperNotifySince");
    await chrome.alarms?.clear("capcar-price-alerts");
  }
  async function refreshAccount() {
    const currentRevision = ++revision;
    try {
      await store.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" });
      const data = await store.get(key);
      if (currentRevision !== revision) return;
      const token = typeof data[key] === "string" ? data[key] : "";
      display(token, token ? "Checking connection…" : "Connect once to save offers directly to your private account.", token ? "loading" : "info");
      if (!token) return;
      try {
        const result = await session("GET", token);
        if (currentRevision !== revision) return;
        if (result.connected !== true) throw Error("Connection could not be verified.");
        display(token, "Connected. Your saved offers are private.", "success");
      } catch (error) {
        if (currentRevision !== revision) return;
        if (error.status === 401) {
          await clearToken(token);
          display("", "Connection expired. Connect again.", "error");
        } else display(token, "Could not check your connection. Try again when online.", "error");
      }
    } catch { status.textContent = "Account storage unavailable."; }
  }
  el("connect").addEventListener("click", async () => {
    const candidate = el("token").value.trim();
    if (!/^cc_[A-Za-z0-9_-]{43}$/.test(candidate)) {
      status.textContent = "Enter the connection code from CapCar Saved Offers.";
      return;
    }
    el("connect").disabled = true;
    accountFeedback("Connecting…", "loading");
    el("connect").setAttribute("aria-busy", "true");
    try {
      const result = await session("GET", candidate);
      if (result.connected !== true) throw Error("Connection could not be verified.");
      await store.set({ [key]: candidate });
      await store.remove("clipperNotifySince");
      await chrome.alarms?.clear("capcar-price-alerts");
      el("token").value = "";
      display(candidate, "Connected. Return to the extension to start shopping.", "success");
    } catch (error) { accountFeedback(error.message || "Could not connect.", "error"); }
    finally { el("connect").disabled = false; el("connect").setAttribute("aria-busy", "false"); }
  });
  el("pair-account").addEventListener("click", async () => {
    try {
      const result = await chrome.runtime.sendMessage({ type: "capcar-pair-start" });
      if (!result?.ok) throw Error();
      status.textContent = "Approve the connection in the CapCar tab, then return here.";
    } catch { status.textContent = "Could not open CapCar. Try a connection code instead."; }
  });
  el("disconnect").addEventListener("click", async () => {
    const candidate = active;
    if (!candidate) return;
    el("disconnect").disabled = true;
    el("disconnect").setAttribute("aria-busy", "true");
    accountFeedback("Disconnecting…", "loading");
    try {
      try { await session("DELETE", candidate); }
      catch (error) { if (error.status !== 401) throw error; }
      await clearToken(candidate);
      await refreshAccount();
      if (!active) accountFeedback("Disconnected. Your saved account offers remain.", "success");
    } catch { accountFeedback("Could not revoke access. Try again or revoke in CapCar Saved Offers.", "error"); }
    finally { el("disconnect").disabled = false; el("disconnect").setAttribute("aria-busy", "false"); }
  });
  const preference = el("show-garage");
  async function readPreference() {
    const data = await store.get("capcarShowGarage");
    preference.checked = data.capcarShowGarage === true;
  }
  preference.addEventListener("change", async () => {
    try {
      await store.set({ capcarShowGarage: preference.checked });
      report("Layout preference saved.");
    } catch { await readPreference(); report("Could not save layout preference."); }
  });
  chrome.storage.onChanged?.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[key]) void refreshAccount();
    if (changes.capcarShowGarage) void readPreference();
  });
  void readPreference().catch(() => {});
  void refreshAccount();
})();

el("replay-tour").addEventListener("click", async () => {
  try {
    await store.set({ capcarOnboardingDone: false });
    report("Quick-start guide enabled. Reopen the extension.");
  } catch { report("Could not save the quick-start preference. Try again."); }
});
