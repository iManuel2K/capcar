import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as intl from "next-intl";
import sitemap from "@/app/sitemap";
import { RetailSearch } from "./retail-search";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function journalLinks() {
  return screen
    .getAllByRole("link")
    .map((link) => link.getAttribute("href"))
    .filter((href) => href?.includes("/journal/"));
}

describe("Connected Parts research guides", () => {
  it("offers English parts researchers two relevant, indexable guides without an account", () => {
    vi.spyOn(intl, "useLocale").mockReturnValue("en");
    render(<RetailSearch />);

    expect(screen.getByRole("searchbox")).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Check part fitment before buying" }),
    ).toHaveAttribute(
      "href",
      "/en/journal/autoteile-passform-check-vor-dem-kauf",
    );
    expect(
      screen.getByRole("link", { name: "Compare the full upgrade cost" }),
    ).toHaveAttribute("href", "/en/journal/umbaukosten-auto-gesamtbudget");

    const paths = new Set(sitemap().map(({ url }) => new URL(url).pathname));
    expect(journalLinks()).toHaveLength(2);
    for (const href of journalLinks()) expect(paths.has(href!)).toBe(true);
  });

  it("preserves the existing German recommendations", () => {
    vi.spyOn(intl, "useLocale").mockReturnValue("de");
    render(<RetailSearch />);
    expect(journalLinks()).toEqual([
      "/de/journal/teilenummern-angebot-und-altteil",
      "/de/journal/teileangebote-preisstand-festhalten",
      "/de/journal/bmw-e90-innenraumfilter-teilenummer-preisvergleich",
    ]);
  });

  it.each(["el", "sq", "ja"])(
    "does not advertise untranslated guides in %s",
    (locale) => {
      vi.spyOn(intl, "useLocale").mockReturnValue(locale);
      render(<RetailSearch />);
      expect(journalLinks()).toEqual([]);
    },
  );

  it("does not add extra links to the English marketplace search", () => {
    vi.spyOn(intl, "useLocale").mockReturnValue("en");
    render(<RetailSearch marketplace />);
    expect(journalLinks()).toEqual([]);
  });
});
