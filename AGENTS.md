# AGENTS.md

## 0. How to work

- Plan before coding. Build ONE phase at a time (section 16). Stop at each gate and wait for my approval.
- Before using any library or the Gemini API, check its current official docs. Pin versions and commit lockfiles.
- If something here is ambiguous, contradictory or outdated, ask me. Do not guess.
- Do not add features, pages or services that are not in this spec.
- Never say a test passed unless you ran it. Show the real output.
- Commit after each working step. Never commit secrets.
- The full spec is BriefReady_SPEC.md. Read it before planning any phase.

## 1. Product and non-negotiable rules

BriefReady turns a pasted web or app request into a clickable screen skeleton showing what is **confirmed, unclear or missing**, with client questions to close the gaps.

Users: solo freelancers, small studios (2-10 people), student and early teams.

What makes it different: **"the button is confirmed, but the screen it opens is still unknown."**

Rules that must hold everywhere:

1. Nothing is shown as confirmed by the client unless **code** has found its quote in the client's own text.
2. The content of a client-confirmed item is the client's exact words, never an AI paraphrase.
3. The AI proposes claims. It never sets a final status. Code does.
4. The user's own decisions are labelled "Marked by you" and are never overwritten silently.
5. AI output is rendered as plain text only. Never as HTML, CSS or JavaScript.
6. Client text is never logged. The API key never reaches the browser or git.

A quote match proves the words exist. It does not prove they were interpreted correctly. The user makes that judgement, and the UI must say so.
