import { ChangedBadge, ConflictBadge, getItemStyle, StatusBadge } from "./StatusBadge";
import type { Element, Evidence, Item } from "../types/state";

export type SelectedControl =
  | { kind: "home" }
  | { kind: "other-buttons" }
  | { kind: "element"; elementId: string };

interface SkeletonPanelProps {
  elements: Element[];
  unnamedButtons: Item;
  homeScreen: Item;
  selected: SelectedControl;
  onSelect: (control: SelectedControl) => void;
  onSeeInOriginal: (label: string, evidences: Evidence[]) => void;
}

const MAX_TOP = 2;
const MAX_NAV = 5;

function ItemMetaBadges({ item }: { item: Item }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <StatusBadge certainty={item.certainty} origin={item.origin} />
      {item.changed ? <ChangedBadge /> : null}
      {item.conflict ? <ConflictBadge /> : null}
    </div>
  );
}

function SeeInOriginalButton({
  label,
  evidences,
  onSeeInOriginal,
}: {
  label: string;
  evidences: Evidence[];
  onSeeInOriginal: (label: string, evidences: Evidence[]) => void;
}) {
  if (evidences.length === 0) return null;
  return (
    <button
      type="button"
      onClick={() => onSeeInOriginal(label, evidences)}
      className="mt-2 inline-flex items-center rounded border border-slate-400 bg-white px-2.5 py-1 text-xs font-medium text-slate-900 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
    >
      See in original
    </button>
  );
}

export function SkeletonPanel({
  elements,
  unnamedButtons,
  homeScreen,
  selected,
  onSelect,
  onSeeInOriginal,
}: SkeletonPanelProps) {
  const topElements = elements.filter((el) => el.area === "top");
  const navElements = elements.filter((el) => el.area === "nav");

  const visibleTop = topElements.slice(0, MAX_TOP);
  const overflowTop = topElements.slice(MAX_TOP);

  const visibleNav = navElements.slice(0, MAX_NAV);
  const overflowNav = navElements.slice(MAX_NAV);
  const overflowAll = [...overflowTop, ...overflowNav];

  const selectedElement =
    selected.kind === "element"
      ? elements.find((el) => el.id === selected.elementId) ?? null
      : null;

  const toggleElement = (elementId: string) => {
    if (selected.kind === "element" && selected.elementId === elementId) {
      onSelect({ kind: "home" });
    } else {
      onSelect({ kind: "element", elementId });
    }
  };

  const toggleOtherButtons = () => {
    if (selected.kind === "other-buttons") {
      onSelect({ kind: "home" });
    } else {
      onSelect({ kind: "other-buttons" });
    }
  };

  // Main display state strictly follows opens.certainty / opens.origin for elements (§18.8).
  let mainTitle = "Home screen";
  let mainItem: Item = homeScreen;
  let mainEvidences: Evidence[] = homeScreen.evidence ? [homeScreen.evidence] : [];

  if (selectedElement) {
    mainTitle = `${selectedElement.label} screen`;
    mainItem = selectedElement.opens;
    mainEvidences = [
      ...(selectedElement.exists.evidence ? [selectedElement.exists.evidence] : []),
      ...(selectedElement.opens.evidence ? [selectedElement.opens.evidence] : []),
    ];
  } else if (selected.kind === "other-buttons") {
    mainTitle = "Other buttons";
    mainItem = unnamedButtons;
    mainEvidences = unnamedButtons.evidence ? [unnamedButtons.evidence] : [];
  }

  const mainStyle = getItemStyle(mainItem.certainty, mainItem.origin);
  const otherStyle = getItemStyle(unnamedButtons.certainty, unnamedButtons.origin);

  return (
    <section
      aria-labelledby="skeleton-heading"
      className="rounded-lg border border-slate-300 bg-white p-4 shadow-xs"
    >
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-2">
        <h2 id="skeleton-heading" className="text-base font-semibold text-slate-900">
          Screen skeleton
        </h2>
        <span className="text-xs text-slate-600">
          Click a box or circle to inspect its screen
        </span>
      </div>

      {/* Fixed single-screen skeleton frame */}
      <div className="rounded-lg border-2 border-slate-300 bg-slate-100 p-3">
        {/* Top area (up to 2 boxes) */}
        <div
          aria-label="Top area"
          className="mb-3 flex min-h-[3.25rem] flex-wrap items-center gap-2 rounded-md border border-slate-300 bg-white p-2"
        >
          {visibleTop.length === 0 ? (
            <span className="text-xs text-slate-500">Top bar: no buttons specified</span>
          ) : (
            visibleTop.map((el) => {
              const isSelected =
                selected.kind === "element" && selected.elementId === el.id;
              const style = getItemStyle(el.exists.certainty, el.exists.origin);
              return (
                <button
                  key={el.id}
                  type="button"
                  aria-pressed={isSelected}
                  data-testid={`control-${el.id}`}
                  onClick={() => toggleElement(el.id)}
                  className={`flex min-w-[8rem] flex-1 flex-col items-start rounded-md px-3 py-2 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                    style.surfaceClass
                  } ${isSelected ? "ring-2 ring-slate-900 ring-offset-1" : ""}`}
                >
                  <span className="text-sm font-semibold">{el.label}</span>
                  <span className="mt-0.5 flex items-center gap-1 text-xs font-medium">
                    <span aria-hidden="true">{style.symbol}</span>
                    <span>{style.label}</span>
                    {el.exists.changed ? <span className="ml-1 underline">Changed</span> : null}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Main display (aria-live="polite") */}
        <div
          aria-live="polite"
          data-testid="main-display"
          data-certainty={mainItem.certainty}
          data-origin={mainItem.origin}
          className={`mb-3 min-h-[11rem] rounded-md p-4 transition ${mainStyle.surfaceClass}`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide opacity-80">
                Main display
              </p>
              <h3 className="text-lg font-bold">{mainTitle}</h3>
            </div>
            <ItemMetaBadges item={mainItem} />
          </div>

          {selectedElement ? (
            <div className="mt-3 rounded border border-current/25 bg-white/80 p-2.5 text-xs text-slate-900">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">Button: {selectedElement.label}</span>
                <ItemMetaBadges item={selectedElement.exists} />
              </div>
              {selectedElement.exists.text ? (
                <p className="mt-1 text-slate-800">
                  “{selectedElement.exists.text}”
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="mt-3 text-sm leading-relaxed">
            {mainItem.text ? (
              <p>
                <span className="font-semibold">
                  {selectedElement
                    ? "What it opens: "
                    : selected.kind === "other-buttons"
                      ? "Client said: "
                      : "Home screen: "}
                </span>
                “{mainItem.text}”
              </p>
            ) : (
              <p className="font-medium">
                {selected.kind === "other-buttons"
                  ? "Not specified."
                  : "Not specified in client's words."}
              </p>
            )}

            {mainItem.question ? (
              <p className="mt-2 rounded bg-white/75 px-2.5 py-1.5 text-xs font-medium text-slate-900">
                Question: {mainItem.question}
              </p>
            ) : null}
          </div>

          <SeeInOriginalButton
            label={selectedElement ? selectedElement.label : mainTitle}
            evidences={mainEvidences}
            onSeeInOriginal={onSeeInOriginal}
          />
        </div>

        {/* Bottom navigation (up to 5 circles + "Other buttons" circle) */}
        <div
          aria-label="Bottom navigation"
          className="rounded-md border border-slate-300 bg-white p-3"
        >
          <div className="flex flex-wrap items-start justify-center gap-4">
            {visibleNav.map((el) => {
              const isSelected =
                selected.kind === "element" && selected.elementId === el.id;
              const style = getItemStyle(el.exists.certainty, el.exists.origin);
              return (
                <button
                  key={el.id}
                  type="button"
                  aria-pressed={isSelected}
                  data-testid={`control-${el.id}`}
                  onClick={() => toggleElement(el.id)}
                  className="group flex w-20 flex-col items-center text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                >
                  <span
                    data-testid={`circle-${el.id}`}
                    data-certainty={el.exists.certainty}
                    data-origin={el.exists.origin}
                    className={`flex h-12 w-12 items-center justify-center rounded-full text-lg font-bold transition ${
                      style.surfaceClass
                    } ${isSelected ? "ring-2 ring-slate-900 ring-offset-2" : ""}`}
                  >
                    <span aria-hidden="true">{style.symbol}</span>
                  </span>
                  <span className="mt-1.5 text-xs font-semibold text-slate-900">
                    {el.label}
                  </span>
                  <span className="text-[11px] leading-tight text-slate-700">
                    {style.label}
                  </span>
                  {el.exists.changed ? (
                    <span className="mt-0.5 text-[10px] font-semibold text-sky-900 underline">
                      Changed
                    </span>
                  ) : null}
                </button>
              );
            })}

            {/* Always show exactly one "Other buttons" circle (§10) */}
            <button
              type="button"
              aria-pressed={selected.kind === "other-buttons"}
              data-testid="control-other-buttons"
              onClick={toggleOtherButtons}
              className="group flex w-24 flex-col items-center text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              <span
                data-testid="circle-other-buttons"
                data-certainty={unnamedButtons.certainty}
                data-origin={unnamedButtons.origin}
                className={`flex h-12 w-12 items-center justify-center rounded-full text-lg font-bold transition ${
                  otherStyle.surfaceClass
                } ${
                  selected.kind === "other-buttons"
                    ? "ring-2 ring-slate-900 ring-offset-2"
                    : ""
                }`}
              >
                <span aria-hidden="true">{otherStyle.symbol}</span>
              </span>
              <span className="mt-1.5 text-xs font-semibold text-slate-900">
                Other buttons
              </span>
              <span className="text-[11px] leading-tight text-slate-700">
                {unnamedButtons.certainty === "unclear"
                  ? "Unclear"
                  : "not specified"}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Overflow beyond 2 top / 5 nav */}
      {overflowAll.length > 0 ? (
        <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-3">
          <h3 className="mb-2 text-sm font-semibold text-slate-900">More items</h3>
          <ul className="space-y-1.5">
            {overflowAll.map((el) => {
              const isSelected =
                selected.kind === "element" && selected.elementId === el.id;
              return (
                <li key={el.id}>
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleElement(el.id)}
                    className={`flex w-full items-center justify-between rounded border px-2.5 py-1.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                      isSelected
                        ? "border-slate-900 bg-slate-200"
                        : "border-slate-200 bg-white hover:bg-slate-100"
                    }`}
                  >
                    <span className="font-medium text-slate-900">
                      {el.label}{" "}
                      <span className="text-xs text-slate-500">({el.area})</span>
                    </span>
                    <StatusBadge
                      certainty={el.exists.certainty}
                      origin={el.exists.origin}
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
