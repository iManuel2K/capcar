"use client";

import {
  AlertTriangle,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  Clock3,
  ExternalLink,
  FileScan,
  Flag,
  Gauge,
  MapPin,
  Ruler,
  Route,
  Save,
  ShieldCheck,
  Volume2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useId, useMemo, useState } from "react";

import { resolveJournalLocale } from "@/features/journal/routes";
import { isRoadbookTripPlace } from "@/features/roadbook/roadbook-trip-places";
import { localizedPublicPath } from "@/features/seo/public-metadata";
import { evaluateRoadbookReadiness } from "@/features/roadbook/roadbook-readiness";
import {
  photoSpotDetails,
  venueHeroImage,
} from "@/features/roadbook/roadbook-schema";
import type {
  RecordRoadbookVisitInput,
  RoadbookEvent,
  RoadbookReportInput,
  RoadbookVenue,
} from "@/features/roadbook/roadbook-schema";
import type { Vehicle } from "@/features/vehicles/vehicle-schema";

type ActionState = "idle" | "working" | "done";

export function RoadbookVenueDrawer({
  venue,
  events,
  vehicles,
  vehicleId,
  onVehicleChange,
  onClose,
  onSave,
  onRecord,
  onReport,
}: {
  venue: RoadbookVenue;
  events: RoadbookEvent[];
  vehicles: Vehicle[];
  vehicleId?: string;
  onVehicleChange: (vehicleId: string) => void;
  onClose: () => void;
  onSave: (vehicleId: string) => Promise<void>;
  onRecord: (input: {
    vehicle: Vehicle;
    details: RecordRoadbookVisitInput;
    photos: File[];
    obdFile?: File;
  }) => Promise<void>;
  onReport: (input: RoadbookReportInput) => Promise<void>;
}) {
  const t = useTranslations("Roadbook");
  const locale = useLocale();
  const photoInputId = useId();
  const obdInputId = useId();
  const selectedVehicle = vehicles.find((vehicle) => vehicle.id === vehicleId);
  const photoSpot = photoSpotDetails(venue);
  const heroImage = venueHeroImage(venue);
  const isPhotoSpot = venue.category === "car_photo_spot";
  const readiness = useMemo(
    () => evaluateRoadbookReadiness(selectedVehicle, venue),
    [selectedVehicle, venue],
  );
  const [saveState, setSaveState] = useState<ActionState>("idle");
  const [recordState, setRecordState] = useState<ActionState>("idle");
  const [reportState, setReportState] = useState<ActionState>("idle");
  const [error, setError] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [obdFile, setObdFile] = useState<File>();
  const [visitDate, setVisitDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [bestLap, setBestLap] = useState("");
  const [visitNotes, setVisitNotes] = useState("");
  const [reportReason, setReportReason] = useState("");
  const [evidenceUrl, setEvidenceUrl] = useState("");

  const price =
    venue.entryPriceCents === undefined
      ? t("details.confirmPrice")
      : new Intl.NumberFormat(locale, {
          style: "currency",
          currency: venue.priceCurrency,
        }).format(venue.entryPriceCents / 100);
  const openingHours = Object.entries(venue.openingHours);

  function explainError(caught: unknown) {
    const message =
      caught instanceof Error ? caught.message : t("errors.generic");
    setError(
      message === "SIGN_IN_REQUIRED"
        ? t("errors.signInRequired")
        : t("errors.generic"),
    );
  }

  return (
    <aside
      aria-label={t("details.label")}
      className="bg-card/96 text-foreground absolute inset-x-2 bottom-2 z-30 max-h-[72%] overflow-y-auto rounded-[1.6rem] border border-white/12 shadow-[0_24px_90px_rgba(0,0,0,.45)] backdrop-blur-2xl lg:inset-y-3 lg:right-3 lg:left-auto lg:max-h-none lg:w-[26rem]"
    >
      <div className="bg-card/94 sticky top-0 z-10 flex items-start justify-between gap-5 border-b border-white/8 p-5 backdrop-blur-xl">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold tracking-[0.12em] uppercase">
            <span className="text-primary">
              {t(`categories.${venue.category}`)}
            </span>
            <span className="text-muted-foreground">·</span>
            <span className="text-muted-foreground">
              {venue.city || venue.countryCode}
            </span>
          </div>
          <h2 className="mt-2 text-2xl font-medium tracking-[-0.035em]">
            {venue.name}
          </h2>
        </div>
        <button
          type="button"
          aria-label={t("details.close")}
          onClick={onClose}
          className="text-muted-foreground hover:text-foreground grid size-10 shrink-0 place-items-center rounded-full border border-white/10 transition hover:bg-white/8"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>

      <div className="space-y-5 p-5">
        {heroImage && (
          <figure className="relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.035]">
            {/* Curated Roadbook imagery keeps the drawer lightweight and avoids a fullscreen takeover. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={heroImage.url}
              alt={heroImage.alt}
              loading="lazy"
              decoding="async"
              className="h-44 w-full object-cover sm:h-52 lg:h-44"
            />
            <figcaption className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/90 via-black/45 to-transparent px-3 pt-10 pb-3 text-[10px] text-white/72">
              <span className="rounded-full border border-white/15 bg-black/35 px-2 py-1 font-semibold tracking-[0.08em] uppercase backdrop-blur-md">
                {t(`media.${heroImage.context}`)}
              </span>
              <a
                href={heroImage.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-foreground inline-flex min-h-8 items-center gap-1.5 text-right transition"
              >
                {t("media.credit", { photographer: heroImage.photographer })}
                <ExternalLink className="size-3" />
              </a>
            </figcaption>
          </figure>
        )}

        {venue.category === "autobahn_context" && (
          <SafetyNotice text={t("safety.autobahn")} />
        )}
        {(venue.category === "drift_circuit" ||
          venue.category === "drag_acceleration") && (
          <SafetyNotice text={t("safety.closedVenue")} />
        )}
        {isPhotoSpot && <SafetyNotice text={t("photoSpot.safety")} />}

        <p className="text-muted-foreground text-sm leading-6">
          {venue.description}
        </p>

        {isPhotoSpot && photoSpot && (
          <section
            className="space-y-3 rounded-2xl border border-white/9 bg-white/[0.035] p-4"
            aria-label={t("photoSpot.title")}
          >
            <h3 className="text-sm font-semibold">{t("photoSpot.title")}</h3>
            <p className="text-sm leading-6 text-white/65">
              {photoSpot.visualDescription}
            </p>
            <dl className="grid gap-3 text-xs sm:grid-cols-2">
              {(
                [
                  ["bestTime", photoSpot.bestTime],
                  ["lighting", photoSpot.lighting],
                  ["parking", photoSpot.parkingAccess],
                  [
                    "permission",
                    t(
                      photoSpot.permissionRequired
                        ? "photoSpot.permissionCheck"
                        : "photoSpot.permissionNotRequired",
                    ),
                  ],
                  ["vehicle", photoSpot.vehicleSuitability],
                  ["safetyNotes", photoSpot.safetyNotes],
                ] as const
              ).map(([key, value]) => (
                <div key={key} className="min-w-0">
                  <dt className="text-muted-foreground">
                    {t(`photoSpot.${key}`)}
                  </dt>
                  <dd className="mt-1 break-words text-white/80">{value}</dd>
                </div>
              ))}
            </dl>
            {photoSpot.tags.length > 0 && (
              <p className="text-muted-foreground text-xs">
                {photoSpot.tags
                  .map((tag) => t(`photoSpot.tags.${tag}`))
                  .join(" · ")}
              </p>
            )}
            {!heroImage && photoSpot.imageUrl && photoSpot.imageLicense && (
              <a
                href={photoSpot.imageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary inline-flex min-h-11 items-center gap-2 text-xs underline"
              >
                {t("photoSpot.example")} · {photoSpot.imageLicense}
                <ExternalLink className="size-3" />
              </a>
            )}
          </section>
        )}

        {events.length > 0 && (
          <section className="border-primary/20 bg-primary text-primary-foreground/[0.055] rounded-2xl border p-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="inline-flex items-center gap-2 text-sm font-semibold">
                <CalendarDays className="text-primary size-4" />
                {t("events.atVenue")}
              </h3>
              <span className="text-muted-foreground rounded-full bg-white/7 px-2 py-1 text-[10px]">
                {events.length}
              </span>
            </div>
            <div className="mt-3 space-y-2">
              {events.map((event) => {
                const start = new Date(event.startsAt);
                const end = new Date(event.endsAt);
                const sameDay = start.toDateString() === end.toDateString();
                const date = event.allDay
                  ? sameDay
                    ? new Intl.DateTimeFormat(locale, {
                        dateStyle: "medium",
                      }).format(start)
                    : `${new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(start)} – ${new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(end)}`
                  : sameDay
                    ? new Intl.DateTimeFormat(locale, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(start)
                    : `${new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(start)} – ${new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(end)}`;
                return (
                  <article
                    key={event.id}
                    className="rounded-xl border border-white/9 bg-black/15 p-3"
                  >
                    <p className="text-primary text-[10px] font-semibold tracking-[0.1em] uppercase">
                      {t(`events.types.${event.eventType}`)} · {date}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-white/85">
                      {event.title}
                    </p>
                    <p className="text-muted-foreground mt-1 text-[11px]">
                      {t(`events.participation.${event.participation}`)}
                    </p>
                    {event.description && (
                      <p className="text-muted-foreground mt-1 text-xs leading-5">
                        {event.description}
                      </p>
                    )}
                    <a
                      href={event.bookingUrl ?? event.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-primary mt-2 inline-flex min-h-8 items-center gap-1.5 text-xs font-semibold"
                    >
                      {event.bookingUrl
                        ? t("events.booking")
                        : t("events.source")}
                      <ExternalLink className="size-3" />
                    </a>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        <div className="grid grid-cols-2 gap-2">
          <Fact
            icon={ShieldCheck}
            label={t("details.access")}
            value={t(`access.${venue.accessStatus}`)}
          />
          <Fact
            icon={Flag}
            label={t("details.surface")}
            value={venue.surface ?? t("details.unknown")}
          />
          {!isPhotoSpot && (
            <Fact
              icon={Ruler}
              label={t("details.length")}
              value={
                venue.lengthM
                  ? `${(venue.lengthM / 1000).toLocaleString(locale)} km`
                  : t("details.unknown")
              }
            />
          )}
          {!isPhotoSpot && (
            <Fact
              icon={Volume2}
              label={t("details.noise")}
              value={
                venue.noiseLimitDb
                  ? `${venue.noiseLimitDb} dB`
                  : t("details.confirmLimit")
              }
            />
          )}
          <Fact
            icon={Clock3}
            label={t("details.hours")}
            value={
              openingHours.length
                ? openingHours
                    .map(([day, hours]) => `${day}: ${hours}`)
                    .join(" · ")
                : t("details.confirmHours")
            }
          />
          <Fact icon={Gauge} label={t("details.entry")} value={price} />
        </div>

        <div className="rounded-2xl border border-white/9 bg-white/[0.035] p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-white/75">
              <CheckCircle2 className="size-4 text-[#6bd2ae]" />
              {t(`verification.${venue.verificationStatus}`)}
            </span>
            <span className="text-muted-foreground text-xs">
              {(venue.distanceM / 1000).toLocaleString(locale, {
                maximumFractionDigits: 0,
              })}{" "}
              km
            </span>
          </div>
          <p className="text-muted-foreground mt-2 text-xs leading-5">
            {venue.verifiedAt
              ? t("details.verifiedOn", {
                  date: new Intl.DateTimeFormat(locale, {
                    dateStyle: "medium",
                  }).format(new Date(venue.verifiedAt)),
                })
              : t("details.sourceLinked")}
          </p>
          <a
            href={venue.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="text-primary mt-3 inline-flex min-h-10 items-center gap-2 text-xs font-semibold underline-offset-4 hover:underline"
          >
            {venue.sourceLabel} <ExternalLink className="size-3.5" />
          </a>
        </div>

        {isRoadbookTripPlace(venue) && (
          <Link
            href={`${localizedPublicPath("/ai", resolveJournalLocale(locale))}?roadbook=${encodeURIComponent(venue.slug)}`}
            className="border-primary/40 text-primary hover:bg-primary/10 focus-visible:outline-primary inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <Route aria-hidden="true" className="size-4 shrink-0" />
            {t("actions.planTrip")}
          </Link>
        )}

        <div className="rounded-2xl border border-white/9 bg-white/[0.035] p-4">
          <label
            htmlFor="roadbook-vehicle"
            className="text-muted-foreground text-xs font-semibold tracking-[0.1em] uppercase"
          >
            {t("vehicle.label")}
          </label>
          <select
            id="roadbook-vehicle"
            value={vehicleId ?? ""}
            onChange={(event) => onVehicleChange(event.target.value)}
            className="bg-card text-foreground focus:border-primary mt-3 min-h-11 w-full rounded-xl border border-white/12 px-3 text-sm outline-none"
          >
            <option value="">{t("vehicle.choose")}</option>
            {vehicles.map((vehicle) => (
              <option key={vehicle.id} value={vehicle.id}>
                {vehicle.productionYear} {vehicle.make} {vehicle.model} ·{" "}
                {vehicle.platform}
              </option>
            ))}
          </select>
          {!isPhotoSpot && (
            <div className="mt-4 grid gap-2">
              {readiness.map((check) => (
                <div
                  key={check.key}
                  className="text-muted-foreground flex items-start gap-2 text-xs leading-5"
                >
                  {check.state === "ready" ? (
                    <Check className="mt-0.5 size-3.5 shrink-0 text-[#6bd2ae]" />
                  ) : (
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-300" />
                  )}
                  {t(`readiness.${check.key}.${check.state}`)}
                </div>
              ))}
            </div>
          )}
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-red-300/20 bg-red-300/8 p-3 text-xs leading-5 text-red-100"
          >
            {error}
          </p>
        )}

        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            disabled={!selectedVehicle || saveState === "working"}
            onClick={async () => {
              if (!selectedVehicle) return;
              setError("");
              setSaveState("working");
              try {
                await onSave(selectedVehicle.id);
                setSaveState("done");
              } catch (caught) {
                setSaveState("idle");
                explainError(caught);
              }
            }}
            className="bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-45"
          >
            {saveState === "done" ? (
              <Check className="size-4" />
            ) : (
              <Save className="size-4" />
            )}
            {saveState === "done" ? t("actions.saved") : t("actions.save")}
          </button>
          {isPhotoSpot ? (
            <a
              href={`https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=;${venue.latitude}%2C${venue.longitude}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/12 px-4 text-sm font-semibold text-white/75 hover:bg-white/7"
            >
              {t("photoSpot.directions")} <ExternalLink className="size-4" />
            </a>
          ) : venue.bookingUrl ? (
            <a
              href={venue.bookingUrl}
              target="_blank"
              rel="noreferrer"
              className="hover:text-foreground inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/12 px-4 text-sm font-semibold text-white/75 hover:bg-white/7"
            >
              {t("actions.booking")} <ExternalLink className="size-4" />
            </a>
          ) : (
            <a
              href={venue.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="hover:text-foreground inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/12 px-4 text-sm font-semibold text-white/75 hover:bg-white/7"
            >
              {t("actions.checkSource")} <ExternalLink className="size-4" />
            </a>
          )}
        </div>

        <details className="rounded-2xl border border-white/9 bg-white/[0.025] p-4">
          <summary className="flex min-h-8 cursor-pointer list-none items-center gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            <CalendarDays className="text-primary size-4" /> {t("visit.title")}
          </summary>
          <div className="mt-4 grid gap-3">
            <label className="text-muted-foreground grid gap-1.5 text-xs">
              {t("visit.date")}
              <input
                type="date"
                max={new Date().toISOString().slice(0, 10)}
                value={visitDate}
                onChange={(event) => setVisitDate(event.target.value)}
                className="bg-card text-foreground min-h-11 rounded-xl border border-white/12 px-3 text-sm"
              />
            </label>
            {!isPhotoSpot && (
              <label className="text-muted-foreground grid gap-1.5 text-xs">
                {t("visit.lap")}
                <input
                  type="number"
                  min="1"
                  max="86400"
                  step="0.001"
                  value={bestLap}
                  onChange={(event) => setBestLap(event.target.value)}
                  placeholder={t("visit.lapPlaceholder")}
                  className="bg-card text-foreground placeholder:text-muted-foreground min-h-11 rounded-xl border border-white/12 px-3 text-sm"
                />
              </label>
            )}
            <label className="text-muted-foreground grid gap-1.5 text-xs">
              {t("visit.notes")}
              <textarea
                value={visitNotes}
                onChange={(event) => setVisitNotes(event.target.value)}
                maxLength={2000}
                rows={3}
                className="bg-card text-foreground rounded-xl border border-white/12 px-3 py-2 text-sm"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label
                htmlFor={photoInputId}
                className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-white/18 text-xs text-white/58 hover:bg-white/6"
              >
                <Camera className="size-4" />{" "}
                {photos.length
                  ? t("visit.photosChosen", { count: photos.length })
                  : t("visit.photos")}
              </label>
              <input
                id={photoInputId}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(event) =>
                  setPhotos(Array.from(event.target.files ?? []).slice(0, 4))
                }
              />
              <label
                htmlFor={obdInputId}
                className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-white/18 text-xs text-white/58 hover:bg-white/6"
              >
                <FileScan className="size-4" />{" "}
                {obdFile ? obdFile.name.slice(0, 18) : t("visit.obd")}
              </label>
              <input
                id={obdInputId}
                type="file"
                accept=".txt,.csv,.json,text/plain,text/csv,application/json"
                className="sr-only"
                onChange={(event) => setObdFile(event.target.files?.[0])}
              />
            </div>
            <p className="text-muted-foreground text-[11px] leading-5">
              {t("visit.evidenceNotice")}
            </p>
            <button
              type="button"
              disabled={!selectedVehicle || recordState === "working"}
              onClick={async () => {
                if (!selectedVehicle) return;
                if (photos.some((file) => file.size > 12 * 1024 * 1024)) {
                  setError(t("errors.photoTooLarge"));
                  return;
                }
                if (obdFile && obdFile.size > 1024 * 1024) {
                  setError(t("errors.obdTooLarge"));
                  return;
                }
                setError("");
                setRecordState("working");
                try {
                  await onRecord({
                    vehicle: selectedVehicle,
                    details: {
                      visitedAt: visitDate,
                      notes: visitNotes || undefined,
                      bestLapSeconds: bestLap ? Number(bestLap) : undefined,
                    },
                    photos,
                    obdFile,
                  });
                  setRecordState("done");
                } catch (caught) {
                  setRecordState("idle");
                  explainError(caught);
                }
              }}
              className="bg-background text-foreground inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-45"
            >
              {recordState === "done" ? (
                <Check className="size-4" />
              ) : (
                <MapPin className="size-4" />
              )}
              {recordState === "done" ? t("visit.recorded") : t("visit.action")}
            </button>
          </div>
        </details>

        <details className="rounded-2xl border border-white/9 bg-white/[0.025] p-4">
          <summary className="flex min-h-8 cursor-pointer list-none items-center gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            <AlertTriangle className="size-4 text-amber-300" />{" "}
            {t("report.title")}
          </summary>
          <div className="mt-4 grid gap-3">
            <textarea
              value={reportReason}
              onChange={(event) => setReportReason(event.target.value)}
              minLength={10}
              maxLength={1000}
              rows={3}
              placeholder={t("report.placeholder")}
              className="bg-card text-foreground placeholder:text-muted-foreground rounded-xl border border-white/12 px-3 py-2 text-sm"
            />
            <input
              type="url"
              value={evidenceUrl}
              onChange={(event) => setEvidenceUrl(event.target.value)}
              placeholder={t("report.sourcePlaceholder")}
              className="bg-card text-foreground placeholder:text-muted-foreground min-h-11 rounded-xl border border-white/12 px-3 text-sm"
            />
            <button
              type="button"
              disabled={
                reportReason.trim().length < 10 || reportState === "working"
              }
              onClick={async () => {
                setError("");
                setReportState("working");
                try {
                  await onReport({
                    reason: reportReason,
                    evidenceUrl: evidenceUrl || undefined,
                  });
                  setReportState("done");
                } catch (caught) {
                  setReportState("idle");
                  explainError(caught);
                }
              }}
              className="min-h-11 rounded-xl border border-white/12 text-xs font-semibold text-white/65 hover:bg-white/6 disabled:opacity-45"
            >
              {reportState === "done" ? t("report.sent") : t("report.action")}
            </button>
          </div>
        </details>
      </div>
    </aside>
  );
}

function SafetyNotice({ text }: { text: string }) {
  return (
    <div className="flex gap-3 rounded-2xl border border-amber-300/20 bg-amber-300/8 p-4 text-xs leading-5 text-amber-50/75">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-300" />
      {text}
    </div>
  );
}

function Fact({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof MapPin;
  label: string;
  value: string;
}) {
  return (
    <div className="min-h-23 rounded-xl border border-white/8 bg-white/[0.025] p-3">
      <Icon aria-hidden="true" className="text-muted-foreground size-3.5" />
      <p className="text-muted-foreground mt-3 text-[10px] tracking-[0.1em] uppercase">
        {label}
      </p>
      <p className="mt-1 text-xs leading-5 text-white/70">{value}</p>
    </div>
  );
}
