import { useState } from "react";
import sampleAJson from "../../fixtures/sample-a.json";
import sampleBBeforeJson from "../../fixtures/sample-b-before.json";
import sampleBAfterJson from "../../fixtures/sample-b-after.json";
import { OriginalMessages } from "./components/OriginalMessages";
import { ProjectDetails } from "./components/ProjectDetails";
import { SkeletonPanel, type SelectedControl } from "./components/SkeletonPanel";
import { countStatuses, formatStatusCounts } from "./lib/stateUtils";
import type { Evidence, ProjectState } from "./types/state";

type SampleKey = "a" | "b-before" | "b-after";

const SAMPLE_STATES: Record<SampleKey, ProjectState> = {
  a: sampleAJson as ProjectState,
  "b-before": sampleBBeforeJson as ProjectState,
  "b-after": sampleBAfterJson as ProjectState,
};

export function App({ initialSample = "b-before" }: { initialSample?: SampleKey }) {
  const [sampleKey, setSampleKey] = useState<SampleKey>(initialSample);
  const [selected, setSelected] = useState<SelectedControl>({ kind: "home" });
  const [detailHighlight, setDetailHighlight] = useState<{
    id: string;
    label: string;
    evidences: Evidence[];
  } | null>(null);
  const [mobileTab, setMobileTab] = useState<"skeleton" | "original">("skeleton");
  const [scrollRequestId, setScrollRequestId] = useState(0);

  const state = SAMPLE_STATES[sampleKey];
  const counts = countStatuses(state);

  const switchSample = (next: SampleKey) => {
    setSampleKey(next);
    setSelected({ kind: "home" });
    setDetailHighlight(null);
    setMobileTab("skeleton");
  };

  const handleSelectControl = (control: SelectedControl) => {
    setSelected(control);
    setDetailHighlight(null);
  };

  const handleHighlightDetail = (
    id: string,
    label: string,
    evidences: Evidence[],
  ) => {
    if (detailHighlight?.id === id) {
      setDetailHighlight(null);
    } else {
      setDetailHighlight({ id, label, evidences });
    }
  };

  const handleSeeInOriginal = (
    id: string,
    label: string,
    evidences: Evidence[],
  ) => {
    setDetailHighlight({ id, label, evidences });
    setMobileTab("original");
    setScrollRequestId((n) => n + 1);
  };

  const handleSeeControlInOriginal = (label: string, evidences: Evidence[]) => {
    setDetailHighlight(null);
    setMobileTab("original");
    setScrollRequestId((n) => n + 1);
    void label;
    void evidences;
  };

  // Determine which evidence ranges are highlighted in the Original panel.
  let activeEvidences: Evidence[] = [];
  let activeLabel: string | null = null;

  if (detailHighlight) {
    activeEvidences = detailHighlight.evidences;
    activeLabel = detailHighlight.label;
  } else if (selected.kind === "element") {
    const el = state.elements.find((item) => item.id === selected.elementId);
    if (el) {
      activeLabel = el.label;
      activeEvidences = [
        ...(el.exists.evidence ? [el.exists.evidence] : []),
        ...(el.opens.evidence ? [el.opens.evidence] : []),
      ];
    }
  } else if (selected.kind === "other-buttons") {
    if (state.unnamedButtons.evidence) {
      activeLabel = "Other buttons";
      activeEvidences = [state.unnamedButtons.evidence];
    }
  } else if (state.homeScreen.evidence) {
    activeLabel = "Home screen";
    activeEvidences = [state.homeScreen.evidence];
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-300 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900">
                BriefReady
              </h1>
              <p className="text-sm text-slate-600">
                Clickable screen skeleton — confirmed, unclear, or missing
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={sampleKey === "a"}
                onClick={() => switchSample("a")}
                className={`rounded-md border px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                  sampleKey === "a"
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-300 bg-white text-slate-900 hover:bg-slate-100"
                }`}
              >
                Try sample A
              </button>
              <button
                type="button"
                aria-pressed={sampleKey === "b-before" || sampleKey === "b-after"}
                onClick={() => switchSample("b-before")}
                className={`rounded-md border px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                  sampleKey === "b-before" || sampleKey === "b-after"
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-300 bg-white text-slate-900 hover:bg-slate-100"
                }`}
              >
                Try sample B
              </button>
              {sampleKey === "b-before" ? (
                <button
                  type="button"
                  onClick={() => switchSample("b-after")}
                  className="rounded-md border border-sky-800 bg-sky-50 px-3 py-1.5 text-sm font-semibold text-sky-950 hover:bg-sky-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                >
                  Apply sample reply
                </button>
              ) : null}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-sm">
            <p data-testid="status-counts" className="font-semibold text-slate-900">
              {formatStatusCounts(counts)}
            </p>
            <span className="rounded border border-slate-300 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
              Synthetic sample, not a real client
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-5">
        {/* Mobile tab toggle (lg+ shows both columns side by side) */}
        <div
          role="group"
          aria-label="View switch"
          className="mb-4 flex gap-2 lg:hidden"
        >
          <button
            type="button"
            aria-pressed={mobileTab === "skeleton"}
            onClick={() => setMobileTab("skeleton")}
            className={`flex-1 rounded-md border px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
              mobileTab === "skeleton"
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-300 bg-white text-slate-900"
            }`}
          >
            Skeleton
          </button>
          <button
            type="button"
            aria-pressed={mobileTab === "original"}
            onClick={() => setMobileTab("original")}
            className={`flex-1 rounded-md border px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
              mobileTab === "original"
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-300 bg-white text-slate-900"
            }`}
          >
            Original
          </button>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
          <div
            data-testid="original-panel"
            className={`${mobileTab === "original" ? "block" : "hidden"} lg:sticky lg:top-4 lg:block`}
          >
            <OriginalMessages
              messages={state.messages}
              evidences={activeEvidences}
              scrollRequestId={scrollRequestId}
              activeLabel={activeLabel}
            />
          </div>

          <div
            data-testid="skeleton-panel"
            className={`space-y-5 ${mobileTab === "skeleton" ? "block" : "hidden"} lg:block`}
          >
            <SkeletonPanel
              elements={state.elements}
              unnamedButtons={state.unnamedButtons}
              homeScreen={state.homeScreen}
              selected={selected}
              onSelect={handleSelectControl}
              onSeeInOriginal={handleSeeControlInOriginal}
            />

            <ProjectDetails
              state={state}
              activeHighlightId={detailHighlight?.id ?? null}
              onHighlightItem={handleHighlightDetail}
              onSeeInOriginal={handleSeeInOriginal}
            />
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
