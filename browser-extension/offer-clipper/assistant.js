// Uses the popup's private, scoped CapCar API; never injects account data into a website.
/* global clipperFeedback, clipperBusy, $, api, token, normalizeAmount, garageVisible */
let workspace = null,
  currentKey = "",
  notificationsEnabled = false;
const workspaceStatus = $("workspace-status");
const money = (n, currency) =>
  new Intl.NumberFormat(undefined, { style: "currency", currency }).format(n);
function addOption(select, value, label) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  select.append(option);
}
function replaceOptions(select, placeholder) {
  select.replaceChildren();
  addOption(select, "", placeholder);
}
function selectedClip() {
  return workspace?.offers?.find(
    (c) => c.offer_key === $("saved-select").value,
  );
}
function vehicle() {
  return garageVisible ? $("garage-select").value : "";
}
function textNode(parent, text, tag = "p") {
  const n = document.createElement(tag);
  n.textContent = text;
  parent.append(n);
  return n;
}
function showBuilds() {
  const select = $("build-select");
  replaceOptions(select, "Select planned item");
  for (const build of workspace?.garage?.builds || [])
    if (build.vehicleId === vehicle())
      for (const item of build.items || [])
        addOption(
          select,
          JSON.stringify({
            vehicleId: build.vehicleId,
            buildId: build.id,
            itemId: item.id,
          }),
          build.name +
            " · " +
            item.title +
            (item.estimatedCostKnown
              ? " · " + money(item.estimatedCost, "EUR")
              : " · estimate unknown"),
        );
}
function showSaved() {
  const clip = selectedClip(),
    parent = $("saved-detail");
  parent.replaceChildren();
  $("watch-tools").hidden = !clip;
  if (!clip) return;
  const e = clip.entry;
  textNode(parent, e.title, "strong");
  textNode(
    parent,
    "Item price: " +
      money(e.price, e.currency) +
      " · " +
      (e.shipping === null
        ? "shipping unknown"
        : "shipping " + money(e.shipping, e.currency)) +
      " · " +
      (clip.extra_costs == null
        ? "extra charges unknown"
        : "extra charges " + money(clip.extra_costs, e.currency)),
  );
  textNode(
    parent,
    (e.shipping === null || clip.extra_costs == null
      ? "Known subtotal: "
      : "Entered total: ") +
      money(e.price + (e.shipping ?? 0) + (clip.extra_costs ?? 0), e.currency),
  );
  if (e.target !== null && e.price <= e.target)
    textNode(parent, "Recorded item price is at or below your target.");
  if (clip.watch_enabled)
    textNode(
      parent,
      "Automatic check: " +
        (clip.watch_status || "pending") +
        (clip.last_watch_at
          ? " · " + new Date(clip.last_watch_at).toLocaleString()
          : ""),
    );
  if (clip.alert_at && clip.alert_kind)
    textNode(
      parent,
      (clip.alert_kind === "target" ? "Target reached" : "Price dropped") +
        " · " +
        new Date(clip.alert_at).toLocaleString(),
    );
  if (garageVisible && clip.build_target)
    textNode(parent, "Build quote queued. Confirm in CapCar Saved Offers.");
  const history = e.history || [];
  textNode(
    parent,
    "Recorded item-price history (" + history.length + ")",
    "h3",
  );
  const points = history.slice(-8);
  const maxPrice = Math.max(1, ...points.map((p) => p.price));
  for (const point of points) {
    const row = document.createElement("div");
    row.className = "history-row";
    textNode(
      row,
      new Date(point.at).toLocaleDateString() +
        " · " +
        money(point.price, e.currency),
    );
    const track = document.createElement("div");
    track.className = "history-track";
    track.setAttribute("aria-hidden", "true");
    const bar = document.createElement("span");
    bar.style.width =
      Math.max(0, Math.min(100, (point.price / maxPrice) * 100)) + "%";
    track.append(bar);
    row.append(track);
    parent.append(row);
  }
  $("watch-target").value = e.target === null ? "" : String(e.target);
  $("watch-enabled").checked = clip.watch_enabled === true;
  // Exact eBay item URLs or authenticated partner-feed observations only.
  let canWatch =
    e.provider === "partner" &&
    e.observation === "provider" &&
    Boolean(e.providerItemId);
  try {
    const u = new URL(e.url);
    canWatch ||=
      /^(www\.)?ebay\.(de|com|co\.uk|fr|it|es|at|nl|be)$/.test(u.hostname) &&
      /^\/itm\/(?:[^/]+\/)?\d{1,20}\/?$/.test(u.pathname);
  } catch {}
  $("watch-enabled").disabled = !canWatch;
}
async function loadWorkspace(preferred) {
  if (!token) return;
  const credential = token;
  clipperFeedback(workspaceStatus, "Loading your saved offers…", "loading");
  clipperBusy($("load-workspace"), true, "Loading…");
  $("load-workspace").disabled = true;
  try {
    const result = await api("workspace");
    if (!token || token !== credential) return;
    const oldVehicle = vehicle(),
      oldOffer = preferred || $("saved-select").value;
    workspace = result;
    const select = $("saved-select");
    replaceOptions(select, "Select saved offer");
    for (const clip of result.offers || [])
      addOption(
        select,
        clip.offer_key,
        clip.entry.title + " · " + money(clip.entry.price, clip.entry.currency),
      );
    if ((result.offers || []).some((c) => c.offer_key === oldOffer))
      select.value = oldOffer;
    const garage = $("garage-select");
    replaceOptions(garage, "No vehicle selected");
    for (const v of (garageVisible ? result.garage?.vehicles : []) || [])
      addOption(
        garage,
        v.id,
        v.productionYear + " " + v.make + " " + v.model + " · " + v.platform,
      );
    if (garageVisible && (result.garage?.vehicles || []).some((v) => v.id === oldVehicle))
      garage.value = oldVehicle;
    $("garage-note").textContent = result.scopes?.garageAccess
      ? "Only synchronized vehicle and planned build summaries are shared. No VIN or photos."
      : "Garage access is off. Generate a new code with the optional garage permission in Saved Offers.";
    $("ai-review").disabled =
      !garageVisible || !result.scopes?.aiAccess || !result.scopes?.garageAccess;
    $("workspace-content").hidden = false;
    showBuilds();
    showSaved();
    clipperFeedback(workspaceStatus, (result.offers || []).length + " private saved offers.", "success");
    const local = await chrome.storage.local.get("clipperNotifySince");
    notificationsEnabled = Boolean(local.clipperNotifySince);
    $("notify-toggle").textContent = notificationsEnabled
      ? "Disable desktop alerts"
      : "Enable desktop alerts";
  } catch (e) {
    clipperFeedback(workspaceStatus, e.message || "Workspace unavailable. Try again.", "error");
  } finally {
    $("load-workspace").disabled = false;
    clipperBusy($("load-workspace"), false, garageVisible ? "Load saved offers & garage" : "Load saved offers");
  }
}
$("load-workspace").addEventListener("click", () => loadWorkspace());
$("garage-select").addEventListener("change", showBuilds);
window.addEventListener("clipper-garage-preference", () => {
  if (!garageVisible) {
    replaceOptions($("garage-select"), "No vehicle selected");
    showBuilds();
    showSaved();
  } else if (token && !$("workspace-content").hidden) void loadWorkspace();
});
$("saved-select").addEventListener("change", showSaved);
window.addEventListener("clipper-saved", (e) => {
  currentKey = e.detail;
  if (!$("workspace-content").hidden) void loadWorkspace(currentKey);
});
window.addEventListener("clipper-disconnected", () => {
  workspace = null;
  currentKey = "";
  notificationsEnabled = false;
  replaceOptions($("garage-select"), "No vehicle selected");
  replaceOptions($("saved-select"), "Select saved offer");
  $("saved-detail").replaceChildren();
  $("advice-result").replaceChildren();
  $("fitment-result").replaceChildren();
  showBuilds();
});
async function action(button, task) {
  const el = $(button);
  el.disabled = true;
  clipperFeedback(workspaceStatus, "Working…", "loading");
  const originalLabel = el.textContent;
  clipperBusy(el, true, "Working…");
  try {
    await task();
    workspaceStatus.setAttribute?.("data-feedback", "success");
  } catch (e) {
    clipperFeedback(workspaceStatus, e.message || "CapCar request failed. Try again.", "error");
  } finally {
    el.disabled = false;
    clipperBusy(el, false, originalLabel);
  }
}
$("watch-save").addEventListener("click", () =>
  action("watch-save", async () => {
    const clip = selectedClip();
    if (!clip) throw Error("Select a saved offer.");
    const raw = $("watch-target").value.trim(),
      amount = normalizeAmount(raw);
    if (raw && (!amount || Number(amount) <= 0))
      throw Error("Enter a positive target amount.");
    await api("watch", "POST", {
      key: clip.offer_key,
      target: raw ? Number(amount) : null,
      enabled: $("watch-enabled").checked && !$("watch-enabled").disabled,
    });
    await loadWorkspace(clip.offer_key);
    workspaceStatus.textContent = "Target and watch saved.";
  }),
);
$("fitment-check").addEventListener("click", () =>
  action("fitment-check", async () => {
    const partNumber = $("part-number").value.trim();
    if (!vehicle() || !partNumber)
      throw Error("Select a garage vehicle and enter an exact part number.");
    const result = await api("fitment", "POST", {
      vehicleId: vehicle(),
      partNumber,
    });
    const parent = $("fitment-result");
    parent.replaceChildren();
    textNode(parent, "Fitment evidence: " + result.status, "strong");
    if (result.reason) textNode(parent, result.reason);
    if (result.provider) textNode(parent, "Source: " + result.provider);
    for (const record of result.records || []) {
      textNode(
        parent,
        (record.verdict || "") + " · " + (record.source || "Provider record"),
      );
      if (record.note) textNode(parent, record.note);
      try {
        const u = new URL(record.url);
        if (u.protocol === "https:" && !u.username && !u.password) {
          const a = document.createElement("a");
          a.href = u.href;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.textContent = "Open original evidence ↗";
          parent.append(a);
        }
      } catch {}
    }
    for (const warning of result.warnings || []) textNode(parent, warning);
    textNode(
      parent,
      "Confirm exact part number, vehicle identity and installation requirements before purchasing.",
    );
    workspaceStatus.textContent = "Fitment check complete.";
  }),
);
$("build-queue").addEventListener("click", () =>
  action("build-queue", async () => {
    const clip = selectedClip(),
      target = $("build-select").value;
    if (!garageVisible || !clip || !target)
      throw Error("Select a saved offer and planned build item.");
    await api("build", "POST", {
      key: clip.offer_key,
      target: JSON.parse(target),
    });
    await loadWorkspace(clip.offer_key);
    workspaceStatus.textContent =
      "Quote queued. Confirm it in CapCar Saved Offers to sync it safely.";
  }),
);
async function reviewListing(useAi) {
  if (useAi && !garageVisible) throw Error("Enable Garage tools in Settings first.");
  const clip = selectedClip();
  if (!clip) throw Error("Select a saved offer.");
  const result = await api("advice", "POST", {
    key: clip.offer_key,
    partNumber: $("part-number").value.trim(),
    ...(vehicle() ? { vehicleId: vehicle() } : {}),
    useAi,
  });
  const parent = $("advice-result");
  parent.replaceChildren();
  textNode(
    parent,
    result.source === "ai"
      ? "Connected AI review · unverified guidance"
      : "Buying checklist · rules-based",
    "strong",
  );
  for (const check of result.checks || []) textNode(parent, check);
  if (result.answer) textNode(parent, result.answer);
  for (const warning of result.warnings || []) textNode(parent, warning);
  if (result.notice) textNode(parent, result.notice);
  workspaceStatus.textContent = "Buying review ready.";
}
$("rule-review").addEventListener("click", () =>
  action("rule-review", () => reviewListing(false)),
);
$("ai-review").addEventListener("click", () =>
  action("ai-review", () => reviewListing(true)),
);
$("notify-toggle").addEventListener("click", () => {
  if (notificationsEnabled) {
    chrome.storage.local
      .remove("clipperNotifySince")
      .then(() => chrome.alarms.clear("capcar-price-alerts"))
      .then(() => {
        notificationsEnabled = false;
        $("notify-toggle").textContent = "Enable desktop alerts";
        workspaceStatus.textContent = "Desktop alerts disabled.";
      })
      .catch(() => {
        workspaceStatus.textContent = "Could not disable desktop alerts.";
      });
    return;
  }
  // Request optional notification permission synchronously on the user's click.
  chrome.permissions
    .request({ permissions: ["notifications"] })
    .then(async (granted) => {
      if (!granted) {
        workspaceStatus.textContent =
          "Browser notification permission declined.";
        return;
      }
      await chrome.storage.local.set({
        clipperNotifySince: new Date().toISOString(),
      });
      await chrome.alarms.create("capcar-price-alerts", {
        periodInMinutes: 360,
      });
      notificationsEnabled = true;
      $("notify-toggle").textContent = "Disable desktop alerts";
      workspaceStatus.textContent =
        "Desktop alerts enabled. Checks run in scheduled batches.";
    })
    .catch(() => {
      workspaceStatus.textContent = "Desktop alerts unavailable.";
    });
});
