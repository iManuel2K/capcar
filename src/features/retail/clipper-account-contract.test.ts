import { describe, expect, it } from "vitest";
import {
  clipperDraftSchema,
  makeCloudClip,
  matchingClips,
  sanitizedClipperUrl,
} from "./clipper-account-contract";
import { clipperHash, createClipperCredential } from "./clipper-server";
const now = "2026-12-04T09:00:00.000Z";
const draft = {
  url: "https://www.ebay.de/itm/123?var=456&utm_secret=bad#private",
  title: "BMW E90 wheels",
  currency: "EUR" as const,
  price: "299,99",
  shipping: "0",
};
describe("cloud clipper", () => {
  it("stores only a scoped opaque digest, never the original secret", () => {
    const cred = createClipperCredential();
    expect(cred.token).toMatch(/^cc_[A-Za-z0-9_-]{43}$/);
    expect(cred.hash).toBe(clipperHash(cred.token));
    expect(cred.hash).not.toContain(cred.token);
    expect(createClipperCredential().token).not.toBe(cred.token);
  });
  it("validates a sanitized manual quote with price and shipping", () => {
    expect(makeCloudClip(draft, now)).toMatchObject({
      title: draft.title,
      price: 299.99,
      shipping: 0,
      observation: "manual",
      url: "https://www.ebay.de/itm/123?var=456",
      providerItemId: "v1|123|456",
    });
  });
  it("rejects invalid prices, private links and extra user identifiers", () => {
    expect(makeCloudClip({ ...draft, price: "-1" }, now)).toBeNull();
    expect(sanitizedClipperUrl("https://172.16.0.1/")).toBeNull();
    expect(sanitizedClipperUrl("https://user:pass@example.com/")).toBeNull();
    expect(
      clipperDraftSchema.safeParse({ ...draft, userId: "other" }).success,
    ).toBe(false);
  });
  it("rejects unsafe literal/internal listing hosts at the account contract", () => {
    for (const url of [
      "https://x.localhost/",
      "https://x.localhost./",
      "https://0.0.0.0/",
      "https://100.64.1.2/",
      "https://metadata.google.internal/",
      "https://[::1]/",
      "https://0x7f000001/",
      "https://shop.example.com:8443/",
    ]) {
      expect(sanitizedClipperUrl(url)).toBeNull();
      expect(clipperDraftSchema.safeParse({ ...draft, url }).success).toBe(
        false,
      );
    }
  });
  it("matches previously captured observations, not unrelated listings", () => {
    const entry = makeCloudClip(draft, now)!;
    const other = makeCloudClip({ ...draft, title: "Porsche brakes" }, now)!;
    expect(
      matchingClips(
        [
          {
            offer_key: "a".repeat(64),
            entry,
            saved_at: now,
            watch_enabled: false,
          },
          {
            offer_key: "b".repeat(64),
            entry: other,
            saved_at: now,
            watch_enabled: false,
          },
        ],
        "BMW wheels",
      ),
    ).toHaveLength(1);
  });
});
