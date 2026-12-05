"use client";
import { useState, useRef, useEffect } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Camera, ScanLine, Search, ShieldCheck, Images, X } from "lucide-react";
import Link from "next/link";
import { actionClass, fieldClass } from "./community-shell";
import { RetailSearch } from "./retail-search";
import { PartsLensVisualSearch } from "./parts-lens-visual-search";
import {
  lensSearchQuery,
  lensResultSchema,
  type LensFrame,
  type LensRequest,
  type LensResult,
} from "@/features/parts-lens/contracts";
import { encodeLensImage, loadLensPhoto } from "@/features/parts-lens/media";
import { InspirationDraftForm } from "@/components/parts/inspiration-draft";
import { PartCatalogLookup } from "@/components/parts/part-catalog-lookup";
import {
  sampleLensVideo,
  videoMoments,
} from "@/features/parts-lens/video-sampling";
import { visualSearchCopy } from "@/features/parts-lens/visual-search-copy";

type Vehicle = NonNullable<LensRequest["vehicle"]> & { id: string };
const card = "rounded-2xl border border-foreground/15 bg-card p-4 sm:p-6";
const primary =
  "flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-4";
function identity({ id: _, ...v }: Vehicle) {
  void _;
  return v;
}

export function PartsLens({
  owner,
  vehicles,
  configured,
}: {
  owner?: string;
  vehicles: Vehicle[];
  configured: boolean;
}) {
  const t = useTranslations("PartsLens");
  const locale = useLocale();
  const visual = visualSearchCopy(locale);
  const [frames, setFrames] = useState<LensFrame[]>([]);
  const [videoUrl, setVideoUrl] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const [videoReady, setVideoReady] = useState(false);
  const [rangeStart, setRangeStart] = useState("0");
  const [rangeEnd, setRangeEnd] = useState("");
  const [rangeCount, setRangeCount] = useState("4");
  const [sampleProgress, setSampleProgress] = useState("");
  const sampler = useRef<AbortController | null>(null);
  useEffect(() => () => sampler.current?.abort(), []);
  async function sample() {
    const v = video.current;
    if (!v || busy || loading || !videoReady || frames.length >= 4) return;
    const controller = new AbortController();
    sampler.current = controller;
    setLoading(true);
    reset();
    try {
      const moments = videoMoments(
        v.duration,
        Number(rangeStart),
        Number(rangeEnd),
        Math.min(4 - frames.length, Number(rangeCount)),
      );
      const captured = await sampleLensVideo(
        v,
        moments,
        controller.signal,
        (n) =>
          setSampleProgress(
            "Preparing " + n + " / " + moments.length + " moments…",
          ),
      );
      if (!controller.signal.aborted) {
        setFrames((old) => [...old, ...captured].slice(0, 4));
        setSampleProgress(
          "Selected stills ready. Review them before scanning.",
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not prepare frames.");
      setSampleProgress("");
    } finally {
      if (sampler.current === controller) {
        sampler.current = null;
        setLoading(false);
      }
    }
  }
  const [vehicleId, setVehicleId] = useState("");
  const [target, setTarget] = useState("");
  const vehicle = vehicles.find((v) => v.id === vehicleId);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    review: LensResult;
    provider: string;
    frames: LensFrame[];
    target: string;
    vehicle?: LensRequest["vehicle"];
  }>();
  const [offer, setOffer] = useState("");
  const abort = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    },
    [videoUrl],
  );
  useEffect(() => () => abort.current?.abort(), []);
  const reset = () => {
    setConsent(false);
    setResult(undefined);
    setOffer("");
    setError("");
  };
  async function pick(file?: File) {
    if (!file || busy || loading) return;
    reset();
    if (file.type.startsWith("video/")) {
      if (
        !["video/mp4", "video/webm", "video/quicktime"].includes(file.type) ||
        file.size > 150 * 1024 * 1024
      ) {
        setError(t("fileError"));
        return;
      }
      setVideoReady(false);
      setVideoUrl(URL.createObjectURL(file));
      return;
    }
    if (frames.length >= 4) return;
    setLoading(true);
    try {
      const frame = await loadLensPhoto(file);
      setFrames((old) => [...old, frame].slice(0, 4));
    } catch {
      setError(t("fileError"));
    } finally {
      setLoading(false);
    }
  }
  function capture() {
    if (
      !video.current ||
      video.current.seeking ||
      video.current.readyState < 2 ||
      !videoReady ||
      frames.length >= 4 ||
      busy ||
      loading
    )
      return;
    const v = video.current;
    reset();
    try {
      v.pause();
      setFrames((old) =>
        [
          ...old,
          {
            image: encodeLensImage(v, v.videoWidth, v.videoHeight),
            time: Math.round(v.currentTime * 100) / 100,
          },
        ].slice(0, 4),
      );
    } catch {
      setError(t("fileError"));
    }
  }
  async function scan() {
    if (!owner || !consent || !frames.length || busy || loading) return;
    setBusy(true);
    setError("");
    setResult(undefined);
    setOffer("");
    const controller = new AbortController();
    abort.current = controller;
    const selected = vehicle ? identity(vehicle) : undefined;
    const context = selected ? "" : target.trim();
    try {
      const response = await fetch("/api/ai/parts-lens", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-capcar-owner": owner,
        },
        body: JSON.stringify({
          consent: true,
          locale,
          frames,
          vehicle: selected,
          target: context,
        }),
        signal: controller.signal,
        cache: "no-store",
      });
      const body = await response.json();
      if (!response.ok) {
        setError(
          body.code === "connection"
            ? t("connection")
            : response.status === 429 || body.code === "quota"
              ? t("quota")
              : t("scanError"),
        );
        return;
      }
      setResult({
        review: lensResultSchema.parse(body.review),
        provider: body.provider,
        frames: [...frames],
        target: context,
        vehicle: selected,
      });
    } catch {
      if (!controller.signal.aborted) setError(t("scanError"));
    } finally {
      if (!controller.signal.aborted) {
        setBusy(false);
        setConsent(false);
      }
    }
  }
  return (
    <div className="space-y-5">
      <section className={`${card} relative overflow-hidden`}>
        <div className="text-primary flex items-center gap-2 text-xs font-semibold tracking-widest uppercase">
          <ScanLine size={18} aria-hidden="true" /> CAPCAR / PARTS LENS{" "}
          <span className="border-primary/30 rounded-full border px-2 py-1">
            BETA
          </span>
        </div>
        <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-5xl">
          {t("title")}
        </h2>
        <p className="text-muted-foreground mt-3 max-w-2xl leading-relaxed">
          {t("intro")}
        </p>
        <div className="mt-5 flex flex-wrap gap-2 text-sm">
          {[
            [Camera, t("step1")],
            [ScanLine, t("step2")],
            [Search, t("step3")],
          ].map(([Icon, label], i) => {
            const Symbol = Icon as typeof Camera;
            return (
              <span
                key={i}
                className="border-foreground/15 flex items-center gap-2 rounded-full border px-3 py-2"
              >
                <Symbol size={16} aria-hidden="true" />
                {label as string}
              </span>
            );
          })}
        </div>
      </section>
      {!owner ? (
        <section className={card}>
          <p>{t("signIn")}</p>
          <Link
            className={`${primary} mt-4 inline-flex`}
            href="/login?next=%2Fmarketplace%3Fview%3Dlens"
          >
            {t("login")}
          </Link>
        </section>
      ) : (
        <>
          <fieldset
            disabled={busy || loading}
            className="grid gap-4 lg:grid-cols-[1.35fr_1fr]"
          >
            <section className={card}>
              <h3 className="flex items-center gap-2 text-lg font-semibold">
                <Images size={20} />
                {t("step1")}
              </h3>
              <p className="text-muted-foreground mt-2 text-sm">
                {t("mediaHelp")}
              </p>
              <label className="border-primary/50 mt-4 block rounded-xl border border-dashed p-4 text-sm font-medium">
                {t("choose")}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
                  className="file:bg-primary file:text-primary-foreground mt-3 w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:px-3 file:py-2"
                  onChange={(e) => {
                    void pick(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              <label className="mt-3 block text-sm font-medium">
                {visual.paste}
                <textarea
                  className={fieldClass}
                  rows={1}
                  placeholder={visual.pasteHelp}
                  value=""
                  onChange={() => {}}
                  disabled={busy || loading || frames.length >= 4}
                  onPaste={(event) => {
                    event.preventDefault();
                    const file =
                      Array.from(event.clipboardData.files).find((f) =>
                        f.type.startsWith("image/"),
                      ) ||
                      Array.from(event.clipboardData.items)
                        .find(
                          (item) =>
                            item.kind === "file" &&
                            item.type.startsWith("image/"),
                        )
                        ?.getAsFile();
                    if (file) void pick(file);
                    else setError(visual.pasteEmpty);
                  }}
                />
              </label>
              {videoUrl && (
                <div className="mt-4 space-y-2">
                  <video
                    key={videoUrl}
                    src={videoUrl}
                    ref={video}
                    controls
                    playsInline
                    preload="metadata"
                    className="max-h-80 w-full rounded-xl bg-black"
                    onLoadedData={() => {
                      setVideoReady(true);
                      if (
                        video.current &&
                        Number.isFinite(video.current.duration)
                      )
                        setRangeEnd(
                          String(
                            Math.floor(video.current.duration * 100) / 100,
                          ),
                        );
                    }}
                    onSeeking={() => setVideoReady(false)}
                    onSeeked={() => setVideoReady(true)}
                    onError={() => {
                      setVideoReady(false);
                      setError(t("fileError"));
                    }}
                  />
                  <button
                    type="button"
                    className={actionClass}
                    disabled={!videoReady || frames.length >= 4}
                    onClick={capture}
                  >
                    {t("capture")}
                  </button>
                  <details className="border-foreground/15 space-y-3 rounded-xl border p-3">
                    <summary className="cursor-pointer py-2 font-medium">
                      Sample a video range
                    </summary>
                    <div className="grid grid-cols-2 gap-2">
                      <label>
                        Start (seconds)
                        <input
                          className={fieldClass}
                          type="number"
                          min={0}
                          step=".1"
                          value={rangeStart}
                          disabled={loading || busy}
                          onChange={(e) => setRangeStart(e.target.value)}
                        />
                      </label>
                      <label>
                        End (seconds)
                        <input
                          className={fieldClass}
                          type="number"
                          min={0}
                          step=".1"
                          value={rangeEnd}
                          disabled={loading || busy}
                          onChange={(e) => setRangeEnd(e.target.value)}
                        />
                      </label>
                    </div>
                    <label>
                      Moments
                      <select
                        className={fieldClass}
                        value={rangeCount}
                        disabled={loading || busy}
                        onChange={(e) => setRangeCount(e.target.value)}
                      >
                        {[2, 3, 4].map((n) => (
                          <option value={n} key={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className={actionClass}
                      disabled={
                        loading || busy || !videoReady || frames.length >= 4
                      }
                      onClick={() => void sample()}
                    >
                      Prepare video moments
                    </button>
                    {loading && (
                      <button
                        type="button"
                        className={actionClass}
                        onClick={() => sampler.current?.abort()}
                      >
                        Cancel sampling
                      </button>
                    )}
                    <p className="text-muted-foreground text-sm">
                      Up to four selected stills; no video stream or audio is
                      sent. Review frames before requesting AI.
                    </p>
                    <p role="status" className="text-sm">
                      {sampleProgress}
                    </p>
                  </details>
                  <button
                    type="button"
                    className={`${actionClass} ml-2`}
                    disabled={busy || loading}
                    onClick={() => {
                      sampler.current?.abort();
                      setVideoUrl("");
                      setVideoReady(false);
                    }}
                  >
                    {t("closeVideo")}
                  </button>
                </div>
              )}
              <div className="mt-4 flex justify-between text-sm">
                <span>
                  {t("selected")} · {frames.length}/4
                </span>
                {frames.length > 0 && (
                  <button
                    className="underline"
                    type="button"
                    onClick={() => {
                      setFrames([]);
                      reset();
                    }}
                  >
                    {t("clear")}
                  </button>
                )}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {frames.map((frame, i) => (
                  <figure
                    key={i}
                    className="border-foreground/15 relative min-w-0 overflow-hidden rounded-xl border"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- bounded local previews */}
                    <img
                      src={frame.image}
                      alt={`${t("image")} ${i + 1}`}
                      className="aspect-square w-full bg-black object-contain"
                    />
                    <button
                      type="button"
                      aria-label={`${t("remove")} ${i + 1}`}
                      className="bg-card absolute top-1 right-1 rounded-full p-2 shadow"
                      onClick={() => {
                        setFrames((old) =>
                          old.filter((_, index) => index !== i),
                        );
                        reset();
                      }}
                    >
                      <X size={18} />
                    </button>
                    <figcaption className="px-2 py-2 text-xs">
                      {t("image")} {i + 1}
                      {frame.time !== undefined &&
                        ` · ${frame.time.toFixed(1)}s`}
                    </figcaption>
                  </figure>
                ))}
              </div>
              {frames.length > 0 && (
                <PartsLensVisualSearch owner={owner} frames={frames} />
              )}
            </section>
            <section className={card}>
              <h3 className="text-lg font-semibold">{t("targetTitle")}</h3>
              <p className="text-muted-foreground mt-2 text-sm">
                {t("targetHelp")}
              </p>
              {vehicles.length > 0 && (
                <label className="mt-4 block text-sm">
                  {t("garage")}
                  <select
                    className={fieldClass}
                    value={vehicleId}
                    onChange={(e) => {
                      setVehicleId(e.target.value);
                      reset();
                    }}
                  >
                    <option value="">{t("noVehicle")}</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.productionYear} {v.make} {v.model} · {v.platform}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {!vehicle && (
                <label className="mt-4 block text-sm">
                  {t("manual")}
                  <input
                    className={fieldClass}
                    value={target}
                    maxLength={100}
                    placeholder="BMW 318i E90 2011"
                    onChange={(e) => {
                      setTarget(e.target.value);
                      reset();
                    }}
                  />
                </label>
              )}
              <div className="border-foreground/15 mt-5 rounded-xl border p-4 text-sm">
                <p className="flex gap-2 font-medium">
                  <ShieldCheck size={18} className="text-primary shrink-0" />
                  {t("privacy")}
                </p>
                <p className="text-muted-foreground mt-2">{t("privacyHelp")}</p>
                <label className="mt-4 flex gap-3 leading-relaxed">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                    className="accent-primary mt-1 size-5 shrink-0"
                  />
                  {t("consent")}
                </label>
              </div>
              <button
                className={`${primary} mt-4 w-full`}
                type="button"
                disabled={!consent || !frames.length || busy || loading}
                onClick={() => void scan()}
              >
                <ScanLine size={18} />
                {busy ? t("scanning") : t("scan")}
              </button>
              <Link
                href="/account/connections"
                className="text-primary mt-3 block text-sm underline"
              >
                {t("connections")}
              </Link>
            </section>
          </fieldset>
          <p
            role="status"
            aria-live="polite"
            className={
              error
                ? "text-destructive text-sm"
                : "text-muted-foreground text-sm"
            }
          >
            {error || (loading ? t("preparing") : busy ? t("scanning") : "")}
          </p>
          {result && (
            <section className={`${card} space-y-5`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="text-2xl font-semibold">{t("results")}</h3>
                <span className="border-primary/30 rounded-full border px-3 py-1 text-xs">
                  {result.provider} · {result.frames.length} {t("images")}
                </span>
              </div>
              {(result.vehicle || result.target) && (
                <p className="text-muted-foreground text-sm">
                  {t("targetTitle")}{" "}
                  <strong>
                    {result.vehicle
                      ? [
                          result.vehicle.productionYear,
                          result.vehicle.make,
                          result.vehicle.model,
                          result.vehicle.platform,
                        ].join(" ")
                      : result.target}
                  </strong>
                </p>
              )}
              <p className="leading-relaxed">{result.review.summary}</p>
              <p className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
                {t("unverified")}
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                {result.review.findings.map((finding, index) => (
                  <article
                    key={index}
                    className="border-foreground/15 space-y-3 rounded-xl border p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-lg font-semibold">{finding.name}</h4>
                      <span className="border-foreground/20 rounded-full border px-2 py-1 text-xs">
                        {t(finding.confidence)}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      {[...new Set(finding.frames)].map((i) => (
                        <figure key={i} className="w-24">
                          {/* eslint-disable-next-line @next/next/no-img-element -- bounded local evidence */}
                          <img
                            className="aspect-video w-full rounded-md bg-black object-contain"
                            src={result.frames[i - 1].image}
                            alt={`${t("image")} ${i}`}
                          />
                          <figcaption className="text-muted-foreground text-xs">
                            {t("image")} {i}
                            {result.frames[i - 1].time !== undefined &&
                              ` · ${result.frames[i - 1].time?.toFixed(1)}s`}
                          </figcaption>
                        </figure>
                      ))}
                    </div>
                    <p className="text-sm">
                      <strong>{t("evidence")}</strong>
                      <br />
                      {finding.evidence}
                    </p>
                    {finding.markings && (
                      <p className="text-sm">
                        <strong>{t("markings")}</strong>
                        <br />
                        {finding.markings}
                      </p>
                    )}
                    <p className="text-sm">
                      <strong>{t("alternatives")}</strong>
                      <br />
                      {finding.alternatives}
                    </p>
                    {finding.printedPartNumber && owner && (
                      <PartCatalogLookup
                        owner={owner}
                        initialNumber={finding.printedPartNumber}
                      />
                    )}
                    <div className="text-sm">
                      <strong>{t("checks")}</strong>
                      <ul className="mt-1 list-disc space-y-1 pl-5">
                        {finding.checks.map((check, i) => (
                          <li key={i}>{check}</li>
                        ))}
                      </ul>
                    </div>
                    <button
                      type="button"
                      className={`${actionClass} flex w-full items-center justify-center gap-2`}
                      onClick={() =>
                        setOffer(
                          lensSearchQuery(
                            finding.name,
                            result.target,
                            result.vehicle,
                          ),
                        )
                      }
                    >
                      <Search size={17} />
                      {t("find")}
                    </button>
                  </article>
                ))}
              </div>
              {result.review.findings.length > 0 && (
                <InspirationDraftForm
                  key={result.review.summary + result.frames.length}
                  owner={owner}
                  findings={result.review.findings}
                  vehicles={vehicles}
                  vehicleId={vehicleId}
                />
              )}
              {!result.review.findings.length && (
                <p className="text-sm">{t("noFindings")}</p>
              )}
              <div className="text-muted-foreground text-sm">
                <h4 className="font-semibold">{t("limitations")}</h4>
                <ul className="mt-1 list-disc pl-5">
                  {result.review.limitations.map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
                </ul>
              </div>
            </section>
          )}
          {result && offer && (
            <section className={`${card} space-y-4`}>
              <div className="flex justify-between gap-2">
                <h3 className="text-xl font-semibold">{t("shopping")}</h3>
                <button className={actionClass} onClick={() => setOffer("")}>
                  {t("close")}
                </button>
              </div>
              <p className="text-muted-foreground text-sm">
                {t("shoppingHelp")}
              </p>
              <RetailSearch
                key={offer}
                initialQuery={offer}
                fixedVehicle={result.vehicle}
                lockVehicle
                marketplace
                signedIn
                garageSyncConfigured={configured}
              />
            </section>
          )}
        </>
      )}
    </div>
  );
}
