import { existsSync } from "node:fs";
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import {
  generateMetadata,
  generateStaticParams,
} from "@/app/[locale]/journal/[articleSlug]/page";
import { JournalContent } from "@/components/journal/journal-content";
import { JournalComingSoon } from "@/components/journal/journal-coming-soon";
import { getJournalArticles, journalArticlePath } from "./articles";
import covers from "./cover-credits.json";
import { locales } from "@/i18n/config";
import { localizePublicPathname } from "@/features/seo/public-metadata";
import {
  isBilingualJournalGuide,
  isEnglishOnlyJournalPost,
  isGermanOnlyJournalPost,
  isJournalArticleAvailable,
} from "./routes";
import { journalLanguageAlternates } from "./metadata";

afterEach(cleanup);

describe("the multilingual ownership journal", () => {
  it("publishes every translated article and in-app checklist with matching canonicals and language alternates", async () => {
    const entries = sitemap().filter((item) => item.url.includes("/journal"));
    expect(entries).toHaveLength(111);
    expect(generateStaticParams()).toHaveLength(106);
    for (const locale of locales) {
      const articles = getJournalArticles(locale).filter(
        (article) =>
          !isBilingualJournalGuide(article.slug) &&
          !isEnglishOnlyJournalPost(article.slug) &&
          !isGermanOnlyJournalPost(article.slug),
      );
      expect(articles).toHaveLength(7);
      for (const article of articles) {
        const metadata = await generateMetadata({
          params: Promise.resolve({ locale, articleSlug: article.slug }),
        });
        expect(metadata.alternates?.canonical).toBe(
          `https://capcar.dev${journalArticlePath(article.slug, locale)}`,
        );
        expect(metadata.alternates?.languages).toEqual(
          journalLanguageAlternates(article.slug),
        );
        expect(
          entries.some((entry) => entry.url === metadata.alternates?.canonical),
        ).toBe(true);
        expect(existsSync(`public${article.image}`)).toBe(true);
        expect(article.body).toContain(
          `/garage/journal?article=${article.slug}&locale=${locale}`,
        );
        expect(article).not.toHaveProperty("download");
        expect(article).not.toHaveProperty("template");
        expect(article.body.match(/^## /gm)?.length).toBe(
          getJournalArticles("de")
            .find((item) => item.slug === article.slug)
            ?.body.match(/^## /gm)?.length,
        );
        if (locale !== "de")
          expect(article.title).not.toBe(
            getJournalArticles("de").find((item) => item.slug === article.slug)
              ?.title,
          );
      }
    }
  });

  it("keeps the article identity when switching between any supported languages", () => {
    for (const source of locales)
      for (const target of locales) {
        expect(localizePublicPathname(`/${source}/journal`, target)).toBe(
          `/${target}/journal`,
        );
        for (const article of getJournalArticles(source)) {
          expect(
            localizePublicPathname(
              journalArticlePath(article.slug, source),
              target,
            ),
          ).toBe(
            isJournalArticleAvailable(article.slug, target)
              ? journalArticlePath(article.slug, target)
              : `/${target}/journal`,
          );
        }
      }
    expect(localizePublicPathname("/journal/missing", "de")).toBeNull();
  });

  it("includes the German E90 comparison in the sitemap and links to Connected Parts", () => {
    const slug = "bmw-e90-innenraumfilter-teilenummer-preisvergleich";
    const url = `https://capcar.dev${journalArticlePath(slug)}`;
    expect(
      generateStaticParams().filter(({ articleSlug }) => articleSlug === slug),
    ).toEqual([{ locale: "de", articleSlug: slug }]);
    expect(journalLanguageAlternates(slug)).toEqual({ de: url });
    expect(
      sitemap()
        .filter((entry) => entry.url.endsWith(`/${slug}`))
        .map((entry) => entry.url),
    ).toEqual([url]);
    const article = getJournalArticles("de").find(
      (entry) => entry.slug === slug,
    );
    expect(article?.body).toContain(
      "[Connected Parts öffnen](/de/connected-parts?q=64319313519)",
    );
  });

  it("publishes all fifteen German originals only at their German sitemap URLs", () => {
    const originals = getJournalArticles("de").filter(
      (article) => isGermanOnlyJournalPost(article.slug) && article.imageAlt,
    );
    expect(originals).toHaveLength(15);
    expect(new Set(originals.map(({ image }) => image)).size).toBe(15);

    const entries = sitemap();
    const params = generateStaticParams();
    for (const { slug, image, published } of originals) {
      const url = "https://capcar.dev" + journalArticlePath(slug, "de");
      expect(params.filter(({ articleSlug }) => articleSlug === slug)).toEqual([
        { locale: "de", articleSlug: slug },
      ]);
      expect(entries.filter((entry) => entry.url.endsWith("/" + slug))).toEqual(
        [
          {
            url,
            lastModified: published,
            alternates: { languages: { de: url } },
          },
        ],
      );
      expect(existsSync("public" + image)).toBe(true);
      expect(covers[image as keyof typeof covers]?.photographer).toBeTruthy();
    }
  });

  it("publishes the twenty bilingual guides without advertising untranslated pages", async () => {
    const guides = getJournalArticles("de").filter(({ slug }) =>
      isBilingualJournalGuide(slug),
    );
    expect(guides).toHaveLength(20);
    for (const guide of guides) {
      const canonical = `https://capcar.dev${journalArticlePath(guide.slug, "de")}`;
      const english = `https://capcar.dev${journalArticlePath(guide.slug, "en")}`;
      const translated = await generateMetadata({
        params: Promise.resolve({ locale: "en", articleSlug: guide.slug }),
      });
      expect(translated.alternates?.canonical).toBe(english);
      const metadata = await generateMetadata({
        params: Promise.resolve({ locale: "de", articleSlug: guide.slug }),
      });
      expect(metadata.alternates).toEqual({
        canonical,
        languages: { de: canonical, en: english, "x-default": english },
      });
      expect(
        sitemap()
          .filter((entry) => entry.url.endsWith(`/${guide.slug}`))
          .map((entry) => entry.url),
      ).toEqual(expect.arrayContaining([canonical, english]));
      expect(existsSync(`public${guide.image}`)).toBe(true);
      expect(guide.body).not.toContain("**Redaktion:**");
    }
  });

  it("publishes fifteen English originals with real images and English-only alternates", () => {
    const originals = getJournalArticles("en").filter(({ slug }) =>
      isEnglishOnlyJournalPost(slug),
    );
    expect(originals).toHaveLength(15);
    for (const article of originals) {
      const en = "https://capcar.dev/en/journal/" + article.slug;
      expect(journalLanguageAlternates(article.slug)).toEqual({
        en,
        "x-default": en,
      });
      expect(
        sitemap()
          .filter(({ url }) => url.endsWith("/" + article.slug))
          .map(({ url }) => url),
      ).toEqual([en]);
      expect(existsSync("public" + article.image)).toBe(true);
      expect(article.body).not.toMatch(/^# /);
    }
  });

  it("serves and credits each new cover without publishing a placeholder article", () => {
    for (const locale of locales) {
      for (const { image } of getJournalArticles(locale)) {
        expect(existsSync(`public${image}`)).toBe(true);
        if (image.startsWith("/journal/covers/")) {
          const credit = covers[image as keyof typeof covers];
          expect(credit?.source).toMatch(/^https:\/\/unsplash\.com\/photos\//);
          expect(credit?.photographer).toBeTruthy();
        }
      }
    }
    render(<JournalComingSoon locale="en" />);
    const title = "The Hunger Games: Sunrise on the Reaping";
    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.getByText("Coming soon")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: title })).not.toBeInTheDocument();
    expect(sitemap().some(({ url }) => url.includes("hunger-games"))).toBe(
      false,
    );
  });

  it("renders reusable prompts, worksheets and numbered steps as readable content", () => {
    const { container } = render(
      <JournalContent
        text={
          "> Copy this prompt\n\n```text\nService record:\nMileage:\n```\n\n1. Check the route\n2. Check parking"
        }
      />,
    );
    expect(container.querySelector("blockquote")).toHaveTextContent(
      "Copy this prompt",
    );
    expect(container.querySelector("pre")?.textContent).toBe(
      "Service record:\nMileage:",
    );
    expect(container.querySelectorAll("ol li")).toHaveLength(2);
  });

  it("rejects missing articles and unsupported locales", async () => {
    for (const params of [
      { locale: "de", articleSlug: "does-not-exist" },
      { locale: "fr", articleSlug: getJournalArticles("en")[0].slug },
    ]) {
      await expect(
        generateMetadata({ params: Promise.resolve(params) }),
      ).rejects.toThrow();
    }
  });

  it("preserves official sources and the example-budget distinction across translations", () => {
    for (const locale of locales) {
      const route = getJournalArticles(locale)[3];
      for (const source of [
        "https://tourismus.wiesbaden.de/",
        "https://www.eltville.de/",
        "https://www.schloesser-hessen.de/",
      ])
        expect(route.body).toContain(source);
      expect(route.body).toMatch(/52[,.]20/);
      expect(route.body).toMatch(/22[,.]20/);
      expect(route.body).toContain("2026");
    }
  });

  it("renders source links and worksheet tables without interpreting arbitrary HTML", () => {
    const { container } = render(
      <JournalContent
        text={
          "[Open CapCar](/garage/journal?article=build-plan-first-job&locale=en)\n\n[Unsafe](//evil.example)\n\n## Quelle\n\n[Besucherinformation](https://www.eltville.de/)\n\n<script>alert(1)</script>\n\n| Feld | Eintrag |\n| --- | --- |\n| Kilometerstand | |"
        }
      />,
    );
    expect(
      screen.getByRole("link", { name: "Besucherinformation" }),
    ).toHaveAttribute("href", "https://www.eltville.de/");
    expect(
      screen.getByRole("columnheader", { name: "Feld" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open CapCar" })).toHaveAttribute(
      "href",
      "/garage/journal?article=build-plan-first-job&locale=en",
    );
    expect(
      screen.queryByRole("link", { name: "Unsafe" }),
    ).not.toBeInTheDocument();
    expect(container.querySelector("script")).toBeNull();
    expect(screen.getByText("<script>alert(1)</script>")).toBeInTheDocument();
  });
});
