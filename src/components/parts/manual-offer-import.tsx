"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import {
  parseManualOffer,
  type BoardOffer,
} from "@/features/retail/parts-board";
import {
  ebayOfferIdentity,
  exactOfferResponseSchema,
  retailRequestSchema,
  type RetailRequest,
} from "@/features/retail/retail-contracts";
import { parseClipperFragment } from "@/features/retail/clipper-import";
import {
  actionClass,
  fieldClass,
} from "@/components/community/community-shell";

export function ManualOfferImport({
  add,
}: {
  add: (offer: BoardOffer, input: RetailRequest, at: string) => boolean;
}) {
  const t = useTranslations("MarketplaceTools");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState("EUR");
  const [shipping, setShipping] = useState("");
  const [state, setState] = useState("");
  const [checking, setChecking] = useState(false);
  const [clipped, setClipped] = useState(false);
  const ebay = ebayOfferIdentity(url.trim());

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!new URLSearchParams(location.hash.slice(1)).has("offer")) return;
      const draft = parseClipperFragment(location.hash);
      if (draft) {
        setUrl(draft.url);
        setTitle(draft.title);
        setPrice(draft.price);
        setCurrency(draft.currency || "EUR");
        setShipping(draft.shipping);
        setClipped(true);
      }
      history.replaceState(
        history.state,
        "",
        location.pathname + location.search,
      );
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  function inputFor(offer: BoardOffer, market = ebay?.market ?? "DE") {
    return retailRequestSchema.parse({
      query: (offer.title.trim().length >= 3
        ? offer.title.trim()
        : "part"
      ).slice(0, 100),
      market,
      destination: "DE",
    });
  }

  function saveManual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const offer = parseManualOffer({
      url,
      title,
      price,
      shipping: shipping.trim(),
      currency,
    });
    if (!offer) {
      setState("invalid");
      return;
    }
    setState(
      add(offer, inputFor(offer), new Date().toISOString())
        ? "savedOffer"
        : "saveFailed",
    );
  }

  async function saveEbay() {
    if (!ebay || checking) return;
    setChecking(true);
    setState("");
    try {
      const response = await fetch("/api/retail/exact-offer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: ebay.itemId,
          market: ebay.market,
          destination: "DE",
        }),
        signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) throw new Error();
      const result = exactOfferResponseSchema.parse(await response.json());
      if (result.status === "notFound") {
        setState("noLongerReturned");
        return;
      }
      if (result.item.id !== ebay.itemId) throw new Error();
      setState(
        add(result.item, inputFor(result.item, ebay.market), result.at)
          ? "savedOffer"
          : "saveFailed",
      );
    } catch {
      setState("checkFailed");
    } finally {
      setChecking(false);
    }
  }

  return (
    <section className="border-foreground/15 bg-card space-y-3 rounded-2xl border p-5 sm:p-6">
      <h2 className="text-xl font-semibold">{t("importTitle")}</h2>
      <p className="text-muted-foreground text-sm leading-6">
        {t("importHelp")}
      </p>
      {clipped && (
        <p
          role="status"
          className="border-primary/30 bg-primary/10 text-foreground rounded-xl border p-3 text-sm"
        >
          {t("extensionImported")}
        </p>
      )}
      <form onSubmit={saveManual} className="grid gap-3 sm:grid-cols-2">
        <label className="sm:col-span-2">
          {t("listingUrl")}
          <input
            type="url"
            required
            maxLength={2048}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className={fieldClass}
          />
        </label>
        {ebay && (
          <button
            type="button"
            disabled={checking}
            onClick={() => void saveEbay()}
            className={`${actionClass} sm:col-span-2 sm:justify-self-start`}
          >
            {t(checking ? "checking" : "saveEbay")}
          </button>
        )}
        <label className="sm:col-span-2">
          {t("listingTitle")}
          <input
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={fieldClass}
          />
        </label>
        <label>
          {t("price")}
          <input
            required
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            maxLength={10}
            className={fieldClass}
          />
        </label>
        <label>
          {t("currency")}
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className={fieldClass}
          >
            <option>EUR</option>
            <option>GBP</option>
            <option>USD</option>
          </select>
        </label>
        <label>
          {t("shipping")}
          <input
            inputMode="decimal"
            value={shipping}
            onChange={(e) => setShipping(e.target.value)}
            maxLength={10}
            className={fieldClass}
          />
        </label>
        <button
          type="submit"
          className={`${actionClass} self-end sm:justify-self-start`}
        >
          {t("saveManual")}
        </button>
      </form>
      {state && (
        <p role="status" className="text-sm">
          {t(state)}
        </p>
      )}
    </section>
  );
}
