// Local, bounded metadata reading. No network access or page-wide scraping.
/* eslint-disable @typescript-eslint/no-unused-vars -- Helpers are used by the following classic script, popup.js. */
function cleanListingUrl(value) {
  const url = new URL(value);
  // Listing URLs are navigation/storage references, not fetch targets.
  // Reject IP literals, special-use hostnames and nonstandard ports.
  const host = url.hostname;
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.href.length > 2048 ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(
      host,
    ) ||
    /^\d+(?:\.\d+){3}$/.test(host) ||
    /(?:^|\.)(?:localhost|local|internal|lan|home|onion|home\.arpa)$/.test(host)
  )
    throw new Error("Open a public HTTPS listing first.");
  const variant = url.searchParams.get("var");
  url.search = "";
  url.hash = "";
  if (
    /^(www\.)?ebay\.(de|com|co\.uk|fr|it|es|at|nl|be)$/.test(url.hostname) &&
    variant &&
    /^\d{1,20}$/.test(variant)
  )
    url.searchParams.set("var", variant);
  return url.href;
}
function marketplaceLabel(hostname) {
  const host = hostname.toLowerCase().replace(/^www\./, "");
  if (/^ebay\.(de|com|co\.uk|fr|it|es|at|nl|be)$/.test(host)) return "eBay";
  if (host === "kleinanzeigen.de") return "Kleinanzeigen";
  if (host === "mobile.de" || host.endsWith(".mobile.de")) return "mobile.de";
  if (/^autoscout24\.(de|com|at|fr|it|es|nl|be|ch)$/.test(host))
    return "AutoScout24";
  if (/^amazon\.(de|com|co\.uk|fr|it|es|nl|be)$/.test(host)) return "Amazon";
  if (/^(autodoc|autoteiledirekt)\.(de|com|co\.uk|fr|it|es)$/.test(host))
    return "AUTODOC";
  return host;
}
function normalizeAmount(value) {
  const text = String(value ?? "").trim();
  let normalized;
  // Decimal separator may be a dot or comma; thousands separators must
  // follow an exact three-digit grouping pattern. No currency symbols,
  // signs, scientific notation, or malformed/ambiguous groups.
  if (/^\d{1,7}(?:[.,]\d{1,2})?$/.test(text))
    normalized = text.replace(",", ".");
  else if (/^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d{1,2})?$/.test(text))
    normalized = text.replaceAll(".", "").replace(",", ".");
  else if (/^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d{1,2})?$/.test(text))
    normalized = text.replaceAll(",", "");
  else if (/^[1-9]\d{0,2}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d{1,2})?$/.test(text))
    normalized = text.replace(/[ \u00a0\u202f]/g, "").replace(",", ".");
  else return "";
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(normalized) || Number(normalized) > 1e6)
    return "";
  return normalized;
}
function normalizeCurrency(value) {
  const currency = String(value ?? "")
    .trim()
    .toUpperCase();
  return ["EUR", "GBP", "USD"].includes(currency) ? currency : "";
}
function normalizedTitle(value) {
  return typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().slice(0, 200)
    : "";
}
function comparisonUrl(title) {
  const query = normalizedTitle(title).slice(0, 80);
  if (query.length < 3) return "";
  const target = new URL("https://capcar.dev/marketplace?view=offers");
  target.searchParams.set("q", query);
  return target.href;
}
function reviewUrl(listing, fields) {
  const target = new URL("https://capcar.dev/marketplace?view=saved");
  const params = new URLSearchParams({ offer: cleanListingUrl(listing) });
  const title = normalizedTitle(fields.title);
  const currency = normalizeCurrency(fields.currency);
  if (title) params.set("title", title);
  if (currency) {
    params.set("currency", currency);
    for (const key of ["price", "shipping"]) {
      const value = normalizeAmount(fields[key]);
      if (value) params.set(key, value);
    }
  }
  target.hash = params.toString();
  return target.href;
}
// This function is serialized by chrome.scripting and must be self-contained.
function readListingMetadata() {
  const meta = (name) =>
    document
      .querySelector(
        'meta[property="' +
          name +
          '"],meta[name="' +
          name +
          '"],meta[itemprop="' +
          name +
          '"]',
      )
      ?.getAttribute("content") || "";
  const types = (value, expected) =>
    (Array.isArray(value) ? value : [value]).some(
      (type) =>
        typeof type === "string" &&
        (type === expected || type.endsWith("/" + expected)),
    );
  const products = [];
  let visited = 0;
  function visit(value, depth = 0) {
    if (!value || typeof value !== "object" || depth > 8 || ++visited > 200)
      return;
    if (Array.isArray(value)) {
      for (const entry of value.slice(0, 40)) visit(entry, depth + 1);
    } else {
      if (
        types(value["@type"], "Product") ||
        types(value["@type"], "Vehicle") ||
        types(value["@type"], "Car")
      )
        products.push(value);
      if (value["@graph"]) visit(value["@graph"], depth + 1);
      if (value.mainEntity) visit(value.mainEntity, depth + 1);
    }
  }
  for (const node of Array.from(
    document.querySelectorAll('script[type="application/ld+json"]'),
  ).slice(0, 20)) {
    const text = node.textContent || "";
    if (text.length > 200000) continue;
    try {
      visit(JSON.parse(text));
    } catch {
      /* unavailable metadata */
    }
  }
  const product = products.length === 1 ? products[0] : null;
  const offers = Array.isArray(product?.offers)
    ? product.offers
    : product?.offers
      ? [product.offers]
      : [];
  const offer =
    offers.length === 1 && !types(offers[0]?.["@type"], "AggregateOffer")
      ? offers[0]
      : null;
  // Never treat a range, several product offers, or a guessed currency as an exact quote.
  const singleQuote =
    products.length <= 1 &&
    offers.length <= 1 &&
    !types(offers[0]?.["@type"], "AggregateOffer");
  const pairs = [
    [meta("product:price:amount"), meta("product:price:currency")],
    [meta("og:price:amount"), meta("og:price:currency")],
    [meta("price"), meta("priceCurrency")],
  ];
  const microPrice =
    document.querySelector('[itemprop="price"]')?.getAttribute("content") || "";
  if (microPrice && meta("priceCurrency"))
    pairs.push([microPrice, meta("priceCurrency")]);
  const fallback = singleQuote
    ? pairs.find(([price, currency]) => price && currency)
    : null;
  const hasOfferPrice = offer?.price != null;
  const structuredQuote = Boolean(hasOfferPrice && offer.priceCurrency);
  const decimalPrice = (value) => {
    const text = String(value).trim();
    return /^\d{1,7}(?:[.,]\d{1,2})?$/.test(text)
      ? Number(text.replace(",", "."))
      : NaN;
  };
  const useFallback =
    !hasOfferPrice ||
    (!structuredQuote &&
      fallback &&
      decimalPrice(offer.price) === decimalPrice(fallback[0]));
  const price = useFallback ? (fallback?.[0] ?? "") : offer.price;
  const currency = useFallback ? (fallback?.[1] ?? "") : offer.priceCurrency;
  return {
    url: location.href,
    structuredQuote,
    partNumber:
      typeof product?.mpn === "string" ? product.mpn.slice(0, 32) : "",
    title:
      typeof product?.name === "string"
        ? product.name.slice(0, 200)
        : (meta("og:title") || document.title || "").slice(0, 200),
    price:
      typeof price === "string" || typeof price === "number"
        ? String(price).slice(0, 20)
        : "",
    currency: typeof currency === "string" ? currency.slice(0, 8) : "",
  };
}
function priceComparisonHint(price, currency, items) {
  if (!Number.isFinite(price) || price < 0 || !currency) return "";
  const values = items
    .filter(
      (i) =>
        i.currency === currency &&
        typeof i.price === "number" &&
        Number.isFinite(i.price) &&
        i.price > 0,
    )
    .map((i) => i.price)
    .sort((a, b) => a - b);
  if (values.length < 5) return "";
  const median = values[Math.floor(values.length / 2)];
  return price < median * 0.5
    ? "Current draft item price is less than half of this search's same-currency median. Check part number, condition and included pieces. This is not evidence of fraud."
    : "";
}

// Read only already-rendered structured cards on supported search pages.
function readVisibleListings() {
  const host = location.hostname.replace(/^www\./, "");
  const ebay = /^ebay\.(de|com|co\.uk|fr|it|es|at|nl|be)$/.test(host);
  const klein = host === "kleinanzeigen.de";
  const items = [];
  if (
    !(ebay && /^\/sch\//.test(location.pathname)) &&
    !(klein && /^\/s-(?!anzeige\/)/.test(location.pathname))
  )
    return { url: location.href, items };
  const cards = ebay ? "li.s-item,li.s-card" : "article.aditem";
  for (const card of Array.from(document.querySelectorAll(cards)).slice(
    0,
    80,
  )) {
    if (items.length >= 15) break;
    const rect = card.getBoundingClientRect();
    if (rect.height <= 0 || rect.width <= 0) continue;
    const text = (selector) =>
      card.querySelector(selector)?.textContent?.trim() || "";
    const anchor = card.querySelector(
      ebay ? "a.s-item__link,a.s-card__link" : 'a[href^="/s-anzeige/"]',
    );
    if (!anchor) continue;
    const url = new URL(anchor.href);
    if (
      url.protocol !== "https:" ||
      url.hostname.replace(/^www\./, "") !== host ||
      !(ebay
        ? /^\/itm\/(?:[^/]+\/)?\d{1,20}\/?$/.test(url.pathname)
        : /^\/s-anzeige\/[^/]+\/\d+(?:-\d+){1,3}\/?$/.test(url.pathname))
    )
      continue;
    const title = text(ebay ? ".s-item__title,.s-card__title" : "h2");
    const raw = text(
      ebay
        ? ".s-item__price,.s-card__price"
        : ".aditem-main--middle--price-shipping--price",
    );
    // Match a single, explicit quote; ignore ranges, negotiable-only prices and ambiguous currencies.
    const match =
      raw.match(/^(EUR|GBP|USD|€|£|US \$)\s*([0-9][0-9.,\s]*[0-9]|[0-9])$/i) ||
      raw
        .match(/^([0-9][0-9.,\s]*[0-9]|[0-9])\s*(EUR|GBP|USD|€|£)$/i)
        ?.map((v, i, a) => (i === 1 ? a[2] : i === 2 ? a[1] : v));
    if (!title || !match) continue;
    const currency =
      { "€": "EUR", "£": "GBP", "US $": "USD" }[match[1].toUpperCase()] ||
      match[1].toUpperCase();
    items.push({
      url: url.href,
      title: title.slice(0, 200),
      price: match[2].trim(),
      currency,
    });
  }
  return { url: location.href, items };
}
