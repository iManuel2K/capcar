import { describe, expect, it } from "vitest";
import {
  readClipperWatch,
  signClipperWatch,
  watchableRetailEntry,
} from "./clipper-watch-ticket";
import type { RetailItem } from "./retail-contracts";

const quote: RetailItem = {
  id: "shop:one",
  title: "Control arm",
  price: 99,
  currency: "EUR",
  shipping: null,
  country: "DE",
  condition: "New",
  url: "https://retailer.example/part?tracking=foo",
  affiliate: false,
  provider: "partner",
  providerItemId: "shop:one",
};
const at = "2026-12-05T12:00:00.000Z";
describe("Clipper watch authorization", () => {
  it("only accepts stable retailer IDs and never stores tracking parameters", () => {
    expect(watchableRetailEntry(quote, "control arm", at)).toMatchObject({
      providerItemId: "shop:one",
      url: "https://retailer.example/part",
      observation: "provider",
      history: [{ price: 99, at }],
    });
    expect(
      watchableRetailEntry(
        { ...quote, providerItemId: "shop:two" },
        "control arm",
        at,
      ),
    ).toBeNull();
    expect(
      watchableRetailEntry(
        { ...quote, provider: undefined },
        "control arm",
        at,
      ),
    ).toBeNull();
  });
  it("binds eBay to the exact listing and variant", () => {
    const item = {
      ...quote,
      provider: "ebay" as const,
      id: "v1|123|456",
      url: "https://www.ebay.de/itm/123?var=456&tracking=1",
    };
    expect(watchableRetailEntry(item, "control arm", at)?.url).toContain(
      "?var=456",
    );
    expect(
      watchableRetailEntry({ ...item, id: "v1|123|999" }, "control arm", at),
    ).toBeNull();
  });
  it("rejects forged, expired and other-account watch selections", () => {
    const entry = watchableRetailEntry(quote, "control arm", at)!;
    const secret = "local-test-secret";
    const ticket = signClipperWatch("owner", entry, secret, 1000);
    expect(readClipperWatch(ticket, "owner", secret, 2000)).toEqual(entry);
    expect(readClipperWatch(ticket, "different", secret, 2000)).toBeNull();
    expect(readClipperWatch(ticket, "owner", "wrong key", 2000)).toBeNull();
    expect(readClipperWatch("a" + ticket, "owner", secret, 2000)).toBeNull();
    expect(readClipperWatch(ticket, "owner", secret, 602000)).toBeNull();
  });
});
