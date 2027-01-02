"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { ZodError } from "zod";
import { useLocale } from "next-intl";
import { isAppLocale } from "@/i18n/config";
import {
  setupFields,
  validationCopy,
  type SetupField,
} from "@/features/onboarding/validation-copy";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CarFront,
  Wrench,
  Map,
  SlidersHorizontal,
  LockKeyhole,
} from "lucide-react";
import { useGarageAccount } from "@/components/account/garage-account-boundary";
import { VehicleArt } from "./vehicle-art";
import { useGarageCopy } from "@/features/onboarding/use-garage-copy";
import {
  draftKey,
  emptyOnboardingDraft,
  ONBOARDING_EVENT,
  onboardingVehicleInput,
  readOnboardingDraft,
  saveOnboarding,
  type OnboardingDraft,
  type GarageGoal,
} from "@/features/onboarding/onboarding";
import {
  garageCarCatalog,
  garageCarCoverage,
  searchGarageCars,
} from "@/features/vehicles/garage-car-catalog";
import { getShowroomExamples } from "@/features/garage/showroom-examples";
import { useVehicles } from "@/features/vehicles/use-vehicles";
import { announceVehicleChange } from "@/features/vehicles/vehicle-storage";
import { announceBuildChange } from "@/features/builds/build-storage";
import { trackAnalytics } from "@/features/analytics/client";
import { preparePassportPhoto } from "@/features/passport/passport-photo";

const GarageShowroomPreview = dynamic(
  () => import("./garage-showroom").then((module) => module.GarageShowroom),
  { ssr: false },
);
const exampleVehicles = getShowroomExamples();

const input =
  "mt-2 min-h-12 w-full rounded-xl border border-white/20 bg-card px-4 text-base text-foreground outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30";
export const garageButton =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/20 px-5 py-3 text-sm font-medium text-foreground transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary disabled:opacity-50";
const primary = `${garageButton.replace("text-foreground", "text-foreground").replace("hover:bg-white/10", "hover:bg-card")} border-foreground bg-background`;
const steps = ["car", "goal", "action", "save"] as const;
const subscribe = () => () => undefined;
export function GarageOnboarding({
  initialGoal,
  returnTo,
  initialVehicleId,
  resumeId,
}: {
  initialGoal?: GarageGoal;
  returnTo?: string;
  initialVehicleId?: string;
  resumeId?: string;
}) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return hydrated ? (
    <OnboardingFlow
      initialGoal={initialGoal}
      returnTo={returnTo}
      initialVehicleId={initialVehicleId}
      resumeId={resumeId}
    />
  ) : (
    <div className="min-h-[65vh] animate-pulse rounded-3xl bg-white/5" />
  );
}

function OnboardingFlow({
  initialGoal,
  returnTo,
  initialVehicleId,
  resumeId,
}: {
  initialGoal?: GarageGoal;
  returnTo?: string;
  initialVehicleId?: string;
  resumeId?: string;
}) {
  const c = useGarageCopy();
  const requestedLocale = useLocale();
  const validation =
    validationCopy[isAppLocale(requestedLocale) ? requestedLocale : "en"];
  const { configured, userId } = useGarageAccount();
  const { vehicles } = useVehicles();
  const [setup, setSetup] = useState<{
    draft: OnboardingDraft;
    resumed: boolean;
  }>(() => {
    try {
      // Explicit handoff only: never import another signed-in account's draft.
      if (
        userId &&
        resumeId &&
        localStorage.getItem("capcar.onboarding-auth-handoff") === resumeId
      ) {
        const guest = readOnboardingDraft(localStorage, null);
        if (guest?.id === resumeId) return { draft: guest, resumed: true };
      }
      const own = readOnboardingDraft(localStorage, userId || null);
      if (own) return { draft: own, resumed: true };
    } catch {
      /* Storage errors are shown when saving. */
    }
    // Only seed a new draft. Restored progress and explicit auth handoffs win.
    const initial = { ...emptyOnboardingDraft(), goal: initialGoal };
    const vehicle =
      (userId || !configured) &&
      vehicles.find((entry) => entry.id === initialVehicleId);
    return {
      draft: vehicle
        ? {
            ...initial,
            existingVehicleId: vehicle.id,
            make: vehicle.make,
            model: vehicle.model,
            productionYear: String(vehicle.productionYear),
            platform: vehicle.platform,
            goal: vehicle.garageGoal,
            step: "goal",
          }
        : initial,
      resumed: false,
    };
  });
  const { draft, resumed } = setup;
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<SetupField, string>>
  >({});
  const [validationAttempt, setValidationAttempt] = useState(0);
  const errorSummary = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (validationAttempt) errorSummary.current?.focus();
  }, [validationAttempt]);
  function invalid(fields: SetupField[]) {
    setError("");
    setFieldErrors(
      Object.fromEntries(
        fields.map((field) => [field, validation.fields[field]]),
      ),
    );
    setValidationAttempt((value) => value + 1);
  }
  function focusField(field: SetupField) {
    const element = document.getElementById(`setup-${field}`);
    const details = element?.closest("details");
    if (details) details.open = true;
    element?.focus();
  }
  function fieldFeedback(field: SetupField) {
    return fieldErrors[field] ? (
      <span
        id={`setup-${field}-error`}
        className="mt-2 block text-sm leading-6 text-red-100"
      >
        {fieldErrors[field]}
      </span>
    ) : null;
  }
  const [busy, setBusy] = useState(false);
  const [example, setExample] = useState(false);
  const [savedPath, setSavedPath] = useState("");
  // A restored draft was already started; the ID remains local and is never sent.
  const countedStart = useRef<string | null>(resumed ? draft.id : null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const leaving = useRef(false);
  const draftRef = useRef(draft);
  const saving = useRef(false);
  const authenticated = Boolean(userId) || !configured;

  useEffect(() => {
    draftRef.current = draft;
    try {
      localStorage.setItem(draftKey(userId || null), JSON.stringify(draft));
      if (
        userId &&
        resumeId === draft.id &&
        localStorage.getItem("capcar.onboarding-auth-handoff") === resumeId
      ) {
        localStorage.removeItem("capcar.onboarding-auth-handoff");
        localStorage.removeItem(draftKey(null));
      }
    } catch {
      /* Explicit actions report storage errors without blocking typing. */
    }
  }, [draft, userId, c.error, resumeId]);
  useEffect(() => {
    if (countedStart.current === draft.id) return;
    countedStart.current = draft.id;
    trackAnalytics("onboarding_started");
  }, [draft.id]);
  useEffect(() => {
    if (savedPath) return;
    const goal = draftRef.current.goal;
    trackAnalytics("onboarding_step_viewed", {
      step: draft.step,
      ...(goal ? { goal } : {}),
    });
    titleRef.current?.focus();
  }, [draft.step, savedPath]);
  useEffect(() => {
    let interrupted = false;
    const report = () => {
      if (interrupted || leaving.current) return;
      interrupted = true;
      trackAnalytics("onboarding_interrupted", {
        step: draftRef.current.step,
        elapsed_seconds: String(
          Math.min(
            604800,
            Math.max(
              0,
              Math.round((Date.now() - draftRef.current.startedAt) / 1000),
            ),
          ),
        ),
      });
    };
    const visible = () => {
      if (document.visibilityState === "hidden") report();
      else interrupted = false;
    };
    window.addEventListener("pagehide", report);
    document.addEventListener("visibilitychange", visible);
    return () => {
      report();
      window.removeEventListener("pagehide", report);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);

  function update(values: Partial<OnboardingDraft>) {
    const next = { ...draft, ...values };
    setSetup({ draft: next, resumed });
    setError("");
    setFieldErrors((current) =>
      "step" in values || "existingVehicleId" in values
        ? {}
        : Object.fromEntries(
            Object.entries(current).filter(([field]) => !(field in values)),
          ),
    );
    try {
      localStorage.setItem(draftKey(userId || null), JSON.stringify(next));
    } catch {
      setError(c.error);
    }
  }
  function next(step: OnboardingDraft["step"], skip = false) {
    if (draft.step === "car" && !draft.existingVehicleId) {
      try {
        onboardingVehicleInput(draft);
      } catch (failure) {
        const fields =
          failure instanceof ZodError
            ? failure.issues
                .map((issue) => issue.path[0])
                .filter((field): field is SetupField =>
                  setupFields.includes(field as SetupField),
                )
            : ["make" as const];
        invalid([...new Set(fields)]);
        return;
      }
    }
    if (
      draft.step === "action" &&
      !skip &&
      (draft.title.trim().length < 2 ||
        draft.title.trim().length > 100 ||
        (draft.estimate !== "" &&
          (!/^\d+$/.test(draft.estimate) || Number(draft.estimate) > 1000000)))
    ) {
      const fields: SetupField[] = [];
      if (draft.title.trim().length < 2 || draft.title.trim().length > 100)
        fields.push("title");
      if (
        draft.estimate !== "" &&
        (!/^\d+$/.test(draft.estimate) || Number(draft.estimate) > 1000000)
      )
        fields.push("estimate");
      invalid(fields);
      return;
    }
    setFieldErrors({});
    trackAnalytics(skip ? "onboarding_skipped" : "onboarding_step_completed", {
      step: draft.step,
      ...(draft.goal ? { goal: draft.goal } : {}),
    });
    update({ step, ...(draft.step === "action" ? { skipAction: skip } : {}) });
  }
  async function photo(file?: File) {
    if (!file) return;
    setBusy(true);
    try {
      update({ photo: await preparePassportPhoto(file) });
    } catch {
      setError(c.photoError);
    } finally {
      setBusy(false);
    }
  }
  function authHandoff() {
    try {
      localStorage.setItem(draftKey(null), JSON.stringify(draft));
      localStorage.setItem("capcar.onboarding-auth-handoff", draft.id);
      leaving.current = true;
      trackAnalytics("onboarding_auth_requested", { step: "save" });
    } catch {
      setError(c.error);
      return false;
    }
    return true;
  }
  function save() {
    if (saving.current) return;
    saving.current = true;
    try {
      const result = saveOnboarding(draft, localStorage, {
        name: c.planName,
        description: c.planDescription,
      });
      announceVehicleChange();
      announceBuildChange();
      window.dispatchEvent(new Event(ONBOARDING_EVENT));
      if (result.newlyActivated) {
        const properties = {
          goal: draft.goal!,
          elapsed_seconds: String(
            Math.min(
              604800,
              Math.max(0, Math.round((Date.now() - draft.startedAt) / 1000)),
            ),
          ),
          action_type:
            draft.goal === "drives"
              ? "drive"
              : draft.goal === "maintain"
                ? "maintenance"
                : "modification",
        };
        trackAnalytics("first_useful_action_completed", properties);
        trackAnalytics("onboarding_activated", properties);
      }
      trackAnalytics("onboarding_step_completed", { step: "save" });
      if (result.carAdded) trackAnalytics("vehicle_added");
      leaving.current = true;
      localStorage.removeItem(draftKey(userId || null));
      let destination = result.record.destination!;
      if (returnTo?.startsWith("/garage/journal?")) {
        const url = new URL(returnTo, location.origin);
        url.searchParams.set("vehicle", result.vehicle.id);
        destination = url.pathname + url.search;
      }
      setSavedPath(destination);
    } catch {
      setError(c.error);
    } finally {
      saving.current = false;
    }
  }
  const preview = (() => {
    try {
      return onboardingVehicleInput(draft);
    } catch {
      return undefined;
    }
  })();
  const coverage = preview
    ? garageCarCoverage({
        ...preview,
        id: "preview",
        createdAt: new Date().toISOString(),
      })
    : undefined;
  const matches = searchGarageCars(query);
  const review = draft.step === "save";
  const nextPath = `/garage/new?resume=${encodeURIComponent(draft.id)}${returnTo ? `&next=${encodeURIComponent(returnTo)}` : ""}`;
  return (
    <div className="mx-auto max-w-6xl pb-24">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link className={garageButton} href="/garage">
          <ArrowLeft className="size-4" />
          {c.save}
        </Link>
        <button
          type="button"
          className={garageButton}
          onClick={() => setExample(!example)}
        >
          {example ? c.exampleClose : c.example}
        </button>
      </div>
      {example ? (
        <section aria-label={c.exampleTitle}>
          <p className="text-primary mb-5 text-sm">{c.exampleHint}</p>
          <GarageShowroomPreview vehicles={exampleVehicles} readOnly />
          <Link className={`${primary} mt-6`} href="/#live-demo">
            {c.exampleOpen}
            <ArrowRight className="size-4" />
          </Link>
        </section>
      ) : savedPath ? (
        <section
          aria-live="polite"
          className="border-primary/30 bg-card rounded-3xl border p-8 sm:p-12"
        >
          <Check className="text-primary size-10" />
          <h1 className="mt-5 text-3xl">{c.saved}</h1>
          <p className="mt-4 text-white/70">{c.savedHint}</p>
          <Link className={`${primary} mt-8`} href={savedPath}>
            {c.openGarage}
            <ArrowRight className="size-4" />
          </Link>
        </section>
      ) : (
        <>
          <ol
            aria-label={c.title}
            className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4"
          >
            {steps.map((step, index) => (
              <li
                key={step}
                aria-current={draft.step === step ? "step" : undefined}
                className={`border-t-2 pt-3 text-xs sm:text-sm ${index <= steps.indexOf(draft.step) ? "border-primary text-foreground" : "text-muted-foreground border-white/15"}`}
              >
                <span className="mr-2">0{index + 1}</span>
                {c[step]}
              </li>
            ))}
          </ol>
          {resumed && <p className="mb-4 text-sm text-white/65">{c.resume}</p>}
          <div className="grid gap-6 lg:grid-cols-[1.3fr_0.7fr]">
            <section className="bg-card min-w-0 rounded-3xl border border-white/15 p-5 sm:p-8">
              <p className="text-primary text-[11px] tracking-[0.14em]">
                {c.eyebrow}
              </p>
              <h1
                ref={titleRef}
                tabIndex={-1}
                className="mt-3 text-3xl font-medium tracking-tight outline-none sm:text-4xl"
              >
                {draft.step === "car"
                  ? c.title
                  : draft.step === "goal"
                    ? c.goalTitle
                    : draft.step === "action"
                      ? c.firstTitle
                      : c.ready}
              </h1>
              <p className="mt-4 text-base leading-7 text-white/75">
                {draft.step === "car"
                  ? c.intro
                  : draft.step === "goal"
                    ? c.goalHint
                    : draft.step === "action"
                      ? c.firstHint
                      : c.readyHint}
              </p>
              {Object.keys(fieldErrors).length > 0 && (
                <div
                  ref={errorSummary}
                  role="alert"
                  tabIndex={-1}
                  aria-labelledby="setup-error-heading"
                  className="mt-6 rounded-xl border border-red-200/40 bg-red-200/5 p-4 focus:outline-2 focus:outline-offset-4 focus:outline-red-200"
                >
                  <h2 id="setup-error-heading" className="font-medium">
                    {validation.errorTitle}
                  </h2>
                  <ul className="mt-2 space-y-1">
                    {Object.entries(fieldErrors).map(([field, message]) => (
                      <li key={field}>
                        <a
                          className="inline-flex min-h-11 items-center text-sm text-red-100 underline underline-offset-4"
                          href={`#setup-${field}`}
                          onClick={(event) => {
                            event.preventDefault();
                            focusField(field as SetupField);
                          }}
                        >
                          {message}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {draft.step === "car" && (
                <form
                  noValidate
                  className="mt-6 space-y-5"
                  onSubmit={(event) => {
                    event.preventDefault();
                    next("goal");
                  }}
                >
                  {authenticated && vehicles.length > 0 && (
                    <label className="block text-sm">
                      {c.existing}
                      <select
                        className={input}
                        value={draft.existingVehicleId ?? ""}
                        onChange={(event) => {
                          const vehicle = vehicles.find(
                            (entry) => entry.id === event.target.value,
                          );
                          if (vehicle)
                            update({
                              existingVehicleId: vehicle.id,
                              make: vehicle.make,
                              model: vehicle.model,
                              productionYear: String(vehicle.productionYear),
                              platform: vehicle.platform,
                              goal: vehicle.garageGoal,
                            });
                          else update({ existingVehicleId: undefined });
                        }}
                      >
                        <option value="">{c.chooseExisting}</option>
                        {vehicles
                          .filter((vehicle) => !vehicle.demoProject)
                          .map((vehicle) => (
                            <option key={vehicle.id} value={vehicle.id}>
                              {vehicle.productionYear} {vehicle.make}{" "}
                              {vehicle.model}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                  {!draft.existingVehicleId && (
                    <>
                      <label className="block text-sm">
                        {c.search}
                        <input
                          className={input}
                          value={query}
                          onChange={(event) => setQuery(event.target.value)}
                          placeholder={c.searchHint}
                          type="search"
                        />
                      </label>
                      <p
                        role="status"
                        className="text-muted-foreground text-sm"
                      >
                        {matches.length} / {garageCarCatalog.length}{" "}
                        {c.catalogCount}
                      </p>
                      <div
                        className="grid max-h-96 gap-2 overflow-y-auto rounded-2xl border border-white/10 p-2 sm:grid-cols-2"
                        aria-label={c.search}
                      >
                        {matches.length === 0 && (
                          <p
                            role="status"
                            className="p-4 text-sm leading-6 text-white/75 sm:col-span-2"
                          >
                            {validation.noMatches}
                          </p>
                        )}
                        {matches.map((car) => (
                          <button
                            type="button"
                            key={car.id}
                            aria-pressed={
                              draft.make === car.make &&
                              draft.model === car.model &&
                              draft.platform === car.platform
                            }
                            className={`hover:border-primary focus-visible:outline-primary rounded-xl border px-3 py-3 text-left text-sm transition focus-visible:outline-2 ${draft.make === car.make && draft.model === car.model && draft.platform === car.platform ? "border-primary bg-primary/10" : "border-white/10"}`}
                            onClick={() =>
                              update({
                                make: car.make,
                                model: car.model,
                                platform: car.platform,
                                productionYear: "",
                                engineCode: "",
                                existingVehicleId: undefined,
                              })
                            }
                          >
                            <strong className="block font-medium">
                              {car.make} {car.model}
                            </strong>
                            <span className="mt-1 block text-xs text-white/60">
                              {car.platform !== "UNKNOWN"
                                ? `${car.platform} · `
                                : ""}
                              {car.years.join("–")}
                              {car.visual ? ` · ${c.visual}` : ""}
                            </span>
                          </button>
                        ))}
                      </div>
                      <p className="text-xs leading-5 text-white/60">
                        {c.catalogHint}
                      </p>
                      <button
                        className="text-primary min-h-11 text-sm underline"
                        type="button"
                        onClick={() => {
                          update({
                            make: "",
                            model: "",
                            productionYear: "",
                            platform: "",
                          });
                          document.getElementById("setup-make")?.focus();
                        }}
                      >
                        {c.manual}
                      </button>
                      <div className="grid gap-4 sm:grid-cols-2">
                        {(["make", "model", "productionYear"] as const).map(
                          (field) => (
                            <label className="block text-sm" key={field}>
                              {c[field === "productionYear" ? "year" : field]}
                              <input
                                id={`setup-${field}`}
                                aria-invalid={Boolean(fieldErrors[field])}
                                aria-describedby={
                                  fieldErrors[field]
                                    ? `setup-${field}-error`
                                    : undefined
                                }
                                required
                                maxLength={field === "productionYear" ? 4 : 40}
                                inputMode={
                                  field === "productionYear"
                                    ? "numeric"
                                    : "text"
                                }
                                className={input}
                                value={draft[field]}
                                onChange={(event) =>
                                  update({ [field]: event.target.value })
                                }
                              />
                              {fieldFeedback(field)}
                            </label>
                          ),
                        )}
                      </div>
                      <details className="rounded-xl border border-white/15 p-4">
                        <summary className="cursor-pointer py-2 text-sm">
                          {c.optional}
                        </summary>
                        <p className="mt-3 text-xs leading-5 text-white/65">
                          {c.optionalHint}
                        </p>
                        <div className="mt-4 grid gap-4 sm:grid-cols-2">
                          {(["platform", "engineCode", "mileage"] as const).map(
                            (field) => (
                              <label className="text-sm" key={field}>
                                {c[field === "engineCode" ? "engine" : field]}
                                <input
                                  id={`setup-${field}`}
                                  aria-invalid={Boolean(fieldErrors[field])}
                                  aria-describedby={
                                    fieldErrors[field]
                                      ? `setup-${field}-error`
                                      : undefined
                                  }
                                  maxLength={
                                    field === "mileage"
                                      ? 7
                                      : field === "platform"
                                        ? 12
                                        : 20
                                  }
                                  inputMode={
                                    field === "mileage" ? "numeric" : "text"
                                  }
                                  className={input}
                                  value={draft[field]}
                                  onChange={(event) =>
                                    update({ [field]: event.target.value })
                                  }
                                />
                                {fieldFeedback(field)}
                              </label>
                            ),
                          )}
                        </div>
                      </details>
                      <label className="block rounded-xl border border-dashed border-white/20 p-4 text-sm">
                        {c.photo}
                        <input
                          className="file:bg-background file:text-foreground mt-3 block w-full text-xs file:mr-3 file:rounded-lg file:border-0 file:px-3 file:py-3"
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          disabled={busy}
                          onChange={(event) => {
                            void photo(event.target.files?.[0]);
                            event.target.value = "";
                          }}
                        />
                        <span className="mt-2 block text-xs leading-5 text-white/60">
                          {c.photoHelp}
                        </span>
                      </label>
                      {draft.photo && (
                        <button
                          className={garageButton}
                          type="button"
                          onClick={() => update({ photo: undefined })}
                        >
                          {c.removePhoto}
                        </button>
                      )}
                    </>
                  )}
                  <button disabled={busy} className={primary} type="submit">
                    {c.continue}
                    <ArrowRight className="size-4" />
                  </button>
                </form>
              )}
              {draft.step === "goal" && (
                <div className="mt-7 space-y-3">
                  {(["maintain", "modify", "drives"] as const).map((goal) => {
                    const Icon =
                      goal === "maintain"
                        ? Wrench
                        : goal === "modify"
                          ? SlidersHorizontal
                          : Map;
                    return (
                      <button
                        type="button"
                        key={goal}
                        aria-pressed={draft.goal === goal}
                        className={`flex min-h-24 w-full items-center gap-4 rounded-2xl border p-4 text-left ${draft.goal === goal ? "border-primary bg-primary/10" : "border-white/15 hover:bg-white/5"}`}
                        onClick={() => {
                          update({
                            goal,
                            title: "",
                            estimate: "",
                            skipAction: false,
                          });
                        }}
                      >
                        <Icon className="text-primary size-6 shrink-0" />
                        <span>
                          <strong className="block font-medium">
                            {c[goal]}
                          </strong>
                          <span className="mt-1 block text-sm text-white/65">
                            {c[`${goal}Hint`]}
                          </span>
                        </span>
                        {draft.goal === goal && (
                          <Check className="ml-auto size-5" />
                        )}
                      </button>
                    );
                  })}
                  <div className="flex flex-wrap gap-3 pt-4">
                    <button
                      className={primary}
                      type="button"
                      disabled={!draft.goal}
                      onClick={() => next("action")}
                    >
                      {c.continue}
                      <ArrowRight className="size-4" />
                    </button>
                    <button
                      className={garageButton}
                      type="button"
                      onClick={() => {
                        trackAnalytics("onboarding_skipped", { step: "goal" });
                        update({
                          goal: undefined,
                          step: "save",
                          skipAction: true,
                        });
                      }}
                    >
                      {c.skip}
                    </button>
                  </div>
                </div>
              )}
              {draft.step === "action" && (
                <form
                  noValidate
                  className="mt-7 space-y-5"
                  onSubmit={(event) => {
                    event.preventDefault();
                    next("save");
                  }}
                >
                  <label className="block text-sm">
                    {draft.goal === "maintain"
                      ? c.task
                      : draft.goal === "modify"
                        ? c.modification
                        : c.drive}
                    <input
                      id="setup-title"
                      aria-invalid={Boolean(fieldErrors.title)}
                      aria-describedby={
                        fieldErrors.title ? "setup-title-error" : undefined
                      }
                      className={input}
                      required
                      minLength={2}
                      maxLength={100}
                      value={draft.title}
                      placeholder={c[`${draft.goal ?? "maintain"}Example`]}
                      onChange={(event) =>
                        update({ title: event.target.value })
                      }
                    />
                    {fieldFeedback("title")}
                  </label>
                  {draft.goal !== "drives" && (
                    <label className="block text-sm">
                      {c.estimate}
                      <input
                        id="setup-estimate"
                        maxLength={12}
                        aria-invalid={Boolean(fieldErrors.estimate)}
                        aria-describedby={
                          fieldErrors.estimate
                            ? "setup-estimate-error"
                            : undefined
                        }
                        className={input}
                        inputMode="numeric"
                        value={draft.estimate}
                        onChange={(event) =>
                          update({ estimate: event.target.value })
                        }
                      />
                      {fieldFeedback("estimate")}
                    </label>
                  )}
                  <p className="text-xs leading-5 text-white/60">
                    {c.budgetHint}
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <button className={primary} type="submit">
                      {c.continue}
                      <ArrowRight className="size-4" />
                    </button>
                    <button
                      className={garageButton}
                      type="button"
                      onClick={() => next("save", true)}
                    >
                      {c.skip}
                    </button>
                  </div>
                </form>
              )}
              {review && (
                <div className="mt-7 space-y-5">
                  <div className="rounded-2xl border border-white/15 p-5">
                    <p className="font-medium">
                      {draft.productionYear} {draft.make} {draft.model}
                    </p>
                    <p className="text-primary mt-2 text-sm">
                      {draft.goal ? c[draft.goal] : c.saveLater}
                    </p>
                    <p className="mt-2 text-sm text-white/70">
                      {draft.skipAction ? c.saveLater : draft.title}
                    </p>
                  </div>
                  {authenticated ? (
                    <button type="button" className={primary} onClick={save}>
                      {c.saveGarage}
                      <Check className="size-4" />
                    </button>
                  ) : (
                    <>
                      <p className="text-sm leading-6 text-white/65">
                        {c.authHint}
                      </p>
                      <Link
                        className={primary}
                        href={`/register?next=${encodeURIComponent(nextPath)}`}
                        onClick={(event) => {
                          if (!authHandoff()) event.preventDefault();
                        }}
                      >
                        {c.createAccount}
                      </Link>
                      <Link
                        className="block min-h-11 py-3 text-sm underline"
                        href={`/login?next=${encodeURIComponent(nextPath)}`}
                        onClick={(event) => {
                          if (!authHandoff()) event.preventDefault();
                        }}
                      >
                        {c.signIn}
                      </Link>
                    </>
                  )}
                </div>
              )}
              {error && (
                <p
                  role="alert"
                  className="mt-5 rounded-xl border border-red-300/30 bg-red-300/10 p-4 text-sm text-red-100"
                >
                  {error}
                </p>
              )}
              <div className="mt-7 flex flex-wrap justify-between gap-3 border-t border-white/10 pt-5">
                {draft.step !== "car" && (
                  <button
                    type="button"
                    className={garageButton}
                    onClick={() =>
                      update({
                        step: steps[Math.max(0, steps.indexOf(draft.step) - 1)],
                      })
                    }
                  >
                    <ArrowLeft className="size-4" />
                    {c.back}
                  </button>
                )}
                <button
                  type="button"
                  className="min-h-11 px-2 text-xs text-white/60 underline"
                  onClick={() => {
                    setSetup({ draft: emptyOnboardingDraft(), resumed: false });
                    setQuery("");
                    setError("");
                    setFieldErrors({});
                  }}
                >
                  {c.restart}
                </button>
              </div>
            </section>
            <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
              <VehicleArt
                compact
                imageUrl={draft.photo}
                label={`${draft.make} ${draft.model}`}
                badge={c.selected}
              />
              <div className="bg-card rounded-2xl border border-white/15 p-5">
                <CarFront className="text-primary size-5" />
                <h2 className="mt-3 text-xl">
                  {draft.make || "CapCar"} {draft.model}
                </h2>
                <p className="mt-3 text-sm leading-6 text-white/70">
                  {draft.step === "car"
                    ? c.personalValue
                    : draft.step === "goal"
                      ? c.goalValue
                      : c.actionValue}
                </p>
                {coverage && (
                  <div
                    aria-live="polite"
                    className="mt-4 space-y-2 text-xs text-white/65"
                  >
                    <p>
                      {coverage.checks} {c.checks}
                    </p>
                    <p>
                      {coverage.problems} {c.problems}
                    </p>
                    <p>
                      {coverage.parts} {c.parts}
                    </p>
                    {!coverage.checks &&
                      !coverage.problems &&
                      !coverage.parts && (
                        <p className="leading-5">{c.noCoverage}</p>
                      )}
                  </div>
                )}
              </div>
              <p className="flex gap-2 px-2 text-xs leading-5 text-white/60">
                <LockKeyhole className="size-4 shrink-0" />
                {c.authHint}
              </p>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
