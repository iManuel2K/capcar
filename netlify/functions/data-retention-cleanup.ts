import { createAdminClient } from "../../src/lib/supabase/admin";
import { deleteExpiredTripJobs } from "../../src/features/trips/trip-jobs";

const dayMs = 24 * 60 * 60 * 1000;

export default async function dataRetentionCleanup() {
  const admin = createAdminClient();
  const now = new Date();
  const rateLimitCutoff = new Date(now.getTime() - dayMs).toISOString();
  const [tripJobs, rateLimits] = await Promise.allSettled([
    deleteExpiredTripJobs(admin, now.toISOString()),
    admin
      .from("api_rate_limits")
      .delete()
      .lt("window_start", rateLimitCutoff)
      .abortSignal(AbortSignal.timeout(5000)),
  ]);
  if (
    tripJobs.status === "rejected" ||
    rateLimits.status === "rejected" ||
    rateLimits.value.error
  ) {
    throw new Error("Scheduled data retention cleanup failed");
  }
  return new Response(null, { status: 204 });
}

export const config = { schedule: "23 * * * *" };
