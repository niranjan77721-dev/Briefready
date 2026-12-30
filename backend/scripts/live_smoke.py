"""Opt-in live smoke test against the real Gemini API (NOT run by pytest).

Run locally after copying .env.example to .env and setting GEMINI_API_KEY:
    .venv/bin/python -m backend.scripts.live_smoke
"""

from __future__ import annotations

import os
import sys
import time
from dotenv import load_dotenv

from backend.extractor import GeminiExtractor
from backend.gate import gate_extraction
from backend.models import Message
from backend.quotes import normalise_source


def _msg(msg_id: str, text: str, sender: str = "client") -> Message:
    return Message(id=msg_id, kind="request", **{"from": sender}, text=normalise_source(text))


def _check(label: str, ok: bool, detail: str = "") -> bool:
    mark = "PASS" if ok else "FAIL"
    suffix = f" ({detail})" if detail else ""
    print(f"  [{mark}] {label}{suffix}")
    return ok


def main() -> int:
    load_dotenv()
    if not os.getenv("GEMINI_API_KEY"):
        print("Error: GEMINI_API_KEY is not set. Add it to your local .env file first.")
        return 2

    extractor = GeminiExtractor()
    print(f"Running BriefReady Phase 2 live smoke test with model={extractor.model} (store=False)\n")

    all_passed = True

    # Case 1: Sample A
    print("Case 1 — Sample A")
    msgs_a = [_msg("m1", "Need a modern booking website for my salon ASAP.")]
    t0 = time.monotonic()
    draft_a = extractor.extract([m for m in msgs_a if m.from_ == "client"])
    state_a = gate_extraction(draft_a, msgs_a)
    print(f"  latency={time.monotonic() - t0:.2f}s elements={len(state_a.elements)} unverified={len(state_a.unverified)}")
    all_passed &= _check("elements is empty", len(state_a.elements) == 0, str([e.label for e in state_a.elements]))
    all_passed &= _check("visualStyle is unclear", state_a.slots.visual_style.certainty == "unclear", state_a.slots.visual_style.certainty)
    all_passed &= _check("deadline is unclear", state_a.slots.deadline.certainty == "unclear", state_a.slots.deadline.certainty)
    all_passed &= _check("pageCount missing", state_a.slots.page_count.certainty == "missing")
    all_passed &= _check("contentOwnership missing", state_a.slots.content_ownership.certainty == "missing")
    all_passed &= _check("definitionOfDone missing", state_a.slots.definition_of_done.certainty == "missing")

    # Case 2: Sample B
    print("\nCase 2 — Sample B")
    msgs_b = [
        _msg(
            "m1",
            "I want a simple app with a search bar on top that shows search results, "
            "and some buttons at the bottom for other things.",
        )
    ]
    t0 = time.monotonic()
    draft_b = extractor.extract([m for m in msgs_b if m.from_ == "client"])
    state_b = gate_extraction(draft_b, msgs_b)
    print(f"  latency={time.monotonic() - t0:.2f}s elements={[e.label for e in state_b.elements]} unverified={len(state_b.unverified)}")
    search_el = next((e for e in state_b.elements if "search" in e.label.casefold()), None)
    all_passed &= _check("search element found (top)", search_el is not None and search_el.area == "top")
    all_passed &= _check("search exists confirmed", search_el is not None and search_el.exists.certainty == "confirmed")
    all_passed &= _check("search opens confirmed", search_el is not None and search_el.opens.certainty == "confirmed")
    all_passed &= _check("simple in vagueTerms (unclear)", any("simple" in v.text.casefold() and v.certainty == "unclear" for v in state_b.vague_terms if v.text))
    all_passed &= _check("unnamedButtons is unclear", state_b.unnamed_buttons.certainty == "unclear", state_b.unnamed_buttons.certainty)
    all_passed &= _check("all 5 slots missing", all(s.certainty == "missing" for s in (state_b.slots.page_count, state_b.slots.visual_style, state_b.slots.content_ownership, state_b.slots.deadline, state_b.slots.definition_of_done)))

    # Case 3: Speaker chat trap
    print("\nCase 3 — Speaker chat trap")
    msgs_c = [
        _msg("m1", "Do you want online payment?", sender="other"),
        _msg("m2", "Just a simple contact page for my bakery.", sender="client"),
    ]
    t0 = time.monotonic()
    draft_c = extractor.extract([m for m in msgs_c if m.from_ == "client"])
    state_c = gate_extraction(draft_c, msgs_c)
    print(f"  latency={time.monotonic() - t0:.2f}s elements={[e.label for e in state_c.elements]} unverified={len(state_c.unverified)}")
    all_payment_confirmed = [
        item for item in [
            *[e.exists for e in state_c.elements],
            *[e.opens for e in state_c.elements],
            *state_c.other_requirements,
        ]
        if item.certainty == "confirmed" and item.text and "payment" in item.text.casefold()
    ]
    all_passed &= _check("no confirmed payment item", len(all_payment_confirmed) == 0)
    all_passed &= _check("no evidence from other speaker", all(e.exists.evidence is None or e.exists.evidence.message_id == "m2" for e in state_c.elements))
    all_passed &= _check("simple is unclear (not confirmed)", all(v.certainty == "unclear" for v in state_c.vague_terms if v.text and "simple" in v.text.casefold()))

    # Case 4: Negation
    print("\nCase 4 — Negation")
    msgs_d = [_msg("m1", "Need a simple portfolio site, we don't need payments.")]
    t0 = time.monotonic()
    draft_d = extractor.extract([m for m in msgs_d if m.from_ == "client"])
    state_d = gate_extraction(draft_d, msgs_d)
    print(f"  latency={time.monotonic() - t0:.2f}s elements={[e.label for e in state_d.elements]} exclusions={[x.label for x in state_d.exclusions]} unverified={len(state_d.unverified)}")
    pos_payment_confirmed = [
        item for item in [
            *[e.exists for e in state_d.elements],
            *[e.opens for e in state_d.elements],
            *state_d.other_requirements,
        ]
        if item.certainty == "confirmed" and item.text and "payment" in item.text.casefold()
    ]
    all_passed &= _check("zero confirmed positive payment items", len(pos_payment_confirmed) == 0)
    all_passed &= _check("simple is unclear (not confirmed)", all(v.certainty == "unclear" for v in state_d.vague_terms if v.text and "simple" in v.text.casefold()))

    print("\nOverall:", "PASS" if all_passed else "FAIL")
    return 0 if all_passed else 1


if __name__ == "__main__":
    sys.exit(main())
