import { useEffect, useMemo, useRef, useState } from "react";
import { extractMessages } from "../lib/api";
import { detectPii } from "../lib/piiCheck";
import { buildMessagesFromPaste, parsePastedText } from "../lib/speakers";
import type { ProjectState } from "../types/state";

export const MAX_INTAKE_CHARS = 6000;
const SLOW_REQUEST_MS = 4000;
const GEMINI_TERMS_URL = "https://aistudio.google.com/docs/terms";

interface IntakePanelProps {
  tier: "free" | "paid";
  onExtracted: (state: ProjectState) => void;
  onLoadSampleA: () => void;
  onLoadSampleB: () => void;
}

export function IntakePanel({
  tier,
  onExtracted,
  onLoadSampleA,
  onLoadSampleB,
}: IntakePanelProps) {
  const [rawText, setRawText] = useState("");
  const [includeEmailQuotes, setIncludeEmailQuotes] = useState(false);
  const [clientSpeaker, setClientSpeaker] = useState<string | null>(null);
  const [allFromClient, setAllFromClient] = useState(false);
  const [piiAcknowledged, setPiiAcknowledged] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSlow, setIsSlow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unsupportedMessage, setUnsupportedMessage] = useState<string | null>(null);

  const slowTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (slowTimerRef.current !== null) {
        window.clearTimeout(slowTimerRef.current);
      }
    };
  }, []);

  const parsed = useMemo(
    () => parsePastedText(rawText, includeEmailQuotes),
    [rawText, includeEmailQuotes],
  );
  const piiWarnings = useMemo(() => detectPii(rawText), [rawText]);

  const needsSpeakerChoice =
    parsed.speakers.length >= 2 &&
    !allFromClient &&
    (clientSpeaker === null || !parsed.speakers.includes(clientSpeaker));

  const showPiiWarning = piiWarnings.length > 0 && !piiAcknowledged;

  const handleTextChange = (next: string) => {
    setRawText(next.slice(0, MAX_INTAKE_CHARS));
    setPiiAcknowledged(false);
    setError(null);
    setUnsupportedMessage(null);
  };

  const runAnalyse = async () => {
    if (isLoading) return;
    if (!rawText.trim()) {
      setError("Please paste a client request first.");
      return;
    }
    if (needsSpeakerChoice) {
      setError("Please choose which speaker is the client, or select 'All of this is from the client'.");
      return;
    }

    const messages = buildMessagesFromPaste(parsed, {
      clientSpeaker,
      allFromClient,
    });
    if (messages.filter((m) => m.from === "client" && m.text.trim()).length === 0) {
      setError("No client text found to analyse.");
      return;
    }

    setError(null);
    setUnsupportedMessage(null);
    setIsLoading(true);
    setIsSlow(false);
    slowTimerRef.current = window.setTimeout(() => setIsSlow(true), SLOW_REQUEST_MS);

    try {
      const result = await extractMessages(messages);
      if (!result.supported) {
        setUnsupportedMessage(result.message);
      } else {
        onExtracted(result.state);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please retry.",
      );
    } finally {
      if (slowTimerRef.current !== null) {
        window.clearTimeout(slowTimerRef.current);
        slowTimerRef.current = null;
      }
      setIsLoading(false);
      setIsSlow(false);
    }
  };

  return (
    <section
      aria-labelledby="intake-heading"
      className="rounded-lg border border-slate-300 bg-white p-4 shadow-xs"
    >
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-2">
        <h2 id="intake-heading" className="text-base font-semibold text-slate-900">
          Paste a client request
        </h2>
        <span
          data-testid="char-counter"
          className="text-xs font-medium text-slate-600"
        >
          {rawText.length} / {MAX_INTAKE_CHARS} characters
        </span>
      </div>

      <label htmlFor="client-request-input" className="sr-only">
        Client request text
      </label>
      <textarea
        id="client-request-input"
        value={rawText}
        onChange={(e) => handleTextChange(e.target.value)}
        maxLength={MAX_INTAKE_CHARS}
        rows={6}
        placeholder="Paste the client's message or chat here..."
        className="w-full rounded-md border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-slate-900"
      />

      {/* Speaker detection guidance (§5) */}
      {parsed.speakers.length === 0 ? (
        <p className="mt-2 text-xs text-slate-600">
          Paste only the client’s words.
        </p>
      ) : null}

      {parsed.hasEmailQuotes ? (
        <label className="mt-2 flex items-center gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={includeEmailQuotes}
            onChange={(e) => setIncludeEmailQuotes(e.target.checked)}
            className="h-4 w-4 rounded border-slate-400"
          />
          <span>Include quoted email lines (lines starting with &gt;)</span>
        </label>
      ) : null}

      {parsed.speakers.length >= 2 ? (
        <div
          data-testid="speaker-selector"
          className="mt-3 rounded-md border border-amber-700 bg-amber-50 p-3"
        >
          <p className="text-sm font-semibold text-amber-950">
            Which one is the client?
          </p>
          <p className="mt-0.5 text-xs text-amber-900">
            Only the client’s messages are sent to the model or used as evidence.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {parsed.speakers.map((name) => {
              const active = !allFromClient && clientSpeaker === name;
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setAllFromClient(false);
                    setClientSpeaker(name);
                  }}
                  className={`rounded border px-2.5 py-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                    active
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-amber-800 bg-white text-slate-900 hover:bg-amber-100"
                  }`}
                >
                  {name}
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={allFromClient}
              onClick={() => {
                setAllFromClient((prev) => !prev);
                setClientSpeaker(null);
              }}
              className={`rounded border px-2.5 py-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                allFromClient
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-400 bg-white text-slate-900 hover:bg-slate-100"
              }`}
            >
              All of this is from the client
            </button>
          </div>
        </div>
      ) : null}

      {/* Pre-send PII warning (§13) */}
      {showPiiWarning ? (
        <div
          role="alert"
          data-testid="pii-warning"
          className="mt-3 rounded-md border border-orange-800 bg-orange-50 p-3 text-xs text-orange-950"
        >
          <p className="font-semibold">
            Possible personal or secret details detected:{" "}
            {piiWarnings.map((w) => w.label).join(", ")}.
          </p>
          <p className="mt-1">
            Review and remove sensitive details before sending.
          </p>
          <button
            type="button"
            onClick={() => setPiiAcknowledged(true)}
            className="mt-2 rounded border border-orange-800 bg-white px-2.5 py-1 text-xs font-medium text-orange-950 hover:bg-orange-100"
          >
            Continue anyway
          </button>
        </div>
      ) : null}

      {/* Privacy notice switched by GEMINI_TIER (§13) */}
      <p
        data-testid="privacy-notice"
        className="mt-3 rounded border border-slate-200 bg-slate-50 p-2.5 text-xs leading-relaxed text-slate-700"
      >
        {tier === "free"
          ? "Your text is sent to Google's Gemini API. On the free tier Google may use it to improve its products and human reviewers may read it. Do not paste personal or confidential details. "
          : "Your text is sent to Google's Gemini API. "}
        <a
          href={GEMINI_TERMS_URL}
          target="_blank"
          rel="noreferrer"
          className="font-semibold text-slate-900 underline"
        >
          Google Gemini API terms
        </a>
        .
      </p>

      {isSlow ? (
        <p role="status" className="mt-2 text-xs font-medium text-sky-900">
          Server is waking up, this can take about a minute.
        </p>
      ) : null}

      {unsupportedMessage ? (
        <p
          role="alert"
          className="mt-2 rounded border border-amber-700 bg-amber-50 p-2.5 text-xs font-medium text-amber-950"
        >
          {unsupportedMessage}
        </p>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded border border-rose-700 bg-rose-50 p-2.5 text-xs text-rose-950"
        >
          <span className="font-medium">{error}</span>
          <button
            type="button"
            onClick={() => void runAnalyse()}
            disabled={isLoading}
            className="rounded border border-rose-800 bg-white px-2.5 py-1 text-xs font-semibold text-rose-950 hover:bg-rose-100 disabled:opacity-50"
          >
            Retry
          </button>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void runAnalyse()}
          disabled={isLoading || !rawText.trim() || needsSpeakerChoice || showPiiWarning}
          className="rounded-md border border-slate-900 bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isLoading ? "Analysing..." : "Analyse"}
        </button>

        <button
          type="button"
          onClick={onLoadSampleA}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 hover:bg-slate-100"
        >
          Try sample A
        </button>
        <button
          type="button"
          onClick={onLoadSampleB}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 hover:bg-slate-100"
        >
          Try sample B
        </button>
      </div>
    </section>
  );
}
