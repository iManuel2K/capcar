import { readFileSync } from "node:fs";
import vm from "node:vm";
import { expect, test } from "vitest";
const ctx = vm.createContext({ URL, Intl, Math, Date, Number, Set, Map });
for (const name of ["clipper.js", "deals.js", "video-sampling.js"])
  vm.runInContext(
    readFileSync("browser-extension/offer-clipper/" + name, "utf8"),
    ctx,
  );
test("exact eBay variants and currency are deduplicated, not visually similar offers", () => {
  const a = {
    url: "https://www.ebay.de/itm/a/123?var=4",
    currency: "EUR",
    price: 200,
    shipping: 20,
    condition: "New",
  };
  expect(
    ctx.capcarUniqueOffers([
      a,
      { ...a, url: "https://www.ebay.de/itm/b/123?var=4&tracking=8" },
      { ...a, url: "https://www.ebay.de/itm/123?var=5" },
    ]),
  ).toHaveLength(2);
  expect(ctx.capcarUnitCost(a, 4)).toMatchObject({ unit: 50, subtotal: 55 });
  expect(ctx.capcarUnitCost({ ...a, shipping: null }, 4).subtotal).toBeNull();
  expect(ctx.capcarUnitCost(a, 0)).toBeNull();
  expect(
    ctx.capcarDealSummary([
      a,
      { ...a, currency: "GBP" },
      { ...a, condition: "Used" },
      { ...a, shipping: null },
    ]),
  ).toHaveLength(0);
  expect(ctx.capcarDealSummary([a, { ...a, price: 150 }])[0].difference).toBe(
    50,
  );
});
test("video ranges are strictly bounded and do not seek endpoint", () => {
  expect(ctx.capcarVideoMoments(30, 0, 30, 4)).toEqual([0, 10, 20, 29.96]);
  expect(() => ctx.capcarVideoMoments(30, -3, 30, 4)).toThrow();
  expect(() => ctx.capcarVideoMoments(30, 0, 30, 6)).toThrow();
});
