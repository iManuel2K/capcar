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
