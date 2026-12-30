export type HighlightTier = "quote" | "sentence" | "none";

export interface OffsetRange {
  start: number;
  end: number;
}

export interface TextSegment {
  text: string;
  tier: HighlightTier;
  /** True on the first quote segment so mobile "See in original" can scroll to it. */
  isFirstQuote: boolean;
}

function mergeRanges(ranges: OffsetRange[]): OffsetRange[] {
  if (ranges.length === 0) return [];
  const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: OffsetRange[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

function isSentenceTerminator(ch: string): boolean {
  return ch === "." || ch === "!" || ch === "?";
}

function findSentenceRange(text: string, range: OffsetRange): OffsetRange {
  let start = range.start;
  while (start > 0) {
    const prev = text[start - 1];
    if (prev === "\n") break;
    if (isSentenceTerminator(prev) && /\s/.test(text[start] ?? "")) {
      // Advance past whitespace right after the previous sentence terminator.
      while (start < range.start && /\s/.test(text[start])) {
        start += 1;
      }
      break;
    }
    start -= 1;
  }

  let end = range.end;
  // If the quote already ends on a terminator, don't bleed into the next sentence.
  const endsWithTerminator =
    end > 0 && isSentenceTerminator(text[end - 1]);
  if (!endsWithTerminator) {
    while (end < text.length) {
      const ch = text[end];
      if (ch === "\n") break;
      end += 1;
      if (isSentenceTerminator(ch)) break;
    }
  }

  return { start, end };
}

function isCovered(
  ranges: OffsetRange[],
  start: number,
  end: number,
): boolean {
  return ranges.some((r) => r.start <= start && end <= r.end);
}

/**
 * Splits plain text into non-overlapping highlight segments using UTF-16 offsets.
 * Accepts multiple ranges, including overlapping or nested ranges.
 */
export function buildHighlightSegments(
  text: string,
  rawRanges: OffsetRange[],
): TextSegment[] {
  const validQuotes = rawRanges
    .map((r) => ({
      start: Math.max(0, Math.min(text.length, r.start)),
      end: Math.max(0, Math.min(text.length, r.end)),
    }))
    .filter((r) => r.start < r.end);

  if (validQuotes.length === 0) {
    return [{ text, tier: "none", isFirstQuote: false }];
  }

  const mergedQuotes = mergeRanges(validQuotes);
  const mergedSentences = mergeRanges(
    mergedQuotes.map((q) => findSentenceRange(text, q)),
  );

  const boundsSet = new Set<number>([0, text.length]);
  for (const r of mergedQuotes) {
    boundsSet.add(r.start);
    boundsSet.add(r.end);
  }
  for (const r of mergedSentences) {
    boundsSet.add(r.start);
    boundsSet.add(r.end);
  }

  const bounds = [...boundsSet].sort((a, b) => a - b);
  const segments: TextSegment[] = [];
  let markedFirstQuote = false;

  for (let i = 0; i < bounds.length - 1; i += 1) {
    const start = bounds[i];
    const end = bounds[i + 1];
    if (start >= end) continue;

    let tier: HighlightTier = "none";
    if (isCovered(mergedQuotes, start, end)) {
      tier = "quote";
    } else if (isCovered(mergedSentences, start, end)) {
      tier = "sentence";
    }

    const isFirstQuote = tier === "quote" && !markedFirstQuote;
    if (isFirstQuote) {
      markedFirstQuote = true;
    }

    segments.push({
      text: text.slice(start, end),
      tier,
      isFirstQuote,
    });
  }

  return segments;
}
