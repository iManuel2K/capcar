import { describe, expect, it } from "vitest";
import { parseClipperFragment } from "./clipper-import";
const fragment = (values: Record<string, string>) =>
  "#" + new URLSearchParams(values).toString();

describe("Offer Clipper import", () => {
  it("accepts the legacy URL-only clipper", () => {
    expect(
      parseClipperFragment(fragment({ offer: "https://example.com/listing" })),
    ).toEqual({
      url: "https://example.com/listing",
      title: "",
      currency: "",
      price: "",
      shipping: "",
    });
  });
  it("prefills validated numbers and zero-cost shipping", () => {
    expect(
      parseClipperFragment(
        fragment({
          offer: "https://example.com/listing",
          title: " Wheels ",
          currency: "EUR",
          price: "99,99",
          shipping: "0",
        }),
      ),
    ).toEqual({
      url: "https://example.com/listing",
      title: "Wheels",
      currency: "EUR",
      price: "99.99",
      shipping: "0",
    });
  });
  it("rejects unsafe or missing offer links", () => {
    for (const url of [
      "",
      "javascript:alert(1)",
      "http://example.com/a",
      "https://user:pass@example.com/a",
      "https://127.0.0.1/a",
      "https://foo.localhost/",
      "https://foo.localhost./",
      "https://0.0.0.0/",
      "https://100.64.10.1/",
      "https://metadata.google.internal/",
      "https://172.16.0.1/",
      "https://[::1]/",
      "https://shop.example.com:8443/",
    ]) {
      expect(
        parseClipperFragment(
          fragment({ offer: url, price: "123", currency: "EUR" }),
        ),
      ).toBeNull();
    }
  });
  it("does not infer currency or accept invalid amounts", () => {
    expect(
      parseClipperFragment(
        fragment({
          offer: "https://example.com/a",
          price: "20",
          currency: "JPY",
        }),
      )?.price,
    ).toBe("");
    expect(
      parseClipperFragment(
        fragment({
          offer: "https://example.com/a",
          price: "-10",
          shipping: "1.000,00",
          currency: "EUR",
        }),
      ),
    ).toMatchObject({ price: "", shipping: "" });
  });
  it("bounds a title and rejects overlong links", () => {
    expect(
      parseClipperFragment(
        fragment({ offer: "https://example.com/a", title: "x".repeat(500) }),
      )?.title,
    ).toHaveLength(200);
    expect(
      parseClipperFragment(
        fragment({ offer: "https://example.com/" + "x".repeat(2048) }),
      ),
    ).toBeNull();
  });
});
