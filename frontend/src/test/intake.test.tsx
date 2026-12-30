import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IntakePanel } from "../components/IntakePanel";
import { UnverifiedTray } from "../components/UnverifiedTray";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("IntakePanel", () => {
  it("shows 6000 char counter, no-speaker hint, and free-tier privacy notice", () => {
    render(
      <IntakePanel
        tier="free"
        onExtracted={vi.fn()}
        onLoadSampleA={vi.fn()}
        onLoadSampleB={vi.fn()}
      />,
    );
    expect(screen.getByTestId("char-counter")).toHaveTextContent("0 / 6000 characters");
    expect(screen.getByText(/Paste only the client’s words/i)).toBeInTheDocument();
    expect(screen.getByTestId("privacy-notice")).toHaveTextContent(/human reviewers may read it/i);
    expect(screen.getByRole("link", { name: /Google Gemini API terms/i })).toHaveAttribute(
      "href",
      "https://aistudio.google.com/docs/terms",
    );
  });

  it("switches privacy wording for paid tier", () => {
    render(
      <IntakePanel
        tier="paid"
        onExtracted={vi.fn()}
        onLoadSampleA={vi.fn()}
        onLoadSampleB={vi.fn()}
      />,
    );
    const notice = screen.getByTestId("privacy-notice");
    expect(notice).toHaveTextContent("Google's Gemini API");
    expect(notice).not.toHaveTextContent(/human reviewers may read it/i);
  });

  it("asks Which one is the client for 2+ speakers and warns on PII", () => {
    render(
      <IntakePanel
        tier="free"
        onExtracted={vi.fn()}
        onLoadSampleA={vi.fn()}
        onLoadSampleB={vi.fn()}
      />,
    );
    const box = screen.getByLabelText("Client request text");
    fireEvent.change(box, {
      target: {
        value:
          "Me: Do you want online payment?\nMaya: Email me at maya@example.com for details.",
      },
    });
    expect(screen.getByTestId("speaker-selector")).toBeInTheDocument();
    expect(screen.getByText("Which one is the client?")).toBeInTheDocument();
    expect(screen.getByTestId("pii-warning")).toHaveTextContent("an email address");
    expect(screen.getByRole("button", { name: "Analyse" })).toBeDisabled();
  });

  it("preserves pasted text and shows Retry on API error", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "timeout", message: "Timed out." } }), {
        status: 504,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(
      <IntakePanel
        tier="free"
        onExtracted={vi.fn()}
        onLoadSampleA={vi.fn()}
        onLoadSampleB={vi.fn()}
      />,
    );
    const box = screen.getByLabelText("Client request text");
    fireEvent.change(box, { target: { value: "Need a salon booking website." } });
    fireEvent.click(screen.getByRole("button", { name: "Analyse" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Timed out.");
    });
    expect(box).toHaveValue("Need a salon booking website.");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("updates character counter and enforces 6000-character limit", () => {
    render(
      <IntakePanel
        tier="free"
        onExtracted={vi.fn()}
        onLoadSampleA={vi.fn()}
        onLoadSampleB={vi.fn()}
      />,
    );
    const box = screen.getByLabelText("Client request text");
    fireEvent.change(box, { target: { value: "a".repeat(6500) } });
    expect(screen.getByTestId("char-counter")).toHaveTextContent("6000 / 6000 characters");
    expect((box as HTMLTextAreaElement).value.length).toBe(6000);
  });

  it("disables Analyse while in flight and prevents double submission", async () => {
    let resolveFetch!: (value: Response) => void;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    render(
      <IntakePanel
        tier="free"
        onExtracted={vi.fn()}
        onLoadSampleA={vi.fn()}
        onLoadSampleB={vi.fn()}
      />,
    );
    const box = screen.getByLabelText("Client request text");
    fireEvent.change(box, { target: { value: "Need a salon booking website." } });
    const btn = screen.getByRole("button", { name: "Analyse" });
    fireEvent.click(btn);

    const busyBtn = screen.getByRole("button", { name: "Analysing..." });
    expect(busyBtn).toBeDisabled();
    fireEvent.click(busyBtn);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    resolveFetch(
      new Response(JSON.stringify({ supported: false, message: "Unsupported" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Unsupported");
    });
  });
});

describe("UnverifiedTray", () => {
  it("renders suggestions without failed quotes and triggers Add as Marked by you", () => {
    const onAdd = vi.fn();
    render(
      <UnverifiedTray
        items={[
          {
            id: "u1",
            label: "Online payment",
            target: "note",
            targetId: null,
            area: null,
            question: "Should online payment be included?",
          },
        ]}
        onAddAsUserMarked={onAdd}
      />,
    );
    expect(screen.getByText("Online payment")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add as Marked by you" }));
    expect(onAdd).toHaveBeenCalledTimes(1);
  });
});
