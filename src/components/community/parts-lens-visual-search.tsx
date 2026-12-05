"use client";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useLocale } from "next-intl";
import { ScanSearch, Search } from "lucide-react";
import type { LensFrame } from "@/features/parts-lens/contracts";
import {
  visualSearchResponseSchema,
  type VisualSearchResponse,
} from "@/features/parts-lens/visual-search-contracts";
import { visualSearchCopy } from "@/features/parts-lens/visual-search-copy";
import { actionClass, fieldClass } from "./community-shell";

const bridgeAttribute = "data-capcar-google-lens-bridge";
function getGoogleBridge() {
  return document.documentElement.getAttribute(bridgeAttribute) === "1";
}
function subscribeGoogleBridge(callback: () => void) {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: [bridgeAttribute],
  });
  return () => observer.disconnect();
}

export function PartsLensVisualSearch({
  owner,
  frames,
}: {
  owner: string;
  frames: LensFrame[];
}) {
  const locale = useLocale(),
    t = visualSearchCopy(locale);
  const [selection, setSelection] = useState<{
    count: number;
    index: number;
  }>();
  const bridgeId = useId();
  const bridge = useSyncExternalStore(
    subscribeGoogleBridge,
    getGoogleBridge,
    () => false,
  );
  const [googleState, setGoogleState] = useState<{
    image: string;
    status: "pending" | "opened" | "unavailable" | "copied" | "copy-failed";
  }>();
  const googleRequest = useRef<{
    image: string;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const [consented, setConsented] = useState("");
  const [state, setState] = useState<{
    image: string;
    pending?: boolean;
    error?: string;
    result?: VisualSearchResponse;
  }>();
  const abort = useRef<AbortController | null>(null);
  const selected =
    selection?.count === frames.length
      ? Math.min(selection.index, frames.length - 1)
      : frames.length - 1;
  const image = frames[selected]?.image ?? "";
  const current = state?.image === image ? state : undefined;
  const googleCurrent =
    googleState?.image === image ? googleState.status : undefined;
  useEffect(() => {
    function receive(event: MessageEvent) {
      if (
        event.source !== window ||
        event.origin !== window.location.origin ||
        event.data?.type !== "capcar-google-lens-status" ||
        event.data.id !== bridgeId ||
        !["opened", "unavailable"].includes(event.data.status) ||
        !googleRequest.current
      )
        return;
      const request = googleRequest.current;
      clearTimeout(request.timer);
      googleRequest.current = null;
      setGoogleState({ image: request.image, status: event.data.status });
    }
    window.addEventListener("message", receive);
    return () => {
      window.removeEventListener("message", receive);
      if (googleRequest.current) clearTimeout(googleRequest.current.timer);
      googleRequest.current = null;
    };
  }, [bridgeId]);
  function googleSearch() {
    if (!image || !getGoogleBridge() || googleRequest.current) return;
    setGoogleState({ image, status: "pending" });
    googleRequest.current = {
      image,
      timer: setTimeout(() => {
        googleRequest.current = null;
        setGoogleState({ image, status: "unavailable" });
      }, 10000),
    };
  }
  async function copySelected() {
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined")
        throw new Error("Clipboard unavailable");
      const png = new Promise<Blob>((resolve, reject) => {
        const photo = new Image();
        photo.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = photo.naturalWidth;
          canvas.height = photo.naturalHeight;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            reject(new Error("Canvas unavailable"));
            return;
          }
          ctx.drawImage(photo, 0, 0);
          canvas.toBlob(
            (blob) =>
              blob ? resolve(blob) : reject(new Error("Image unavailable")),
            "image/png",
          );
        };
        photo.onerror = reject;
        photo.src = image;
      });
      // Begin the clipboard write during the actual click; no clipboard reads.
      void png.catch(() => {});
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": png }),
      ]);
      setGoogleState({ image, status: "copied" });
    } catch {
      setGoogleState({ image, status: "copy-failed" });
    }
  }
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
    <section
      data-capcar-lens-panel
      className="border-foreground/15 mt-4 rounded-xl border p-3"
    >
      <h4 className="flex items-center gap-2 py-2 font-semibold">
        <Search size={17} aria-hidden="true" />
        {t.title}
      </h4>
      <div className="mt-2 space-y-3">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- bounded local preview */}
          <img
            src={image}
            data-capcar-lens-preview=""
            alt={`${t.image} ${selected + 1}`}
            className="size-16 rounded-lg bg-black object-contain"
          />
          <label className="min-w-0 flex-1 text-sm">
            {t.image}
            <select
              className={fieldClass}
              disabled={googleState?.status === "pending"}
              value={selected}
              onChange={(e) => {
                setSelection({
                  count: frames.length,
                  index: Number(e.target.value),
                });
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
        <div className="space-y-2">
          <button
            type="button"
            data-capcar-google-lens={bridgeId}
            className="bg-primary text-primary-foreground flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50"
            disabled={!bridge || googleState?.status === "pending"}
            onClick={googleSearch}
          >
            <ScanSearch size={18} aria-hidden="true" />
            {googleCurrent === "pending" ? t.googlePending : t.google}
          </button>
          <p className="text-muted-foreground text-xs">{t.handoff}</p>
          {!bridge && (
            <div className="space-y-1 text-sm">
              <p>{t.bridgeMissing}</p>
              <a
                className="text-primary inline-flex min-h-11 items-center underline"
                href="/extensions/capcar-offer-clipper.zip"
              >
                {t.install}
              </a>
            </div>
          )}
          <p
            role="status"
            aria-live="polite"
            className="text-muted-foreground text-sm"
          >
            {googleCurrent === "pending"
              ? t.googlePending
              : googleCurrent === "opened"
                ? t.googleOpened
                : googleCurrent === "unavailable"
                  ? t.googleFailed
                  : googleCurrent === "copied"
                    ? t.copied
                    : googleCurrent === "copy-failed"
                      ? t.copyFailed
                      : ""}
          </p>
          <details className="border-foreground/15 rounded-lg border p-2">
            <summary className="cursor-pointer py-2 text-sm font-medium">
              {t.manual}
            </summary>
            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                className={actionClass}
                onClick={() => void copySelected()}
              >
                {t.copy}
              </button>
              <a
                className={`${actionClass} inline-flex items-center`}
                download="capcar-part.jpg"
                href={image}
              >
                {t.download}
              </a>
              <a
                className={`${actionClass} inline-flex items-center`}
                href="https://www.google.com/imghp?hl=en"
                target="_blank"
                rel="noopener noreferrer"
              >
                {t.manualGoogle} ↗
              </a>
            </div>
          </details>
        </div>
        <details className="border-foreground/15 space-y-3 border-t pt-2">
          <summary className="cursor-pointer py-2 font-medium">
            {t.search}
          </summary>
          <p className="text-muted-foreground text-sm">{t.intro}</p>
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
        </details>
      </div>
    </section>
  );
}
