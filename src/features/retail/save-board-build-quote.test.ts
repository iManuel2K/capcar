import { beforeEach, expect, it } from "vitest";
import {
  createStarterBuild,
  readBuildState,
} from "@/features/builds/build-storage";
import { makeCloudClip } from "./clipper-account-contract";
import { saveBoardBuildQuote } from "./save-board-build-quote";

beforeEach(() => localStorage.clear());

function setup() {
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
  const entry = makeCloudClip(
    {
      url: "https://www.ebay.de/itm/123456789012",
      title: "BMW E90 rear lamps",
      currency: "EUR",
      price: "99,99",
      shipping: "10",
    },
    "2026-12-26T08:00:00.000Z",
  )!;
  const confirm = () =>
    saveBoardBuildQuote(
      entry,
      build.vehicleId,
      build.id,
      item.id,
      false,
      localStorage,
      5,
    );
  return confirm;
}

it("attaches a clipped eBay offer to an active planned item without purchasing or duplicating it", () => {
  const confirm = setup();
  confirm();
  confirm();
  const [item] = readBuildState(localStorage).items;

  expect(item.status).toBe("planned");
  expect(item.estimatedCost).toBe(200);
  expect(item.workbench?.purchase).toBeUndefined();
  expect(item.workbench?.selectedQuoteId).toBeUndefined();
  expect(item.workbench?.quotes).toHaveLength(1);
  expect(item.workbench?.quotes[0]).toMatchObject({
    origin: "owner-quote",
    affiliate: false,
    title: "BMW E90 rear lamps",
    currency: "EUR",
    price: 99.99,
    shipping: 10,
    extraCharges: 5,
  });
});
