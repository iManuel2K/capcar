"use client";

import { useState } from "react";
import Image from "next/image";
import { Package } from "lucide-react";
import { GarageAccountBoundary } from "@/components/account/garage-account-boundary";
import { useLocale, useTranslations } from "next-intl";
import Link from "@/components/i18n/public-link";
import {
  PartsBoardProvider,
  BoardButton,
  BoardObserver,
} from "@/components/parts/parts-board";
import { ResilientPartSearch } from "@/components/parts/resilient-part-search";
import { journalArticlePath } from "@/features/journal/routes";
import {
  type RetailItem,
  type RetailRequest,
} from "@/features/retail/retail-contracts";
import { actionClass } from "./community-shell";
import { MarketplaceVehiclePicker } from "./marketplace-vehicle-picker";
import { RetailSaveDialog } from "./retail-save-dialog";

const germanJournalGuides = [
  ["teilenummern-angebot-und-altteil", "Teilenummer am Altteil ablesen"],
  [
    "teileangebote-preisstand-festhalten",
    "Teilepreise vergleichen und festhalten",
  ],
  [
    "bmw-e90-innenraumfilter-teilenummer-preisvergleich",
    "BMW E90: Teilenummer prüfen und Filterpreise vergleichen",
  ],
] as const;

const englishJournalGuides = [
  ["autoteile-passform-check-vor-dem-kauf", "Check part fitment before buying"],
  ["umbaukosten-auto-gesamtbudget", "Compare the full upgrade cost"],
] as const;

type SaveSelection = {
  item: RetailItem;
  checkedAt: string;
  searchVehicle?: RetailRequest["vehicle"];
  trigger: HTMLButtonElement;
};

export function RetailSearch({
  initialQuery = "",
  garageSyncConfigured = false,
  marketplace = false,
  signedIn = false,
  fixedVehicle,
  lockVehicle = false,
}: {
  initialQuery?: string;
  garageSyncConfigured?: boolean;
  marketplace?: boolean;
  signedIn?: boolean;
  fixedVehicle?: RetailRequest["vehicle"];
  lockVehicle?: boolean;
}) {
  const t = useTranslations("Retail");
  const market = useTranslations("MarketplaceTools");
  const parts = useTranslations("PartsPage");
  const search = useTranslations("PartsSearch");
  const labels = useTranslations("Hardening.Search");
  const locale = useLocale();
  const journalGuides =
    locale === "de"
      ? germanJournalGuides
      : locale === "en" && !marketplace
        ? englishJournalGuides
        : [];
  const money = (value: number, currency: string) =>
    new Intl.NumberFormat(locale, { style: "currency", currency }).format(
      value,
    );
  const [selection, setSelection] = useState<SaveSelection | null>(null);
  const [saveOpened, setSaveOpened] = useState(false);
  const [vehicle, setVehicle] =
    useState<RetailRequest["vehicle"]>(fixedVehicle);
  const [preset, setPreset] = useState(initialQuery);
  const [shippingOnly, setShippingOnly] = useState(false);
  const [matchOnly, setMatchOnly] = useState(false);
  const partChoices = ["oilFilter", "cabinFilter", "brakePads"] as const;

  return (
    <div className="space-y-4 sm:space-y-6">
      {marketplace && !lockVehicle && (
        <div className="space-y-3">
          {signedIn && !lockVehicle && (
            <GarageAccountBoundary configured={garageSyncConfigured} allowGuest>
              <MarketplaceVehiclePicker onChange={setVehicle} />
            </GarageAccountBoundary>
          )}
          <div
            className="flex flex-wrap gap-2"
            aria-label={market("popularSearches")}
          >
            {partChoices.map((part) => (
              <button
                type="button"
                key={part}
                className={actionClass}
                onClick={() =>
                  setPreset(
                    vehicle
                      ? `${vehicle.make} ${vehicle.model} ${vehicle.platform} ${market(part)}`
                      : market(part),
                  )
                }
              >
                {market(part)}
              </button>
            ))}
          </div>
        </div>
      )}
      <PartsBoardProvider>
        <ResilientPartSearch
          key={JSON.stringify([preset, vehicle])}
          initialQuery={preset}
          vehicle={vehicle}
          savedSearches={marketplace}
          marketplaceLinks
          collapseFilters
          afterForm={
            <div className="space-y-2">
              <p className="max-w-3xl leading-7">{t("intro")}</p>
              <div className="flex flex-wrap gap-x-5">
                <Link
                  href="/parts-search"
                  className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
                >
                  {parts("examples")} →
                </Link>
                <a
                  href="#parts-board"
                  className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
                >
                  {t("openComparison")} ↓
                </a>
                {journalGuides.map(([slug, label]) => (
                  <Link
                    key={slug}
                    href={journalArticlePath(
                      slug,
                      locale === "de" ? "de" : "en",
                    )}
                    className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
                  >
                    {label}
                  </Link>
                ))}
              </div>
            </div>
          }
        >
          {(result, input, navigate, pending) => {
            const visible = marketplace
              ? result.items.filter(
                  (item) =>
                    (!shippingOnly || item.shipping !== null) &&
                    (!matchOnly ||
                      !input.vehicle ||
                      item.vehicleMatch?.status === "exact"),
                )
              : result.items;
            const askingPrices = new Map<string, number[]>();
            for (const item of visible) {
              const list = askingPrices.get(item.currency) ?? [];
              list.push(item.price);
              askingPrices.set(item.currency, list);
            }

            return (
              <>
                {!pending && result.freshness !== "stale" && (
                  <BoardObserver result={result} input={input} />
                )}
                <p className="text-sm leading-6">{labels("warning")}</p>
                {marketplace && (
                  <div className="border-foreground/15 space-y-3 rounded-xl border p-4 text-sm">
                    <div className="flex flex-wrap gap-x-6 gap-y-1">
                      <label className="inline-flex min-h-11 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={shippingOnly}
                          onChange={(event) =>
                            setShippingOnly(event.target.checked)
                          }
                        />
                        {market("knownShipping")}
                      </label>
                      {input.vehicle && (
                        <label className="inline-flex min-h-11 items-center gap-2">
                          <input
                            type="checkbox"
                            checked={matchOnly}
                            onChange={(event) =>
                              setMatchOnly(event.target.checked)
                            }
                          />
                          {market("matchedOnly")}
                        </label>
                      )}
                    </div>
                    {!pending &&
                      result.freshness === "live" &&
                      askingPrices.size > 0 && (
                        <ul className="text-muted-foreground space-y-1">
                          {Array.from(askingPrices, ([currency, values]) => {
                            values.sort((a, b) => a - b);
                            const median =
                              (values[Math.floor((values.length - 1) / 2)] +
                                values[Math.floor(values.length / 2)]) /
                              2;
                            return (
                              <li key={currency}>
                                {market("askingPrice", {
                                  low: money(values[0], currency),
                                  high: money(values.at(-1)!, currency),
                                  median: money(median, currency),
                                  count: values.length,
                                })}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                  </div>
                )}
                {!pending && !visible.length && <p>{t("empty")}</p>}
                <div className="grid gap-4 sm:grid-cols-2">
                  {visible.map((item) => (
                    <article
                      key={item.id}
                      className="border-foreground/20 bg-card/45 flex min-w-0 flex-col gap-4 rounded-2xl border p-4 sm:p-5"
                    >
                      <div className="flex items-start gap-3">
                        {item.imageUrl && (
                          <div className="bg-muted relative grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl sm:size-24">
                            <Package
                              className="text-muted-foreground size-6"
                              aria-hidden="true"
                            />
                            <Image
                              src={item.imageUrl}
                              alt=""
                              fill
                              unoptimized
                              referrerPolicy="no-referrer"
                              className="bg-muted object-contain"
                              onError={(event) => {
                                event.currentTarget.style.visibility = "hidden";
                              }}
                            />
                          </div>
                        )}
                        <div className="min-w-0 space-y-1">
                          <p className="text-muted-foreground text-sm font-medium">
                            {item.retailer ??
                              (item.provider === "partner"
                                ? t("retailer")
                                : "eBay")}
                          </p>
                          <h2 className="text-base leading-snug font-semibold wrap-anywhere sm:text-lg">
                            {item.title}
                          </h2>
                          <p className="text-sm">
                            {item.condition} · {t("seller")}{" "}
                            {item.country ?? t("notSupplied")}
                          </p>
                          {marketplace && input.vehicle && (
                            <p className="text-muted-foreground text-xs">
                              {market(
                                `fitment.${item.vehicleMatch?.status ?? "unverified"}`,
                              )}
                            </p>
                          )}
                        </div>
                      </div>
                      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                        <dt>{t("itemPrice")}</dt>
                        <dd className="font-medium">
                          {money(item.price, item.currency)}
                        </dd>
                        <dt>{labels("shipping")}</dt>
                        <dd>
                          {item.shipping === null
                            ? t("notSupplied")
                            : money(item.shipping, item.currency)}
                        </dd>
                        {item.shipping !== null && (
                          <>
                            <dt className="self-center font-medium">
                              {t("total")}
                            </dt>
                            <dd className="text-lg leading-tight font-semibold tabular-nums">
                              {money(item.price + item.shipping, item.currency)}
                            </dd>
                          </>
                        )}
                      </dl>
                      <p className="text-muted-foreground mt-auto text-sm">
                        {item.affiliate ? t("affiliate") : t("direct")}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <a
                          className={`${actionClass} inline-flex items-center`}
                          href={item.url}
                          target="_blank"
                          rel={
                            item.affiliate
                              ? "sponsored noopener noreferrer"
                              : "noopener noreferrer"
                          }
                        >
                          {t("view")}
                        </a>
                        <BoardButton
                          item={item}
                          input={input}
                          checkedAt={result.checkedAt}
                        />
                        <button
                          type="button"
                          className={actionClass}
                          onClick={(event) => {
                            setSaveOpened(true);
                            setSelection({
                              item,
                              checkedAt: result.checkedAt,
                              searchVehicle: input.vehicle,
                              trigger: event.currentTarget,
                            });
                          }}
                        >
                          {t("save")}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
                {!pending &&
                  (input.page > 0 || (result.hasMore && input.page < 9)) && (
                    <nav aria-label={search("pages")} className="flex gap-3">
                      {input.page > 0 && (
                        <button
                          type="button"
                          className={actionClass}
                          onClick={() =>
                            navigate({ ...input, page: input.page - 1 })
                          }
                        >
                          {t("previous")}
                        </button>
                      )}
                      {result.hasMore && input.page < 9 && (
                        <button
                          type="button"
                          className={actionClass}
                          onClick={() =>
                            navigate({ ...input, page: input.page + 1 })
                          }
                        >
                          {t("next")}
                        </button>
                      )}
                    </nav>
                  )}
              </>
            );
          }}
        </ResilientPartSearch>
      </PartsBoardProvider>
      {saveOpened && (
        <GarageAccountBoundary configured={garageSyncConfigured} allowGuest>
          {selection && (
            <RetailSaveDialog
              key={selection.item.id}
              item={selection.item}
              checkedAt={selection.checkedAt}
              searchVehicle={selection.searchVehicle}
              onClose={() => {
                setSelection(null);
                requestAnimationFrame(() => selection.trigger.focus());
              }}
            />
          )}
        </GarageAccountBoundary>
      )}
    </div>
  );
}
