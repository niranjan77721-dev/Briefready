import {
  deriveButtonSummary,
  isVagueTermOverlappingSlot,
  SLOT_ORDER,
} from "../lib/stateUtils";
import { ChangedBadge, ConflictBadge, getItemStyle, StatusBadge } from "./StatusBadge";
import type { Evidence, Item, NamedItem, ProjectState } from "../types/state";

interface ProjectDetailsProps {
  state: ProjectState;
  activeHighlightId: string | null;
  onHighlightItem: (id: string, label: string, evidences: Evidence[]) => void;
  onSeeInOriginal: (id: string, label: string, evidences: Evidence[]) => void;
}

function DetailRow({
  id,
  label,
  item,
  note,
  isActive,
  onHighlightItem,
  onSeeInOriginal,
}: {
  id: string;
  label: string;
  item: Item;
  note?: string;
  isActive: boolean;
  onHighlightItem: (id: string, label: string, evidences: Evidence[]) => void;
  onSeeInOriginal: (id: string, label: string, evidences: Evidence[]) => void;
}) {
  const evidences = item.evidence ? [item.evidence] : [];
  const hasEvidence = evidences.length > 0;
  const style = getItemStyle(item.certainty, item.origin);

  return (
    <li
      className={`rounded-md border p-3 ${
        isActive ? "border-slate-900 bg-slate-100" : "border-slate-200 bg-white"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-slate-900">{label}</span>
          {note ? (
            <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
              {note}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge certainty={item.certainty} origin={item.origin} />
          {item.changed ? <ChangedBadge /> : null}
          {item.conflict ? <ConflictBadge /> : null}
        </div>
      </div>

      {item.text ? (
        <p className="mt-1.5 text-sm text-slate-800">“{item.text}”</p>
      ) : (
        <p className="mt-1.5 text-sm text-slate-600">Not specified.</p>
      )}

      {item.question && !note ? (
        <p className="mt-1 text-xs text-slate-700">Question: {item.question}</p>
      ) : null}

      {hasEvidence ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={isActive}
            onClick={() => onHighlightItem(id, label, evidences)}
            className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-900 hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            Highlight quote
          </button>
          <button
            type="button"
            onClick={() => onSeeInOriginal(id, label, evidences)}
            className="rounded border border-slate-400 bg-white px-2 py-0.5 text-xs font-medium text-slate-900 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            See in original
          </button>
        </div>
      ) : (
        <span className="sr-only">{style.label}</span>
      )}
    </li>
  );
}

function NoteSection({
  title,
  emptyText,
  items,
  activeHighlightId,
  noteFor,
  onHighlightItem,
  onSeeInOriginal,
}: {
  title: string;
  emptyText: string;
  items: NamedItem[];
  activeHighlightId: string | null;
  noteFor?: (item: NamedItem) => string | undefined;
  onHighlightItem: (id: string, label: string, evidences: Evidence[]) => void;
  onSeeInOriginal: (id: string, label: string, evidences: Evidence[]) => void;
}) {
  return (
    <div className="mt-4">
      <h3 className="mb-2 text-sm font-semibold text-slate-900">{title}</h3>
      {items.length === 0 ? (
        <p className="text-xs text-slate-500">{emptyText}</p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <DetailRow
              key={item.id}
              id={item.id}
              label={item.label}
              item={item}
              note={noteFor?.(item)}
              isActive={activeHighlightId === item.id}
              onHighlightItem={onHighlightItem}
              onSeeInOriginal={onSeeInOriginal}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

export function ProjectDetails({
  state,
  activeHighlightId,
  onHighlightItem,
  onSeeInOriginal,
}: ProjectDetailsProps) {
  const derived = deriveButtonSummary(state.elements);
  const derivedOrigin = derived.isClientConfirmed
    ? "client"
    : derived.isUserMarked
      ? "user"
      : "none";

  return (
    <section
      aria-labelledby="project-details-heading"
      className="rounded-lg border border-slate-300 bg-white p-4 shadow-xs"
    >
      <h2
        id="project-details-heading"
        className="mb-3 border-b border-slate-200 pb-2 text-base font-semibold text-slate-900"
      >
        Project details
      </h2>

      {/* Five required slots (no homeScreen row per §18.2) + derived sixth line */}
      <ul className="space-y-2">
        {SLOT_ORDER.map(({ key, label }) => {
          const item = state.slots[key];
          return (
            <DetailRow
              key={item.id}
              id={item.id}
              label={label}
              item={item}
              isActive={activeHighlightId === item.id}
              onHighlightItem={onHighlightItem}
              onSeeInOriginal={onSeeInOriginal}
            />
          );
        })}

        <li
          data-testid="derived-button-summary"
          data-certainty={derived.certainty}
          data-client-confirmed={derived.isClientConfirmed ? "true" : "false"}
          className={`rounded-md border p-3 ${
            derived.isClientConfirmed
              ? "border-emerald-700 bg-emerald-50"
              : derived.isUserMarked
                ? "border-2 border-solid border-slate-700 bg-white"
                : derived.certainty === "unclear"
                  ? "border-dashed border-amber-700 bg-amber-50"
                  : "border-dotted border-rose-700 bg-rose-50"
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <span className="text-sm font-semibold text-slate-900">
              What each button does
            </span>
            <StatusBadge
              certainty={derived.certainty}
              origin={derivedOrigin}
              labelOverride={derived.label}
            />
          </div>
          <p className="mt-1.5 text-sm text-slate-800">{derived.text}</p>
        </li>
      </ul>

      <NoteSection
        title="Vague words"
        emptyText="None noted."
        items={state.vagueTerms}
        activeHighlightId={activeHighlightId}
        noteFor={(item) =>
          isVagueTermOverlappingSlot(item, state.slots)
            ? "Shown in slot"
            : undefined
        }
        onHighlightItem={onHighlightItem}
        onSeeInOriginal={onSeeInOriginal}
      />

      <NoteSection
        title="Other requirements"
        emptyText="None noted."
        items={state.otherRequirements}
        activeHighlightId={activeHighlightId}
        onHighlightItem={onHighlightItem}
        onSeeInOriginal={onSeeInOriginal}
      />

      <NoteSection
        title="Exclusions"
        emptyText="None noted."
        items={state.exclusions}
        activeHighlightId={activeHighlightId}
        onHighlightItem={onHighlightItem}
        onSeeInOriginal={onSeeInOriginal}
      />
    </section>
  );
}
