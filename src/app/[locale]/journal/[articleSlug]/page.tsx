import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { E90LaunchTools } from "@/components/journal/e90-launch-tools";
import { JournalChecklist } from "@/components/journal/journal-checklist";
import { SiteFooter } from "@/components/marketing/site-footer";
import { ScrollProgress } from "@/components/ui/scroll-progress";
import { JournalContent } from "@/components/journal/journal-content";
import { JournalCards } from "@/components/journal/journal-cards";
import { JournalCoverCredit } from "@/components/journal/journal-cover-credit";
import {
  findJournalArticle,
  getJournalArticles,
  relatedJournalArticles,
  journalPath,
} from "@/features/journal/articles";
import { PUBLIC_SITE_URL } from "@/features/seo/public-metadata";

import { isAppLocale, locales } from "@/i18n/config";
import {
  isBilingualJournalGuide,
  isEnglishOnlyJournalPost,
  isGermanOnlyJournalPost,
} from "@/features/journal/routes";
import { journalMetadata } from "@/features/journal/metadata";
import { journalUI, journalReadingTime } from "@/features/journal/ui";
import { journalStructuredData } from "@/features/journal/structured-data";
import editorial from "@/components/marketing/public-editorial.module.css";

type Props = { params: Promise<{ locale: string; articleSlug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return locales.flatMap((locale) =>
    getJournalArticles(locale).map((article) => ({
      locale,
      articleSlug: article.slug,
    })),
  );
}
async function resolveArticle(params: Props["params"]) {
  const { locale, articleSlug } = await params;
  if (!isAppLocale(locale)) notFound();
  const article = findJournalArticle(articleSlug, locale);
  if (!article) notFound();
  return { article, locale };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { article, locale } = await resolveArticle(params);
  const base = journalMetadata(
    locale,
    article.seoTitle,
    article.description,
    article.slug,
  );
  const image = new URL(article.image, PUBLIC_SITE_URL).toString();
  return {
    ...base,
    openGraph: {
      ...base.openGraph,
      type: "article",
      locale: {
        en: "en_GB",
        de: "de_DE",
        el: "el_GR",
        sq: "sq_AL",
        ja: "ja_JP",
      }[locale],
      publishedTime: article.published,
      modifiedTime: article.updated ?? article.published,
      images: [{ url: image, alt: article.imageAlt ?? article.title }],
    },
    twitter: { ...base.twitter, images: [image] },
  };
}

export default async function JournalArticlePage({ params }: Props) {
  const { article, locale } = await resolveArticle(params);
  const ui = journalUI[locale];
  const schema = journalStructuredData(article, locale);
  return (
    <>
      <main id="main-content" lang={locale} className={editorial.reading}>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(schema).replace(/</g, "\\u003c"),
          }}
        />
        <ScrollProgress />
        <article className="mx-auto max-w-6xl px-5 pt-10 pb-16 sm:px-8 sm:pt-16">
          <Link
            href={journalPath(locale)}
            className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
          >
            ← {ui.allArticles}
          </Link>
          <header className="max-w-4xl py-8 sm:py-12">
            <p className="text-primary text-xs font-semibold tracking-widest uppercase">
              {article.category} · {journalReadingTime(locale, article.minutes)}
            </p>
            <h1 className="mt-5 text-4xl leading-[1.08] font-medium tracking-[-.045em] sm:text-6xl">
              {article.title}
            </h1>
            <p className="text-foreground/75 mt-6 max-w-2xl text-lg leading-8">
              {article.description}
            </p>
            <p className="text-foreground/65 mt-4 text-sm">
              {ui.editorial} ·{" "}
              <time dateTime={article.published}>
                {new Intl.DateTimeFormat(locale, {
                  dateStyle: "long",
                  timeZone: "UTC",
                }).format(new Date(`${article.published}T00:00:00Z`))}
              </time>
            </p>
          </header>
          <figure className="mb-12">
            <div className="bg-card relative aspect-video overflow-hidden rounded-3xl">
              <Image
                src={article.image}
                alt={article.imageAlt ?? ""}
                fill
                sizes="(max-width: 1152px) 100vw, 1152px"
                className="object-cover"
                priority
              />
            </div>
            <JournalCoverCredit image={article.image} locale={locale} />
          </figure>
          <div className="mx-auto max-w-3xl">
            <JournalContent text={article.body} />
            {article.slug === "bmw-318i-e90-kosten" && (
              <E90LaunchTools locale={locale} />
            )}
            {!isBilingualJournalGuide(article.slug) &&
              !isEnglishOnlyJournalPost(article.slug) &&
              !isGermanOnlyJournalPost(article.slug) && (
                <JournalChecklist slug={article.slug} locale={locale} />
              )}
          </div>
          <section aria-labelledby="related-title" className="mt-20">
            <h2
              id="related-title"
              className="mb-8 text-3xl font-medium tracking-tight"
            >
              {ui.related}
            </h2>
            <JournalCards
              locale={locale}
              articles={relatedJournalArticles(article.slug, locale)}
            />
          </section>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
