"use client";

import { useState } from "react";
import Link from "next/link";

function requestPair(action: "prepare" | "complete", nonce: string) {
  return new Promise<{ ok: boolean; hash?: string }>((resolve) => {
    function cleanup() {
      window.clearTimeout(timeout);
      window.removeEventListener("message", listener);
    }
    function listener(event: MessageEvent) {
      if (
        event.source !== window ||
        event.origin !== window.location.origin ||
        event.data?.channel !== "capcar-clipper-pair-reply" ||
        event.data?.action !== action ||
        event.data?.nonce !== nonce
      )
        return;
      cleanup();
      resolve({
        ok: event.data.ok === true,
        hash:
          typeof event.data.hash === "string" &&
          /^[a-f0-9]{64}$/.test(event.data.hash)
            ? event.data.hash
            : undefined,
      });
    }
    const timeout = window.setTimeout(
      () => {
        cleanup();
        resolve({ ok: false });
      },
      action === "complete" ? 14000 : 3500,
    );
    window.addEventListener("message", listener);
    window.postMessage(
      { channel: "capcar-clipper-pair", action, nonce },
      window.location.origin,
    );
  });
}

export function ClipperPairing({ authenticated }: { authenticated: boolean }) {
  const [garage, setGarage] = useState(false);
  const [ai, setAi] = useState(false);
  const [research, setResearch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [status, setStatus] = useState("");
  async function connect() {
    setBusy(true);
    setStatus("Checking the extension connection…");
    try {
      const nonce = new URLSearchParams(window.location.hash.slice(1)).get(
        "pair",
      );
      if (!nonce || !/^[a-f0-9-]{36}$/i.test(nonce))
        throw Error("Open this page from the extension to connect.");
      const ready = await requestPair("prepare", nonce);
      if (!ready.ok || !ready.hash)
        throw Error(
          "Connection request expired or this isn't the original tab. Open the request again from the extension.",
        );
      const response = await fetch("/api/clipper/account", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "pair",
          hash: ready.hash,
          garageAccess: garage,
          aiAccess: ai,
          researchAccess: research,
        }),
      });
      if (!response.ok)
        throw Error(
          "CapCar could not approve the request. Sign in and try again.",
        );
      const result = await requestPair("complete", nonce);
      if (!result.ok)
        throw Error(
          "The new connection was approved, but the browser could not confirm it. Start again from the extension or use a connection code.",
        );
      setStatus(
        "Connected. Reopen Offer Clipper to save offers from any supported listing.",
      );
      setDone(true);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not connect.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="border-border bg-card space-y-4 rounded-xl border p-5">
      {!authenticated ? (
        <p>
          <a
            className="underline"
            href="/login"
            target="_blank"
            rel="noopener noreferrer"
          >
            Sign in to CapCar in a new tab ↗
          </a>
          , then return here and reload this connection page.
        </p>
      ) : !done ? (
        <>
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1"
              checked={garage}
              disabled={busy}
              onChange={(e) => setGarage(e.target.checked)}
            />{" "}
            Allow access to my garage for fitment and build planning
          </label>
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1"
              checked={ai}
              disabled={busy}
              onChange={(e) => setAi(e.target.checked)}
            />{" "}
            Allow Parts Lens to use my connected AI when I approve a scan
          </label>
          <label className="flex min-h-11 items-start gap-3">
            <input
              type="checkbox"
              className="mt-1"
              checked={research}
              disabled={busy}
              onChange={(e) => setResearch(e.target.checked)}
            />{" "}
            Allow private wishlist, optional search history and build draft sync
          </label>
          <p className="text-muted-foreground text-sm">
            Approving replaces your previous browser connection. This connection
            expires in 30 days.
          </p>
          <button
            type="button"
            className="bg-primary text-primary-foreground rounded-md px-4 py-2 font-semibold disabled:opacity-60"
            disabled={busy}
            onClick={() => void connect()}
          >
            Approve connection
          </button>
        </>
      ) : null}
      <p role="status">{status}</p>
      <Link
        className="text-sm underline"
        href="/marketplace?view=saved#clipper-account"
      >
        Manage connection or use a manual code
      </Link>
    </section>
  );
}
