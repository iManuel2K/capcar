import type { SupabaseClient } from "@supabase/supabase-js";
import { localSnapshotSchema } from "@/features/sync/local-snapshot";
import { readVehicles } from "@/features/vehicles/vehicle-storage";
import { readBuildState } from "@/features/builds/build-storage";
import { retailVehicleSchema } from "./retail-contracts";
import type { CloudClip } from "./clipper-account-contract";
import { ebayOfferIdentity } from "./retail-contracts";
import type { BoardEntry } from "./parts-board";

export async function clipperGarage(admin: SupabaseClient, userId: string) {
  const { data, error } = await admin
    .from("garage_snapshots")
    .select("payload")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  const snapshot = localSnapshotSchema.safeParse(data?.payload);
  if (!snapshot.success) return { vehicles: [], builds: [] };
  const storage = { getItem: (key: string) => snapshot.data.data[key] ?? null };
  const vehicles = readVehicles(storage)
    .filter((v) => !v.demoProject)
    .slice(0, 25);
  const buildState = readBuildState(storage);
  return {
    vehicles: vehicles.map((v) => ({
      id: v.id,
      ...retailVehicleSchema.parse(v),
    })),
    builds: buildState.builds
      .filter(
        (b) =>
          vehicles.some((v) => v.id === b.vehicleId) && b.status !== "complete",
      )
      .slice(0, 40)
      .map((b) => ({
        id: b.id,
        vehicleId: b.vehicleId,
        name: b.name,
        budget: b.budget,
        items: buildState.items
          .filter(
            (i) =>
              i.buildId === b.id &&
              i.status === "planned" &&
              !i.workbench?.purchase,
          )
          .slice(0, 30)
          .map((i) => ({
            id: i.id,
            title: i.title,
            estimatedCost: i.estimatedCost,
            estimatedCostKnown: i.estimatedCostKnown !== false,
          })),
      })),
  };
}
export function clipperCost(
  entry: Pick<BoardEntry, "price" | "shipping">,
  extra: number | null | undefined,
) {
  return {
    known:
      Math.round((entry.price + (entry.shipping ?? 0) + (extra ?? 0)) * 100) /
      100,
    complete: entry.shipping !== null && extra !== null && extra !== undefined,
  };
}
export function listingChecks(
  clip: Pick<CloudClip, "entry" | "extra_costs">,
  partNumber: string,
  comparison: { price: number; currency: string }[] = [],
) {
  const { entry } = clip;
  const checks: string[] = [];
  if (!partNumber.trim())
    checks.push(
      "Exact manufacturer part number missing. Ask the seller for the number and a clear label photo.",
    );
  if (!entry.condition || /unknown|not specified/i.test(entry.condition))
    checks.push(
      "Condition not recorded. Request current photos, damage and repair history, and what is actually included.",
    );
  if (
    /wheel|rim|alloy|spacer|brake|suspension|spring|splitter|light|lamp|exhaust/i.test(
      entry.title,
    )
  )
    checks.push(
      "For road use, confirm any applicable part approval and vehicle-specific documentation with a qualified specialist; appearance alone is insufficient.",
    );
  if (entry.shipping === null)
    checks.push("Shipping cost unknown. Confirm delivery to your destination.");
  if (clip.extra_costs == null)
    checks.push(
      "Additional charges unknown. Confirm taxes, import charges and other fees at checkout.",
    );
  checks.push(
    "Ask about condition, damage, included hardware and returns. Confirm fitment before paying.",
  );
  const comparable = comparison
    .filter((item) => item.currency === entry.currency && item.price > 0)
    .map((i) => i.price)
    .sort((a, b) => a - b);
  if (
    comparable.length >= 5 &&
    entry.price < 0.5 * comparable[Math.floor(comparable.length / 2)]
  )
    checks.push(
      "The item price is more than 50% below the median of this search's comparable-currency offers. Verify the exact part and condition; this does not establish fraud.",
    );
  return checks;
}
export function clipperCanWatch(entry: BoardEntry) {
  return Boolean(
    ebayOfferIdentity(entry.url) ||
    (entry.provider === "partner" &&
      entry.providerItemId &&
      entry.observation === "provider"),
  );
}
