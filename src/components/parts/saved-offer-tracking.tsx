"use client";

import { useId, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";

import type { BoardEntry } from "@/features/retail/parts-board";
import { exactOfferRequestSchema } from "@/features/retail/retail-contracts";

export function exactSavedOffer(entry: BoardEntry) {
  if (entry.provider === "partner" || entry.provider === "kleinanzeigen")
    return null;
  const parsed = exactOfferRequestSchema.safeParse({
    itemId: entry.providerItemId ?? entry.id,
    market: entry.input.market,
    destination: entry.input.destination,
  });
  return parsed.success ? parsed.data : null;
}

export function SavedOfferTracking({
  entry,
  onTarget,
  onRefresh,
}: {
  entry: BoardEntry;
  onTarget: (target: number | null) => boolean;
  onRefresh: () => Promise<boolean>;
}) {
  const t = useTranslations("MarketplaceTools");
  const locale = useLocale();
  const targetId = useId();
  const [checking, setChecking] = useState(false);
  const [feedback, setFeedback] = useState("");
  const money = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: entry.currency,
  });
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const manual =
    (entry.observation ??
      (["manual", "kleinanzeigen"].includes(entry.provider ?? "")
        ? "manual"
        : "provider")) === "manual";
  const priceDrop = (entry.history.at(-2)?.price ?? entry.price) - entry.price;
  const targetReached =
    entry.target !== null &&
    entry.price <= entry.target &&
    entry.lookup?.status !== "notFound";

  function saveTarget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const raw = new FormData(event.currentTarget).get("target");
    const amount = typeof raw === "string" && raw !== "" ? Number(raw) : null;
    setFeedback(
      amount !== null &&
        (!Number.isFinite(amount) || amount <= 0 || amount > 1e6)
        ? t("invalid")
        : onTarget(amount)
          ? t("targetSaved")
          : t("saveFailed"),
    );
  }

  return (
    <div className="border-foreground/15 space-y-3 border-t pt-3">
      <dl className="space-y-1 text-sm">
        <dt className="text-muted-foreground">
          {t(manual ? "lastRecorded" : "lastChecked")}
        </dt>
        <dd>
          <time dateTime={entry.checkedAt}>
            {date.format(new Date(entry.checkedAt))}
          </time>
        </dd>
        {entry.lookup && (
          <>
            <dt className="text-muted-foreground">{t("availability")}</dt>
            <dd>
              {t(
                entry.lookup.status === "available"
                  ? "foundAtRetailer"
                  : "noLongerReturned",
              )}{" "}
              · {date.format(new Date(entry.lookup.at))}
            </dd>
          </>
        )}
      </dl>
      {targetReached && (
        <p className="text-primary text-sm font-semibold">
          {t("targetReached")}
        </p>
      )}
      {priceDrop > 0 && (
        <p className="text-primary text-sm font-semibold">
          {t("priceDrop", { amount: money.format(priceDrop) })}
        </p>
      )}
      <details className="border-foreground/15 rounded-xl border px-3">
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">
          {t("history")}
        </summary>
        <ol className="max-h-60 space-y-3 overflow-y-auto pb-3 text-xs">
          {entry.history.map((point) => (
            <li key={point.at} className="space-y-1">
              <div className="flex flex-wrap justify-between gap-1">
                <time dateTime={point.at}>
                  {date.format(new Date(point.at))}
                </time>
                <span className="font-medium">{money.format(point.price)}</span>
              </div>
              <span
                className="bg-primary/25 block h-1.5 rounded-full"
                aria-hidden="true"
                style={{
                  width: `${Math.max(3, (point.price / Math.max(1, ...entry.history.map(({ price }) => price))) * 100)}%`,
                }}
              />
            </li>
          ))}
        </ol>
      </details>
      <form className="space-y-2" onSubmit={saveTarget}>
        <label htmlFor={targetId} className="block text-sm">
          {t("target", { currency: entry.currency })}
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id={targetId}
            name="target"
            type="number"
            inputMode="decimal"
            min="0.01"
            max="1000000"
            step="0.01"
            defaultValue={entry.target ?? ""}
            className="border-foreground/20 bg-background min-h-11 min-w-0 flex-1 rounded-xl border px-3 text-sm"
          />
          <button
            type="submit"
            className="border-foreground/20 min-h-11 rounded-xl border px-3 text-sm"
          >
            {t("saveTarget")}
          </button>
        </div>
      </form>
      {exactSavedOffer(entry) && (
        <button
          type="button"
          disabled={checking}
          className="text-primary min-h-11 text-sm font-medium underline underline-offset-4 disabled:opacity-50"
          onClick={async () => {
            setChecking(true);
            setFeedback("");
            try {
              setFeedback(
                (await onRefresh()) ? t("checked") : t("checkFailed"),
              );
            } finally {
              setChecking(false);
            }
          }}
        >
          {t(checking ? "checking" : "checkNow")}
        </button>
      )}
      <p role="status" className="text-muted-foreground text-sm">
        {feedback}
      </p>
    </div>
  );
}
