import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PartsLens } from "./parts-lens";
import { loadLensPhoto } from "@/features/parts-lens/media";
vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => (key: string) => key,
}));
vi.mock("./community-shell", () => ({ actionClass: "", fieldClass: "" }));
vi.mock("./retail-search", () => ({ RetailSearch: () => null }));
vi.mock("@/features/parts-lens/media", () => ({
  loadLensPhoto: vi.fn(async (file: File) => ({
    image:
      "data:image/jpeg;base64," +
      (file.name === "paste.png" ? "PASTED" : "UPLOADED"),
  })),
  encodeLensImage: vi.fn(),
}));
afterEach(() =>
  document.documentElement.removeAttribute("data-capcar-google-lens-bridge"),
);
it("website accepts pasted screenshots and file uploads, selecting the newest immediately for Google Lens", async () => {
  document.documentElement.setAttribute("data-capcar-google-lens-bridge", "1");
  const { container } = render(
    <PartsLens owner="owner" vehicles={[]} configured={false} />,
  );
  const pasted = new File(["demo"], "paste.png", { type: "image/png" });
  fireEvent.paste(screen.getByRole("textbox", { name: "Paste screenshot" }), {
    clipboardData: { files: [pasted], items: [] },
  });
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Search with Google Lens" }),
    ).toBeEnabled(),
  );
  expect(loadLensPhoto).toHaveBeenCalledWith(pasted);
  expect(
    container.querySelector("img[data-capcar-lens-preview]"),
  ).toHaveAttribute("src", "data:image/jpeg;base64,PASTED");
  const upload = new File(["demo"], "upload.jpg", { type: "image/jpeg" });
  fireEvent.change(container.querySelector('input[type="file"]')!, {
    target: { files: [upload] },
  });
  await waitFor(() =>
    expect(
      container.querySelector("img[data-capcar-lens-preview]"),
    ).toHaveAttribute("src", "data:image/jpeg;base64,UPLOADED"),
  );
  expect(
    screen.getByRole("button", { name: "Search with Google Lens" }),
  ).toBeEnabled();
});
