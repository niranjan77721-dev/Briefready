export interface PiiWarning {
  kind: "email" | "phone" | "password" | "api_key";
  label: string;
}

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/;
const PHONE_RE = /(?:\+?\d[\d\s().-]{7,}\d)/;
const PASSWORD_RE = /\b(?:password|passwd|pwd|passcode)\s*[:=]\s*\S+/i;
const API_KEY_RE =
  /\b(?:AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|api[_-]?key\s*[:=]\s*\S+)/i;

/**
 * Flags likely sensitive details before sending text to the API (§13).
 * Never returns or logs the matched secret values themselves.
 */
export function detectPii(text: string): PiiWarning[] {
  const warnings: PiiWarning[] = [];
  if (EMAIL_RE.test(text)) {
    warnings.push({ kind: "email", label: "an email address" });
  }
  if (PHONE_RE.test(text)) {
    warnings.push({ kind: "phone", label: "a phone number" });
  }
  if (PASSWORD_RE.test(text)) {
    warnings.push({ kind: "password", label: "a password" });
  }
  if (API_KEY_RE.test(text)) {
    warnings.push({ kind: "api_key", label: "an API key or token" });
  }
  return warnings;
}
