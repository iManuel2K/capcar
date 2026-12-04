import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PartsLensVisualSearch } from "./parts-lens-visual-search";
vi.mock("next-intl", () => ({ useLocale: () => "en" }));
vi.mock("./community-shell", () => ({ actionClass: "", fieldClass: "" }));
afterEach(() => vi.unstubAllGlobals());
it("searches only the explicitly consented selected image, independently of AI, and offers a manual Google handoff", async () => {
  const frames = [
    { image: "data:image/jpeg;base64,IMAGEONE" },
    { image: "data:image/jpeg;base64,IMAGETWO" },
  ];
  const fetcher = vi.fn(async () =>
    Response.json({
      source: "ebay",
      checkedAt: "2026-12-04T12:00:00.000Z",
      items: [
        {
          id: "1",
          title: "Synthetic visual wheel",
          price: 99,
          currency: "EUR",
          shipping: null,
          url: "https://www.ebay.de/itm/123",
          affiliate: false,
        },
      ],
    }),
  );
  vi.stubGlobal("fetch", fetcher);
  render(<PartsLensVisualSearch owner="owner" frames={frames} />);
  fireEvent.click(screen.getByText("Search by image", { selector: "summary" }));
  const run = screen.getByRole("button", { name: "Search eBay by image" });
  expect(run).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "1" } });
  expect(run).toBeDisabled();
  expect(screen.getByRole("link", { name: "Download image" })).toHaveAttribute(
    "href",
    frames[1].image,
  );
  expect(
    screen.getByRole("link", { name: /Open Google Lens/ }),
  ).toHaveAttribute("href", "https://images.google.com/");
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(run);
  await waitFor(() =>
    expect(screen.getByText("Synthetic visual wheel")).toBeInTheDocument(),
  );
  const [url, options] = fetcher.mock.calls[0] as unknown as [
    string,
    RequestInit,
  ];
  expect(url).toBe("/api/retail/visual-search");
  expect(JSON.parse(String(options.body))).toEqual({
    consent: true,
    image: frames[1].image,
  });
  expect(run).toBeDisabled();
});
