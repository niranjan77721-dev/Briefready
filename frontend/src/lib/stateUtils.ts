import type {
  Certainty,
  Element,
  Evidence,
  Item,
  NamedItem,
  ProjectState,
  Slots,
} from "../types/state";

export const SLOT_ORDER: Array<{ key: keyof Slots; label: string }> = [
  { key: "pageCount", label: "Page count" },
  { key: "visualStyle", label: "Visual style" },
  { key: "contentOwnership", label: "Content ownership" },
  { key: "deadline", label: "Deadline" },
  { key: "definitionOfDone", label: "Definition of done" },
];

export interface StatusCounts {
  confirmed: number;
  markedByYou: number;
  unclear: number;
  missing: number;
}

export interface DerivedButtonSummary {
  certainty: Certainty;
  isClientConfirmed: boolean;
  isUserMarked: boolean;
  label: string;
  text: string;
}

export function hasEvidenceOverlap(
  a: Evidence | null,
  b: Evidence | null,
): boolean {
  if (!a || !b) return false;
  if (a.messageId !== b.messageId) return false;
  return a.start < b.end && b.start < a.end;
}

export function isVagueTermOverlappingSlot(
  term: NamedItem,
  slots: Slots,
): boolean {
  if (!term.evidence) return false;
  return SLOT_ORDER.some(({ key }) =>
    hasEvidenceOverlap(term.evidence, slots[key].evidence),
  );
}

/**
 * Counts statuses per §18.3 and §18.8:
 * - Included: each element's exists & opens, homeScreen, the 5 slots,
 *   otherRequirements, vagueTerms not overlapping a slot, and unnamedButtons
 *   only when unclear.
 * - Excluded: exclusions, unverified, derived line.
 * - User-confirmed items count as `markedByYou`, never `confirmed`.
 */
export function countStatuses(state: ProjectState): StatusCounts {
  const counts: StatusCounts = {
    confirmed: 0,
    markedByYou: 0,
    unclear: 0,
    missing: 0,
  };

  const tally = (item: Item) => {
    if (item.certainty === "confirmed") {
      if (item.origin === "user") {
        counts.markedByYou += 1;
      } else {
        counts.confirmed += 1;
      }
    } else if (item.certainty === "unclear") {
      counts.unclear += 1;
    } else {
      counts.missing += 1;
    }
  };

  for (const el of state.elements) {
    tally(el.exists);
    tally(el.opens);
  }

  tally(state.homeScreen);

  for (const { key } of SLOT_ORDER) {
    tally(state.slots[key]);
  }

  for (const req of state.otherRequirements) {
    tally(req);
  }

  for (const term of state.vagueTerms) {
    if (!isVagueTermOverlappingSlot(term, state.slots)) {
      tally(term);
    }
  }

  if (state.unnamedButtons.certainty === "unclear") {
    tally(state.unnamedButtons);
  }

  return counts;
}

export function formatStatusCounts(counts: StatusCounts): string {
  const parts = [`${counts.confirmed} confirmed`];
  if (counts.markedByYou > 0) {
    parts.push(`${counts.markedByYou} marked by you`);
  }
  parts.push(`${counts.unclear} unclear`, `${counts.missing} missing`);
  return parts.join(", ");
}

/**
 * Derived sixth project-details line: "What each button does".
 * Green/client-confirmed ONLY if every listed button's `opens` is confirmed
 * with origin "client" (§18.8).
 */
export function deriveButtonSummary(elements: Element[]): DerivedButtonSummary {
  if (elements.length === 0) {
    return {
      certainty: "missing",
      isClientConfirmed: false,
      isUserMarked: false,
      label: "Missing / TBC",
      text: "No buttons specified yet.",
    };
  }

  const allConfirmed = elements.every(
    (el) => el.opens.certainty === "confirmed",
  );
  if (!allConfirmed) {
    return {
      certainty: "unclear",
      isClientConfirmed: false,
      isUserMarked: false,
      label: "Unclear",
      text: "Some listed buttons do not have a confirmed screen yet.",
    };
  }

  const allClientConfirmed = elements.every(
    (el) => el.opens.origin === "client",
  );
  if (!allClientConfirmed) {
    return {
      certainty: "confirmed",
      isClientConfirmed: false,
      isUserMarked: true,
      label: "Marked by you",
      text: "Confirmed for the listed buttons (includes user-marked items).",
    };
  }

  return {
    certainty: "confirmed",
    isClientConfirmed: true,
    isUserMarked: false,
    label: "Confirmed",
    text: "Confirmed for the listed buttons.",
  };
}
