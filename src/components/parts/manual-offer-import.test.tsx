import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ManualOfferImport } from "./manual-offer-import";
type Add = Parameters<typeof ManualOfferImport>[0]["add"];

afterEach(() => {
  cleanup();
  history.replaceState(null, "", "/");
});
it("prefills a clipper draft without saving, then records a confirmed manual observation", async () => {
  const add = vi.fn<Add>(() => true);
  const params = new URLSearchParams({
    offer: "https://example.com/wheels",
    title: "BMW wheels",
    price: "299.99",
    currency: "EUR",
    shipping: "15",
  });
  history.replaceState(
    null,
    "",
    "/marketplace?view=saved#" + params.toString(),
  );
  render(<ManualOfferImport add={add} />);
  await waitFor(() =>
    expect(screen.getByLabelText("Listing title")).toHaveValue("BMW wheels"),
  );
  expect(screen.getByLabelText("Listing link")).toHaveValue(
    "https://example.com/wheels",
  );
  expect(screen.getByLabelText("Item price")).toHaveValue("299.99");
  expect(screen.getByLabelText("Shipping (optional)")).toHaveValue("15");
  expect(screen.getByText(/Imported from Offer Clipper/)).toBeInTheDocument();
  expect(location.hash).toBe("");
  expect(add).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Item price"), {
    target: { value: "300" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Save manual observation" }),
  );
  expect(add).toHaveBeenCalledTimes(1);
  expect(add.mock.calls[0]?.[0]).toMatchObject({
    provider: "manual",
    price: 300,
    shipping: 15,
    title: "BMW wheels",
  });
});
it("preserves v0.1 compatibility and does not prefill untrusted price", async () => {
  const add = vi.fn<Add>(() => true);
  history.replaceState(
    null,
    "",
    "/marketplace?view=saved#offer=" +
      encodeURIComponent("https://example.com/listing") +
      "&price=123&currency=JPY",
  );
  render(<ManualOfferImport add={add} />);
  await waitFor(() =>
    expect(screen.getByLabelText("Listing link")).toHaveValue(
      "https://example.com/listing",
    ),
  );
  expect(screen.getByLabelText("Item price")).toHaveValue("");
  expect(add).not.toHaveBeenCalled();
});
