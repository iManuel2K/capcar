import { manualAmount } from "./parts-board";
import { safeRetailUrl } from "./retail-contracts";

/** An untrusted extension draft, never a verified price observation. */
export function parseClipperFragment(hash: string) {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const url = params.get("offer");
  if (!url || url.length > 2048 || !safeRetailUrl(url)) return null;

  const title = (params.get("title") ?? "").trim().slice(0, 200);
  const rawCurrency = params.get("currency") ?? "";
  const currency = ["EUR", "GBP", "USD"].includes(rawCurrency)
    ? rawCurrency
    : "";
  function amount(key: string) {
    const raw = params.get(key) ?? "";
    return currency && manualAmount.safeParse(raw).success
      ? raw.trim().replace(",", ".")
      : "";
  }
  return {
    url,
    title,
    currency,
    price: amount("price"),
    shipping: amount("shipping"),
  };
}
