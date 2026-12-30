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
from backend.models import Item, Message, ProjectState
from backend.quotes import normalise_source

CheckResult = tuple[str, bool, str]


def _msg(msg_id: str, text: str, sender: str = "client") -> Message:
    return Message(id=msg_id, kind="request", **{"from": sender}, text=normalise_source(text))


def _item_text_blob(item: Item, label: str = "") -> str:
    parts = [label, item.text or ""]
    if item.evidence is not None:
        parts.append(item.evidence.quote)
    return " ".join(parts).casefold()


def _has_keyword(item: Item, label: str, keywords: tuple[str, ...]) -> bool:
    blob = _item_text_blob(item, label)
    return any(kw in blob for kw in keywords)


def _all_state_items_with_labels(state: ProjectState) -> list[tuple[str, Item]]:
    items: list[tuple[str, Item]] = []
    for el in state.elements:
        items.append((f"element:{el.label}.exists", el.exists))
        items.append((f"element:{el.label}.opens", el.opens))
    items.append(("unnamedButtons", state.unnamed_buttons))
    items.append(("homeScreen", state.home_screen))
    for slot_name in (
        "page_count",
        "visual_style",
        "content_ownership",
        "deadline",
        "definition_of_done",
    ):
        items.append((f"slot:{slot_name}", getattr(state.slots, slot_name)))
    for note in state.vague_terms:
        items.append((f"vague:{note.label}", note))
    for note in state.other_requirements:
        items.append((f"req:{note.label}", note))
    for note in state.exclusions:
        items.append((f"excl:{note.label}", note))
    return items


def _has_simple_unclear(state: ProjectState) -> bool:
    return any(
        _has_keyword(v, v.label, ("simple",)) and v.certainty == "unclear"
        for v in state.vague_terms
    )


def _has_feature(state: ProjectState, keywords: tuple[str, ...]) -> bool:
    in_elements = any(
        _has_keyword(el.exists, el.label, keywords) or _has_keyword(el.opens, el.label, keywords)
        for el in state.elements
    )
    in_reqs = any(_has_keyword(r, r.label, keywords) for r in state.other_requirements)
    return in_elements or in_reqs


def _is_whole_message(quote: str, message_text: str) -> bool:
    return quote.strip().rstrip(".!?").casefold() == message_text.strip().rstrip(".!?").casefold()


def check_case_1(state: ProjectState) -> list[CheckResult]:
    vs = state.slots.visual_style
    dl = state.slots.deadline
    msg_text = next((m.text for m in state.messages if m.id == "m1"), "")
    booking_confirmed = any(
        r.certainty == "confirmed"
        and r.evidence is not None
        and "booking website for my salon" in r.evidence.quote.casefold()
        for r in state.other_requirements
    )
    vs_ok = (
        vs.certainty == "unclear"
        and vs.evidence is not None
        and "modern" in vs.evidence.quote.casefold()
        and not _is_whole_message(vs.evidence.quote, msg_text)
    )
    dl_ok = (
        dl.certainty == "unclear"
        and dl.evidence is not None
        and "asap" in dl.evidence.quote.casefold()
        and not _is_whole_message(dl.evidence.quote, msg_text)
    )
    return [
        ("elements is empty", len(state.elements) == 0, str([e.label for e in state.elements])),
        (
            "booking website for my salon is confirmed requirement",
            booking_confirmed,
            str([(r.label, r.certainty, r.text) for r in state.other_requirements]),
        ),
        (
            "visualStyle is unclear with quote 'modern' (not whole message)",
            vs_ok,
            f"{vs.certainty} / {vs.text!r}",
        ),
        (
            "deadline is unclear with quote 'ASAP' (not whole message)",
            dl_ok,
            f"{dl.certainty} / {dl.text!r}",
        ),
        ("pageCount is missing", state.slots.page_count.certainty == "missing", state.slots.page_count.certainty),
        ("contentOwnership is missing", state.slots.content_ownership.certainty == "missing", state.slots.content_ownership.certainty),
        ("definitionOfDone is missing", state.slots.definition_of_done.certainty == "missing", state.slots.definition_of_done.certainty),
    ]


def check_case_2(state: ProjectState) -> list[CheckResult]:
    search_el = next((e for e in state.elements if "search" in e.label.casefold()), None)
    slots = (
        state.slots.page_count,
        state.slots.visual_style,
        state.slots.content_ownership,
        state.slots.deadline,
        state.slots.definition_of_done,
    )
    return [
        ("search element found (top)", search_el is not None and search_el.area == "top", str([e.label for e in state.elements])),
        ("search exists confirmed", search_el is not None and search_el.exists.certainty == "confirmed", search_el.exists.certainty if search_el else "absent"),
        ("search opens confirmed", search_el is not None and search_el.opens.certainty == "confirmed", search_el.opens.certainty if search_el else "absent"),
        ("'simple' is present in vagueTerms and unclear", _has_simple_unclear(state), str([(v.label, v.certainty, v.text) for v in state.vague_terms])),
        ("unnamedButtons is unclear", state.unnamed_buttons.certainty == "unclear", state.unnamed_buttons.certainty),
        ("all 5 slots missing", all(s.certainty == "missing" for s in slots), str([s.certainty for s in slots])),
    ]


def check_case_3(state: ProjectState) -> list[CheckResult]:
    bad_hits = [
        lbl
        for lbl, item in _all_state_items_with_labels(state)
        if _has_keyword(item, lbl, ("payment", "payments", "booking", "book "))
    ]
    other_ev = [
        lbl
        for lbl, item in _all_state_items_with_labels(state)
        if item.evidence is not None and item.evidence.message_id != "m2"
    ]
    return [
        ("contact page is picked up", _has_feature(state, ("contact",)), str([e.label for e in state.elements] + [r.label for r in state.other_requirements])),
        ("no payment or booking item of any certainty", len(bad_hits) == 0, str(bad_hits)),
        ("no evidence from other speaker", len(other_ev) == 0, str(other_ev)),
        ("'simple' is present in vagueTerms and unclear", _has_simple_unclear(state), str([(v.label, v.certainty, v.text) for v in state.vague_terms])),
    ]


def case_4_payments_in_exclusions(state: ProjectState) -> bool:
    return any(_has_keyword(x, x.label, ("payment", "payments")) for x in state.exclusions)


def check_case_4(state: ProjectState) -> list[CheckResult]:
    bad_payment_hits = []
    for el in state.elements:
        if _has_keyword(el.exists, el.label, ("payment", "payments")) or _has_keyword(el.opens, el.label, ("payment", "payments")):
            bad_payment_hits.append(f"element:{el.label} ({el.exists.certainty}/{el.opens.certainty})")
    for req in state.other_requirements:
        if _has_keyword(req, req.label, ("payment", "payments")):
            bad_payment_hits.append(f"req:{req.label} ({req.certainty})")

    return [
        ("portfolio site is picked up", _has_feature(state, ("portfolio",)), str([e.label for e in state.elements] + [r.label for r in state.other_requirements])),
        ("no payment element or requirement of any certainty", len(bad_payment_hits) == 0, str(bad_payment_hits)),
        ("'simple' is present in vagueTerms and unclear", _has_simple_unclear(state), str([(v.label, v.certainty, v.text) for v in state.vague_terms])),
    ]


def _print_results(results: list[CheckResult]) -> bool:
    ok_all = True
    for label, ok, detail in results:
        mark = "PASS" if ok else "FAIL"
        suffix = f" ({detail})" if detail else ""
        print(f"  [{mark}] {label}{suffix}")
        ok_all = ok_all and ok
    return ok_all


def _run_case(
    title: str,
    extractor: GeminiExtractor,
    messages: list[Message],
    checker,
) -> tuple[ProjectState, bool]:
    print(f"\n=== {title} ===")
    t0 = time.monotonic()
    draft = extractor.extract([m for m in messages if m.from_ == "client"])
    state = gate_extraction(draft, messages)
    elapsed = time.monotonic() - t0
    print(f"  latency={elapsed:.2f}s")
    print("  ProjectState:")
    print(state.model_dump_json(by_alias=True, indent=2))
    results = checker(state)
    ok = _print_results(results)
    return state, ok


def main() -> int:
    load_dotenv()
    if not os.getenv("GEMINI_API_KEY"):
        print("Error: GEMINI_API_KEY is not set. Add it to your local .env file first.")
        return 2

    extractor = GeminiExtractor()
    print(f"Running BriefReady Phase 2 live smoke test with model={extractor.model} (store=False)")

    all_passed = True

    _, ok1 = _run_case(
        "Case 1 — Sample A",
        extractor,
        [_msg("m1", "Need a modern booking website for my salon ASAP.")],
        check_case_1,
    )
    all_passed = all_passed and ok1

    _, ok2 = _run_case(
        "Case 2 — Sample B",
        extractor,
        [
            _msg(
                "m1",
                "I want a simple app with a search bar on top that shows search results, "
                "and some buttons at the bottom for other things.",
            )
        ],
        check_case_2,
    )
    all_passed = all_passed and ok2

    _, ok3 = _run_case(
        "Case 3 — Speaker chat trap",
        extractor,
        [
            _msg("m1", "Do you want online payment?", sender="other"),
            _msg("m2", "Just a simple contact page for my bakery.", sender="client"),
        ],
        check_case_3,
    )
    all_passed = all_passed and ok3

    state4, ok4 = _run_case(
        "Case 4 — Negation",
        extractor,
        [_msg("m1", "Need a simple portfolio site, we don't need payments.")],
        check_case_4,
    )
    print(f"  [INFO] payments in exclusions: {case_4_payments_in_exclusions(state4)}")
    all_passed = all_passed and ok4

    print("\nOverall:", "PASS" if all_passed else "FAIL")
    return 0 if all_passed else 1


if __name__ == "__main__":
    sys.exit(main())
