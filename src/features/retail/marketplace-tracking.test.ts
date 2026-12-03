import { afterEach, describe, expect, it, vi } from "vitest";

import { getExactEbayOffer } from "./ebay-provider";
import { addToBoard, parseManualOffer } from "./parts-board";
import {
  ebayOfferIdentity,
  exactOfferRequestSchema,
  retailRequestSchema,
} from "./retail-contracts";
import { searchPartnerRetailer } from "./partner-retail-provider";

const request = retailRequestSchema.parse({
  query: "BMW bumper",
  market: "DE",
  destination: "DE",
});

afterEach(() => vi.unstubAllGlobals());

describe("marketplace tracking", () => {
  it("uses the same track for repeated manual observations of the exact eBay variant", () => {
    const url = "https://www.ebay.de/itm/bumper/123?var=456&tracking=remove";
    const fields = {
      url,
      title: "BMW bumper",
      shipping: "",
      currency: "EUR",
      price: "280",
    };
    const offer = parseManualOffer(fields)!;
    expect(offer.id).toBe("v1|123|456");
    expect(offer.url).toBe("https://www.ebay.de/itm/123?var=456");
    expect(ebayOfferIdentity("https://ebay.de.example.org/itm/123")).toBeNull();
    expect(
      parseManualOffer({ ...fields, url: "javascript:alert(1)" }),
    ).toBeNull();
    const first = addToBoard([], offer, request, "2026-12-01T10:00:00.000Z");
    const updated = addToBoard(
      first,
      parseManualOffer({ ...fields, price: "250" })!,
      request,
      "2026-12-02T10:00:00.000Z",
    );
    expect(updated).toHaveLength(1);
    expect(updated[0].history.map((point) => point.price)).toEqual([280, 250]);
    expect(updated[0].observation).toBe("manual");
  });

  it("uses the official exact item API and distinguishes absent listings", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          itemId: "v1|123|456",
          title: "BMW bumper",
          price: { value: "225.00", currency: "EUR" },
          itemWebUrl: "https://www.ebay.de/itm/123?var=456",
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetch);
    const input = exactOfferRequestSchema.parse({
      itemId: "v1|123|456",
      market: "DE",
      destination: "DE",
    });
    const check = () =>
      getExactEbayOffer(input, new AbortController().signal, {
        CAPCAR_EBAY_ACCESS_TOKEN: "test-token",
      });
    expect(await check()).toMatchObject({
      status: "available",
      item: { id: input.itemId, price: 225, shipping: null },
    });
    expect(fetch.mock.calls[0][0]).toBe(
      "https://api.ebay.com/buy/browse/v1/item/v1%7C123%7C456",
    );
    expect(await check()).toMatchObject({ status: "notFound" });
  });

  it("retains a working authorized feed when another fails", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(
        Response.json({
          items: [
            {
              id: "sku-5",
              title: "BMW bumper",
              price: 220,
              currency: "EUR",
              shipping: 10,
              country: "DE",
              condition: "Used",
              url: "https://parts.example/listing/5",
            },
          ],
        }),
      );
    vi.stubGlobal("fetch", fetch);
    const result = await searchPartnerRetailer(request, {
      CAPCAR_RETAIL_PARTNER_FEEDS: JSON.stringify(
        ["first", "second"].map((id) => ({
          id,
          name: id,
          endpoint: `https://${id}.example/parts`,
          apiKey: "token",
        })),
      ),
    });
    expect(result?.items[0]).toMatchObject({
      id: "second:sku-5",
      providerItemId: "second:sku-5",
    });
  });
});
