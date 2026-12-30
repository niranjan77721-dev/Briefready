import type { Certainty, Origin } from "../types/state";

export interface VisualStyle {
  symbol: string;
  label: string;
  /** Classes for filled surfaces (cards, boxes, circles, main display). */
  surfaceClass: string;
  /** Classes for compact inline badges. */
  badgeClass: string;
}

/**
 * Single source of truth for §10 and §18.8 status styling.
 * - Green fill is strictly for client-confirmed items only.
 * - User-marked items use a neutral outline and "Marked by you" label.
 */
export function getItemStyle(
  certainty: Certainty,
  origin: Origin,
): VisualStyle {
  if (origin === "user") {
    if (certainty === "confirmed") {
      return {
        symbol: "✎",
        label: "Marked by you",
        surfaceClass: "bg-white border-2 border-solid border-slate-700 text-slate-900",
        badgeClass: "bg-white border border-solid border-slate-700 text-slate-900",
      };
    }
    if (certainty === "unclear") {
      return {
        symbol: "?",
        label: "Unclear · Marked by you",
        surfaceClass: "bg-amber-50/60 border-2 border-dashed border-amber-700 text-amber-950",
        badgeClass: "bg-amber-50 border border-dashed border-amber-700 text-amber-950",
      };
    }
    return {
      symbol: "!",
      label: "Missing / TBC · Marked by you",
      surfaceClass: "bg-rose-50/60 border-2 border-dotted border-rose-700 text-rose-950",
      badgeClass: "bg-rose-50 border border-dotted border-rose-700 text-rose-950",
    };
  }

  if (certainty === "confirmed") {
    return {
      symbol: "✓",
      label: "Confirmed",
      surfaceClass: "bg-emerald-50 border-2 border-solid border-emerald-700 text-emerald-950",
      badgeClass: "bg-emerald-100 border border-solid border-emerald-700 text-emerald-950",
    };
  }

  if (certainty === "unclear") {
    return {
      symbol: "?",
      label: "Unclear",
      surfaceClass: "bg-amber-50 border-2 border-dashed border-amber-700 text-amber-950",
      badgeClass: "bg-amber-100 border border-dashed border-amber-700 text-amber-950",
    };
  }

  return {
    symbol: "!",
    label: "Missing / TBC",
    surfaceClass: "bg-rose-50 border-2 border-dotted border-rose-700 text-rose-950",
    badgeClass: "bg-rose-100 border border-dotted border-rose-700 text-rose-950",
  };
}

export function StatusBadge({
  certainty,
  origin,
  labelOverride,
}: {
  certainty: Certainty;
  origin: Origin;
  labelOverride?: string;
}) {
  const style = getItemStyle(certainty, origin);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-semibold ${style.badgeClass}`}
    >
      <span aria-hidden="true">{style.symbol}</span>
      <span>{labelOverride ?? style.label}</span>
    </span>
  );
}

export function ChangedBadge() {
  return (
    <span className="inline-flex items-center rounded border border-solid border-sky-700 bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-950">
      Changed
    </span>
  );
}

export function ConflictBadge() {
  return (
    <span className="inline-flex items-center rounded border border-solid border-orange-800 bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-950">
      Conflict
    </span>
  );
}
