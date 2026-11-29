"use client";

import { SiteFooter } from "@/components/marketing/site-footer";
import Link from "@/components/i18n/public-link";
import { BadgeCheck, Search, Store, Wrench } from "lucide-react";
import { usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { resolveJournalLocale } from "@/features/journal/routes";
import { publicHref } from "@/features/seo/public-metadata";
import styles from "@/components/marketing/homepage.module.css";
import editorial from "@/components/marketing/public-editorial.module.css";
export const fieldClass =
  "mt-2 block min-h-12 w-full rounded-xl border border-foreground/16 bg-card p-3 text-sm shadow-[inset_0_1px_0_rgba(255,255,255,.45)] outline-none transition focus:border-primary/45 focus:bg-card";
export const actionClass =
  "min-h-11 rounded-xl border border-foreground/18 bg-card px-4 py-2 text-sm font-medium transition hover:border-foreground/35 hover:bg-card disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-4";
export function CommunityShell({
  titleKey,
  children,
}: {
  titleKey: "connectedTitle" | "marketplaceTitle" | "verifiedTitle";
  children: React.ReactNode;
}) {
  const t = useTranslations("Community");
  const expansion = useTranslations("Expansion");
  const pathname = usePathname();
  const locale = resolveJournalLocale(useLocale());
  const links = [
    { href: "/marketplace", label: t("marketplace"), icon: Store },
    { href: "/connected-parts", label: t("retailSearch"), icon: Search },
    { href: "/verified-work", label: t("verifiedWork"), icon: BadgeCheck },
    { href: "/specialists", label: expansion("specialists"), icon: Wrench },
  ];
  const parts = titleKey === "connectedTitle";
  const navigation = (
    <nav
      aria-label={t("label")}
      className="border-foreground/10 bg-card flex max-w-full gap-1 overflow-x-auto rounded-2xl border p-1.5 text-sm shadow-[0_14px_40px_rgba(184,199,217,.06)] backdrop-blur"
    >
      {links.map(({ href, label, icon: Icon }) => {
        const path = publicHref(href, locale);
        const selected = pathname === path || pathname.startsWith(`${path}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={selected ? "page" : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3.5 transition ${
              selected
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-foreground/62 hover:bg-card/6 hover:text-foreground"
            }`}
          >
            <Icon className="size-4" aria-hidden="true" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
  return (
    <div className="capcar-paper-grid bg-background text-foreground min-h-dvh">
      <main id="main-content" className={editorial.page}>
        <div className={`${editorial.inner} break-words`}>
          <div
            className={`${editorial.workbench} ${parts ? "max-sm:hidden" : ""}`}
          >
            {navigation}
          </div>
          <div
            className={`bg-primary mt-12 mb-9 h-1 w-12 rounded-full ${parts ? "max-sm:hidden" : ""}`}
          />
          <h1
            className={`${styles.pageTitle} mb-8 max-w-4xl ${parts ? "max-sm:mb-4" : ""}`}
          >
            {t(titleKey)}
          </h1>
          <div className={editorial.workbench}>{children}</div>
          {parts && (
            <div className={`${editorial.workbench} mt-4 sm:hidden`}>
              {navigation}
            </div>
          )}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
