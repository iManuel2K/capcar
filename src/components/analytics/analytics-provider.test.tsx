import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Link from "next/link";
import {
  AnalyticsProvider,
  AnalyticsSettingsButton,
} from "./analytics-provider";
import { ANALYTICS_CONSENT_KEY } from "@/features/analytics/client";
import { JournalContent } from "@/components/journal/journal-content";
import { findJournalArticle } from "@/features/journal/articles";
import { locales } from "@/i18n/config";

const sdk = vi.hoisted(() => ({
  init: vi.fn(),
  capture: vi.fn(),
  opt_out_capturing: vi.fn(),
  has_opted_out_capturing: vi.fn(() => false),
}));
vi.mock("posthog-js/dist/module.no-external", () => ({ default: sdk }));
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
}));
beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN", "phc_test");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "https://us.i.posthog.com");
  Object.defineProperty(navigator, "doNotTrack", {
    configurable: true,
    value: "0",
  });
  document.documentElement.lang = "en";
  window.history.replaceState(
    {},
    "",
    "/en/journal/bmw-wochenendprojekt-planen",
  );
  sdk.init.mockReturnValue(sdk);
});
afterEach(cleanup);

// Let the real click bubble to AnalyticsProvider, but keep jsdom on the article.
function clickLink(link: HTMLElement) {
  document.addEventListener("click", (event) => event.preventDefault(), {
    once: true,
  });
  fireEvent.click(link);
}

it("allows declining without loading analytics and lets readers reopen settings", async () => {
  render(
    <>
      <AnalyticsProvider />
      <AnalyticsSettingsButton />
    </>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Decline analytics" }));
  expect(localStorage.getItem(ANALYTICS_CONSENT_KEY)).toBe("denied");
  expect(
    screen.queryByRole("button", { name: "Allow analytics" }),
  ).not.toBeInTheDocument();
  expect(sdk.init).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Analytics settings" }));
  fireEvent.click(screen.getByRole("button", { name: "Allow analytics" }));
  await waitFor(() =>
    expect(sdk.capture).toHaveBeenCalledWith(
      "journal_article_viewed",
      expect.objectContaining({ article_slug: "bmw-wochenendprojekt-planen" }),
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Analytics settings" }));
  fireEvent.click(screen.getByRole("button", { name: "Decline analytics" }));
  expect(sdk.opt_out_capturing).toHaveBeenCalled();
});

it("hides the prompt when analytics is not configured", () => {
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN", "");
  render(<AnalyticsProvider />);
  expect(
    screen.queryByRole("button", { name: "Allow analytics" }),
  ).not.toBeInTheDocument();
});

it("keeps the mobile notice in document flow with equally accessible choices and full disclosures", () => {
  render(<AnalyticsProvider />);
  const notice = screen.getByRole("region", {
    name: "Optional usage analytics",
  });
  expect(notice.className).toContain("relative");
  expect(notice.className).toContain("sm:fixed");
  expect(notice.className).not.toMatch(/(?:^| )fixed(?: |$)/);
  expect(screen.getByText(/PostHog \(US\)/)).toBeVisible();
  const details = notice.querySelector("details")!;
  expect(details).not.toHaveAttribute("open");
  fireEvent.click(screen.getByText("How analytics works"));
  expect(details).toHaveAttribute("open");
  expect(screen.getByRole("link", { name: "Privacy notice" })).toHaveAttribute(
    "href",
    "/privacy",
  );
  expect(screen.getByRole("button", { name: "Allow analytics" })).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Decline analytics" }),
  ).toBeVisible();
  expect(sdk.init).not.toHaveBeenCalled();
});

it.each(locales)(
  "records a consented %s article's checklist-link intent with only safe source context",
  async (locale) => {
    const slug = "bmw-diy-wartung-dokumentieren";
    const path = `/${locale}/journal/${slug}`;
    window.history.replaceState(
      {},
      "",
      `${path}?utm_source=community_test&vehicle=private-id&utm_content=invalid%40private`,
    );
    document.documentElement.lang = locale;
    localStorage.setItem(ANALYTICS_CONSENT_KEY, "granted");
    const article = findJournalArticle(slug, locale)!;
    render(
      <>
        <AnalyticsProvider />
        <JournalContent text={article.body} />
      </>,
    );
    const href = `/garage/journal?article=${slug}&locale=${locale}`;
    const link = screen
      .getAllByRole("link")
      .find((element) => element.getAttribute("href") === href);
    expect(link).toBeDefined();
    clickLink(link!);
    await waitFor(() =>
      expect(sdk.capture).toHaveBeenCalledWith("journal_action_clicked", {
        article_slug: slug,
        $pathname: path,
        $current_url: `${window.location.origin}${path}`,
        locale,
        utm_source: "community_test",
      }),
    );
    expect(
      sdk.capture.mock.calls.filter(
        ([event]) => event === "journal_action_clicked",
      ),
    ).toHaveLength(1);
    expect(sdk.capture).not.toHaveBeenCalledWith(
      "journal_checklist_saved",
      expect.anything(),
    );
  },
);

it("counts only a matching same-origin checklist link and never the destination's private query", async () => {
  localStorage.setItem(ANALYTICS_CONSENT_KEY, "granted");
  const slug = "bmw-wochenendprojekt-planen";
  const matching = `/garage/journal?article=${slug}`;
  render(
    <>
      <AnalyticsProvider />
      <Link href="/garage/journal?article=build-plan-first-job">
        Other checklist
      </Link>
      <Link href="/garage/journal?vehicle=private-id">No article</Link>
      <a href={`https://example.test${matching}`}>External checklist</a>
      <Link href={`${matching}&vehicle=private-id`}>Matching checklist</Link>
      <Link href="/register">Register</Link>
    </>,
  );
  for (const name of [
    "Other checklist",
    "No article",
    "External checklist",
    "Matching checklist",
    "Register",
  ]) {
    clickLink(screen.getByRole("link", { name }));
  }
  await waitFor(() => {
    expect(sdk.capture).toHaveBeenCalledWith("journal_action_clicked", {
      article_slug: slug,
      $pathname: `/en/journal/${slug}`,
      $current_url: `${window.location.origin}/en/journal/${slug}`,
      locale: "en",
    });
    expect(sdk.capture).toHaveBeenCalledWith(
      "journal_signup_clicked",
      expect.objectContaining({ article_slug: slug }),
    );
  });
  expect(
    sdk.capture.mock.calls.filter(
      ([event]) => event === "journal_action_clicked",
    ),
  ).toHaveLength(1);
});

it.each([
  [null, "0"],
  ["denied", "0"],
  ["granted", "1"],
])(
  "does not capture checklist clicks with consent %s and DNT %s",
  async (consent, dnt) => {
    if (consent) localStorage.setItem(ANALYTICS_CONSENT_KEY, consent);
    Object.defineProperty(navigator, "doNotTrack", {
      configurable: true,
      value: dnt,
    });
    render(
      <>
        <AnalyticsProvider />
        <Link href="/garage/journal?article=bmw-wochenendprojekt-planen">
          Checklist
        </Link>
      </>,
    );
    await act(async () =>
      clickLink(screen.getByRole("link", { name: "Checklist" })),
    );
    expect(sdk.capture).not.toHaveBeenCalled();
  },
);
