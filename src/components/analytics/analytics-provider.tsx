"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocale } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { isAppLocale } from "@/i18n/config";
import { analyticsUI } from "@/features/analytics/ui";
import {
  ANALYTICS_CONSENT_EVENT,
  ANALYTICS_SETTINGS_EVENT,
  analyticsConfigured,
  analyticsConsent,
  analyticsPath,
  setAnalyticsConsent,
  trackAnalytics,
} from "@/features/analytics/client";

function subscribe(callback: () => void) {
  window.addEventListener(ANALYTICS_CONSENT_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(ANALYTICS_CONSENT_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

export function AnalyticsProvider() {
  const locale = useLocale();
  const t = analyticsUI[isAppLocale(locale) ? locale : "en"];
  const pathname = usePathname();
  const consent = useSyncExternalStore(subscribe, analyticsConsent, () => null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const prompt = useRef<HTMLElement>(null);
  const configured = analyticsConfigured();
  useEffect(() => {
    if (settingsOpen) prompt.current?.scrollIntoView?.({ block: "start" });
  }, [settingsOpen]);

  useEffect(() => {
    if (consent !== "granted") return;
    trackAnalytics("$pageview");
    const path = analyticsPath(pathname);
    if (/\/journal\/[^/]+$/.test(path))
      trackAnalytics("journal_article_viewed", {
        article_slug: path.split("/").at(-1)!,
      });
    if (/^\/garage\/[^/]+\/guides\/[^/]+\/?$/.test(pathname))
      trackAnalytics("guide_opened");
  }, [pathname, consent, locale]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      const link =
        event.target instanceof Element ? event.target.closest("a") : null;
      if (!link) return;
      const current = analyticsPath(window.location.pathname);
      if (!/\/journal\/[^/]+$/.test(current)) return;
      const url = new URL(link.href, window.location.origin);
      if (url.origin !== window.location.origin) return;
      const props = { article_slug: current.split("/").at(-1)! };
      if (url.pathname === "/register")
        trackAnalytics("journal_signup_clicked", props);
      else if (
        url.pathname === "/garage/journal" &&
        url.searchParams.get("article") === props.article_slug
      )
        trackAnalytics("journal_action_clicked", props);
    }
    const open = () => setSettingsOpen(true);
    document.addEventListener("click", onClick);
    window.addEventListener(ANALYTICS_SETTINGS_EVENT, open);
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener(ANALYTICS_SETTINGS_EVENT, open);
    };
  }, []);

  if (!configured) return null;
  function choose(granted: boolean) {
    setAnalyticsConsent(granted);
    setSettingsOpen(false);
  }

  return (
    <>
      {(consent === null || settingsOpen) && (
        <section
          ref={prompt}
          aria-label={t.title}
          className="border-input/30 bg-background text-foreground relative z-[100] border-b px-4 py-3 sm:fixed sm:inset-x-5 sm:bottom-4 sm:mx-auto sm:max-h-[65dvh] sm:max-w-5xl sm:overflow-y-auto sm:rounded-xl sm:border sm:shadow-lg"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-6">
            <div className="min-w-0 flex-1">
              <h2 className="sr-only">{t.title}</h2>
              <p className="text-sm leading-5">{t.brief}</p>
              <details className="text-sm leading-6">
                <summary className="text-muted-foreground inline-flex min-h-11 cursor-pointer items-center rounded underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2">
                  {t.details}
                </summary>
                <p className="max-w-2xl pb-1">{t.description}</p>
                <Link
                  href="/privacy"
                  className="inline-flex min-h-11 items-center rounded underline focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {t.privacy}
                </Link>
              </details>
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-2 sm:self-start">
              <button
                type="button"
                onClick={() => choose(false)}
                className="border-foreground/30 hover:bg-card min-h-11 rounded-lg border px-3 py-2 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {t.decline}
              </button>
              <button
                type="button"
                onClick={() => choose(true)}
                className="border-foreground/30 hover:bg-card min-h-11 rounded-lg border px-3 py-2 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {t.accept}
              </button>
            </div>
          </div>
        </section>
      )}
    </>
  );
}

export function AnalyticsSettingsButton() {
  const locale = useLocale();
  const t = analyticsUI[isAppLocale(locale) ? locale : "en"];
  if (!analyticsConfigured()) return null;
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(ANALYTICS_SETTINGS_EVENT))}
      className="inline-flex min-h-11 items-center rounded text-sm underline"
    >
      {t.settings}
    </button>
  );
}
