"use client";
import { useState, useRef } from "react";
import Link from "next/link";
import type { LensFinding } from "@/features/parts-lens/contracts";
import {
  inspirationDraftSchema,
  type InspirationDraft,
} from "@/features/retail/clipper-research";
import {
  actionClass,
  fieldClass,
} from "@/components/community/community-shell";

export function InspirationDraftForm({
  findings,
  vehicles,
  vehicleId,
  owner,
}: {
  findings: LensFinding[];
  vehicles: {
    id: string;
    make: string;
    model: string;
    productionYear: number;
    platform: string;
  }[];
  vehicleId: string;
  owner?: string;
}) {
  const [selected, setSelected] = useState<number[]>([]);
  const [target, setTarget] = useState(vehicleId);
  const [title, setTitle] = useState("My inspiration build");
  const [budget, setBudget] = useState("0");
  const [stages, setStages] = useState<
    Record<number, InspirationDraft["parts"][number]["stage"]>
  >({});
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [saved, setSaved] = useState(false);
  const draftId = useRef<string | null>(null);
  async function save() {
    setBusy(true);
    setStatus("");
    try {
      const plan = inspirationDraftSchema.parse({
        title,
        vehicleId: target,
        budget: Number(budget),
        parts: selected.map((index) => {
          const item = findings[index];
          return {
            title: item.name,
            evidence: item.evidence,
            confidence: item.confidence,
            partNumber: item.printedPartNumber,
            checks: item.checks,
            stage: stages[index] || "appearance",
          };
        }),
      });
      draftId.current ??= crypto.randomUUID();
      const response = await fetch("/api/clipper/research", {
        method: "POST",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          "x-capcar-owner": owner || "",
        },
        body: JSON.stringify({
          action: "save",
          entries: [
            { id: draftId.current, kind: "inspiration", payload: plan },
          ],
        }),
      });
      const body = await response.json();
      if (!response.ok) throw Error(body.error || "Could not save draft.");
      setSaved(true);
      setStatus(
        "Draft saved. Review and create it in your private research library.",
      );
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Could not save draft.");
    } finally {
      setBusy(false);
    }
  }
  if (!findings.length) return null;
  return (
    <section className="border-primary/30 bg-card space-y-4 rounded-2xl border p-4">
      <h3 className="text-xl font-semibold">Build from inspiration</h3>
      <p className="text-muted-foreground text-sm">
        Turn visible ideas into a personal research plan, not a confirmed parts
        list. No prices or fitment are assumed. Photos stay out of the draft.
      </p>
      <label className="block space-y-1">
        <span>Garage vehicle</span>
        <select
          className={fieldClass}
          disabled={busy || saved}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        >
          <option value="">Choose a vehicle</option>
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {v.productionYear} {v.make} {v.model} · {v.platform}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1">
        <span>Build name</span>
        <input
          className={fieldClass}
          maxLength={60}
          value={title}
          disabled={busy || saved}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="block space-y-1">
        <span>Planned budget (€; 0 if not set)</span>
        <input
          className={fieldClass}
          type="number"
          min={0}
          max={1000000}
          step={1}
          value={budget}
          disabled={busy || saved}
          onChange={(e) => setBudget(e.target.value)}
        />
      </label>
      {findings.map((item, index) => (
        <div
          key={index}
          className="border-foreground/15 space-y-2 rounded-xl border p-3"
        >
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              disabled={busy || saved}
              checked={selected.includes(index)}
              onChange={(e) =>
                setSelected((prev) =>
                  e.target.checked
                    ? [...prev, index]
                    : prev.filter((i) => i !== index),
                )
              }
            />
            <span>
              {item.name} · {item.confidence} category
            </span>
          </label>
          {selected.includes(index) && (
            <label className="block">
              <span>Build stage</span>
              <select
                className={fieldClass}
                value={stages[index] || "appearance"}
                disabled={busy || saved}
                onChange={(e) =>
                  setStages((prev) => ({
                    ...prev,
                    [index]: e.target
                      .value as InspirationDraft["parts"][number]["stage"],
                  }))
                }
              >
                <option value="appearance">Appearance</option>
                <option value="foundation">Maintenance / foundation</option>
                <option value="handling">Handling</option>
                <option value="performance">Performance</option>
              </select>
            </label>
          )}
        </div>
      ))}
      <button
        type="button"
        className={actionClass}
        disabled={
          !owner ||
          !target ||
          !selected.length ||
          busy ||
          saved ||
          title.trim().length < 3
        }
        onClick={() => void save()}
      >
        {busy ? "Saving…" : "Save selected ideas as draft"}
      </button>
      {status && (
        <p role="status" className="text-sm">
          {status}
        </p>
      )}
      {saved && (
        <Link className="underline" href="/marketplace?view=research">
          Review in my research library ↗
        </Link>
      )}
    </section>
  );
}
