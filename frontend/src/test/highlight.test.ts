import { describe, expect, it } from "vitest";
import { buildHighlightSegments } from "../lib/highlight";

describe("buildHighlightSegments", () => {
  it("highlights multiple disjoint quotes and their surrounding sentence", () => {
    const text = "First sentence. I want a search bar that shows results. Third sentence.";
    const q1 = "search bar";
    const q2 = "shows results";
    const r1 = { start: text.indexOf(q1), end: text.indexOf(q1) + q1.length };
    const r2 = { start: text.indexOf(q2), end: text.indexOf(q2) + q2.length };

    const segments = buildHighlightSegments(text, [r1, r2]);
    expect(segments.map((s) => s.text).join("")).toBe(text);

    const quotes = segments.filter((s) => s.tier === "quote").map((s) => s.text);
    expect(quotes).toEqual(["search bar", "shows results"]);

    const sentenceText = segments
      .filter((s) => s.tier !== "none")
      .map((s) => s.text)
      .join("");
    expect(sentenceText).toBe("I want a search bar that shows results.");
    expect(segments.filter((s) => s.isFirstQuote)).toHaveLength(1);
    expect(segments.find((s) => s.isFirstQuote)?.text).toBe("search bar");
  });

  it("merges overlapping and nested ranges cleanly", () => {
    const text = "Put Feed and Library at the bottom. Next line.";
    const r1 = { start: 0, end: 20 };
    const r2 = { start: 8, end: 35 };
    const segments = buildHighlightSegments(text, [r1, r2]);

    expect(segments.map((s) => s.text).join("")).toBe(text);
    const quotes = segments.filter((s) => s.tier === "quote").map((s) => s.text);
    expect(quotes).toEqual(["Put Feed and Library at the bottom."]);
    expect(segments.find((s) => s.tier === "none")?.text).toBe(" Next line.");
  });

  it("uses UTF-16 offsets accurately with emojis", () => {
    const text = "Hi 🚀! Need booking now.";
    const quote = "booking";
    const start = text.indexOf(quote);
    const end = start + quote.length;
    const segments = buildHighlightSegments(text, [{ start, end }]);

    expect(segments.map((s) => s.text).join("")).toBe(text);
    expect(segments.filter((s) => s.tier === "quote").map((s) => s.text)).toEqual([
      "booking",
    ]);
  });
});
