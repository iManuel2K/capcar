import { expect, it, vi } from "vitest";
import cleanup, { config } from "../data-retention-cleanup";

const { from, deleteExpiredTripJobs } = vi.hoisted(() => ({
  from: vi.fn(),
  deleteExpiredTripJobs: vi.fn(),
}));
vi.mock("../../../src/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from }),
}));
vi.mock("../../../src/features/trips/trip-jobs", () => ({
  deleteExpiredTripJobs,
}));

it("prunes expired trip jobs and only stale rate-limit windows", async () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-12-14T19:23:00.000Z"));
    const request = { delete: vi.fn(), lt: vi.fn(), abortSignal: vi.fn() };
    from.mockReturnValue(request);
    request.delete.mockReturnValue(request);
    request.lt.mockReturnValue(request);
    request.abortSignal
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: { code: "unavailable" } });
    expect(config.schedule).toBe("23 * * * *");
    await expect(cleanup()).resolves.toMatchObject({ status: 204 });
    expect(deleteExpiredTripJobs).toHaveBeenCalledWith(
      expect.objectContaining({ from }),
      "2026-12-14T19:23:00.000Z",
    );
    expect(from).toHaveBeenCalledWith("api_rate_limits");
    expect(request.lt).toHaveBeenCalledWith(
      "window_start",
      "2026-12-13T19:23:00.000Z",
    );
    await expect(cleanup()).rejects.toThrow(
      "Scheduled data retention cleanup failed",
    );
  } finally {
    vi.useRealTimers();
  }
});
