import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { JournalCards } from "@/components/journal/journal-cards";
import sitemap from "@/app/sitemap";
import { journalArticlePath, relatedJournalArticles } from "./articles";

afterEach(cleanup);

describe("related ownership-record guides", () => {
  it.each(["en", "de"] as const)(
    "connects the three maintenance-record articles with indexable %s links",
    (locale) => {
      const cluster = [
        "guide-to-vehicle-history",
        "bmw-diy-wartung-dokumentieren",
        "wartungseintrag-auto-vorlage",
      ];
      const indexablePaths = new Set(
        sitemap().map(({ url }) => new URL(url).pathname),
      );

      for (const slug of cluster) {
        render(
          <JournalCards
            locale={locale}
            articles={relatedJournalArticles(slug, locale)}
          />,
        );
        const links = screen.getAllByRole("link");
        const paths = links.map((link) => link.getAttribute("href"));
        expect(paths, slug).toHaveLength(2);
        expect(paths, slug).toEqual(
          expect.arrayContaining(
            cluster
              .filter((other) => other !== slug)
              .map((other) => journalArticlePath(other, locale)),
          ),
        );
        for (const path of paths) expect(indexablePaths.has(path!)).toBe(true);
        cleanup();
      }
    },
  );

  it.each(["el", "sq", "ja"] as const)(
    "keeps two relevant, translated %s recommendations without the bilingual-only template",
    (locale) => {
      for (const [source, expected] of [
        [
          "guide-to-vehicle-history",
          ["bmw-diy-wartung-dokumentieren", "bmw-wartung-ohne-garage"],
        ],
        [
          "bmw-diy-wartung-dokumentieren",
          ["guide-to-vehicle-history", "build-plan-first-job"],
        ],
      ] as const) {
        render(
          <JournalCards
            locale={locale}
            articles={relatedJournalArticles(source, locale)}
          />,
        );
        expect(
          screen.getAllByRole("link").map((link) => link.getAttribute("href")),
        ).toEqual(expected.map((slug) => journalArticlePath(slug, locale)));
        cleanup();
      }
    },
  );
});
