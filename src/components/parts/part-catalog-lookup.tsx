"use client";
import { useState } from "react";
import Link from "next/link";
import type { CatalogRecord } from "@/features/fitment/part-catalog";
import { printedPartNumberSchema } from "@/features/parts-lens/contracts";
import { safeRetailUrl } from "@/features/retail/retail-contracts";
import {
  actionClass,
  fieldClass,
} from "@/components/community/community-shell";
export function PartCatalogLookup({
  owner,
  initialNumber = "",
}: {
  owner: string;
  initialNumber?: string;
}) {
  const [number, setNumber] = useState(initialNumber);
  const [manufacturer, setManufacturer] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [records, setRecords] = useState<CatalogRecord[]>([]);
  async function lookup() {
    setRecords([]);
    setStatus("");
    setBusy(true);
    try {
      const partNumber = printedPartNumberSchema.parse(number);
      const response = await fetch("/api/clipper/catalog", {
        method: "POST",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          "x-capcar-owner": owner,
        },
        body: JSON.stringify({ partNumber, manufacturer }),
      });
      const body = await response.json();
      if (!response.ok) throw Error(body.error || "Lookup failed.");
      setRecords(body.records || []);
      setStatus(
        body.status === "unconfigured"
          ? "No authorized catalog configured. Search directly with the confirmed number."
          : body.status === "unavailable"
            ? "Catalog temporarily unavailable."
            : body.records.length
              ? "Catalog references from " +
                body.provider +
                ". Verify vehicle compatibility separately."
              : "No exact reference returned; compatibility remains unknown.",
      );
    } catch {
      setStatus(
        "Enter a valid printed part number (not a VIN), or try again later.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="border-foreground/15 space-y-2 rounded-xl border p-3">
      <summary className="cursor-pointer py-2 font-semibold">
        Part number &amp; OEM research
      </summary>
      <label className="block">
        Printed number (verify the marking)
        <input
          className={fieldClass}
          value={number}
          disabled={busy}
          onChange={(e) => {
            setNumber(e.target.value);
            setRecords([]);
            setStatus("");
          }}
          maxLength={32}
        />
      </label>
      <label className="block">
        Manufacturer (optional)
        <input
          className={fieldClass}
          value={manufacturer}
          disabled={busy}
          onChange={(e) => {
            setManufacturer(e.target.value);
            setRecords([]);
            setStatus("");
          }}
          maxLength={60}
        />
      </label>
      <button
        type="button"
        className={actionClass}
        disabled={busy || !printedPartNumberSchema.safeParse(number).success}
        onClick={() => void lookup()}
      >
        {busy ? "Checking…" : "Find catalog references"}
      </button>
      {printedPartNumberSchema.safeParse(number).success && (
        <div className="flex flex-wrap gap-3 text-sm">
          <Link
            className="underline"
            href={"/marketplace?view=offers&q=" + encodeURIComponent(number)}
          >
            Compare offers ↗
          </Link>
          <a
            className="underline"
            href={
              "https://www.google.com/search?q=" +
              encodeURIComponent("site:daparto.de " + number)
            }
            target="_blank"
            rel="noreferrer"
          >
            DAPARTO results ↗
          </a>
          <a
            className="underline"
            href={
              "https://www.google.com/search?q=" +
              encodeURIComponent("site:autodoc.de " + number)
            }
            target="_blank"
            rel="noreferrer"
          >
            AUTODOC results ↗
          </a>
        </div>
      )}
      <p role="status" className="text-sm">
        {status}
      </p>
      {records.map((r, i) => (
        <article
          key={i}
          className="border-foreground/15 space-y-1 rounded-lg border p-3 text-sm"
        >
          <h4 className="font-semibold">
            {r.manufacturer} · {r.number}
          </h4>
          <p>
            {r.title} · {r.relation.replaceAll("-", " ")}
          </p>
          <p>
            Matched {r.matchedManufacturer} {r.matchedNumber}
          </p>
          {r.note && <p>{r.note}</p>}
          {safeRetailUrl(r.sourceUrl) && (
            <a
              className="underline"
              href={r.sourceUrl}
              target="_blank"
              rel="noreferrer"
            >
              Open source evidence ↗
            </a>
          )}
          <Link
            className="block underline"
            href={
              "/marketplace?view=offers&q=" +
              encodeURIComponent((r.manufacturer + " " + r.number).slice(0, 80))
            }
          >
            Find this reference ↗
          </Link>
        </article>
      ))}
      <p className="text-muted-foreground text-sm">
        A cross-reference does not prove fitment; check vehicle and exact
        manufacturer application.
      </p>
    </details>
  );
}
