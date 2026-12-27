import Image from "next/image";
import Link from "next/link";
import { Download } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { resolveJournalLocale } from "@/features/journal/routes";
import { offerClipperCopy } from "@/features/marketing/offer-clipper-copy";
import { pageMetadata } from "@/features/seo/public-metadata";
import { SiteFooter } from "@/components/marketing/site-footer";
import shared from "@/components/marketing/homepage.module.css";
import styles from "@/components/marketing/feature-discovery.module.css";

export async function generateMetadata() {
  const c = offerClipperCopy[resolveJournalLocale(await getLocale())];
  return pageMetadata("/offer-clipper", c.title, c.description);
}

export default async function OfferClipperPage() {
  const c = offerClipperCopy[resolveJournalLocale(await getLocale())];
  const t = await getTranslations("MarketplaceTools");

  return (
    <div className={shared.page}>
      <main id="main-content">
        <section className={styles.hero} aria-labelledby="clipper-title">
          <div>
            <Image
              src="/extensions/offer-clipper-icon.png"
              alt=""
              width={64}
              height={64}
              className="rounded-2xl"
            />
            <p className={`${shared.eyebrow} mt-5`}>
              {t("extensionTitle")} · v2.0.0 RC
            </p>
            <h1 id="clipper-title" className={shared.pageTitle}>
              {c.heading}
            </h1>
            <p className={styles.lead}>{c.description}</p>
            <div className={shared.actions}>
              <a
                href="/extensions/capcar-offer-clipper.zip"
                download
                className={shared.primary}
              >
                <Download size={18} aria-hidden="true" />
                {t("extensionDownload")}
              </a>
              <Link href="/marketplace?view=saved" className={shared.secondary}>
                {t("savedLabel")}
              </Link>
            </div>
            <p className={styles.access}>{c.account}</p>
          </div>
          <section className={styles.example} aria-labelledby="clipper-install">
            <h2 id="clipper-install" className="text-xl font-semibold">
              {c.install}
            </h2>
            <p className="mt-4 leading-relaxed">{t("extensionHelp")}</p>
            <a
              href="/extensions/offer-clipper-privacy.html"
              className="text-primary mt-4 inline-flex min-h-11 items-center underline"
            >
              {c.privacy}
            </a>
          </section>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
