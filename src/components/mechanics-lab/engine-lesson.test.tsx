import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EngineLesson } from "./engine-lesson";

describe("EngineLesson", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("explains the selected stroke and supports scrubbing without a canvas", () => {
    render(<EngineLesson />);
    expect(
      screen.getByRole("button", { name: "Previous stroke" }),
    ).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Next stroke" }));
    expect(
      screen.getByRole("heading", { name: "Compression" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Compression" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("slider")).toHaveValue("270");

    fireEvent.change(screen.getByRole("slider"), { target: { value: "700" } });
    expect(
      screen.getByRole("heading", { name: "Exhaust" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next stroke" })).toBeDisabled();
  });

  it("replays from zero and pauses at the current position", () => {
    vi.useFakeTimers();
    render(<EngineLesson />);
    const slider = screen.getByRole("slider") as HTMLInputElement;
    fireEvent.change(slider, { target: { value: "720" } });
    fireEvent.click(screen.getByRole("button", { name: "Replay cycle" }));

    expect(slider).toHaveValue("0");
    act(() => vi.advanceTimersByTime(300));
    expect(slider.valueAsNumber).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    const pausedAngle = slider.value;
    act(() => vi.advanceTimersByTime(300));
    expect(slider.value).toBe(pausedAngle);
  });
});
