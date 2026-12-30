import { useEffect, useRef } from "react";
import { buildHighlightSegments } from "../lib/highlight";
import type { Evidence, Message } from "../types/state";

interface OriginalMessagesProps {
  messages: Message[];
  evidences: Evidence[];
  scrollRequestId: number;
  activeLabel: string | null;
}

export function OriginalMessages({
  messages,
  evidences,
  scrollRequestId,
  activeLabel,
}: OriginalMessagesProps) {
  const firstQuoteRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (scrollRequestId > 0 && firstQuoteRef.current) {
      if (typeof firstQuoteRef.current.scrollIntoView === "function") {
        firstQuoteRef.current.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
      }
    }
  }, [scrollRequestId, evidences]);

  // Pick the first message containing any evidence so ref attachment stays pure.
  const firstQuoteMessageId =
    messages.find((m) => evidences.some((ev) => ev.messageId === m.id))?.id ??
    null;

  return (
    <section
      aria-labelledby="original-messages-heading"
      className="rounded-lg border border-slate-300 bg-white p-4 shadow-xs"
    >
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-2">
        <h2
          id="original-messages-heading"
          className="text-base font-semibold text-slate-900"
        >
          Original messages
        </h2>
        {activeLabel ? (
          <span className="text-xs font-medium text-slate-600">
            Highlighting: {activeLabel}
          </span>
        ) : (
          <span className="text-xs text-slate-500">
            Select an item to highlight its quote
          </span>
        )}
      </div>

      <div className="space-y-3">
        {messages.map((msg) => {
          const msgRanges = evidences
            .filter((ev) => ev.messageId === msg.id)
            .map((ev) => ({ start: ev.start, end: ev.end }));
          const segments = buildHighlightSegments(msg.text, msgRanges);
          const isOther = msg.from === "other";

          return (
            <article
              key={msg.id}
              data-message-id={msg.id}
              className={`rounded-md border p-3 ${
                isOther
                  ? "border-slate-200 bg-slate-100 text-slate-500"
                  : "border-slate-200 bg-slate-50/70 text-slate-900"
              }`}
            >
              <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <span>{msg.kind === "request" ? "Request" : "Reply"}</span>
                <span aria-hidden="true">·</span>
                <span>{isOther ? "Other (context only)" : "Client"}</span>
              </div>
              <p className="whitespace-pre-wrap text-sm leading-relaxed">
                {segments.map((seg, idx) => {
                  if (seg.tier === "quote") {
                    const attach =
                      seg.isFirstQuote && msg.id === firstQuoteMessageId;
                    return (
                      <mark
                        key={idx}
                        ref={attach ? firstQuoteRef : undefined}
                        className="quote-mark"
                        data-testid="highlight-quote"
                      >
                        {seg.text}
                      </mark>
                    );
                  }
                  if (seg.tier === "sentence") {
                    return (
                      <mark
                        key={idx}
                        className="sentence-mark"
                        data-testid="highlight-sentence"
                      >
                        {seg.text}
                      </mark>
                    );
                  }
                  return <span key={idx}>{seg.text}</span>;
                })}
              </p>
            </article>
          );
        })}
      </div>

      <p className="mt-4 border-t border-slate-200 pt-2.5 text-xs leading-relaxed text-slate-600">
        A quote match proves the words exist. It does not prove they were
        interpreted correctly.
      </p>
    </section>
  );
}
