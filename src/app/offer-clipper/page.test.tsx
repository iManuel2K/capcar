import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import * as intl from "next-intl/server";
import { existsSync } from "node:fs";
import { locales } from "@/i18n/config";
import { offerClipperCopy } from "@/features/marketing/offer-clipper-copy";
import {
  localizedMetadata,
  localizedPublicUrl,
} from "@/features/seo/public-metadata";
import OfferClipperPage, { generateMetadata } from "./page";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("gives search visitors a public beta introduction, real download and installation steps", async () => {
  render(await OfferClipperPage());

  expect(
    screen.getByRole("heading", {
      level: 1,
      name: "Save car part listings with Offer Clipper",
    }),
  ).toBeVisible();
  expect(screen.getByText(/Chrome and Edge extension beta/)).toBeVisible();
  const download = screen.getByRole("link", { name: "Download Offer Clipper" });
  expect(download).toHaveAttribute(
    "href",
    "/extensions/capcar-offer-clipper.zip",
  );
  expect(download).toHaveAttribute("download");
  expect(existsSync("public/extensions/capcar-offer-clipper.zip")).toBe(true);
  expect(
    screen.getByText(/manual beta download, not a store installation/),
  ).toBeVisible();
  expect(screen.getByText(/without connecting an account/)).toBeVisible();
  expect(screen.getByRole("link", { name: "Saved offers" })).toHaveAttribute(
    "href",
    "/marketplace?view=saved",
  );
  expect(
    screen.getByRole("link", { name: "Extension privacy policy" }),
  ).toHaveAttribute("href", "/extensions/offer-clipper-privacy.html");
  expect(
    screen.getByRole("link", { name: "Offer Clipper", exact: true }),
  ).toHaveAttribute("href", "/offer-clipper");
});

it("provides unique localized titles, descriptions and canonical URLs for all five languages", async () => {
  const canonicals = new Set();
  for (const locale of locales) {
    vi.spyOn(intl, "getLocale").mockResolvedValue(locale);
    const metadata = localizedMetadata(
      await generateMetadata(),
      "/offer-clipper",
      locale,
    );
    const canonical = localizedPublicUrl("/offer-clipper", locale);
    expect(metadata.title).toBe(offerClipperCopy[locale].title);
    expect(metadata.description).toBe(offerClipperCopy[locale].description);
    expect(metadata.alternates?.canonical).toBe(canonical);
    expect(metadata.alternates?.languages?.[locale]).toBe(canonical);
    expect(metadata.alternates?.languages?.["x-default"]).toBe(
      "https://capcar.dev/offer-clipper",
    );
    expect(metadata.robots).toBeUndefined();
    canonicals.add(canonical);
  }
  expect(canonicals.size).toBe(locales.length);
});
