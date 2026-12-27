import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ACTIVE_GARAGE_USER_KEY } from "@/components/account/garage-account-boundary";
import {
  BUILD_STORAGE_KEY,
  createStarterBuild,
  readBuildState,
  updateBuildStatus,
} from "@/features/builds/build-storage";
import {
  cloudClipSchema,
  makeCloudClip,
} from "@/features/retail/clipper-account-contract";
import { ClipperBuildApply } from "./clipper-build-apply";

// The account has already authenticated and loaded its local garage fixture.
vi.mock("@/components/account/garage-account-boundary", async (original) => ({
  ...(await original<
    typeof import("@/components/account/garage-account-boundary")
  >()),
  GarageAccountBoundary: ({ children }: { children: ReactNode }) => children,
  useGarageAccount: () => ({ configured: true, userId: "test-owner" }),
}));

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(ACTIVE_GARAGE_USER_KEY, "test-owner");
});
afterEach(cleanup);

it("does not apply a queued offer if its build was completed before confirmation", () => {
  const build = createStarterBuild(
    {
      vehicleId: "vehicle-1",
      name: "Street build",
      goal: "OEM+ daily",
      description: "A measured upgrade for daily driving.",
      budget: 1000,
    },
    {
      title: "Rear lights",
      stage: "appearance",
      priority: "now",
      estimatedCost: 200,
    },
    localStorage,
  );
  const item = readBuildState(localStorage).items[0];
  const savedAt = "2026-12-27T08:00:00.000Z";
  const clip = cloudClipSchema.parse({
    offer_key: "a".repeat(64),
    entry: makeCloudClip(
      {
        url: "https://www.ebay.de/itm/123456789012",
        title: "BMW E90 rear lamps",
        currency: "EUR",
        price: "99,99",
        shipping: "10",
      },
      savedAt,
    ),
    saved_at: savedAt,
    extra_costs: 5,
    build_target: {
      vehicleId: build.vehicleId,
      buildId: build.id,
      itemId: item.id,
    },
  });
  const onDone = vi.fn();
  render(<ClipperBuildApply clip={clip} configured onDone={onDone} />);
  fireEvent.click(screen.getByRole("button", { name: "Review queued quote" }));

  // Simulate a change in Garage after the user opened the queued quote.
  updateBuildStatus(build.id, "complete", localStorage);
  const completedState = localStorage.getItem(BUILD_STORAGE_KEY);
  const apply = screen.getByRole("button", {
    name: "Apply to planned build item",
  });
  fireEvent.click(apply);

  expect(screen.getByRole("status")).toHaveTextContent(
    "The planned item could not be found or is no longer editable.",
  );
  expect(localStorage.getItem(BUILD_STORAGE_KEY)).toBe(completedState);
  expect(onDone).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Dismiss request" })).toBeVisible();

  // If the owner reopens the build, the same request can be retried explicitly.
  updateBuildStatus(build.id, "in_progress", localStorage);
  fireEvent.click(apply);
  expect(screen.getByRole("status")).toHaveTextContent("Quote saved locally");
  expect(readBuildState(localStorage).items[0].workbench?.quotes).toMatchObject(
    [
      {
        title: "BMW E90 rear lamps",
        price: 99.99,
        shipping: 10,
        extraCharges: 5,
      },
    ],
  );
  expect(onDone).not.toHaveBeenCalled();
});
