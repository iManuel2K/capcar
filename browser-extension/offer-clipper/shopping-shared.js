/* eslint-disable @typescript-eslint/no-unused-vars -- shared classic script helpers */
function capcarSearchLinks(query) {
  const q = String(query || "")
    .trim()
    .slice(0, 100);
  if (!q) return [];
  return [
    ["eBay", "https://www.ebay.de/sch/i.html?_nkw=" + encodeURIComponent(q)],
    [
      "Kleinanzeigen",
      "https://www.kleinanzeigen.de/s-autoteile-reifen/" +
        encodeURIComponent(q.replace(/\s+/g, "-")) +
        "/k0c223",
    ],
    ["Amazon", "https://www.amazon.de/s?k=" + encodeURIComponent(q)],
    [
      "DAPARTO results",
      "https://www.google.com/search?q=" +
        encodeURIComponent("site:daparto.de " + q),
    ],
    [
      "AUTODOC results",
      "https://www.google.com/search?q=" +
        encodeURIComponent("site:autodoc.de " + q),
    ],
    ["AUTODOC catalogue", "https://www.autodoc.de/ersatzteile"],
    ["DAPARTO catalogue", "https://www.daparto.de/"],
    [
      "More parts shops",
      "https://www.google.com/search?q=" +
        encodeURIComponent(q + " Autoteile kaufen"),
    ],
  ];
}
function capcarHiddenSites(value) {
  return [
    ...new Set(
      (Array.isArray(value) ? value : []).map(hoverSitePattern).filter(Boolean),
    ),
  ].slice(0, 100);
}
function capcarDefaultExcludes() {
  return [
    "https://capcar.dev/*",
    "https://*.capcar.dev/*",
    "https://google.com/*",
    "https://*.google.com/*",
  ];
}
function capcarPartNumber(value) {
  return typeof value === "string" &&
    /^(?=[A-Z0-9 .-]{4,32}$)(?=.*\d)/i.test(value.trim()) &&
    !/^[A-HJ-NPR-Z0-9]{17}$/i.test(value.replace(/[ .-]/g, ""))
    ? value.trim()
    : "";
}
