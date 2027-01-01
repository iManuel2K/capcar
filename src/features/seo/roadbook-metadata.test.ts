import { describe, expect, it, vi } from "vitest";

import de from "../../../messages/roadbook/de.json";
import el from "../../../messages/roadbook/el.json";
import en from "../../../messages/roadbook/en.json";
import ja from "../../../messages/roadbook/ja.json";
import sq from "../../../messages/roadbook/sq.json";

import { generateMetadata } from "@/app/roadbook/page";
import type { AppLocale } from "@/i18n/config";
import { localizedMetadata } from "./public-metadata";

const messages = { en, de, el, sq, ja };
let locale: AppLocale = "en";

vi.mock("next-intl/server", () => ({
  getLocale: async () => locale,
  getTranslations: async () => (key: "title" | "description") =>
    messages[locale].Roadbook[key],
}));

describe("Roadbook public search metadata", () => {
  it.each([
    ["en", "Map of Driving Routes, Circuits & Test Venues"],
    ["de", "Karte für Fahrtrouten, Rennstrecken und Testgelände"],
    ["el", "Χάρτης διαδρομών, πιστών και χώρων δοκιμών"],
    ["sq", "Hartë e rrugëve, pistave dhe zonave të testimit"],
    ["ja", "ドライブルート・サーキット・テスト施設の地図"],
  ] as const)("describes the driving map in %s", async (language, title) => {
    locale = language;
    const metadata = localizedMetadata(
      await generateMetadata(),
      "/roadbook",
      locale,
    );
    const url = `https://capcar.dev${locale === "en" ? "" : `/${locale}`}/roadbook`;

    expect(metadata.title).toBe(title);
    expect(metadata.description).toBe(messages[locale].Roadbook.description);
    expect(metadata.openGraph).toMatchObject({
      title,
      description: messages[locale].Roadbook.description,
      url,
    });
    expect(metadata.twitter).toMatchObject({
      title,
      description: messages[locale].Roadbook.description,
    });
    expect(metadata.alternates).toEqual({
      canonical: url,
      languages: {
        en: "https://capcar.dev/roadbook",
        de: "https://capcar.dev/de/roadbook",
        el: "https://capcar.dev/el/roadbook",
        sq: "https://capcar.dev/sq/roadbook",
        ja: "https://capcar.dev/ja/roadbook",
        "x-default": "https://capcar.dev/roadbook",
      },
    });
    expect(metadata.robots).toBeUndefined();
  });
});
