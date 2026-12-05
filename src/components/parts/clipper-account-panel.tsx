"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Link2, RefreshCw, Copy, ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  cloudClipsSchema,
  type CloudClip,
} from "@/features/retail/clipper-account-contract";
import type { BoardOffer } from "@/features/retail/parts-board";
import type { RetailRequest } from "@/features/retail/retail-contracts";
import { actionClass } from "@/components/community/community-shell";
import { ClipperBuildApply } from "./clipper-build-apply";

type State = {
  connected: boolean;
  expiresAt: string | null;
  offers: CloudClip[];
};
export function ClipperAccountPanel({
  signedIn,
  add,
  configured = false,
}: {
  signedIn: boolean;
  configured?: boolean;
  add: (offer: BoardOffer, input: RetailRequest, at: string) => boolean;
}) {
  const t = useTranslations("MarketplaceTools");
  const [state, setState] = useState<State>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [token, setToken] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [garageAccess, setGarageAccess] = useState(false);
  const [aiAccess, setAiAccess] = useState(false);
  const [researchAccess, setResearchAccess] = useState(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/clipper/account", {
        cache: "no-store",
        signal,
      });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (signal?.aborted) return;
      setState({
        connected: data.connected === true,
        expiresAt: typeof data.expiresAt === "string" ? data.expiresAt : null,
        offers: cloudClipsSchema.parse(data.offers),
      });
      setStatus((prev) => (prev === "clipperUnavailable" ? "" : prev));
    } catch {
      if (!signal?.aborted) setStatus("clipperUnavailable");
    }
  }, []);
  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => void load(controller.signal), 0);
    const refresh = () => {
      if (document.visibilityState === "visible") void load(controller.signal);
    };
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [signedIn, load]);
  async function act(
    action: "issue" | "revoke" | "remove" | "clearBuild" | "stopWatch",
    key?: string,
  ) {
    setBusy(true);
    setStatus("");
    if (action === "issue" || action === "revoke") setToken("");
    try {
      const response = await fetch("/api/clipper/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          action === "issue"
            ? {
                action,
                garageAccess,
                aiAccess: garageAccess && aiAccess,
                researchAccess,
              }
            : action === "revoke"
              ? { action }
              : { action, key },
        ),
        cache: "no-store",
      });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (action === "issue" && typeof data.token === "string") {
        setToken(data.token);
        setStatus("clipperCodeReady");
      } else
        setStatus(
          action === "revoke"
            ? "clipperRevoked"
            : action === "stopWatch"
              ? "clipperWatchStopped"
              : action === "clearBuild"
                ? "clipperBuildCleared"
                : "clipperRemoved",
        );
      await load();
    } catch {
      setStatus("clipperUnavailable");
    } finally {
      setBusy(false);
    }
  }
  async function copyToken() {
    try {
      await navigator.clipboard.writeText(token);
      setStatus("clipperCopied");
    } catch {
      setStatus("clipperCopyFailed");
    }
  }
  return (
    <section
      id="clipper-account"
      className="border-foreground/15 bg-card space-y-4 rounded-2xl border p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <Link2 size={20} aria-hidden="true" />
            {t("clipperAccount")}
          </h2>
          <p className="text-muted-foreground mt-1 text-sm leading-6">
            {t("clipperAccountHelp")}
          </p>
        </div>
        {signedIn && (
          <span className="border-foreground/20 rounded-full border px-3 py-1 text-xs font-medium">
            {state?.connected
              ? t("clipperCodeActive")
              : t("clipperNotConnected")}
          </span>
        )}
      </div>
      {!signedIn ? (
        <Link
          href="/login?next=%2Fmarketplace%3Fview%3Dsaved"
          className={actionClass + " inline-flex items-center"}
        >
          {t("clipperSignIn")}
        </Link>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">
            {t("clipperCodeHelp")}
          </p>
          <fieldset className="border-foreground/15 space-y-2 rounded-xl border p-3">
            <legend className="px-1 text-sm font-semibold">
              {t("clipperOptionalAccess")}
            </legend>
            <label className="flex min-h-11 items-start gap-3 text-sm">
              <input
                type="checkbox"
                checked={garageAccess}
                onChange={(e) => {
                  setGarageAccess(e.target.checked);
                  if (!e.target.checked) setAiAccess(false);
                }}
                className="mt-1 size-4"
              />
              {t("clipperGarageAccess")}
            </label>
            <label className="flex min-h-11 items-start gap-3 text-sm">
              <input
                type="checkbox"
                disabled={!garageAccess}
                checked={aiAccess}
                onChange={(e) => setAiAccess(e.target.checked)}
                className="mt-1 size-4"
              />
              {t("clipperAiAccess")}
            </label>
            <label className="flex min-h-11 items-start gap-3 text-sm">
              <input
                type="checkbox"
                checked={researchAccess}
                onChange={(e) => setResearchAccess(e.target.checked)}
              />{" "}
              Allow private wishlist, optional search history and build draft
              sync
            </label>
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void act("issue")}
              className="bg-primary text-primary-foreground min-h-11 rounded-xl px-4 font-semibold disabled:opacity-50"
            >
              {t("clipperCreateCode")}
            </button>
            {state?.connected && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void act("revoke")}
                className={actionClass}
              >
                {t("clipperRevoke")}
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => void load()}
              className={actionClass + " inline-flex items-center gap-2"}
            >
              <RefreshCw size={16} aria-hidden="true" />
              {t("clipperRefresh")}
            </button>
          </div>
          {token && (
            <div
              className="border-primary/30 bg-primary/5 ph-no-capture space-y-2 rounded-xl border p-3"
              data-ph-no-capture
            >
              <label htmlFor="clipper-code" className="text-sm font-semibold">
                {t("clipperCode")}
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  id="clipper-code"
                  type="password"
                  readOnly
                  value={token}
                  autoComplete="off"
                  onFocus={(e) => e.currentTarget.select()}
                  className="border-foreground/20 bg-background min-h-11 min-w-0 flex-1 rounded-lg border px-3"
                />
                <button
                  type="button"
                  onClick={() => void copyToken()}
                  className={actionClass + " inline-flex items-center gap-2"}
                >
                  <Copy size={16} aria-hidden="true" />
                  {t("clipperCopy")}
                </button>
              </div>
            </div>
          )}
          {status && (
            <p role="status" className="text-sm">
              {t(status)}
            </p>
          )}
          <div className="border-foreground/15 border-t pt-4">
            <h3 className="font-semibold">
              {t("clipperCloudOffers")}{" "}
              {state ? "(" + state.offers.length + ")" : ""}
            </h3>
            <p className="text-muted-foreground mt-1 text-sm">
              {t("clipperCloudHelp")}
            </p>
            {state ? (
              state.offers.length === 0 ? (
                <p className="text-muted-foreground mt-3 text-sm">
                  {t("clipperEmpty")}
                </p>
              ) : (
                <div className="mt-3 grid gap-2 md:grid-cols-2">
                  {(showAll ? state.offers : state.offers.slice(0, 6)).map(
                    (clip) => {
                      const { offer_key, entry, saved_at } = clip;
                      return (
                        <article
                          key={offer_key}
                          className="border-foreground/15 bg-background min-w-0 space-y-2 rounded-xl border p-3"
                        >
                          <p className="text-muted-foreground text-xs break-words">
                            {entry.retailer ?? new URL(entry.url).hostname} ·{" "}
                            {new Date(saved_at).toLocaleDateString()}
                          </p>
                          <p className="font-semibold break-words">
                            {entry.title}
                          </p>
                          <p className="text-lg font-semibold">
                            {new Intl.NumberFormat(undefined, {
                              style: "currency",
                              currency: entry.currency,
                            }).format(
                              entry.price +
                                (entry.shipping ?? 0) +
                                (clip.extra_costs ?? 0),
                            )}
                          </p>
                          <p className="text-muted-foreground text-xs">
                            {entry.shipping === null
                              ? t("clipperShippingUnknown")
                              : t("clipperShippingIncluded")}
                          </p>
                          <p className="text-muted-foreground text-xs">
                            {clip.extra_costs == null
                              ? t("clipperExtraUnknown")
                              : t("clipperExtraIncluded")}
                          </p>
                          {!!clip.alert_at && (
                            <p className="text-sm font-semibold">
                              {t(
                                clip.alert_kind === "target"
                                  ? "clipperAlertTarget"
                                  : "clipperAlertDrop",
                              )}{" "}
                              · {new Date(clip.alert_at).toLocaleDateString()}
                            </p>
                          )}
                          {clip.watch_enabled && (
                            <button
                              type="button"
                              className={actionClass}
                              disabled={busy}
                              onClick={() => void act("stopWatch", offer_key)}
                            >
                              {t("clipperStopWatch")}
                            </button>
                          )}
                          {clip.build_target && (
                            <ClipperBuildApply
                              clip={clip}
                              configured={configured}
                              onDone={() => void act("clearBuild", offer_key)}
                            />
                          )}
                          <div className="flex flex-wrap gap-2">
                            <a
                              href={entry.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={
                                actionClass + " inline-flex items-center gap-1"
                              }
                            >
                              {t("clipperOpen")}{" "}
                              <ExternalLink size={14} aria-hidden="true" />
                            </a>
                            <button
                              type="button"
                              onClick={() =>
                                setStatus(
                                  add(entry, entry.input, entry.checkedAt)
                                    ? "clipperTracked"
                                    : "clipperTrackFailed",
                                )
                              }
                              className={actionClass}
                            >
                              {t("clipperTrack")}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void act("remove", offer_key)}
                              className="min-h-11 px-2 text-sm underline"
                            >
                              {t("clipperRemove")}
                            </button>
                          </div>
                        </article>
                      );
                    },
                  )}
                </div>
              )
            ) : (
              <p className="text-muted-foreground mt-3 text-sm">
                {t("clipperLoading")}
              </p>
            )}
            {state && state.offers.length > 6 && (
              <button
                type="button"
                aria-expanded={showAll}
                onClick={() => setShowAll((v) => !v)}
                className={actionClass + " mt-3"}
              >
                {t(showAll ? "clipperShowLess" : "clipperShowAll")}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
