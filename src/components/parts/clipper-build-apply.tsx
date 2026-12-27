"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  GarageAccountBoundary,
  useGarageAccount,
  ACTIVE_GARAGE_USER_KEY,
} from "@/components/account/garage-account-boundary";
import { saveBoardBuildQuote } from "@/features/retail/save-board-build-quote";
import { announceBuildChange, getBuild } from "@/features/builds/build-storage";
import type { CloudClip } from "@/features/retail/clipper-account-contract";
import { actionClass } from "@/components/community/community-shell";
function ConfirmQuote({
  clip,
  onDone,
}: {
  clip: CloudClip;
  onDone: () => void;
}) {
  const t = useTranslations("MarketplaceTools");
  const account = useGarageAccount();
  const [status, setStatus] = useState<"applied" | "failed">();
  function apply() {
    try {
      if (
        !clip.build_target ||
        !account.userId ||
        localStorage.getItem(ACTIVE_GARAGE_USER_KEY) !== account.userId
      )
        throw Error();
      const target = clip.build_target;
      // Queue eligibility may have changed since the extension selected this build.
      const build = getBuild(target.buildId, window.localStorage);
      if (!build || build.status === "complete")
        throw new Error("Choose an active build.");
      saveBoardBuildQuote(
        clip.entry,
        target.vehicleId,
        target.buildId,
        target.itemId,
        false,
        window.localStorage,
        clip.extra_costs,
      );
      announceBuildChange();
      setStatus("applied");
    } catch {
      setStatus("failed");
    }
  }
  return (
    <div className="space-y-2">
      <p className="text-muted-foreground text-sm">
        {t("clipperBuildConfirmHelp")}
      </p>
      <button
        type="button"
        onClick={apply}
        className={actionClass}
        disabled={status === "applied" || !account.userId}
      >
        {t("clipperBuildApply")}
      </button>
      {status && (
        <p role="status" className="text-sm">
          {t(
            status === "applied" ? "clipperBuildApplied" : "clipperBuildFailed",
          )}
        </p>
      )}
      {status === "applied" && clip.build_target && (
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/garage/${encodeURIComponent(clip.build_target.vehicleId)}/builds/${encodeURIComponent(clip.build_target.buildId)}/parts`}
            className={actionClass + " inline-flex items-center"}
          >
            {t("openBuild")}
          </Link>
          <button type="button" onClick={onDone} className={actionClass}>
            {t("clipperBuildClear")}
          </button>
        </div>
      )}
    </div>
  );
}
export function ClipperBuildApply({
  clip,
  configured,
  onDone,
}: {
  clip: CloudClip;
  configured: boolean;
  onDone: () => void;
}) {
  const t = useTranslations("MarketplaceTools");
  const [open, setOpen] = useState(false);
  return (
    <div className="border-primary/30 space-y-2 rounded-xl border p-3">
      <p className="text-sm font-semibold">{t("clipperBuildQueued")}</p>
      {!open ? (
        <button
          type="button"
          className={actionClass}
          onClick={() => setOpen(true)}
        >
          {t("clipperBuildReview")}
        </button>
      ) : (
        <GarageAccountBoundary configured={configured}>
          <ConfirmQuote clip={clip} onDone={onDone} />
        </GarageAccountBoundary>
      )}
      <button
        type="button"
        className="min-h-11 text-sm underline"
        onClick={onDone}
      >
        {t("clipperBuildDismiss")}
      </button>
    </div>
  );
}
