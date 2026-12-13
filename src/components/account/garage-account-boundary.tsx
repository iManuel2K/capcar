"use client";

import { MotionLoader as LoaderCircle } from "@/components/ui/motion-loader";
import { GarageSyncNotice, type SyncState } from "./garage-sync-notice";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  applyLocalSnapshot,
  clearLocalSnapshot,
  collectLocalSnapshot,
  garageStorageEvents,
  snapshotsMatch,
  type LocalSnapshot,
  snapshotKeys,
} from "@/features/sync/local-snapshot";
import { decideInitialSnapshot } from "@/features/sync/snapshot-reconciliation";
import {
  readGarageCloudSnapshot,
  syncGarageSnapshot,
} from "@/features/sync/garage-cloud-sync";
import {
  readGarageSyncBase,
  rememberGarageSyncBase,
} from "@/features/sync/garage-sync-base";
import { mergeGarageSnapshots } from "@/features/sync/merge-garage-snapshots";
import {
  markGarageChanged,
  markGarageSynced,
  readSyncMetadata,
} from "@/features/sync/sync-metadata";
import { createSerialTask } from "@/features/sync/serial-task";
import { createClient } from "@/lib/supabase/client";

export const ACTIVE_GARAGE_USER_KEY = "capcar.active-garage-user.v1";
const GarageAccountContext = createContext({ configured: false, userId: "" });
export const useGarageAccount = () => useContext(GarageAccountContext);

export function GarageAccountBoundary({
  configured,
  allowGuest = false,
  children,
}: {
  configured: boolean;
  allowGuest?: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const guestAllowed = allowGuest || pathname === "/garage/new";
  const [ready, setReady] = useState(!configured);
  const [userId, setUserId] = useState("");
  const [error, setError] = useState("");
  const [syncState, setSyncState] = useState<SyncState>(
    configured ? "loading" : "offline",
  );
  const base = useRef<LocalSnapshot | undefined>(undefined);
  const [serializeUpload] = useState(createSerialTask);
  const applyingSnapshot = useRef(false);
  const uploadTimer = useRef<number | undefined>(undefined);

  const installSnapshot = useCallback((snapshot: LocalSnapshot) => {
    applyingSnapshot.current = true;
    try {
      // Only replace keys that actually changed and notify mounted garage views.
      for (const key of snapshotKeys) {
        const value = snapshot.data[key];
        if (value === undefined) window.localStorage.removeItem(key);
        else if (window.localStorage.getItem(key) !== value) {
          window.localStorage.setItem(key, value);
        }
      }
      garageStorageEvents.forEach((name) =>
        window.dispatchEvent(new Event(name)),
      );
    } finally {
      applyingSnapshot.current = false;
    }
  }, []);

  const upload = useCallback(
    (activeUserId: string, pendingOnly = false) =>
      serializeUpload(async () => {
        const storage = window.localStorage;
        const canWrite = () =>
          storage.getItem(ACTIVE_GARAGE_USER_KEY) === activeUserId;
        try {
          if (!canWrite()) return false;
          if (!navigator.onLine) {
            setSyncState("offline");
            return false;
          }

          const local = collectLocalSnapshot(storage);
          const baseline = base.current;
          if (pendingOnly && baseline && snapshotsMatch(local, baseline))
            return true;

          setSyncState("saving");
          const result = await syncGarageSnapshot({
            client: createClient(),
            userId: activeUserId,
            base: baseline,
            local,
            canWrite,
          });

          if (!result || !canWrite()) return false;
          const current = collectLocalSnapshot(storage);
          const pending = !snapshotsMatch(current, local);
          const next = pending
            ? mergeGarageSnapshots(local, current, result.snapshot).snapshot
            : result.snapshot;
          if (!snapshotsMatch(current, next)) installSnapshot(next);
          base.current = result.snapshot;
          await rememberGarageSyncBase(activeUserId, result.snapshot);
          if (!canWrite()) return false;
          setError("");
          if (!snapshotsMatch(collectLocalSnapshot(storage), result.snapshot)) {
            setSyncState("unsaved");
            return false;
          }
          markGarageSynced(activeUserId, storage);
          setSyncState(result.conflict ? "conflict" : "synced");
          return true;
        } catch (caught) {
          if (!canWrite()) return false;
          setError(
            caught instanceof Error
              ? caught.message
              : "Garage sync failed. Your changes remain on this device.",
          );
          setSyncState(navigator.onLine ? "error" : "offline");
          return false;
        }
      }),
    [installSnapshot, serializeUpload],
  );

  useEffect(() => {
    if (!configured) return;

    let cancelled = false;
    let initializing = false;
    let needsInitialization = true;

    async function initialize() {
      if (initializing || !needsInitialization) return;
      initializing = true;
      try {
        const client = createClient();
        const { data, error: authError } = await client.auth.getUser();
        if (!data.user) {
          if (authError && authError.name !== "AuthSessionMissingError")
            throw authError;
          if (cancelled) return;
          needsInitialization = false;
          const hasAccountSnapshot =
            allowGuest && Boolean(localStorage.getItem(ACTIVE_GARAGE_USER_KEY));
          if (!guestAllowed || hasAccountSnapshot) {
            router.replace(
              `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`,
            );
            return;
          }
          setReady(true);
          return;
        }

        const activeUserId = data.user.id;
        const previousUserId = window.localStorage.getItem(
          ACTIVE_GARAGE_USER_KEY,
        );
        const baseline =
          previousUserId === activeUserId
            ? await readGarageSyncBase(activeUserId)
            : undefined;
        const remote = await readGarageCloudSnapshot(client, activeUserId);
        if (cancelled) return;

        const local = collectLocalSnapshot(window.localStorage);
        const metadata = readSyncMetadata(window.localStorage);
        const decision = baseline
          ? !snapshotsMatch(local, baseline)
            ? "use-local"
            : remote
              ? "use-remote"
              : "empty"
          : decideInitialSnapshot({
              currentUserId: activeUserId,
              previousUserId,
              local,
              remote: remote?.snapshot,
              localChangedAt:
                metadata?.userId === activeUserId
                  ? metadata.changedAt
                  : undefined,
              remoteUpdatedAt: remote?.updatedAt,
            });

        if (decision === "use-local") {
          base.current = baseline;
        } else {
          const snapshot =
            decision === "use-remote" && remote
              ? remote.snapshot
              : { ...local, data: {} };
          installSnapshot(snapshot);
          base.current = snapshot;
          markGarageSynced(activeUserId, window.localStorage);
        }

        window.localStorage.setItem(ACTIVE_GARAGE_USER_KEY, activeUserId);
        needsInitialization = false;
        setError("");
        setUserId(activeUserId);
        setReady(true);
        setSyncState(decision === "use-local" ? "unsaved" : "synced");

        if (decision === "use-local") await upload(activeUserId);
        else if (base.current)
          await rememberGarageSyncBase(activeUserId, base.current);
      } catch (caught) {
        applyingSnapshot.current = false;
        if (!cancelled) {
          setError(
            caught instanceof Error ? caught.message : "Garage sync failed.",
          );
          setSyncState("error");
          setReady(true);
        }
      } finally {
        initializing = false;
      }
    }

    void initialize();
    window.addEventListener("online", initialize);
    return () => {
      cancelled = true;
      window.removeEventListener("online", initialize);
    };
  }, [configured, router, upload, allowGuest, guestAllowed, installSnapshot]);

  useEffect(() => {
    if (!configured || !ready || !userId) return;

    function scheduleUpload() {
      if (applyingSnapshot.current) return;
      markGarageChanged(userId, window.localStorage);
      setSyncState(navigator.onLine ? "unsaved" : "offline");
      if (uploadTimer.current) window.clearTimeout(uploadTimer.current);
      uploadTimer.current = window.setTimeout(() => void upload(userId), 800);
    }

    function handleStorage(event: StorageEvent) {
      if (event.key && !snapshotKeys.some((key) => key === event.key)) return;
      scheduleUpload();
    }

    function flushWhenHidden() {
      if (document.visibilityState === "hidden") void upload(userId, true);
    }

    function handleOnline() {
      void upload(userId);
    }

    function handleOffline() {
      setSyncState("offline");
    }

    garageStorageEvents.forEach((eventName) =>
      window.addEventListener(eventName, scheduleUpload),
    );
    window.addEventListener("storage", handleStorage);
    window.addEventListener("online", handleOnline);
    window.addEventListener("focus", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("pagehide", flushWhenHidden);
    document.addEventListener("visibilitychange", flushWhenHidden);

    return () => {
      if (uploadTimer.current) window.clearTimeout(uploadTimer.current);
      garageStorageEvents.forEach((eventName) =>
        window.removeEventListener(eventName, scheduleUpload),
      );
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("focus", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("pagehide", flushWhenHidden);
      document.removeEventListener("visibilitychange", flushWhenHidden);
    };
  }, [configured, ready, upload, userId]);

  if (!ready) {
    return (
      <div className="grid min-h-[60dvh] place-items-center text-center">
        <div>
          <LoaderCircle className="mx-auto size-7" />
          <p className="text-muted-foreground mt-4 text-sm">
            Loading your garage…
          </p>
        </div>
      </div>
    );
  }

  return (
    <GarageAccountContext.Provider value={{ configured, userId }}>
      {configured && userId && (
        <GarageSyncNotice
          key={syncState}
          state={syncState}
          error={error}
          onRetry={() => void upload(userId)}
        />
      )}
      {!configured || userId || (guestAllowed && !error) ? (
        children
      ) : (
        <p role="alert" className="p-6 text-white/70">
          {error || "Please sign in to open your private garage."}
        </p>
      )}
    </GarageAccountContext.Provider>
  );
}
