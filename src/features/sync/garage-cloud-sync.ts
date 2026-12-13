import type { createClient } from "@/lib/supabase/client";
import {
  hasSnapshotData,
  localSnapshotSchema,
  snapshotsMatch,
  type LocalSnapshot,
} from "./local-snapshot";
import { mergeGarageSnapshots } from "./merge-garage-snapshots";

type Client = ReturnType<typeof createClient>;

export async function readGarageCloudSnapshot(client: Client, userId: string) {
  const { data, error } = await client
    .from("garage_snapshots")
    .select("payload, updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return undefined;

  const parsed = localSnapshotSchema.safeParse(data.payload);
  if (!parsed.success) {
    throw new Error(
      "The cloud snapshot could not be validated. Your device data was left unchanged.",
    );
  }

  return { snapshot: parsed.data, updatedAt: data.updated_at as string };
}

export async function syncGarageSnapshot({
  client,
  userId,
  base,
  local,
  canWrite,
}: {
  client: Client;
  userId: string;
  base: LocalSnapshot | undefined;
  local: LocalSnapshot;
  canWrite: () => boolean;
}) {
  for (let attempt = 0; attempt < 4; attempt++) {
    if (!canWrite()) return undefined;
    const remote = await readGarageCloudSnapshot(client, userId);
    if (!canWrite()) return undefined;

    if (!remote && base && hasSnapshotData(base)) {
      // The cloud garage was deleted while this device still had a copy.
      return {
        snapshot: { ...local, data: {} },
        conflict: !snapshotsMatch(base, local),
      };
    }

    const result = remote
      ? mergeGarageSnapshots(base, local, remote.snapshot)
      : { snapshot: local, conflict: false };
    if (remote && snapshotsMatch(result.snapshot, remote.snapshot))
      return result;
    if (!remote && !hasSnapshotData(result.snapshot)) return result;

    const updatedAt = new Date(
      Math.max(Date.now(), remote ? Date.parse(remote.updatedAt) + 1 : 0),
    ).toISOString();
    if (remote) {
      const { data, error } = await client
        .from("garage_snapshots")
        .update({ payload: result.snapshot, updated_at: updatedAt })
        .eq("user_id", userId)
        .eq("updated_at", remote.updatedAt)
        .select("user_id")
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (data) return result;
    } else {
      const { error } = await client.from("garage_snapshots").insert({
        user_id: userId,
        payload: result.snapshot,
        updated_at: updatedAt,
      });
      if (!error) return result;
      if (error.code !== "23505") throw new Error(error.message);
    }
  }

  throw new Error(
    "Another device is still saving. Your changes remain here. Try again.",
  );
}
