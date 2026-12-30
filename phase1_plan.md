# BriefReady — Phase 1 Implementation Plan (Updated with §18 Decisions)

> Status: **Waiting for approval.** No application code has been written yet.
> Updated files so far: [AGENTS.md](file:///home/antigravity/AGENTS.md) and §18 Decisions appended to [BriefReady_SPEC.md](file:///home/antigravity/upload/7bd9d876-e209-4855-bd57-9616f83c4a4b/BriefReady_SPEC.md).

## Phase 1 Goal & Boundaries (§16 & §18.5)
- **In scope:** `git init`, `.python-version`, `backend/models.py`, TypeScript schemas + pure helpers, complete `ProjectState` JSON fixtures in `fixtures/`, two-column Review view with highlights, fixed-layout Skeleton, status counts, Project details, both sample buttons, `"Apply sample reply"`, and automated tests (frontend + backend fixture validation).
- **Out of scope for Phase 1:** API routes, Gemini SDK calls, quote checker (`quotes.py`), intake text box, speaker picker, Brief / Checklist / Questions tabs, editing, conflict resolution, `sessionStorage`, save/open session file, rate limiting.

---

## Step 1 — Repo & Pinned Tooling
- Run `git init` in `/home/antigravity`.
- Add `.gitignore` (ignores `node_modules/`, `.venv/`, `.env`, `dist/`, `__pycache__/`, `.pytest_cache/`).
- Add `.python-version` containing `3.12` (so Render uses Python 3.12 rather than its `3.14.10` default).
- Scaffold `frontend/` with Vite, React, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), ESLint (with rule forbidding `dangerouslySetInnerHTML`), Vitest, `@testing-library/react`, `@testing-library/jest-dom`, and `jsdom`.
- **Supply-chain pinning rule (§18.6):** Resolve and pin **exact** versions (`save-exact`, no `^`/`~`) in `frontend/package.json` and `backend/requirements.txt` (plus commit `frontend/package-lock.json`), **skipping any release published less than 14 days before Dec 30, 2026** (i.e., after **Dec 16, 2026**).
  - Known recent releases to skip: `vite` `8.4.6` (Dec 24), `@vitejs/plugin-react` `6.4.0` (Dec 22). I will inspect npm/PyPI publish timestamps before pinning each package (e.g., `react` `19.3.1`, `@types/react` `19.3.4`, `tailwindcss` / `@tailwindcss/vite` `4.3.5`, `vitest` `5.1.2`, `@testing-library/react` `16.3.3` are all > 14 days old).
- Create `backend/requirements.txt` with exact pinned versions (> 14 days old) for `pydantic` and `pytest` only (FastAPI and `google-genai` wait until Phase 2).
- Commit Step 1.

---

## Step 2 — Shared Schemas & Pure Helpers

### Frontend: `frontend/src/types/state.ts`
Matches §4 & §18.1 exactly:
- `Certainty = "confirmed" | "unclear" | "missing"`
- `Origin = "client" | "user" | "none"`
- `Message = { id: string; kind: "request" | "reply"; from: "client" | "other"; text: string }`
- `Evidence = { messageId: string; start: number; end: number; quote: string }` (UTF-16 code-unit offsets)
- `Conflict = { text: string | null; evidence: Evidence | null; action: "update" | "remove" }`
- `Item = { id: string; certainty: Certainty; origin: Origin; text: string | null; evidence: Evidence | null; question: string; changed: boolean; conflict: Conflict | null }`
- `NamedItem = Item & { label: string }`
- `Element = { id: string; label: string; area: "top" | "nav"; exists: Item; opens: Item }`
- `UnverifiedItem = { id: string; label: string; target: "element" | "screen" | "slot" | "note"; targetId: string | null; area: "top" | "nav" | null; question: string }` (never stores or renders the failed quote)
- `Slots = { pageCount: Item; visualStyle: Item; contentOwnership: Item; deadline: Item; definitionOfDone: Item }` (all 5 required)
- `ProjectState = { schemaVersion: 1; messages: Message[]; elements: Element[]; unnamedButtons: Item; homeScreen: Item; slots: Slots; vagueTerms: NamedItem[]; otherRequirements: NamedItem[]; exclusions: NamedItem[]; unverified: UnverifiedItem[] }`

### Frontend pure helpers:
- `frontend/src/lib/stateUtils.ts`:
  - `hasEvidenceOverlap(a: Evidence | null, b: Evidence | null): boolean` — true when same `messageId` and ranges intersect (`a.start < b.end && b.start < a.end`).
  - `isVagueTermOverlappingSlot(term: NamedItem, slots: Slots): boolean` — used to skip double-counting (and later double-asking).
  - `countStatuses(state: ProjectState): { confirmed: number; unclear: number; missing: number }` implementing §18.3:
    - Counts: each element's `exists` and `opens`, `homeScreen`, all 5 `slots`, `otherRequirements`, non-overlapping `vagueTerms`, and `unnamedButtons` **only when `unclear`**.
    - Excludes: `exclusions`, `unverified`, and the derived line.
  - `deriveButtonSummary(elements: Element[]): { certainty: Certainty; label: string; text: string }`:
    - `missing` if `elements.length === 0`
    - `unclear` if any element's `opens.certainty !== "confirmed"`
    - `confirmed` otherwise (*"Confirmed for the listed buttons"*)
- `frontend/src/lib/highlight.ts`:
  - Pure UTF-16 highlighter returning plain-text segments (`before`, `sentenceBefore`, `quote`, `sentenceAfter`, `after`) — zero HTML injection, safe with emojis and non-Latin scripts.

### Backend: `backend/models.py`
- Pydantic v2 models mirroring `ProjectState` (`schemaVersion: Literal[1]`, nested required `slots`, `NamedItem`, `UnverifiedItem` without a `quote` field, camelCase JSON serialization/validation via `alias_generator=to_camel` + `populate_by_name=True`).
- Also define `ExtractionDraft`, `Claim`, `ElementDraft`, `Slot`, `Note` from §6 so Phase 2 builds directly on them.
- Commit Step 2.

---

## Step 3 — Sample Fixtures (`fixtures/`)
Three complete, synthetic `ProjectState` JSON files at top-level `fixtures/` (§18.4):

1. **`fixtures/sample-a.json`** — Message: `"Need a modern booking website for my salon ASAP."`
   - `elements`: `[]`
   - `homeScreen`: `missing`
   - `unnamedButtons`: `missing` (not counted)
   - `slots`:
     - `pageCount`: `missing`
     - `visualStyle`: `unclear`, quote `"modern"`
     - `contentOwnership`: `missing`
     - `deadline`: `unclear`, quote `"ASAP"`
     - `definitionOfDone`: `missing`
   - `otherRequirements`: `[{ label: "Booking website", certainty: "confirmed", origin: "client", quote: "booking website for my salon" }]`
   - `vagueTerms`: `"modern"` (`unclear`, overlaps `visualStyle` -> shown, not counted/asked twice), `"ASAP"` (`unclear`, overlaps `deadline` -> shown, not counted/asked twice)
   - `exclusions`: `[]`, `unverified`: `[]`
   - **Verified count:** `1 confirmed, 2 unclear, 4 missing`.

2. **`fixtures/sample-b-before.json`** — Message: `"I want a simple app with a search bar on top that shows search results, and some buttons at the bottom for other things."`
   - `elements`: `Search` (`area: "top"`, `exists`: confirmed `"a search bar on top"`, `opens`: confirmed `"shows search results"`)
   - `homeScreen`: `missing`
   - `unnamedButtons`: `unclear`, quote `"some buttons at the bottom for other things"` (counted)
   - `slots`: all 5 `missing`
   - `vagueTerms`: `"simple"` (`unclear`, no slot overlap -> counted)
   - `otherRequirements`: `[]`, `exclusions`: `[]`, `unverified`: `[]`
   - **Verified count:** `2 confirmed, 2 unclear, 6 missing`.

3. **`fixtures/sample-b-after.json`** — Adds reply message: `"Put Feed and Library at the bottom. Feed shows a list of new posts. Not sure yet what goes in Library."`
   - `elements`:
     - `Search` (`area: "top"`): unchanged (`changed: false`)
     - `Feed` (`area: "nav"`): `exists` confirmed (`"Feed"` / `"Put Feed and Library at the bottom."`), `opens` confirmed (`"Feed shows a list of new posts."`), `changed: true`
     - `Library` (`area: "nav"`): `exists` confirmed, `opens` unclear (`"Not sure yet what goes in Library."`), `changed: true`
   - `homeScreen`: `missing`
   - `unnamedButtons`: stays `unclear` (same evidence from request message)
   - `slots`: all 5 `missing`
   - `vagueTerms`: `"simple"` (`unclear`)
   - **Verified count:** `5 confirmed, 3 unclear, 6 missing`.

All evidence offsets will be computed and verified programmatically with UTF-16 indexing (`text.slice(start, end) === quote`).
- Note: Vite can import JSON directly from `../fixtures/*.json` via configured `resolve` / relative import (keeping `fixtures/` as the single source of truth for both pytest and Vitest; verify Vite `server.fs.allow` if needed).
- Commit Step 3.

---

## Step 4 — Two-Column Review View & Skeleton UI
Plain, readable Tailwind v4 UI following §10 and §18.2–18.3:
- **Header:** BriefReady title, `"Try sample A"`, `"Try sample B"`, and (when Sample B before-reply is loaded) `"Apply sample reply"`. Persistent label: `"Synthetic sample, not a real client"`.
- **Count bar:** Plain text count (`"1 confirmed, 2 unclear, 4 missing"`, no percentage) + brief notice: *"A quote match proves the words exist. It does not prove they were interpreted correctly."*
- **Two-column layout** (stacks on phone with a `"Original"` / `"Skeleton"` toggle button):
  - **Left (Original messages):** Each message labelled `Request` / `Reply` and speaker role (`Client` / `Other`, with `"other"` greyed). Rendered strictly as plain text. Selecting an item highlights its exact quote (strong) and surrounding sentence (faint).
  - **Right (Skeleton):**
    - **Top area:** up to 2 clickable boxes (`<button aria-pressed={...}>`). Clicking the already-selected button deselects it and returns to `homeScreen`.
    - **Main display (`aria-live="polite"`):** Shows `homeScreen` when nothing is selected; otherwise shows the selected control's `exists` and `opens` status badges, exact quote (or missing/not-specified text), `"Changed"` badge if applicable, and plain-language question.
    - **Bottom navigation:** up to 5 clickable circles (`aria-pressed`) + `"Other buttons"` circle (`unclear` with quote, or `missing` `"not specified"`), all clickable.
    - **Overflow list:** `"More items"` if > 2 top or > 5 nav elements.
    - **Project details:** The 5 slots (`pageCount`, `visualStyle`, `contentOwnership`, `deadline`, `definitionOfDone` — **no `homeScreen` row**, per §18.2) + derived 6th line (*"What each button does"*).
    - **Lists:** `vagueTerms` (overlapping ones marked `"Shown in slot"` so it's clear they aren't double-counted), `otherRequirements`, `exclusions`. Every row is clickable to highlight its quote on the left.
- **Status styling (§10):**
  - Client-confirmed: green fill, solid border, check icon, `"Confirmed"`
  - Unclear: amber, dashed border, `"?"` icon, `"Unclear"`
  - Missing: red, dotted border, `"!"` icon, `"Missing / TBC"`
  - User-marked (supported by component): outline style + `"Marked by you"` badge
  - Visible focus rings, real `<button>` elements, WCAG AA contrast, colour never the sole signal.
- Commit Step 4.

---

## Step 5 — Tests, Checks & Visual Verification (Phase 1 Gate)
- **Backend (`pytest`):**
  - Validate all 3 fixture files against `backend.models.ProjectState`.
  - Verify `UnverifiedItem` rejects/forbids any `quote` field.
  - Verify UTF-16 slice check in Python (`text.encode("utf-16-le")` offset slice equals `quote`) and `from == "client"` on every `Evidence`.
  - Verify `schemaVersion == 1` and all 5 slots required.
- **Frontend (`Vitest` + `React Testing Library`):**
  - Fixture integrity: for every fixture and every `Evidence`, `message.text.slice(ev.start, ev.end) === ev.quote`, and `from === "client"`.
  - Exact counts: Sample A = `1 / 2 / 4`, Sample B before = `2 / 2 / 6`, Sample B after = `5 / 3 / 6` (including overlap deduplication and `unnamedButtons` conditional counting).
  - Click flows:
    - Nothing selected -> Main display shows `homeScreen`.
    - Clicking `Search` -> `aria-pressed="true"`, Main display shows confirmed button + confirmed screen quote; clicking `Search` again returns to `homeScreen`.
    - Clicking `"Other buttons"` -> Sample B shows `Unclear` with quote; Sample A shows `Missing / TBC` `"not specified"`.
    - Clicking `"Apply sample reply"` -> `Feed` confirmed/confirmed (`Changed`), `Library` confirmed/unclear (`Changed`), `Search` unchanged, `"Other buttons"` stays unclear.
  - Derived line states (`missing` / `confirmed` / `unclear`).
  - Accessibility: every status has visible text; `aria-live="polite"` on main display; `aria-pressed` toggles cleanly.
- Run and show real output of:
  - `npm run lint` (includes `dangerouslySetInnerHTML` ban)
  - `npm run typecheck`
  - `npm test`
  - `npm run build`
  - `pytest`
- Visually verify the built UI on desktop & mobile viewports using the browser subagent.
- Commit Step 5 and **stop at the Phase 1 Gate**.

---

## Carried Forward to Phases 2–4 (from §18.6)
- **Phase 2:** Use `client.interactions.create(..., store=False)` with `gemini-3.5-flash-lite` (no `temperature`/`top_p`/`top_k`), and include a unit test asserting `store=False` is passed.
- **Phase 4:** Document in `README.md` that serving users in the EEA, Switzerland, or the UK requires the paid Gemini API tier.
