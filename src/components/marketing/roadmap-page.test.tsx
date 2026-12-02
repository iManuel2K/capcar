import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { RoadmapPage } from "@/components/marketing/roadmap-page";

describe("RoadmapPage", () => {
  it("explains the current and future product direction", () => {
    render(<RoadmapPage />);

    expect(
      screen.getByRole("heading", { name: "Where CapCar is going." }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "The foundation" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Improving the beta" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Make it tangible" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Beyond the car" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Interactive vehicle models")).toBeInTheDocument();
    expect(screen.getByText("Community marketplace")).toBeInTheDocument();
    expect(screen.getByText("Direct merchant checkout")).toBeInTheDocument();
    expect(screen.getByText("Motorcycles and bicycles")).toBeInTheDocument();
    expect(screen.getByText("Better trips with CapCar AI")).toBeInTheDocument();
    expect(screen.getByText("Smarter CoPilot")).toBeInTheDocument();
    expect(screen.getByText("Calendar and mail sync")).toBeInTheDocument();
    expect(screen.getAllByText("38").length).toBeGreaterThan(0);
    expect(
      screen.getByRole("link", { name: "Open Mechanics Lab" }),
    ).toHaveAttribute("href", "/mechanics-lab");
    expect(
      screen.getByRole("link", { name: "Open Driving Review beta" }),
    ).toHaveAttribute("href", "/driving-review");
    expect(
      screen.getByRole("link", { name: "Open AI scenic weekend planning" }),
    ).toHaveAttribute("href", "/ai");
    const planned = screen
      .getByText("BMW 318i drivetrain lesson")
      .closest("li")!;
    expect(within(planned).getByText("Planned")).toBeInTheDocument();
    expect(within(planned).queryByRole("link")).not.toBeInTheDocument();
  });
});
