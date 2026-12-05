/* global cleanListingUrl */
/* eslint-disable @typescript-eslint/no-unused-vars -- shared classic script */
function capcarOfferIdentity(item) {
  try {
    const u = new URL(cleanListingUrl(item.url));
    if (/^(www\.)?ebay\.(de|com|co\.uk|fr|it|es|at|nl|be)$/.test(u.hostname)) {
      const id = /\/itm\/(?:[^/]+\/)?(\d{1,20})\/?$/.exec(u.pathname);
      if (id)
        return (
          "ebay:" +
          id[1] +
          ":" +
          (u.searchParams.get("var") || "0") +
          ":" +
          item.currency
        );
    }
    if (item.provider === "partner" && item.providerItemId)
      return "partner:" + item.providerItemId + ":" + item.currency;
    return u.href + ":" + item.currency;
  } catch {
    return "";
  }
}
function capcarUniqueOffers(items) {
  const seen = new Set();
  return items.filter((item) => {
    const key = capcarOfferIdentity(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function capcarUnitCost(item, qty) {
  if (
    !Number.isInteger(qty) ||
    qty < 1 ||
    qty > 1000 ||
    !Number.isFinite(item.price) ||
    item.price < 0
  )
    return null;
  return {
    unit: item.price / qty,
    subtotal:
      Number.isFinite(item.shipping) && item.shipping >= 0
        ? (item.price + item.shipping) / qty
        : null,
    complete: Number.isFinite(item.shipping) && Number.isFinite(item.extra),
  };
}
function capcarDealSummary(items) {
  const eligible = items.filter(
    (i) =>
      Number.isFinite(i.price) &&
      i.price >= 0 &&
      Number.isFinite(i.shipping) &&
      i.shipping >= 0,
  );
  const groups = new Map();
  for (const item of eligible) {
    if (!item.condition || /unknown|not specified/i.test(item.condition))
      continue;
    const key = [item.currency, item.condition.trim().toLowerCase()].join(":");
    const list = groups.get(key) || [];
    list.push(item);
    groups.set(key, list);
  }
  return [...groups.values()]
    .filter((list) => list.length >= 2)
    .map((list) => {
      const sorted = list
        .slice()
        .sort((a, b) => a.price + a.shipping - (b.price + b.shipping));
      return {
        best: sorted[0],
        difference:
          sorted[1].price +
          sorted[1].shipping -
          sorted[0].price -
          sorted[0].shipping,
        count: sorted.length,
      };
    });
}
