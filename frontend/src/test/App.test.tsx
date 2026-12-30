import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import sampleAJson from "../../../fixtures/sample-a.json";
import { App } from "../App";
import type { ProjectState } from "../types/state";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("BriefReady Review & Skeleton UI (Intake default per §10)", () => {
  it("opens on the Intake screen by default before loading a sample", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: "Paste a client request" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Analyse" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try sample A" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try sample B" })).toBeInTheDocument();
    expect(screen.queryByTestId("main-display")).not.toBeInTheDocument();
  });

  it("shows homeScreen by default in Sample B with no separate homeScreen row in Project details", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Try sample B" }));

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
    fireEvent.click(screen.getByRole("button", { name: "Try sample B" }));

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
    fireEvent.click(screen.getByRole("button", { name: "Try sample B" }));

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
    fireEvent.click(screen.getByRole("button", { name: "Try sample B" }));

    const originalTab = screen.getByRole("button", { name: "Original" });
    expect(originalTab).toHaveAttribute("aria-pressed", "false");

    const seeButtons = screen.getAllByRole("button", { name: "See in original" });
    fireEvent.click(seeButtons[0]);

    expect(originalTab).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByTestId("highlight-quote").length).toBeGreaterThan(0);
  });

  it("adds an unverified tray entry as unclear with origin user and no evidence", async () => {
    const stateWithUnverified: ProjectState = {
      ...(structuredClone(sampleAJson) as ProjectState),
      unverified: [
        {
          id: "u-pay",
          label: "Online payment",
          target: "note",
          targetId: null,
          area: null,
          question: "Should online payment be included?",
        },
      ],
    };

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/health")) {
        return Promise.resolve(
          new Response(JSON.stringify({ status: "ok", tier: "free", model: "gemini-3.5-flash-lite" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ supported: true, state: stateWithUnverified }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });

    render(<App />);
    fireEvent.change(screen.getByLabelText("Client request text"), {
      target: { value: "Need a modern booking website for my salon ASAP." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Analyse" }));

    await waitFor(() => {
      expect(screen.getByTestId("unverified-tray")).toBeInTheDocument();
    });
    expect(screen.getByTestId("status-counts")).toHaveTextContent(
      "1 confirmed, 2 unclear, 4 missing",
    );

    fireEvent.click(screen.getByRole("button", { name: "Add as Marked by you" }));

    expect(screen.queryByTestId("unverified-tray")).not.toBeInTheDocument();
    // Added as unclear (NOT confirmed!) with origin "user" and no evidence ("See in original" absent on row)
    expect(screen.getByTestId("status-counts")).toHaveTextContent(
      "1 confirmed, 3 unclear, 4 missing",
    );
    const details = screen.getByRole("region", { name: "Project details" });
    const addedHeading = within(details).getByText("Online payment");
    const addedRow = addedHeading.closest("li")!;
    expect(addedRow).toHaveTextContent("Unclear · Marked by you");
    expect(within(addedRow).queryByRole("button", { name: "See in original" })).not.toBeInTheDocument();
  });
});
