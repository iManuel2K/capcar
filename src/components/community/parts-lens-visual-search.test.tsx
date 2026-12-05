import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PartsLensVisualSearch } from "./parts-lens-visual-search";
vi.mock("next-intl", () => ({ useLocale: () => "en" }));
vi.mock("./community-shell", () => ({ actionClass: "", fieldClass: "" }));
afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("data-capcar-google-lens-bridge");
});
it("searches only the explicitly consented selected image, independently of AI, and does not open an empty Google tab without the extension", async () => {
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
  fireEvent.click(
    screen.getByText("Search eBay by image", { selector: "summary" }),
  );
  fireEvent.click(
    screen.getByText("Manual image upload options", { selector: "summary" }),
  );
  expect(
    screen.getByRole("button", { name: "Search with Google Lens" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("link", { name: "Get Offer Clipper" }),
  ).toHaveAttribute("href", "/extensions/capcar-offer-clipper.zip");
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "0" } });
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
    screen.getByRole("link", { name: /Open Google Images manually/ }),
  ).toHaveAttribute("href", "https://www.google.com/imghp?hl=en");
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

it("enables immediate search with the installed bridge and exposes only the newly selected preview", async () => {
  const frames = [{ image: "data:image/jpeg;base64,IMAGEONE" }];
  const { rerender, container } = render(
    <PartsLensVisualSearch owner="owner" frames={frames} />,
  );
  expect(
    screen.getByRole("button", { name: "Search with Google Lens" }),
  ).toBeDisabled();
  await act(async () =>
    document.documentElement.setAttribute(
      "data-capcar-google-lens-bridge",
      "1",
    ),
  );
  const button = screen.getByRole("button", {
    name: "Search with Google Lens",
  });
  expect(button).toBeEnabled();
  rerender(
    <PartsLensVisualSearch
      owner="owner"
      frames={[...frames, { image: "data:image/jpeg;base64,IMAGETWO" }]}
    />,
  );
  expect(
    container.querySelector("img[data-capcar-lens-preview]"),
  ).toHaveAttribute("src", "data:image/jpeg;base64,IMAGETWO");
  fireEvent.click(button);
  expect(
    screen.getByRole("button", { name: /Opening Google Lens/ }),
  ).toBeDisabled();
  const id = button.getAttribute("data-capcar-google-lens");
  await act(async () =>
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "capcar-google-lens-status", id, status: "opened" },
        source: window,
        origin: window.location.origin,
      }),
    ),
  );
  expect(screen.getByText(/Image handed to Offer Clipper/)).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Search with Google Lens" }),
  ).toBeEnabled();
});
