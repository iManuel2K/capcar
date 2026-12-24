/* global capcarUniqueOffers, capcarDealSummary */
const $ = (id) => document.getElementById(id);
const fields = Object.fromEntries(
  ["title", "price", "currency", "shipping", "extraCosts"].map((key) => [
    key,
    $(key),
  ]),
);
const status = $("status");
const review = $("review");
const read = $("read");
const compare = $("compare");
const tokenKey = "capcarClipperToken";
let listing,
  tabId,
  initialUrl,
  token = "",
  busy = false,
  windowId,
  exactQuote = false,
  detectedPartNumber = "";
function showClipperView(name) {
  const lens = name === "lens";
  $("listing-view").hidden = lens;
  $("lens-view").hidden = !lens;
  $("view-listing").setAttribute?.("aria-pressed", String(!lens));
  $("view-lens").setAttribute?.("aria-pressed", String(lens));
  if (!lens) window.dispatchEvent?.(new Event("clipper-listing-view"));
}
$("view-listing").addEventListener("click", () => showClipperView("listing"));
$("view-lens").addEventListener("click", () => showClipperView("lens"));
$("open-lens").addEventListener("click", () => {
  showClipperView("lens");
  $("view-lens").focus?.();
});
$("show-manual-search").addEventListener("click", () => {
  const form = $("offer-form"),
    open = form.hidden;
  form.hidden = !open;
  $("show-manual-search").setAttribute?.("aria-expanded", String(open));
  if (open) fields.title.focus?.();
});
function setAccount() {
  $("account-badge").textContent = token ? "Connected" : "Connect";
  $("account-badge").classList?.toggle("connected", Boolean(token));
  $("connect-details").hidden = Boolean(token);
  $("disconnect").hidden = !token;
  $("web-review").hidden = !token;
  review.textContent = token ? "Save listing" : "Review listing ↗";
  compare.textContent = token ? "Find similar" : "Find similar ↗";
  $("workspace-tools").hidden = !token;
  if (!token) {
    $("workspace-content").hidden = true;
    window.dispatchEvent?.(new Event("clipper-disconnected"));
  }
}
function priceCompareQuery() {
  return $("search-query").value || detectedPartNumber || fields.title.value;
}
function amountPreview() {
  compare.disabled = !comparisonUrl(priceCompareQuery()) || busy;
  const price = normalizeAmount(fields.price.value),
    shipping = normalizeAmount(fields.shipping.value),
    extra = normalizeAmount(fields.extraCosts.value),
    currency = normalizeCurrency(fields.currency.value);
  const invalid = [
    ["price", price],
    ["shipping", shipping],
    ["extraCosts", extra],
  ].filter(([key, amount]) => fields[key].value.trim() && !amount);
  for (const key of ["price", "shipping", "extraCosts"])
    fields[key].setAttribute?.(
      "aria-invalid",
      String(invalid.some(([field]) => field === key)),
    );
  $("total").textContent =
    !invalid.length && price && currency
      ? new Intl.NumberFormat(undefined, {
          style: "currency",
          currency,
        }).format(Number(price) + Number(shipping || 0) + Number(extra || 0))
      : "—";
  $("total-note").textContent = invalid.length
    ? "Check the entered amounts (e.g. 1.234,50 or 1,234.50; maximum 1,000,000)."
    : price && currency
      ? shipping && extra
        ? "Known total including entered charges"
        : shipping
          ? "Subtotal · additional charges unknown"
          : "Subtotal · shipping unknown"
      : "Enter price and currency";
}
for (const el of Object.values(fields))
  el.addEventListener("input", amountPreview);
$("search-query").addEventListener("input", amountPreview);
fields.title.addEventListener("input", () => {
  detectedPartNumber = "";
  amountPreview();
});
async function clearConnection() {
  token = "";
  try {
    await chrome.storage.local.remove(tokenKey);
    await chrome.storage.local.remove("clipperNotifySince");
    await chrome.alarms?.clear("capcar-price-alerts");
  } catch {
    /* unavailable storage */
  }
  setAccount();
}
async function api(path, method = "GET", body, credential = token) {
  const response = await fetch("https://capcar.dev/api/clipper/" + path, {
    method,
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    headers: {
      Authorization: "Bearer " + credential,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(path === "parts-lens" ? 52000 : 25000),
  });
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401 && token && credential === token)
      await clearConnection();
    throw Error(
      typeof result?.error === "string"
        ? result.error
        : "CapCar service unavailable.",
    );
  }
  return result;
}
async function initAccount() {
  try {
    await chrome.storage.local.setAccessLevel?.({
      accessLevel: "TRUSTED_CONTEXTS",
    });
    const stored = await chrome.storage.local.get(tokenKey);
    if (typeof stored?.[tokenKey] !== "string") return;
    token = stored[tokenKey];
    setAccount();
    await api("session");
    $("account-status").textContent =
      "Connected. Save directly to your private CapCar account.";
  } catch {
    $("account-status").textContent = token
      ? "Connection could not be checked. Try again when online."
      : "Connect your CapCar account to save directly.";
  }
}
// The side panel can outlive a connection changed in another extension view.
chrome.storage.onChanged?.addListener((changes, area) => {
  const change = changes[tokenKey];
  if (area !== "local" || !change) return;
  const next = typeof change.newValue === "string" ? change.newValue : "";
  if (next === token) return;
  token = "";
  setAccount();
  if (next) void initAccount();
  else
    $("account-status").textContent =
      "Connect your CapCar account to save directly.";
});
$("connect").addEventListener("click", async () => {
  const candidate = $("token").value.trim();
  if (!/^cc_[A-Za-z0-9_-]{43}$/.test(candidate)) {
    $("account-status").textContent =
      "Enter the connection code from CapCar Saved Offers.";
    return;
  }
  $("connect").disabled = true;
  $("account-status").textContent = "Connecting…";
  try {
    const session = await api("session", "GET", undefined, candidate);
    if (session.connected !== true)
      throw Error("Connection could not be verified.");
    await chrome.storage.local.set({ [tokenKey]: candidate });
    await chrome.storage.local.remove("clipperNotifySince");
    await chrome.alarms?.clear("capcar-price-alerts");
    token = candidate;
    $("token").value = "";
    setAccount();
    $("account-status").textContent =
      "Connected. Save directly to your private account.";
  } catch (error) {
    $("account-status").textContent = error.message || "Could not connect.";
  } finally {
    $("connect").disabled = false;
  }
});
$("disconnect").addEventListener("click", async () => {
  $("disconnect").disabled = true;
  try {
    await api("session", "DELETE");
    await clearConnection();
    $("account-status").textContent =
      "Disconnected. Your saved account offers remain.";
  } catch {
    // A network failure must not pretend the server token was revoked.
    $("account-status").textContent = token
      ? "Could not revoke access. Try again or revoke it in CapCar Saved Offers."
      : "Connection ended. Reconnect from CapCar if needed.";
  } finally {
    $("disconnect").disabled = false;
  }
});
function setListingAvailable(available) {
  $("listing-empty").hidden = available;
  $("offer-form").hidden = !available;
  $("show-manual-search").setAttribute?.("aria-expanded", "false");
  $("title-label").textContent = available ? "Listing title" : "Search parts";
  fields.title.placeholder = available
    ? "Listing title"
    : "e.g. BMW E90 wheels";
  review.hidden = !available;
  review.disabled = !available;
  $("offer-details").hidden = !available;
}
async function init() {
  setAccount();
  try {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    windowId = tab?.windowId;
    listing = cleanListingUrl(tab?.url);
    tabId = tab.id;
    initialUrl = tab.url;
    const host = new URL(listing).hostname;
    $("source").textContent = marketplaceLabel(host);
    setListingAvailable(true);
    read.disabled = !Number.isInteger(tabId);
    review.disabled = false;
    status.textContent = "Refresh to read the listing, or enter its title.";
    amountPreview();
    // Read exact eBay by default. Other recognized retailers require auto-compare opt-in.
    const exactEbay =
      /^(www\.)?ebay\.(de|com|co\.uk|fr|it|es|at|nl|be)$/.test(host) &&
      /^\/itm\/(?:[^/]+\/)?\d{1,20}\/?$/.test(new URL(listing).pathname);
    if (
      !tab.incognito &&
      (exactEbay ||
        (marketplaceLabel(host) !== host &&
          (await chrome.storage.local.get("capcarAutoCompare"))
            ?.capcarAutoCompare === true))
    ) {
      void readCurrentListing(exactEbay ? undefined : "auto");
    }
  } catch {
    $("source").textContent = "No listing detected";
    status.textContent = "";
    setListingAvailable(false);
    read.disabled = false;
  }
  $("side-panel").disabled =
    !chrome.sidePanel?.open || !Number.isInteger(windowId);
  await initAccount();
  if (listing && exactQuote && fields.title.value)
    void window.capcarShopping?.maybeCompare(priceCompareQuery(), listing);
}
async function readCurrentListing(mode) {
  read.disabled = true;
  status.textContent = "Reading public listing metadata…";
  try {
    const [active] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    let current;
    try {
      current = cleanListingUrl(active?.url);
    } catch {
      exactQuote = false;
      detectedPartNumber = "";
      listing = undefined;
      tabId = undefined;
      initialUrl = undefined;
      $("source").textContent = "No listing detected";
      for (const el of Object.values(fields)) el.value = "";
      $("search-query").value = "";
      $("part-number").value = "";
      $("comparison-results").hidden = true;
      setListingAvailable(false);
      amountPreview();
      throw Error("Unsupported page");
    }
    if (active.id !== tabId || active.url !== initialUrl) {
      for (const el of Object.values(fields)) el.value = "";
      $("search-query").value = "";
      $("part-number").value = "";
      $("comparison-results").hidden = true;
      exactQuote = false;
      detectedPartNumber = "";
      listing = current;
      tabId = active.id;
      initialUrl = active.url;
      $("source").textContent = marketplaceLabel(new URL(current).hostname);
    }
    setListingAvailable(true);
    review.disabled = false;
    const [entry] = await chrome.scripting.executeScript({
      target: { tabId },
      func: readListingMetadata,
    });
    const data = entry?.result;
    if (
      !data ||
      data.url !== initialUrl ||
      cleanListingUrl(data.url) !== listing
    )
      throw Error("Page changed");
    const title = normalizedTitle(data.title),
      currency = normalizeCurrency(data.currency),
      price = normalizeAmount(data.price);
    if (mode === "auto" && !data.structuredQuote) {
      status.textContent =
        "No exact product quote on this page. Search by title or read it manually.";
      return;
    }
    exactQuote = Boolean(
      price &&
      currency &&
      (data.structuredQuote || /^\/itm\//.test(new URL(listing).pathname)),
    );
    if (!fields.title.value && title) fields.title.value = title;
    detectedPartNumber =
      window.capcarShopping?.partNumber(data.partNumber) || "";
    if (detectedPartNumber && !$("part-number").value)
      $("part-number").value = detectedPartNumber;
    if (
      price &&
      currency &&
      !fields.price.value &&
      (!fields.currency.value || fields.currency.value === currency)
    ) {
      fields.price.value = price;
      fields.currency.value = currency;
    }
    status.textContent =
      price && currency
        ? "Page price found. Confirm the amount, currency and shipping."
        : "No reliable price found. Enter it manually if available.";
    amountPreview();
    window.capcarShopping?.directLinks(priceCompareQuery());
    if (exactQuote)
      void window.capcarShopping?.maybeCompare(priceCompareQuery(), listing);
  } catch {
    status.textContent =
      "Could not read details. Click CapCar on the listing, or enter them manually.";
    // Never show save controls for a browser-internal/unsupported tab.
    if (!listing) setListingAvailable(false);
  } finally {
    read.disabled = false;
  }
}
read.addEventListener("click", readCurrentListing);
async function draftValues(requireComplete = false) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (
    tab?.id !== tabId ||
    tab?.url !== initialUrl ||
    cleanListingUrl(tab?.url) !== listing
  )
    throw Error("Page changed. Reopen the clipper on the listing.");
  const values = Object.fromEntries(
    Object.entries(fields).map(([key, el]) => [key, el.value]),
  );
  if (
    ["price", "shipping", "extraCosts"].some(
      (key) => values[key].trim() && !normalizeAmount(values[key]),
    ) ||
    ((values.price.trim() ||
      values.shipping.trim() ||
      values.extraCosts.trim()) &&
      !normalizeCurrency(values.currency))
  )
    throw Error("Enter valid amounts (up to 1,000,000) and select currency.");
  if (
    requireComplete &&
    (!normalizedTitle(values.title) ||
      !normalizeAmount(values.price) ||
      !normalizeCurrency(values.currency))
  )
    throw Error(
      "Enter the listing title, item price and currency before saving.",
    );
  // The API expects canonical decimal strings, not locale-formatted input.
  return {
    ...values,
    price: normalizeAmount(values.price),
    shipping: normalizeAmount(values.shipping),
    extraCosts: normalizeAmount(values.extraCosts),
    currency: normalizeCurrency(values.currency),
  };
}
async function submit(forceWebsite = false) {
  review.disabled = true;
  const credential = token;
  try {
    const values = await draftValues(Boolean(credential) && !forceWebsite);
    if (!forceWebsite && credential !== token)
      throw Error(
        "Account connection changed. Review the listing and try again.",
      );
    if (credential && !forceWebsite) {
      status.textContent = "Saving to your account…";
      const result = await api(
        "save",
        "POST",
        { url: listing, ...values },
        credential,
      );
      if (result.saved !== true) throw Error("The offer was not saved.");
      if (credential !== token) {
        status.textContent =
          "Account connection changed while saving. Check Saved Offers in the previous account.";
        return;
      }
      status.textContent =
        "Saved to your CapCar account. You can continue shopping or open Saved Offers.";
      review.textContent = "Saved ✓";
      window.dispatchEvent?.(
        new CustomEvent("clipper-saved", { detail: result.key }),
      );
    } else {
      await chrome.tabs.create({ url: reviewUrl(listing, values) });
      window.close();
    }
  } catch (error) {
    status.textContent = error.message || "Could not save. Try again.";
    if (
      !normalizeAmount(fields.price.value) ||
      !normalizeCurrency(fields.currency.value)
    )
      $("offer-details").open = true;
  } finally {
    review.disabled = false;
  }
}
$("offer-form").addEventListener("submit", (event) => {
  event.preventDefault();
  return submit();
});
$("web-review").addEventListener("click", () => submit(true));
function appendResult(parent, item, source, checkedAt) {
  if (
    !item ||
    typeof item.title !== "string" ||
    typeof item.price !== "number" ||
    !Number.isFinite(item.price) ||
    item.price < 0
  )
    return;
  let href;
  try {
    cleanListingUrl(item.url);
    href = new URL(item.url).href;
  } catch {
    return;
  }
  const currency = String(item.currency || "");
  if (!/^[A-Z]{3}$/.test(currency)) return;
  const shipping =
    typeof item.shipping === "number" &&
    Number.isFinite(item.shipping) &&
    item.shipping >= 0
      ? item.shipping
      : null;
  const card = document.createElement("article");
  try {
    const imgUrl = new URL(item.imageUrl);
    if (
      imgUrl.origin === "https://i.ebayimg.com" &&
      imgUrl.pathname.startsWith("/images/")
    ) {
      const img = document.createElement("img");
      img.src = imgUrl.href;
      img.alt = "Listing image";
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      img.className = "listing-image";
      card.append(img);
    }
  } catch {}

  card.className = "result-card";
  const label = document.createElement("p");
  label.textContent =
    source +
    " · " +
    (item.retailer || marketplaceLabel(new URL(href).hostname));
  const title = document.createElement("strong");
  title.textContent = item.title.slice(0, 200);
  const price = document.createElement("p");
  price.className = "result-price";
  try {
    price.textContent = new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
    }).format(item.price + (shipping ?? 0));
  } catch {
    return;
  }
  const note = document.createElement("p");
  note.textContent =
    (shipping === null
      ? "Item price · shipping unknown"
      : "Includes recorded shipping") +
    (checkedAt ? " · " + new Date(checkedAt).toLocaleString() : "");
  const link = document.createElement("a");
  link.href = href;
  link.target = "_blank";
  link.rel = item.affiliate
    ? "sponsored noopener noreferrer"
    : "noopener noreferrer";
  link.textContent = "Open listing ↗";
  card.append(label, title, price, note);
  if (item.vehicleMatch) {
    const p = document.createElement("p");
    p.textContent =
      item.vehicleMatch.status === "exact"
        ? "Structured match · verify exact part before purchase"
        : item.vehicleMatch.status === "mismatch"
          ? "Structured incompatibility indicated"
          : "Fitment not verified";
    card.append(p);
  }
  if (window.capcarShopping) {
    for (const detail of window.capcarShopping.details(
      { ...item, shipping },
      item.extra,
    )) {
      const p = document.createElement("p");
      p.textContent = detail;
      card.append(p);
    }
    window.capcarShopping.offerActions(card, { ...item, source, shipping });
  }
  card.append(link);
  parent.append(card);
}
let latestComparison;
function renderComparison(result, preserve = false) {
  latestComparison = result;
  const parent = $("matches");
  parent.replaceChildren();
  const saved = Array.isArray(result.saved) ? result.saved.slice(0, 8) : [];
  const original = Array.isArray(result.live) ? result.live.slice(0, 12) : [];
  let live =
    typeof capcarUniqueOffers === "function"
      ? capcarUniqueOffers(original)
      : original;
  const retailer = $("deal-retailer"),
    condition = $("deal-condition"),
    order = $("deal-order");
  if (
    retailer &&
    typeof retailer.replaceChildren === "function" &&
    typeof retailer.append === "function" &&
    typeof retailer.options !== "undefined"
  ) {
    const options = (select, values, label) => {
      const previous = preserve ? select.value : "";
      select.replaceChildren();
      for (const entry of ["", ...new Set(values.filter(Boolean))]) {
        const opt = document.createElement("option");
        opt.value = entry;
        opt.textContent = entry || label;
        select.append(opt);
      }
      select.value = [...select.options].some((o) => o.value === previous)
        ? previous
        : "";
    };
    options(
      retailer,
      live.map((i) => i.retailer || i.provider),
      "All retailers",
    );
    options(
      condition,
      live.map((i) => i.condition),
      "All conditions",
    );
    live = live.filter(
      (i) =>
        (!retailer.value || (i.retailer || i.provider) === retailer.value) &&
        (!condition.value || i.condition === condition.value),
    );
    if (order.value === "price") {
      const groups = new Map();
      for (const item of live) {
        const list = groups.get(item.currency) || [];
        list.push(item);
        groups.set(item.currency, list);
      }
      live = [...groups.values()].flatMap((list) =>
        list.sort(
          (a, b) =>
            (a.shipping == null ? Infinity : a.price + a.shipping) -
            (b.shipping == null ? Infinity : b.price + b.shipping),
        ),
      );
    }
    const summary = $("deal-summary");
    summary.replaceChildren();
    if (result.liveStatus === "live" && typeof capcarDealSummary === "function")
      for (const group of capcarDealSummary(live)) {
        const line = document.createElement("p");
        line.className = "note";
        line.textContent =
          "Lowest known subtotal in " +
          group.best.condition +
          " / " +
          group.best.currency +
          " (" +
          group.count +
          " results): " +
          group.best.title +
          " · Different quantities or parts may not be equivalent.";
        summary.append(line);
      }
    if (original.length !== live.length) {
      const note = document.createElement("p");
      note.className = "note";
      note.textContent =
        live.length + " unique results shown of " + original.length;
      summary.append(note);
    }
  }
  const title = (str) => {
    const heading = document.createElement("h3");
    heading.textContent = str;
    parent.append(heading);
  };
  title(
    result.liveStatus === "stale"
      ? "Last available retailer results"
      : "Live retailer results",
  );
  for (const item of live)
    appendResult(
      parent,
      item,
      result.liveStatus === "stale" ? "Cached quote" : "Retailer result",
      result.checkedAt,
    );
  if (!live.length) {
    const p = document.createElement("p");
    p.textContent =
      result.liveStatus === "unavailable"
        ? "Live provider unavailable or its shared allowance is reached."
        : "No matching live offers.";
    parent.append(p);
  }
  title("Your saved observations");
  for (const clip of saved)
    appendResult(
      parent,
      { ...clip.entry, extra: clip.extra_costs },
      "Previously captured",
      clip.saved_at,
    );
  if (!saved.length) {
    const p = document.createElement("p");
    p.textContent =
      "No matching offers in your account yet. Clip listings from other marketplaces to compare them here.";
    parent.append(p);
  }
  const draftPrice = normalizeAmount(fields.price.value);
  const risk =
    result.liveStatus === "live" && draftPrice
      ? priceComparisonHint(
          Number(draftPrice),
          normalizeCurrency(fields.currency.value),
          live,
        )
      : "";
  if (risk) {
    const warning = document.createElement("p");
    warning.textContent = risk;
    warning.className = "note";
    parent.append(warning);
  }
  const providers = Array.isArray(result.providers)
    ? result.providers
        .map(
          (p) =>
            String(p.label || p.id) +
            ": " +
            (p.status === "available" ? "available" : "unavailable"),
        )
        .join(" · ")
    : "";
  $("compare-status").textContent =
    (providers ? providers + " · " : "") +
    "Germany delivery market. Match and checkout total not verified. Saved prices are historical.";
}
for (const id of ["deal-retailer", "deal-condition", "deal-order"])
  $(id)?.addEventListener?.("change", () => {
    if (latestComparison) renderComparison(latestComparison, true);
  });
compare.addEventListener("click", async (event = {}) => {
  if (!$("search-query").value && listing) {
    const [active] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    if (active?.id !== tabId || active?.url !== initialUrl) {
      status.textContent = "Page changed. Read / refresh the listing first.";
      return;
    }
  }
  const query = normalizedTitle(priceCompareQuery()).slice(0, 80);
  const target = comparisonUrl(query);
  if (!target) return;
  window.capcarShopping?.directLinks(query);
  if (event.isTrusted)
    void window.capcarShopping?.remember("Compare offers", query);
  compare.disabled = true;
  busy = true;
  try {
    if (!token) {
      await chrome.tabs.create({ url: target });
      window.close();
      return;
    }
    showClipperView("listing");
    $("comparison-results").hidden = false;
    $("matches").replaceChildren();
    $("compare-web").href = target;
    $("compare-status").textContent =
      "Searching connected retailers and your saved offers…";
    const result = await api("compare", "POST", {
      query,
      ...($("garage-select").value
        ? { vehicleId: $("garage-select").value }
        : {}),
    });
    renderComparison(result);
  } catch (error) {
    $("compare-status").textContent =
      error.message || "Comparison unavailable.";
    status.textContent =
      "Comparison could not load. Try the full Marketplace search.";
  } finally {
    busy = false;
    amountPreview();
  }
});
$("side-panel").addEventListener("click", () => {
  if (Number.isInteger(windowId) && chrome.sidePanel?.open)
    chrome.sidePanel
      .open({ windowId })
      .then(() => window.close())
      .catch(() => {
        status.textContent =
          "Side panel could not open. You can use the popup instead.";
      });
});
void init();

document.addEventListener("clipper-open-account", () => {
  const account = $("account-status")?.closest("details");
  if (account && !token) account.open = true;
});
