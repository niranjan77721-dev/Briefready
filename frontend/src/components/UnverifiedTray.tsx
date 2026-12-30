import type { UnverifiedItem } from "../types/state";

interface UnverifiedTrayProps {
  items: UnverifiedItem[];
  onAddAsUserMarked: (item: UnverifiedItem) => void;
}

/**
 * "Not found in client's words" tray (§7 & §18.1).
 * Never displays or stores a failed quote. Adding an item marks it unclear with origin "user".
 */
export function UnverifiedTray({
  items,
  onAddAsUserMarked,
}: UnverifiedTrayProps) {
  if (items.length === 0) return null;

  return (
    <section
      aria-labelledby="unverified-heading"
      data-testid="unverified-tray"
      className="rounded-lg border border-dashed border-slate-400 bg-slate-50 p-4"
    >
      <div className="mb-2 border-b border-slate-200 pb-2">
        <h2
          id="unverified-heading"
          className="text-base font-semibold text-slate-900"
        >
          Not found in client’s words
        </h2>
        <p className="text-xs text-slate-600">
          These suggestions could not be matched uniquely in the client’s text,
          so they are not shown as confirmed.
        </p>
      </div>

      <ul className="space-y-2">
        {items.map((item) => (
          <li
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-300 bg-white p-3"
          >
            <div>
              <p className="text-sm font-semibold text-slate-900">
                {item.label}
              </p>
              <p className="text-xs text-slate-600">{item.question}</p>
            </div>
            <button
              type="button"
              onClick={() => onAddAsUserMarked(item)}
              className="rounded border border-slate-700 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              Add as Marked by you
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
