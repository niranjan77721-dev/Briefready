import { describe, expect, it } from "vitest";
import { buildMessagesFromPaste, parsePastedText } from "../lib/speakers";

describe("parsePastedText & buildMessagesFromPaste", () => {
  it("detects WhatsApp bracket speaker lines and splits client vs other", () => {
    const raw = [
      "[12/12/26, 10:00] Me: Do you want online payment?",
      "[12/12/26, 10:02] Maya: No, just a booking form.",
    ].join("\n");
    const parsed = parsePastedText(raw, false);
    expect(parsed.speakers).toEqual(["Me", "Maya"]);

    const msgs = buildMessagesFromPaste(parsed, {
      clientSpeaker: "Maya",
      allFromClient: false,
    });
    expect(msgs).toEqual([
      { id: "m1", kind: "request", from: "other", text: "Do you want online payment?" },
      { id: "m2", kind: "request", from: "client", text: "No, just a booking form." },
    ]);
  });

  it("detects WhatsApp dash speaker lines and splits client vs other", () => {
    const raw = [
      "12/12/26, 10:00 - Me: Do you want online payment?",
      "12/12/26, 10:02 - Maya: No, just a booking form.",
    ].join("\n");
    const parsed = parsePastedText(raw, false);
    expect(parsed.speakers).toEqual(["Me", "Maya"]);

    const msgs = buildMessagesFromPaste(parsed, {
      clientSpeaker: "Maya",
      allFromClient: false,
    });
    expect(msgs).toEqual([
      { id: "m1", kind: "request", from: "other", text: "Do you want online payment?" },
      { id: "m2", kind: "request", from: "client", text: "No, just a booking form." },
    ]);
  });

  it("supports Name: text and All of this is from the client override", () => {
    const raw = "Alex: Need a simple site.\nSam: Make it fast.";
    const parsed = parsePastedText(raw, false);
    expect(parsed.speakers).toEqual(["Alex", "Sam"]);

    const overridden = buildMessagesFromPaste(parsed, {
      clientSpeaker: null,
      allFromClient: true,
    });
    expect(overridden).toHaveLength(1);
    expect(overridden[0].from).toBe("client");
  });

  it("excludes > email quote lines by default and includes when toggled", () => {
    const raw = "Please build a contact page.\n> Earlier: add online payment";
    const excl = parsePastedText(raw, false);
    expect(excl.hasEmailQuotes).toBe(true);
    expect(excl.turns.map((t) => t.text).join("\n")).not.toContain("online payment");

    const incl = parsePastedText(raw, true);
    expect(incl.turns.map((t) => t.text).join("\n")).toContain("online payment");
  });
});
