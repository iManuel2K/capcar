import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import MechanicsLabPage from "@/app/mechanics-lab/page";
import { SystemsLesson } from "./systems-lesson";

describe("Mechanics Lab tutorials", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("opens a shareable lesson and keeps the full library reachable", async () => {
    render(
      await MechanicsLabPage({
        searchParams: Promise.resolve({ lesson: "brakes" }),
      }),
    );
    expect(
      screen.getByRole("heading", { name: "How disc brakes slow a wheel" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Disc brakes" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      screen.getByRole("link", { name: "Four-stroke engine" }),
    ).toHaveAttribute("href", "/mechanics-lab");
    expect(
      screen.getByRole("link", { name: "Open differential" }),
    ).toHaveAttribute("href", "/mechanics-lab?lesson=differential");
  });

  it("compares both inside and outside wheels as the turn changes", () => {
    render(<SystemsLesson id="differential" />);
    expect(screen.getAllByText("Same speed")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Turning left" }));
    const left = screen.getByText("Left wheel").parentElement;
    const right = screen.getByText("Right wheel").parentElement;
    expect(left).toHaveTextContent("Inside · slower");
    expect(right).toHaveTextContent("Outside · faster");
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect(left).toHaveTextContent("Outside · faster");
    expect(right).toHaveTextContent("Inside · slower");
    expect(screen.getByRole("button", { name: "Next step" })).toBeDisabled();
  });

  it("advances only during playback and lets a learner pause", () => {
    vi.useFakeTimers();
    render(<SystemsLesson id="cooling" />);
    act(() => vi.advanceTimersByTime(5_000));
    expect(
      screen.getByRole("heading", { name: "Engine warming up" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Play steps" }));
    act(() => vi.advanceTimersByTime(5_000));
    expect(
      screen.getByRole("heading", { name: "Thermostat opens" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    act(() => vi.advanceTimersByTime(5_000));
    expect(
      screen.getByRole("heading", { name: "Thermostat opens" }),
    ).toBeInTheDocument();
  });
});
