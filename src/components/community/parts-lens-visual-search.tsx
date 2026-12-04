"use client";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { Search } from "lucide-react";
import type { LensFrame } from "@/features/parts-lens/contracts";
import {
  visualSearchResponseSchema,
  type VisualSearchResponse,
} from "@/features/parts-lens/visual-search-contracts";
import { visualSearchCopy } from "@/features/parts-lens/visual-search-copy";
import { actionClass, fieldClass } from "./community-shell";

export function PartsLensVisualSearch({
  owner,
  frames,
}: {
  owner: string;
  frames: LensFrame[];
}) {
  const locale = useLocale(),
    t = visualSearchCopy(locale);
  const [index, setIndex] = useState(0);
  const [consented, setConsented] = useState("");
  const [state, setState] = useState<{
    image: string;
    pending?: boolean;
    error?: string;
    result?: VisualSearchResponse;
  }>();
  const abort = useRef<AbortController | null>(null);
  const selected = Math.min(index, frames.length - 1);
  const image = frames[selected]?.image ?? "";
  const current = state?.image === image ? state : undefined;
  useEffect(() => () => abort.current?.abort(), [image]);
  async function search() {
    if (!image || consented !== image || current?.pending) return;
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setState({ image, pending: true });
    setConsented("");
    try {
      const response = await fetch("/api/retail/visual-search", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-capcar-owner": owner,
        },
        cache: "no-store",
        body: JSON.stringify({ image, consent: true }),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (!response.ok) {
        setState({
          image,
          error: response.status === 429 ? t.quota : t.unavailable,
        });
        return;
      }
      const result = visualSearchResponseSchema.parse(await response.json());
      if (!controller.signal.aborted) setState({ image, result });
    } catch {
      if (!controller.signal.aborted) setState({ image, error: t.unavailable });
    }
  }
  if (!image) return null;
  return (
    <details className="border-foreground/15 mt-4 rounded-xl border p-3">
      <summary className="cursor-pointer py-2 font-semibold">
        <Search size={17} className="mr-2 inline" />
        {t.title}
      </summary>
      <div className="mt-2 space-y-3">
        <p className="text-muted-foreground text-sm">{t.intro}</p>
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- bounded local preview */}
          <img
            src={image}
            alt={`${t.image} ${selected + 1}`}
            className="size-16 rounded-lg bg-black object-contain"
          />
          <label className="min-w-0 flex-1 text-sm">
            {t.image}
            <select
              className={fieldClass}
              value={selected}
              onChange={(e) => {
                setIndex(Number(e.target.value));
                setConsented("");
              }}
            >
              {frames.map((_, i) => (
                <option value={i} key={i}>
                  {t.image} {i + 1}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="flex gap-2 text-sm leading-relaxed">
          <input
            type="checkbox"
            className="accent-primary mt-1 size-5 shrink-0"
            checked={consented === image}
            disabled={current?.pending}
            onChange={(e) => setConsented(e.target.checked ? image : "")}
          />
          {t.consent}
        </label>
        <button
          type="button"
          className={`${actionClass} w-full`}
          disabled={consented !== image || current?.pending}
          onClick={() => void search()}
        >
          {current?.pending ? t.pending : t.search}
        </button>
        <p
          className="text-muted-foreground text-sm"
          role="status"
          aria-live="polite"
        >
          {current?.error ||
            (current?.pending
              ? t.pending
              : current?.result?.items.length === 0
                ? t.empty
                : "")}
        </p>
        {current?.result && current.result.items.length > 0 && (
          <div className="space-y-3">
            <h4 className="font-semibold">{t.matches}</h4>
            <time
              className="text-muted-foreground text-xs"
              dateTime={current.result.checkedAt}
            >
              {new Date(current.result.checkedAt).toLocaleString(locale)}
            </time>
            <p className="text-muted-foreground text-xs">{t.warning}</p>
            {current.result.items.map((item) => (
              <article
                key={item.id}
                className="border-foreground/15 flex gap-3 border-t pt-3"
              >
                {item.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element -- validated eBay CDN URL
                  <img
                    src={item.imageUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    className="size-16 shrink-0 rounded-lg object-contain"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm font-medium break-words">
                    {item.title}
                  </p>
                  <p className="text-sm">
                    {new Intl.NumberFormat(locale, {
                      style: "currency",
                      currency: item.currency,
                    }).format(item.price)}{" "}
                    {item.shipping === null ? (
                      <span className="text-muted-foreground text-xs">
                        · {t.shipping}
                      </span>
                    ) : (
                      <span className="text-xs">
                        +{" "}
                        {new Intl.NumberFormat(locale, {
                          style: "currency",
                          currency: item.currency,
                        }).format(item.shipping)}
                      </span>
                    )}
                  </p>
                  <a
                    className="text-primary inline-flex min-h-11 items-center text-sm underline"
                    href={item.url}
                    target="_blank"
                    rel={
                      item.affiliate
                        ? "sponsored noopener noreferrer"
                        : "noopener noreferrer"
                    }
                  >
                    {t.link} ↗
                  </a>
                </div>
              </article>
            ))}
          </div>
        )}
        <div className="border-foreground/15 space-y-2 border-t pt-3">
          <p className="text-muted-foreground text-xs">{t.handoff}</p>
          <div className="flex flex-wrap gap-2">
            <a
              className={`${actionClass} inline-flex items-center`}
              download="capcar-part.jpg"
              href={image}
            >
              {t.download}
            </a>
            <a
              className={`${actionClass} inline-flex items-center`}
              href="https://images.google.com/"
              target="_blank"
              rel="noopener noreferrer"
            >
              {t.google} ↗
            </a>
          </div>
        </div>
      </div>
    </details>
  );
}
