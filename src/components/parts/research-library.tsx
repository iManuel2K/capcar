"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  actionClass,
  fieldClass,
} from "@/components/community/community-shell";
import {
  GarageAccountBoundary,
  useGarageAccount,
  ACTIVE_GARAGE_USER_KEY,
} from "@/components/account/garage-account-boundary";
import {
  researchRowSchema,
  type ResearchRow,
} from "@/features/retail/clipper-research";
import { createInspirationBuild } from "@/features/builds/from-inspiration";
import { announceBuildChange } from "@/features/builds/build-storage";
import { z } from "zod";
import { PartCatalogLookup } from "./part-catalog-lookup";

type Plan = Extract<ResearchRow, { kind: "inspiration" }>;
function ApplyPlan({ plan, owner }: { plan: Plan; owner: string }) {
  const account = useGarageAccount();
  const [status, setStatus] = useState("");
  const [link, setLink] = useState("");
  function apply() {
    try {
      if (
        account.userId !== owner ||
        localStorage.getItem(ACTIVE_GARAGE_USER_KEY) !== owner
      )
        throw Error("Garage is not synchronized with the intended account.");
      const build = createInspirationBuild(plan.payload, plan.id, localStorage);
      announceBuildChange();
      setLink(
        "/garage/" +
          encodeURIComponent(build.vehicleId) +
          "/builds/" +
          encodeURIComponent(build.id) +
          "/parts",
      );
      setStatus(
        "Build created with unpriced planned parts. Review compatibility and quotes before ordering.",
      );
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Could not create the build.");
    }
  }
  return (
    <div className="space-y-2">
      <button
        type="button"
        className={actionClass}
        onClick={apply}
        disabled={Boolean(link) || account.userId !== owner}
      >
        Confirm &amp; create garage build
      </button>
      {status && (
        <p role="status" className="text-sm">
          {status}
        </p>
      )}
      {link && (
        <Link href={link} className="underline">
          Open Build Planner ↗
        </Link>
      )}
    </div>
  );
}
export function ResearchLibrary({
  owner,
  configured,
  initialItems,
}: {
  owner?: string;
  configured: boolean;
  initialItems: ResearchRow[] | null;
}) {
  const t = useTranslations("MarketplaceTools");
  const [items, setItems] = useState<ResearchRow[] | null>(initialItems);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [tab, setTab] = useState<"wishlist" | "history" | "inspiration">(
    "wishlist",
  );
  const [title, setTitle] = useState("");
  const [confirm, setConfirm] = useState("");
  async function request(action?: unknown) {
    setBusy(true);
    setStatus("");
    try {
      if (action) {
        const response = await fetch("/api/clipper/research", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-capcar-owner": owner || "",
          },
          body: JSON.stringify(action),
          cache: "no-store",
        });
        const body = await response.json();
        if (!response.ok) throw Error(body.error || "Update failed.");
      }
      const response = await fetch("/api/clipper/research", {
        cache: "no-store",
        headers: { "x-capcar-owner": owner || "" },
      });
      const body = await response.json();
      if (!response.ok) throw Error(body.error || "Could not load library.");
      setItems(z.array(researchRowSchema).parse(body.items));
      setStatus(action ? "Updated." : "");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Research unavailable.");
    } finally {
      setBusy(false);
    }
  }
  if (!owner)
    return (
      <section className="bg-card rounded-xl border p-5">
        <h2 className="text-xl font-semibold">{t("researchGuestTitle")}</h2>
        <Link
          className="underline"
          href="/login?next=%2Fmarketplace%3Fview%3Dresearch"
        >
          {t("researchGuestSignIn")}
        </Link>
      </section>
    );
  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-2xl font-semibold">My research library</h2>
        <p className="text-muted-foreground text-sm">
          Synced named wishes, optional search history and inspiration drafts.
          No screenshots or videos are stored here.
        </p>
      </div>
      <PartCatalogLookup owner={owner} />
      <div className="flex flex-wrap items-center gap-2">
        {(["wishlist", "history", "inspiration"] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            className={actionClass}
            aria-pressed={tab === kind}
            onClick={() => setTab(kind)}
          >
            {kind === "wishlist"
              ? "Wishlist"
              : kind === "history"
                ? "Search history"
                : "Build drafts"}
            {items ? " · " + items.filter((i) => i.kind === kind).length : ""}
          </button>
        ))}
        <button
          type="button"
          className={actionClass}
          onClick={() => void request()}
          disabled={busy}
        >
          {items ? "Refresh" : "Load my research"}
        </button>
      </div>
      {tab === "wishlist" && (
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            void request({
              action: "save",
              entries: [
                {
                  id: crypto.randomUUID(),
                  kind: "wishlist",
                  payload: { title: title.trim() },
                },
              ],
            });
            setTitle("");
          }}
        >
          <label className="flex-1">
            <span>Part to research</span>
            <input
              className={fieldClass}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              required
            />
          </label>
          <button
            className={actionClass}
            type="submit"
            disabled={busy || !title.trim()}
          >
            Add to wishlist
          </button>
        </form>
      )}
      {tab === "history" && items && (
        <button
          className={actionClass}
          disabled={busy}
          onClick={() => {
            if (confirm === "history") {
              void request({ action: "clearHistory" });
              setConfirm("");
            } else setConfirm("history");
          }}
        >
          {confirm === "history"
            ? "Confirm clear all account history"
            : "Clear account history"}
        </button>
      )}
      <p role="status" className="text-sm">
        {busy ? "Working…" : status}
      </p>
      {items && !items.some((i) => i.kind === tab) && (
        <p className="text-muted-foreground">
          Nothing saved in this section yet.
        </p>
      )}
      {items
        ?.filter((item) => item.kind === tab)
        .map((item) => (
          <article
            className="border-foreground/15 bg-card space-y-3 rounded-xl border p-4"
            key={item.id}
          >
            {item.kind === "wishlist" ? (
              <>
                <h3 className="font-semibold">{item.payload.title}</h3>
                <Link
                  className="underline"
                  href={
                    "/marketplace?view=offers&q=" +
                    encodeURIComponent(item.payload.title.slice(0, 80))
                  }
                >
                  Compare offers ↗
                </Link>
              </>
            ) : item.kind === "history" ? (
              <>
                <h3 className="font-semibold">{item.payload.action}</h3>
                <p>
                  {item.payload.query ||
                    "Image-search action (no image retained)"}
                </p>
                {item.payload.query && (
                  <Link
                    className="underline"
                    href={
                      "/marketplace?view=offers&q=" +
                      encodeURIComponent(item.payload.query.slice(0, 80))
                    }
                  >
                    Search again ↗
                  </Link>
                )}
              </>
            ) : (
              <>
                <h3 className="text-xl font-semibold">{item.payload.title}</h3>
                <p className="text-muted-foreground text-sm">
                  Planned budget:{" "}
                  {item.payload.budget
                    ? item.payload.budget.toLocaleString() + " €"
                    : "Not set"}{" "}
                  · Costs unknown
                </p>
                {item.payload.parts.map((part, index) => (
                  <div
                    key={index}
                    className="border-foreground/15 space-y-2 border-t pt-3"
                  >
                    <p className="font-medium">{part.title}</p>
                    <p className="text-sm">
                      {part.confidence} category · fitment not verified
                    </p>
                    <p className="text-sm">{part.evidence}</p>
                    {part.partNumber && (
                      <p className="text-sm">
                        Printed candidate: {part.partNumber}
                      </p>
                    )}
                    <ul className="list-disc pl-5 text-sm">
                      {part.checks.map((check, i) => (
                        <li key={i}>{check}</li>
                      ))}
                    </ul>
                    <Link
                      className="text-sm underline"
                      href={
                        "/marketplace?view=offers&q=" +
                        encodeURIComponent(
                          (part.partNumber || part.title).slice(0, 80),
                        )
                      }
                    >
                      Find alternatives ↗
                    </Link>
                  </div>
                ))}
                {confirm === item.id ? (
                  <GarageAccountBoundary configured={configured}>
                    <ApplyPlan plan={item} owner={owner} />
                  </GarageAccountBoundary>
                ) : (
                  <button
                    type="button"
                    className={actionClass}
                    onClick={() => setConfirm(item.id)}
                  >
                    Review before creating build
                  </button>
                )}
              </>
            )}
            <p className="text-muted-foreground text-xs">
              {new Date(item.created_at).toLocaleDateString()}
            </p>
            <button
              type="button"
              className="min-h-11 text-sm underline"
              disabled={busy}
              onClick={() => void request({ action: "remove", id: item.id })}
            >
              Remove research item
            </button>
          </article>
        ))}
    </section>
  );
}
