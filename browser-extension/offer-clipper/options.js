/* global hoverSitePattern, hoverAllId, capcarHiddenSites, capcarDefaultExcludes */
const el = (key) => document.getElementById(key);
const store = chrome.storage.local;
const keys = [
  "capcarExclusions",
  "capcarHistoryEnabled",
  "capcarRecentSearches",
  "capcarWishlist",
  "capcarAutoCompare",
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
  } catch {
    report(
      "Could not save this change. Check extension settings and try again.",
    );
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
            ? { capcarRecentSearches: [] }
            : {}),
        }),
      ),
  );
}
el("clear").addEventListener(
  "click",
  () => void run(() => store.set({ capcarRecentSearches: [] })),
);
chrome.storage.onChanged?.addListener(() => void render());
void render();
