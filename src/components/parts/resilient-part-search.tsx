"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  retailRequestSchema,
  type RetailRequest,
  type RetailResponse,
} from "@/features/retail/retail-contracts";
import { requestRetail, SearchFailure } from "@/features/retail/search-client";
import { ebaySearchUrl } from "@/features/retail/retail-contracts";

import { FaviconSearch } from "@/components/unlumen-ui/favicon-search";

import { SavedRetailSearches } from "./saved-retail-searches";
import { KleinanzeigenComparisonForm } from "./parts-board";

import styles from "./part-search-theme.module.css";
import marketing from "@/components/marketing/homepage.module.css";

type ResultState = {
  key: string;
  data?: RetailResponse;
  error?: SearchFailure;
};
type Props = {
  appearance?: "light" | "garage";
  initialQuery?: string;
  vehicle?: RetailRequest["vehicle"];
  marketplaceLinks?: boolean;
  collapseFilters?: boolean;
  afterForm?: ReactNode;
  savedSearches?: boolean;
  children?: (
    result: RetailResponse,
    input: RetailRequest,
    navigate: (input: RetailRequest) => void,
    pending: boolean,
  ) => ReactNode;
};
const field =
  "mt-2 min-h-12 w-full rounded-xl border border-[color:var(--parts-border,rgba(184,199,217,0.25))] bg-[var(--parts-field,var(--card))] px-3 text-[color:var(--parts-text,var(--foreground))] outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--parts-focus,var(--primary))]";
const action =
  "min-h-11 rounded-xl border border-[color:var(--parts-border,rgba(184,199,217,0.30))] px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-4 disabled:opacity-50";
function optionalPrice(value: string) {
  if (!value) return undefined;
  const parsed = Number(value);
  return parsed;
}

export function ResilientPartSearch({
  children,
  appearance = "light",
  initialQuery = "",
  vehicle,
  marketplaceLinks = false,
  collapseFilters = false,
  afterForm,
  savedSearches = false,
}: Props) {
  const t = useTranslations("PartsSearch");
  const retail = useTranslations("Retail");
  const search = useTranslations("GlobalSearch");
  const errors = useTranslations("Hardening.Search");
  const locale = useLocale();
  const timeoutMessage = t("timeout");
  const connectionMessage = t("connection");
  const regions = new Intl.DisplayNames([locale], { type: "region" });
  const money = (value: number, currency: string) =>
    new Intl.NumberFormat(locale, { style: "currency", currency }).format(
      value,
    );
  const id = useId();
  const [input, setInput] = useState<RetailRequest>({
    query: initialQuery.trim().slice(0, 80),
    market: "DE",
    destination: "DE",
    condition: "all",
    sort: "bestMatch",
    page: 0,
    vehicle,
  });
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<ResultState>({ key: "" });
  const [inFlight, setInFlight] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [composing, setComposing] = useState(false);
  const active = useRef<AbortController | null>(null);
  const cache = useRef(new Map<string, { at: number; data: RetailResponse }>());
  const parsed = retailRequestSchema.safeParse(input);
  const valid = parsed.success;
  const priceRangeInvalid =
    input.minPrice !== undefined &&
    input.maxPrice !== undefined &&
    input.minPrice > input.maxPrice;
  const filtersActive =
    input.condition !== "all" ||
    input.sort !== "bestMatch" ||
    input.minPrice !== undefined ||
    input.maxPrice !== undefined;
  const requestKey = JSON.stringify({ ...input, query: input.query.trim() });
  const loadKey = `${requestKey}:${attempt}`;
  const current = state.key === requestKey ? state : undefined;
  const loading = inFlight === loadKey;
  const pending =
    valid && !composing && !current?.data && (!current || loading);
  const refreshing = valid && !composing && Boolean(current?.data) && loading;
  const kleinanzeigen = new URL(
    "https://www.kleinanzeigen.de/s-suchanfrage.html",
  );
  kleinanzeigen.searchParams.set("keywords", input.query.trim());

  function change(next: RetailRequest) {
    if (JSON.stringify({ ...next, query: next.query.trim() }) !== requestKey)
      active.current?.abort();
    setSubmitted(false);
    setInput(next);
  }
  useEffect(() => {
    if (!valid || composing) return;
    const controller = new AbortController();
    active.current = controller;
    let disposed = false;
    let timedOut = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const debounce = setTimeout(async () => {
      setInFlight(loadKey);
      const cached = cache.current.get(requestKey);
      if (cached && Date.now() - cached.at < 30_000) {
        setState({ key: requestKey, data: cached.data });
        setInFlight((currentKey) => (currentKey === loadKey ? "" : currentKey));
        return;
      }
      timeout = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 25_000);
      try {
        const data = await requestRetail(
          JSON.parse(requestKey) as RetailRequest,
          controller.signal,
          (partial) => {
            if (!controller.signal.aborted)
              setState({ key: requestKey, data: partial });
          },
        );
        if (controller.signal.aborted) return;
        if (data.freshness !== "stale") {
          if (cache.current.size >= 10) cache.current.clear();
          cache.current.set(requestKey, { at: Date.now(), data });
        }
        setState({ key: requestKey, data });
      } catch (error) {
        if (disposed || (controller.signal.aborted && !timedOut)) return;
        const failure = timedOut
          ? new SearchFailure(timeoutMessage, true, "timeout")
          : error instanceof SearchFailure
            ? error
            : new SearchFailure(connectionMessage);
        setState((previous) => ({
          key: requestKey,
          data: previous.key === requestKey ? previous.data : undefined,
          error: failure,
        }));
      } finally {
        clearTimeout(timeout);
        if (!disposed)
          setInFlight((currentKey) =>
            currentKey === loadKey ? "" : currentKey,
          );
      }
    }, 500);
    return () => {
      disposed = true;
      clearTimeout(debounce);
      clearTimeout(timeout);
      controller.abort();
    };
  }, [
    attempt,
    requestKey,
    loadKey,
    valid,
    composing,
    timeoutMessage,
    connectionMessage,
  ]);

  function retry() {
    cache.current.delete(requestKey);
    setState((previous) =>
      previous.key === requestKey
        ? { ...previous, error: undefined }
        : previous,
    );
    const nextAttempt = attempt + 1;
    setInFlight(`${requestKey}:${nextAttempt}`);
    setAttempt(nextAttempt);
  }
  const filterClass = "grid gap-4 sm:grid-cols-2";
  const FilterSection = collapseFilters ? "details" : "div";
  const submitButton = (
    <button
      className={`${appearance === "light" ? marketing.primary : action} sm:col-span-2`}
      disabled={
        pending ||
        refreshing ||
        composing ||
        (!current?.data && current?.error?.retryable === false)
      }
    >
      {pending || refreshing ? t("searching") : t("search")}
    </button>
  );
  return (
    <div
      className={`space-y-5 text-[color:var(--parts-text,var(--foreground))] ${appearance === "garage" ? styles.garage : ""}`}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted(true);
          if (
            valid &&
            !pending &&
            !refreshing &&
            !composing &&
            current?.error?.retryable !== false
          )
            retry();
        }}
        className={`grid rounded-2xl border border-[color:var(--parts-border,rgba(184,199,217,0.20))] bg-[var(--parts-surface,rgba(255,255,255,0.25))] sm:grid-cols-2 ${collapseFilters ? "gap-3 p-3 sm:gap-4 sm:p-5" : "gap-4 p-5"}`}
      >
        <div className="sm:col-span-2">
          <label htmlFor={id}>{t("query")}</label>
          <FaviconSearch
            clearLabel={search("clear")}
            id={id}
            type="search"
            name="query"
            value={input.query}
            maxLength={100}
            aria-describedby={`${id}-hint`}
            aria-invalid={submitted && input.query.trim().length < 3}
            onCompositionStart={() => {
              active.current?.abort();
              setComposing(true);
            }}
            onCompositionEnd={() => setComposing(false)}
            onChange={(query) => change({ ...input, query, page: 0 })}
            className="mt-2"
            inputClassName={`${field} mt-0! pr-12! pl-11!`}
          />
        </div>
        <p id={`${id}-hint`} className="text-sm sm:col-span-2">
          {submitted && !valid ? t("invalidQuery") : t("queryHint")}
        </p>
        {collapseFilters && submitButton}
        <FilterSection
          className={collapseFilters ? "sm:col-span-2" : "contents"}
        >
          {collapseFilters && (
            <summary className="min-h-11 cursor-pointer rounded-xl px-3 py-3 text-sm font-medium">
              {t("moreFilters")}
            </summary>
          )}
          <div className={collapseFilters ? filterClass : "contents"}>
            <label>
              {t("market")}
              <select
                value={input.market}
                onChange={(event) =>
                  change({
                    ...input,
                    market: event.target.value as RetailRequest["market"],
                    page: 0,
                  })
                }
                className={field}
              >
                {["DE", "GB", "FR", "IT", "ES", "US"].map((code) => (
                  <option key={code} value={code}>
                    {regions.of(code) ?? code}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("destination")}
              <select
                value={input.destination}
                onChange={(event) =>
                  change({
                    ...input,
                    destination: event.target
                      .value as RetailRequest["destination"],
                    page: 0,
                  })
                }
                className={field}
              >
                {["DE", "AT", "FR", "IT", "ES", "NL", "BE", "GB", "US"].map(
                  (code) => (
                    <option key={code} value={code}>
                      {regions.of(code) ?? code}
                    </option>
                  ),
                )}
              </select>
            </label>
            <fieldset className="grid gap-4 border-t border-[color:var(--parts-border,rgba(184,199,217,0.15))] pt-4 sm:col-span-2 sm:grid-cols-2 lg:grid-cols-4">
              <legend className="px-1 text-sm font-medium tracking-[0.08em] uppercase">
                {t("refine")}
              </legend>
              <label>
                {t("condition")}
                <select
                  value={input.condition}
                  onChange={(event) =>
                    change({
                      ...input,
                      condition: event.target
                        .value as RetailRequest["condition"],
                      page: 0,
                    })
                  }
                  className={field}
                >
                  <option value="all">{t("anyCondition")}</option>
                  <option value="new">{t("new")}</option>
                  <option value="used">{t("used")}</option>
                  <option value="parts">{t("forParts")}</option>
                </select>
              </label>
              <label>
                {t("order")}
                <select
                  value={input.sort}
                  onChange={(event) =>
                    change({
                      ...input,
                      sort: event.target.value as RetailRequest["sort"],
                      page: 0,
                    })
                  }
                  className={field}
                >
                  <option value="bestMatch">{t("bestMatch")}</option>
                  <option value="priceAsc">{t("lowestPrice")}</option>
                  <option value="priceDesc">{t("highestPrice")}</option>
                  <option value="newest">{t("newest")}</option>
                </select>
              </label>
              <label>
                {t("minimum")}
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="1000000"
                  step="0.01"
                  value={input.minPrice ?? ""}
                  aria-invalid={priceRangeInvalid}
                  aria-describedby={
                    priceRangeInvalid ? `${id}-price-error` : undefined
                  }
                  onChange={(event) =>
                    change({
                      ...input,
                      minPrice: optionalPrice(event.target.value),
                      page: 0,
                    })
                  }
                  className={field}
                  placeholder={t("noMinimum")}
                />
              </label>
              <label>
                {t("maximum")}
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="1000000"
                  step="0.01"
                  value={input.maxPrice ?? ""}
                  aria-invalid={priceRangeInvalid}
                  aria-describedby={
                    priceRangeInvalid ? `${id}-price-error` : undefined
                  }
                  onChange={(event) =>
                    change({
                      ...input,
                      maxPrice: optionalPrice(event.target.value),
                      page: 0,
                    })
                  }
                  className={field}
                  placeholder={t("noMaximum")}
                />
              </label>
              {priceRangeInvalid && (
                <p
                  role="alert"
                  id={`${id}-price-error`}
                  className="text-sm text-[color:var(--parts-error,var(--destructive))] sm:col-span-2 lg:col-span-3"
                >
                  {t("invalidRange")}
                </p>
              )}
              {filtersActive && (
                <button
                  type="button"
                  className={`${action} justify-self-start`}
                  onClick={() =>
                    change({
                      ...input,
                      condition: "all",
                      sort: "bestMatch",
                      minPrice: undefined,
                      maxPrice: undefined,
                      page: 0,
                    })
                  }
                >
                  {t("clear")}
                </button>
              )}
            </fieldset>
          </div>
        </FilterSection>
        {!collapseFilters && submitButton}
      </form>
      {afterForm}
      {savedSearches && (
        <SavedRetailSearches
          input={parsed.success ? parsed.data : undefined}
          open={change}
        />
      )}
      {marketplaceLinks && valid && (
        <div className="flex flex-wrap gap-3">
          <a
            href={ebaySearchUrl(input)}
            target="_blank"
            rel="noopener noreferrer"
            className={`${action} inline-flex items-center`}
          >
            {t("continueEbay")}
          </a>
          {input.market === "DE" && (
            <a
              href={kleinanzeigen.href}
              target="_blank"
              rel="noopener noreferrer"
              className={`${action} inline-flex items-center`}
            >
              {retail("searchKleinanzeigen")}
            </a>
          )}
        </div>
      )}
      {marketplaceLinks && valid && input.market === "DE" && (
        <KleinanzeigenComparisonForm input={input} />
      )}
      <p role="status" aria-live="polite" className="text-sm">
        {pending || refreshing
          ? t("searchStatus")
          : current?.data
            ? t("found", { count: current.data.items.length })
            : ""}
      </p>
      {pending && (
        <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2">
          {[0, 1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-40 rounded-2xl bg-[var(--parts-loading,rgba(184,199,217,0.1))] motion-safe:animate-pulse"
            />
          ))}
        </div>
      )}
      {current?.error && (
        <div
          role="alert"
          className="rounded-2xl border border-[color:var(--parts-error,rgba(184,199,217,0.3))] bg-[var(--parts-surface,rgba(255,255,255,0.35))] p-5"
        >
          <p>{errors(current.error.code)}</p>
          {current.error.retryable && (
            <div className="mt-3 flex flex-wrap gap-3">
              <button type="button" onClick={retry} className={action}>
                {t("retry")}
              </button>
              {!marketplaceLinks && (
                <a
                  href={ebaySearchUrl(input)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${action} inline-flex items-center`}
                >
                  {t("continueEbay")}
                </a>
              )}
            </div>
          )}
        </div>
      )}
      {current?.data && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${current.data.freshness === "stale" ? "border-[color:var(--parts-border,rgba(146,64,14,0.25))] bg-[var(--parts-stale,rgba(254,243,199,0.35))]" : "border-[color:var(--parts-border,rgba(184,199,217,0.15))] bg-[var(--parts-surface,rgba(255,255,255,0.20))]"}`}
        >
          <p className="text-sm">
            {refreshing
              ? t("refreshing")
              : current.data.freshness === "stale"
                ? t("staleOffers", {
                    time: new Date(current.data.checkedAt).toLocaleString(
                      locale,
                    ),
                  })
                : t("checkedAt", {
                    time: new Date(current.data.checkedAt).toLocaleString(
                      locale,
                    ),
                  })}
          </p>
          <button
            type="button"
            onClick={retry}
            disabled={loading}
            className={action}
          >
            {refreshing ? t("refreshing") : t("refresh")}
          </button>
        </div>
      )}
      {current?.data?.providers && (
        <ul
          aria-label={t("providerStatus")}
          className="flex flex-wrap gap-2 text-xs"
        >
          {current.data.providers.map((provider) => (
            <li
              key={provider.id}
              className={`rounded-full border px-3 py-1.5 ${
                provider.status === "available"
                  ? "border-[color:var(--parts-border,rgba(6,78,59,0.25))] bg-[var(--parts-available,rgba(209,250,229,0.45))]"
                  : "border-[color:var(--parts-border,rgba(120,53,15,0.25))] bg-[var(--parts-unavailable,rgba(254,243,199,0.45))]"
              }`}
            >
              {provider.label} ·{" "}
              {provider.status === "available"
                ? t("providerAvailable")
                : t("providerUnavailable")}
              {provider.code && ` · ${errors(provider.code)}`}
            </li>
          ))}
        </ul>
      )}
      {current?.data &&
        (children ? (
          children(current.data, input, setInput, refreshing)
        ) : (
          <>
            <p className="text-sm leading-6">{errors("warning")}</p>
            <p className="text-sm leading-6">{errors("original")}</p>
            {!current.data.items.length && (
              <p className="rounded-2xl border border-dashed border-[color:var(--parts-border,rgba(184,199,217,0.30))] p-6">
                {t("empty")}
              </p>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              {current.data.items.map((item) => (
                <article
                  key={item.id}
                  className="rounded-2xl border border-[color:var(--parts-border,rgba(184,199,217,0.20))] bg-[var(--parts-surface,rgba(255,255,255,0.30))] p-5"
                >
                  <h2 className="text-xl font-medium break-words">
                    {item.title}
                  </h2>
                  <p className="mt-3">
                    {money(item.price, item.currency)} · {t("shipping")}{" "}
                    {item.shipping === null
                      ? t("notConfirmed")
                      : money(item.shipping, item.currency)}
                  </p>
                  <p className="mt-2 text-sm">
                    {item.affiliate ? t("affiliate") : t("direct")}
                  </p>
                  <a
                    href={item.url}
                    target="_blank"
                    rel={
                      item.affiliate
                        ? "sponsored noopener noreferrer"
                        : "noopener noreferrer"
                    }
                    className={`${action} mt-4 inline-flex items-center`}
                  >
                    {t("view")}
                  </a>
                </article>
              ))}
            </div>
            <nav aria-label={t("pages")} className="flex gap-3">
              {input.page > 0 && (
                <button
                  className={action}
                  onClick={() => change({ ...input, page: input.page - 1 })}
                >
                  {t("previous")}
                </button>
              )}
              {!refreshing && current.data.hasMore && input.page < 9 && (
                <button
                  className={action}
                  onClick={() => change({ ...input, page: input.page + 1 })}
                >
                  {t("next")}
                </button>
              )}
            </nav>
          </>
        ))}
    </div>
  );
}
