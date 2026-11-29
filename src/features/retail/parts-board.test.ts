import { describe, expect, it } from "vitest";
import {
  addToBoard,
  observePrice,
  parseKleinanzeigenOffer,
} from "./parts-board";
const item = {
  id: "ebay-1",
  title: "BMW rear light",
  price: 100,
  currency: "EUR",
  shipping: null,
  country: "DE",
  condition: "Used",
  url: "https://www.ebay.de/itm/123",
  affiliate: false,
};
const input = {
  query: "BMW rear light",
  market: "DE",
  destination: "DE",
  condition: "all",
  sort: "bestMatch",
  page: 0,
} as const;
describe("parts comparison observations", () => {
  it("keeps market, destination and currency separate", () => {
    const first = addToBoard([], item, input, "2026-09-13T12:00:00.000Z");
    const next = addToBoard(
      first,
      { ...item, currency: "GBP" },
      input,
      "2026-09-13T12:00:00.000Z",
    );
    expect(next).toHaveLength(2);
    expect(
      observePrice(
        first[0],
        { ...item, currency: "GBP", price: 20 },
        "2026-09-14T12:00:00.000Z",
      ),
    ).toBe(first[0]);
  });
  it("ignores stale observations and records actual price changes only", () => {
    const entry = addToBoard([], item, input, "2026-09-13T12:00:00.000Z")[0];
    expect(
      observePrice(entry, { ...item, price: 1 }, "2026-09-12T12:00:00.000Z"),
    ).toBe(entry);
    expect(
      observePrice(entry, { ...item, price: 90 }, "2026-09-14T12:00:00.000Z")
        .history,
    ).toHaveLength(2);
  });
  it("rejects unsafe merchant links restored from storage", () => {
    expect(() =>
      addToBoard(
        [],
        { ...item, url: "https://evil.example/ebay.de" },
        input,
        "2026-09-13T12:00:00.000Z",
      ),
    ).toThrow();
  });
});

describe("manual Kleinanzeigen comparisons", () => {
  const fields = {
    url: "https://www.kleinanzeigen.de/s-anzeige/filter/1234-223-6055?tracking=share",
    title: "BMW filter",
    price: "20,50",
    shipping: "",
  };

  it("saves alongside eBay and deduplicates the same listing after a price edit", () => {
    const saved = parseKleinanzeigenOffer(fields)!;
    expect(saved).toMatchObject({
      provider: "kleinanzeigen",
      url: "https://www.kleinanzeigen.de/s-anzeige/filter/1234-223-6055",
      price: 20.5,
      shipping: null,
    });
    const ebay = addToBoard([], item, input, "2026-09-13T12:00:00.000Z");
    const mixed = addToBoard(ebay, saved, input, "2026-09-14T12:00:00.000Z");
    const updated = parseKleinanzeigenOffer({
      ...fields,
      price: "21.50",
      shipping: "0",
    })!;
    const entries = addToBoard(
      mixed,
      updated,
      input,
      "2026-09-15T12:00:00.000Z",
    );
    expect(entries).toHaveLength(2);
    expect(entries[1]).toMatchObject({ price: 21.5, shipping: 0 });
  });

  it("rejects search links, lookalike domains, non-German markets and invalid prices", () => {
    expect(
      parseKleinanzeigenOffer({
        ...fields,
        url: "https://www.kleinanzeigen.de/s-suchanfrage.html",
      }),
    ).toBeNull();
    expect(
      parseKleinanzeigenOffer({
        ...fields,
        url: fields.url.replace(
          "kleinanzeigen.de",
          "kleinanzeigen.de.example.com",
        ),
      }),
    ).toBeNull();
    expect(parseKleinanzeigenOffer({ ...fields, price: "-5" })).toBeNull();
    expect(() =>
      addToBoard(
        [],
        parseKleinanzeigenOffer(fields)!,
        { ...input, market: "GB" },
        "2026-09-14T12:00:00.000Z",
      ),
    ).toThrow();
  });
});
