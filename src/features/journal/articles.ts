import articles from "./articles.json";
import englishOriginals from "./en-originals.json";
import { isEnglishOnlyJournalPost } from "./routes";
import englishGuides from "./en-guides.json";
import germanGuides from "./de-guides.json";
import germanOriginals from "./de-originals.json";
import en from "./translations/en.json";
import el from "./translations/el.json";
import sq from "./translations/sq.json";
import ja from "./translations/ja.json";
import type { AppLocale } from "@/i18n/config";

export { journalArticlePath, journalPath } from "./routes";

export const journalArticles = articles;
export type JournalArticle = (typeof articles)[number] & { imageAlt?: string };
const translations: Record<AppLocale, JournalArticle[]> = {
  de: [...articles, ...germanGuides, ...germanOriginals],
  en: [...en, ...englishGuides, ...englishOriginals],
  el,
  sq,
  ja,
};

export function getJournalArticles(locale: AppLocale) {
  return translations[locale];
}

export function findJournalArticle(slug: string, locale: AppLocale = "de") {
  return getJournalArticles(locale).find((article) => article.slug === slug);
}

// Connect the ownership-record guides in both directions. The copyable service
// record template is bilingual; the extra choices keep the other locales useful.
const preferredRelatedSlugs = new Map<string, string[]>([
  [
    "guide-to-vehicle-history",
    [
      "bmw-diy-wartung-dokumentieren",
      "wartungseintrag-auto-vorlage",
      "bmw-wartung-ohne-garage",
    ],
  ],
  [
    "bmw-diy-wartung-dokumentieren",
    [
      "wartungseintrag-auto-vorlage",
      "guide-to-vehicle-history",
      "build-plan-first-job",
    ],
  ],
  [
    "wartungseintrag-auto-vorlage",
    ["bmw-diy-wartung-dokumentieren", "guide-to-vehicle-history"],
  ],
  [
    "build-plan-first-job",
    ["bmw-wochenendprojekt-planen", "bmw-wartung-ohne-garage"],
  ],
]);

export function relatedJournalArticles(slug: string, locale: AppLocale) {
  const articles = getJournalArticles(locale).filter(
    (item) => item.slug !== slug,
  );
  if (isEnglishOnlyJournalPost(slug)) {
    const category = findJournalArticle(slug, locale)?.category;
    const originals = articles.filter((item) =>
      isEnglishOnlyJournalPost(item.slug),
    );
    return [
      ...originals.filter((item) => item.category === category),
      ...originals.filter((item) => item.category !== category),
    ].slice(0, 2);
  }
  const preferred = preferredRelatedSlugs.get(slug) ?? [
    "build-plan-first-job",
    "guide-to-vehicle-history",
  ];
  return preferred
    .flatMap((id) => {
      const article = articles.find((item) => item.slug === id);
      return article ? [article] : [];
    })
    .slice(0, 2);
}
