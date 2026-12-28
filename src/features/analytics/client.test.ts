import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PostHogConfig } from "posthog-js/dist/module.no-external";
import { locales } from "@/i18n/config";
import {
  localizedPublicPath,
  PUBLIC_INDEXABLE_ROUTES,
} from "@/features/seo/public-metadata";

const sdk = vi.hoisted(() => ({
  init: vi.fn(),
  capture: vi.fn(),
  opt_out_capturing: vi.fn(),
  opt_in_capturing: vi.fn(),
  has_opted_out_capturing: vi.fn(() => false),
}));
vi.mock("posthog-js/dist/module.no-external", () => ({ default: sdk }));

import {
  ANALYTICS_CONSENT_KEY,
  analyticsContext,
  analyticsPath,
  setAnalyticsConsent,
  trackAnalytics,
  safeJourneyProperties,
} from "./client";

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN", "phc_test");
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "https://us.i.posthog.com");
  Object.defineProperty(navigator, "doNotTrack", {
    configurable: true,
    value: "0",
  });
  window.history.replaceState(
    {},
    "",
    "/en/journal/bmw-wochenendprojekt-planen",
  );
  sdk.init.mockReturnValue(sdk);
});

describe("privacy-preserving analytics", () => {
  it("allows only fixed homepage placements and actions, never content or destinations", () => {
    expect(
      safeJourneyProperties({
        placement: "hero",
        use_case: "maintain",
        demo_action: "parts",
        href: "/garage/private",
        vehicle: "secret",
      }),
    ).toEqual({
      placement: "hero",
      use_case: "maintain",
      demo_action: "parts",
    });
    expect(
      safeJourneyProperties({
        placement: "private note",
        use_case: "VIN",
        demo_action: "user content",
      }),
    ).toEqual({});
  });
  it("allows only enumerated journey properties and bounded elapsed time, never free-text or vehicle identifiers", () => {
    expect(
      safeJourneyProperties({
        step: "action",
        goal: "maintain",
        elapsed_seconds: "42",
        progress_bucket: "50",
        action_type: "maintenance",
        vin: "WBA123",
        note: "private",
        vehicleId: "secret",
        title: "home",
      }),
    ).toEqual({
      step: "action",
      goal: "maintain",
      elapsed_seconds: "42",
      progress_bucket: "50",
      action_type: "maintenance",
    });
    expect(
      safeJourneyProperties({
        step: "VIN123",
        goal: "private goal",
        elapsed_seconds: "999999999",
        progress_bucket: "secret",
        action_type: "note",
      }),
    ).toEqual({});
  });
  it("does not load the SDK or send events before consent, after refusal, or with Do Not Track", async () => {
    window.history.replaceState({}, "", "/de/project-car-planner");
    trackAnalytics("$pageview");
    setAnalyticsConsent(false);
    trackAnalytics("vehicle_added");
    setAnalyticsConsent(true);
    Object.defineProperty(navigator, "doNotTrack", {
      configurable: true,
      value: "1",
    });
    trackAnalytics("$pageview");
    await Promise.resolve();
    expect(sdk.init).not.toHaveBeenCalled();
    expect(sdk.capture).not.toHaveBeenCalled();
  });

  it("redacts private route IDs and auth queries while retaining known article slugs", () => {
    expect(analyticsPath("/garage/my-private-vin/guides/oil")).toBe(
      "/garage/:detail",
    );
    expect(analyticsPath("/passport/secret-token")).toBe("/:private/:detail");
    expect(analyticsPath("/ja/journal/bmw-wochenendprojekt-planen")).toBe(
      "/ja/journal/bmw-wochenendprojekt-planen",
    );
    window.history.replaceState(
      {},
      "",
      "/auth/callback?code=secret&email=owner@example.com&utm_source=instagram",
    );
    const context = analyticsContext();
    expect(context.$current_url).not.toMatch(/secret|owner|callback/);
    expect(context.utm_source).toBe("instagram");
    expect(context.email).toBeUndefined();
  });

  it("keeps each indexable landing page distinguishable in every supported locale", () => {
    for (const route of PUBLIC_INDEXABLE_ROUTES) {
      if (!route) continue; // Homepage normalization is unchanged.
      for (const locale of locales) {
        const path = localizedPublicPath(route, locale);
        expect(analyticsPath(path), path).toBe(path);
      }
    }
    expect(analyticsPath("/de/project-car-planner/private-id")).toBe(
      "/de/:private/:detail",
    );
  });

  it("captures allowed actions after consent and filters sensitive SDK properties", async () => {
    window.history.replaceState(
      {},
      "",
      "/de/car-maintenance-tracker?utm_source=reddit&email=owner@example.com&utm_content=invalid%40personal#secret",
    );
    document.documentElement.lang = "de";
    setAnalyticsConsent(true);
    trackAnalytics("$pageview");
    trackAnalytics("vehicle_added");
    await vi.waitFor(() =>
      expect(sdk.capture).toHaveBeenCalledWith("$pageview", {
        $current_url: `${window.location.origin}/de/car-maintenance-tracker`,
        $pathname: "/de/car-maintenance-tracker",
        locale: "de",
        utm_source: "reddit",
      }),
    );
    await vi.waitFor(() =>
      expect(sdk.capture).toHaveBeenCalledWith(
        "vehicle_added",
        expect.objectContaining({ locale: "de" }),
      ),
    );
    const config = sdk.init.mock.calls[0][1] as PostHogConfig;
    expect(config).toMatchObject({
      autocapture: false,
      disable_session_recording: true,
      person_profiles: "never",
      respect_dnt: true,
    });
    const event = {
      event: "vehicle_added",
      properties: {
        email: "owner@example.com",
        $initial_current_url: "secret",
        $set: { email: "secret" },
        distinct_id: "random-browser",
        locale: "en",
      },
    };
    const filtered = (
      config.before_send as (input: unknown) => {
        properties: Record<string, unknown>;
      }
    )(event);
    expect(filtered.properties).toEqual({
      distinct_id: "random-browser",
      locale: "en",
    });
    setAnalyticsConsent(false);
    expect(localStorage.getItem(ANALYTICS_CONSENT_KEY)).toBe("denied");
    expect(
      (config.before_send as (event: unknown) => unknown)(event),
    ).toBeNull();
    expect(sdk.opt_out_capturing).toHaveBeenCalled();
    sdk.capture.mockClear();
    trackAnalytics("trip_plan_created");
    await Promise.resolve();
    expect(sdk.capture).not.toHaveBeenCalled();
  });
});
