"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import {
  useBrowserValue,
  writeBrowserValue,
} from "@/features/storage/browser-value";
import {
  retailRequestSchema,
  type RetailRequest,
} from "@/features/retail/retail-contracts";
import { actionClass } from "@/components/community/community-shell";

const key = "capcar.marketplace-searches.v1";
const schema = retailRequestSchema.array().max(15);
function unpack(raw: string) {
  try {
    return schema.parse(JSON.parse(raw || "[]"));
  } catch {
    return [];
  }
}
function identity(input: RetailRequest) {
  return JSON.stringify({
    ...input,
    query: input.query.toLowerCase(),
    page: 0,
  });
}

export function SavedRetailSearches({
  input,
  open,
}: {
  input?: RetailRequest;
  open: (input: RetailRequest) => void;
}) {
  const t = useTranslations("MarketplaceTools");
  const saved = unpack(useBrowserValue(key));
  const [message, setMessage] = useState("");
  const existing =
    input && saved.some((entry) => identity(entry) === identity(input));

  function write(next: RetailRequest[]) {
    try {
      writeBrowserValue(key, JSON.stringify(schema.parse(next)));
      setMessage("");
    } catch {
      setMessage(t("saveFailed"));
    }
  }

  return (
    <details className="border-foreground/15 rounded-xl border px-3">
      <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">
        {t("savedSearches")} ({saved.length})
      </summary>
      <div className="space-y-3 pb-3">
        {!saved.length && (
          <p className="text-muted-foreground text-sm">
            {t("noSavedSearches")}
          </p>
        )}
        <button
          type="button"
          className={actionClass}
          disabled={!input || existing || saved.length >= 15}
          onClick={() => input && write([...saved, { ...input, page: 0 }])}
        >
          {t(existing ? "searchSaved" : "saveSearch")}
        </button>
        <ul className="divide-foreground/15 divide-y">
          {saved.map((entry) => (
            <li
              key={identity(entry)}
              className="flex flex-wrap items-center justify-between gap-2 py-2"
            >
              <button
                type="button"
                onClick={() => open(entry)}
                className="min-h-11 text-left text-sm underline underline-offset-4"
              >
                {entry.query} · {entry.market} → {entry.destination}
              </button>
              <button
                type="button"
                className="min-h-11 px-2 text-sm"
                onClick={() =>
                  write(
                    saved.filter((item) => identity(item) !== identity(entry)),
                  )
                }
              >
                {t("removeSearch", { query: entry.query })}
              </button>
            </li>
          ))}
        </ul>
        <p role="status">{message}</p>
      </div>
    </details>
  );
}
