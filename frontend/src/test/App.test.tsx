import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../App";

describe("BriefReady Phase 1 Review & Skeleton UI", () => {
  it("shows homeScreen by default with no separate homeScreen row in Project details", () => {
    render(<App />);

    expect(screen.getByTestId("status-counts")).toHaveTextContent(
      "2 confirmed, 2 unclear, 6 missing",
    );
    expect(
      screen.getByText(/Synthetic sample, not a real client/i),
    ).toBeInTheDocument();

    const mainDisplay = screen.getByTestId("main-display");
    expect(mainDisplay).toHaveAttribute("aria-live", "polite");
    expect(mainDisplay).toHaveTextContent("Home screen");
    expect(mainDisplay).toHaveAttribute("data-certainty", "missing");

    const details = screen.getByRole("region", { name: "Project details" });
    expect(within(details).queryByText("Home screen")).not.toBeInTheDocument();
    expect(within(details).getByText("Page count")).toBeInTheDocument();
    expect(within(details).getByText("What each button does")).toBeInTheDocument();
  });

  it("toggles Search box, highlights both exists and opens quotes, and returns to homeScreen", () => {
    render(<App />);

    const searchBtn = screen.getByTestId("control-el-search");
    expect(searchBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(searchBtn);
    expect(searchBtn).toHaveAttribute("aria-pressed", "true");

    const mainDisplay = screen.getByTestId("main-display");
    expect(mainDisplay).toHaveAttribute("data-certainty", "confirmed");
    expect(mainDisplay).toHaveTextContent("Search screen");
    expect(mainDisplay).toHaveTextContent("a search bar on top");
    expect(mainDisplay).toHaveTextContent("shows search results");

    const quoteMarks = screen.getAllByTestId("highlight-quote").map((n) => n.textContent);
    expect(quoteMarks).toEqual(["a search bar on top", "shows search results"]);

    // Clicking selected control again returns to homeScreen (§18.2)
    fireEvent.click(searchBtn);
    expect(searchBtn).toHaveAttribute("aria-pressed", "false");
    expect(mainDisplay).toHaveTextContent("Home screen");
  });

  it("applies Sample B reply and shows Library circle confirmed while its display is unclear", () => {
    render(<App />);

    expect(screen.getByTestId("derived-button-summary")).toHaveAttribute(
      "data-certainty",
      "confirmed",
    );

    fireEvent.click(screen.getByRole("button", { name: "Apply sample reply" }));

    expect(screen.getByTestId("status-counts")).toHaveTextContent(
      "5 confirmed, 3 unclear, 6 missing",
    );

    // Feed: confirmed button & confirmed screen
    const feedBtn = screen.getByTestId("control-el-feed");
    fireEvent.click(feedBtn);
    expect(screen.getByTestId("circle-el-feed")).toHaveAttribute(
      "data-certainty",
      "confirmed",
    );
    expect(screen.getByTestId("main-display")).toHaveAttribute(
      "data-certainty",
      "confirmed",
    );
    expect(screen.getByTestId("main-display")).toHaveTextContent(
      "Feed shows a list of new posts.",
    );

    // Library: confirmed button circle vs unclear main display (§18.8)
    const libraryBtn = screen.getByTestId("control-el-library");
    fireEvent.click(libraryBtn);
    expect(screen.getByTestId("circle-el-library")).toHaveAttribute(
      "data-certainty",
      "confirmed",
    );
    expect(screen.getByTestId("main-display")).toHaveAttribute(
      "data-certainty",
      "unclear",
    );
    expect(screen.getByTestId("main-display")).toHaveTextContent(
      "Not sure yet what goes in Library.",
    );

    // Other buttons stays unclear
    const otherBtn = screen.getByTestId("control-other-buttons");
    fireEvent.click(otherBtn);
    expect(screen.getByTestId("circle-other-buttons")).toHaveAttribute(
      "data-certainty",
      "unclear",
    );
    expect(screen.getByTestId("main-display")).toHaveAttribute(
      "data-certainty",
      "unclear",
    );

    // Derived line becomes unclear because Library screen is unclear
    expect(screen.getByTestId("derived-button-summary")).toHaveAttribute(
      "data-certainty",
      "unclear",
    );
  });

  it("loads Sample A with exact counts and missing Other buttons circle", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Try sample A" }));
    expect(screen.getByTestId("status-counts")).toHaveTextContent(
      "1 confirmed, 2 unclear, 4 missing",
    );

    const otherBtn = screen.getByTestId("control-other-buttons");
    fireEvent.click(otherBtn);
    expect(screen.getByTestId("circle-other-buttons")).toHaveAttribute(
      "data-certainty",
      "missing",
    );
    expect(screen.getByTestId("main-display")).toHaveTextContent("Not specified.");
    expect(screen.getByTestId("derived-button-summary")).toHaveAttribute(
      "data-certainty",
      "missing",
    );
  });

  it("switches to Original tab when clicking See in original", () => {
    render(<App />);

    const originalTab = screen.getByRole("button", { name: "Original" });
    expect(originalTab).toHaveAttribute("aria-pressed", "false");

    const seeButtons = screen.getAllByRole("button", { name: "See in original" });
    fireEvent.click(seeButtons[0]);

    expect(originalTab).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByTestId("highlight-quote").length).toBeGreaterThan(0);
  });
});
