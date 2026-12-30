import { useEffect, useState } from "react";
import sampleAJson from "../../fixtures/sample-a.json";
import sampleBBeforeJson from "../../fixtures/sample-b-before.json";
import sampleBAfterJson from "../../fixtures/sample-b-after.json";
import { IntakePanel } from "./components/IntakePanel";
import { OriginalMessages } from "./components/OriginalMessages";
import { ProjectDetails } from "./components/ProjectDetails";
import { SkeletonPanel, type SelectedControl } from "./components/SkeletonPanel";
import { UnverifiedTray } from "./components/UnverifiedTray";
import { checkHealth } from "./lib/api";
import { countStatuses, formatStatusCounts } from "./lib/stateUtils";
import type { Evidence, Item, ProjectState, UnverifiedItem } from "./types/state";

type SampleKey = "a" | "b-before" | "b-after";

const SAMPLE_STATES: Record<SampleKey, ProjectState> = {
  a: sampleAJson as ProjectState,
  "b-before": sampleBBeforeJson as ProjectState,
  "b-after": sampleBAfterJson as ProjectState,
};

function addUnverifiedAsUserMarked(
  prev: ProjectState,
  entry: UnverifiedItem,
): ProjectState {
  const remaining = prev.unverified.filter((u) => u.id !== entry.id);
  const userUnclearItem = (id: string): Item => ({
    id,
    certainty: "unclear",
    origin: "user",
    text: entry.label,
    evidence: null,
    question: entry.question,
    changed: false,
    conflict: null,
  });

  if (entry.target === "element") {
    const newId = `el-user-${entry.id}`;
    return {
      ...prev,
      unverified: remaining,
      elements: [
        ...prev.elements,
        {
          id: newId,
          label: entry.label,
          area: entry.area ?? "nav",
          exists: userUnclearItem(`${newId}-exists`),
          opens: {
            id: `${newId}-opens`,
            certainty: "missing",
            origin: "none",
            text: null,
            evidence: null,
            question: `What should ${entry.label} show?`,
            changed: false,
            conflict: null,
          },
        },
      ],
    };
  }

  if (entry.target === "screen" && entry.targetId) {
    return {
      ...prev,
      unverified: remaining,
      elements: prev.elements.map((el) =>
        el.id === entry.targetId
          ? { ...el, opens: userUnclearItem(el.opens.id) }
          : el,
      ),
    };
  }

  if (entry.target === "slot" && entry.targetId) {
    if (entry.targetId === "unnamed-buttons") {
      return {
        ...prev,
        unverified: remaining,
        unnamedButtons: userUnclearItem("unnamed-buttons"),
      };
    }
    const slotKey = (
      Object.keys(prev.slots) as Array<keyof ProjectState["slots"]>
    ).find((k) => prev.slots[k].id === entry.targetId);
    if (slotKey) {
      return {
        ...prev,
        unverified: remaining,
        slots: {
          ...prev.slots,
          [slotKey]: userUnclearItem(prev.slots[slotKey].id),
        },
      };
    }
  }

  if (entry.target === "note") {
    if (entry.targetId === "exclusions") {
      return {
        ...prev,
        unverified: remaining,
        exclusions: [
          ...prev.exclusions,
          {
            label: entry.label,
            ...userUnclearItem(`excl-user-${entry.id}`),
          },
        ],
      };
    }
    if (entry.targetId === "vagueTerms") {
      return {
        ...prev,
        unverified: remaining,
        vagueTerms: [
          ...prev.vagueTerms,
          {
            label: entry.label,
            ...userUnclearItem(`vague-user-${entry.id}`),
          },
        ],
      };
    }
    if (entry.targetId === "otherRequirements") {
      return {
        ...prev,
        unverified: remaining,
        otherRequirements: [
          ...prev.otherRequirements,
          {
            label: entry.label,
            ...userUnclearItem(`req-user-${entry.id}`),
          },
        ],
      };
    }
    // Missing or unknown targetId: never misclassify as a requirement.
    return prev;
  }

  return prev;
}

export function App({
  initialSample = null,
  initialShowIntake = true,
  initialTier = "free",
}: {
  initialSample?: SampleKey | null;
  initialShowIntake?: boolean;
  initialTier?: "free" | "paid";
}) {
  const [sampleKey, setSampleKey] = useState<SampleKey | null>(initialSample);
  const [customState, setCustomState] = useState<ProjectState | null>(null);
  const [showIntake, setShowIntake] = useState(
    initialSample !== null ? false : initialShowIntake,
  );
  const [tier, setTier] = useState<"free" | "paid">(initialTier);
  const [selected, setSelected] = useState<SelectedControl>({ kind: "home" });
  const [detailHighlight, setDetailHighlight] = useState<{
    id: string;
    label: string;
    evidences: Evidence[];
  } | null>(null);
  const [mobileTab, setMobileTab] = useState<"skeleton" | "original">("skeleton");
  const [scrollRequestId, setScrollRequestId] = useState(0);

  useEffect(() => {
    let active = true;
    void checkHealth().then((info) => {
      if (active && info) {
        setTier(info.tier);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const state: ProjectState | null =
    customState ?? (sampleKey !== null ? SAMPLE_STATES[sampleKey] : null);
  const isSyntheticSample = sampleKey !== null && customState === null;
  const counts = state ? countStatuses(state) : null;

  const switchSample = (next: SampleKey) => {
    setSampleKey(next);
    setCustomState(null);
    setShowIntake(false);
    setSelected({ kind: "home" });
    setDetailHighlight(null);
    setMobileTab("skeleton");
  };

  const handleExtracted = (nextState: ProjectState) => {
    setSampleKey(null);
    setCustomState(nextState);
    setShowIntake(false);
    setSelected({ kind: "home" });
    setDetailHighlight(null);
    setMobileTab("skeleton");
  };

  const handleAddUnverified = (entry: UnverifiedItem) => {
    if (!state) return;
    setSampleKey(null);
    setCustomState((prev) =>
      addUnverifiedAsUserMarked(prev ?? state, entry),
    );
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

  let activeEvidences: Evidence[] = [];
  let activeLabel: string | null = null;

  if (state) {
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
              {state ? (
                <>
                  <button
                    type="button"
                    aria-pressed={showIntake}
                    onClick={() => setShowIntake((v) => !v)}
                    className={`rounded-md border px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                      showIntake
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-400 bg-white text-slate-900 hover:bg-slate-100"
                    }`}
                  >
                    Paste a request
                  </button>
                  <button
                    type="button"
                    aria-pressed={isSyntheticSample && sampleKey === "a"}
                    onClick={() => switchSample("a")}
                    className={`rounded-md border px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                      isSyntheticSample && sampleKey === "a"
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-300 bg-white text-slate-900 hover:bg-slate-100"
                    }`}
                  >
                    Try sample A
                  </button>
                  <button
                    type="button"
                    aria-pressed={
                      isSyntheticSample &&
                      (sampleKey === "b-before" || sampleKey === "b-after")
                    }
                    onClick={() => switchSample("b-before")}
                    className={`rounded-md border px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                      isSyntheticSample &&
                      (sampleKey === "b-before" || sampleKey === "b-after")
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-300 bg-white text-slate-900 hover:bg-slate-100"
                    }`}
                  >
                    Try sample B
                  </button>
                  {isSyntheticSample && sampleKey === "b-before" ? (
                    <button
                      type="button"
                      onClick={() => switchSample("b-after")}
                      className="rounded-md border border-sky-800 bg-sky-50 px-3 py-1.5 text-sm font-semibold text-sky-950 hover:bg-sky-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                    >
                      Apply sample reply
                    </button>
                  ) : null}
                </>
              ) : null}
            </div>
          </div>

          {counts ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-sm">
              <p data-testid="status-counts" className="font-semibold text-slate-900">
                {formatStatusCounts(counts)}
              </p>
              {isSyntheticSample ? (
                <span className="rounded border border-slate-300 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                  Synthetic sample, not a real client
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-5">
        {showIntake || !state ? (
          <IntakePanel
            tier={tier}
            onExtracted={handleExtracted}
            onLoadSampleA={() => switchSample("a")}
            onLoadSampleB={() => switchSample("b-before")}
          />
        ) : null}

        {state ? (
          <>
            {/* Mobile tab toggle (lg+ shows both columns side by side) */}
            <div
              role="group"
              aria-label="View switch"
              className="flex gap-2 lg:hidden"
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

                <UnverifiedTray
                  items={state.unverified}
                  onAddAsUserMarked={handleAddUnverified}
                />
              </div>
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}

export default App;
