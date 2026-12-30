import type { Message } from "../types/state";

export interface ParsedTurn {
  speaker: string | null;
  text: string;
}

export interface ParsedPaste {
  speakers: string[];
  hasEmailQuotes: boolean;
  turns: ParsedTurn[];
}

// Formats from §5:
// 1. [date, time] Name: text
// 2. date, time - Name: text
// 3. Name: text (short name, not a URL scheme)
const BRACKET_CHAT_RE = /^\[[^\]]+\]\s+([^:\n]{1,40}):\s*(.*)$/;
const DASH_CHAT_RE = /^\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}[,\s]+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]m)?\s*-\s*([^:\n]{1,40}):\s*(.*)$/i;
const SIMPLE_SPEAKER_RE = /^([A-Za-z][A-Za-z0-9 .'_-]{0,29}):\s+(.+)$/;
const EMAIL_QUOTE_RE = /^\s*>/;
const IGNORED_PREFIXES = new Set(["http", "https", "mailto", "note", "subject", "date", "from", "to", "cc", "re", "fwd"]);

export function normalisePasteText(text: string): string {
  return text.replace(/\r\n?/g, "\n").normalize("NFC");
}

function matchSpeakerLine(line: string): { speaker: string; text: string } | null {
  const b = BRACKET_CHAT_RE.exec(line);
  if (b) {
    return { speaker: b[1].trim(), text: b[2] };
  }
  const d = DASH_CHAT_RE.exec(line);
  if (d) {
    return { speaker: d[1].trim(), text: d[2] };
  }
  const s = SIMPLE_SPEAKER_RE.exec(line);
  if (s) {
    const candidate = s[1].trim();
    const words = candidate.split(/\s+/);
    if (words.length <= 3 && !IGNORED_PREFIXES.has(candidate.toLowerCase())) {
      return { speaker: candidate, text: s[2] };
    }
  }
  return null;
}

export function parsePastedText(raw: string, includeEmailQuotes: boolean): ParsedPaste {
  const normalised = normalisePasteText(raw);
  const lines = normalised.split("\n");

  let hasEmailQuotes = false;
  const keptLines: string[] = [];
  for (const line of lines) {
    if (EMAIL_QUOTE_RE.test(line)) {
      hasEmailQuotes = true;
      if (!includeEmailQuotes) continue;
    }
    keptLines.push(line);
  }

  const turns: ParsedTurn[] = [];
  const speakerSet = new Set<string>();

  for (const line of keptLines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (turns.length > 0 && turns[turns.length - 1].text.length > 0) {
        turns[turns.length - 1].text += "\n";
      }
      continue;
    }

    const matched = matchSpeakerLine(line);
    if (matched) {
      speakerSet.add(matched.speaker);
      turns.push({ speaker: matched.speaker, text: matched.text });
    } else if (turns.length > 0) {
      const prev = turns[turns.length - 1];
      prev.text = prev.text.endsWith("\n") ? `${prev.text}${line}` : `${prev.text}\n${line}`;
    } else {
      turns.push({ speaker: null, text: line });
    }
  }

  const cleanedTurns = turns
    .map((t) => ({ speaker: t.speaker, text: t.text.trim() }))
    .filter((t) => t.text.length > 0);

  return {
    speakers: [...speakerSet],
    hasEmailQuotes,
    turns: cleanedTurns,
  };
}

export function buildMessagesFromPaste(
  parsed: ParsedPaste,
  options: {
    clientSpeaker: string | null;
    allFromClient: boolean;
  },
): Message[] {
  if (options.allFromClient || parsed.speakers.length < 2) {
    // Keep single speaker or override merged cleanly if there are untagged turns.
    const combined = parsed.turns
      .map((t) => (t.speaker && parsed.speakers.length === 1 ? t.text : t.text))
      .join("\n")
      .trim();
    if (!combined) return [];
    return [
      {
        id: "m1",
        kind: "request",
        from: "client",
        text: combined,
      },
    ];
  }

  return parsed.turns.map((turn, idx) => ({
    id: `m${idx + 1}`,
    kind: "request",
    from: turn.speaker === options.clientSpeaker ? "client" : "other",
    text: turn.text,
  }));
}
