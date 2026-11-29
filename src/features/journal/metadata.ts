import type { Metadata } from "next";
import { locales, type AppLocale } from "@/i18n/config";
import { PUBLIC_SITE_URL, pageMetadata } from "@/features/seo/public-metadata";
import {
  isBilingualJournalGuide,
  isEnglishOnlyJournalPost,
  isGermanOnlyJournalPost,
  journalArticlePath,
  journalPath,
} from "./routes";

export function journalLanguageAlternates(slug?: string) {
  const path = (locale: AppLocale) =>
    slug ? journalArticlePath(slug, locale) : journalPath(locale);
  if (slug && isGermanOnlyJournalPost(slug)) {
    return { de: new URL(path("de"), PUBLIC_SITE_URL).toString() };
  }
  if (slug && isEnglishOnlyJournalPost(slug)) {
    const english = new URL(path("en"), PUBLIC_SITE_URL).toString();
    return { en: english, "x-default": english };
  }
  if (slug && isBilingualJournalGuide(slug))
    return {
      de: new URL(path("de"), PUBLIC_SITE_URL).toString(),
      en: new URL(path("en"), PUBLIC_SITE_URL).toString(),
      "x-default": new URL(path("en"), PUBLIC_SITE_URL).toString(),
    };
  return {
    ...Object.fromEntries(
      locales.map((locale) => [
        locale,
        new URL(path(locale), PUBLIC_SITE_URL).toString(),
      ]),
    ),
    "x-default": new URL(path("en"), PUBLIC_SITE_URL).toString(),
  };
}

export function journalMetadata(
  locale: AppLocale,
  title: string,
  description: string,
  slug?: string,
): Metadata {
  const path = slug ? journalArticlePath(slug, locale) : journalPath(locale);
  const base = pageMetadata(path, title, description);
  return {
    ...base,
    alternates: {
      canonical: new URL(path, PUBLIC_SITE_URL).toString(),
      languages: journalLanguageAlternates(slug),
    },
  };
}
