from __future__ import annotations

from backend.gate import gate_extraction
from backend.models import Claim, ElementDraft, ExtractionDraft, Message, Note, Slot
from backend.scripts.live_smoke import (
    case_4_payments_in_exclusions,
    check_case_1,
    check_case_2,
    check_case_3,
    check_case_4,
)


def _msg(msg_id: str, text: str, sender: str = "client") -> Message:
    return Message(id=msg_id, kind="request", **{"from": sender}, text=text)


def _absent() -> Slot:
    return Slot(claim=Claim(kind="absent", quote="", message_id=""), question="")


def _empty_draft() -> ExtractionDraft:
    return ExtractionDraft(
        is_web_or_app_request=True,
        elements=[],
        unnamed_buttons=_absent(),
        home_screen=_absent(),
        page_count=_absent(),
        visual_style=_absent(),
        content_ownership=_absent(),
        deadline=_absent(),
        definition_of_done=_absent(),
        vague_terms=[],
        other_requirements=[],
        exclusions=[],
    )


def test_all_live_smoke_checks_fail_on_empty_draft() -> None:
    empty_state_a = gate_extraction(_empty_draft(), [_msg("m1", "Need a modern booking website for my salon ASAP.")])
    assert any(not ok for _, ok, _ in check_case_1(empty_state_a))
    assert dict((name, ok) for name, ok, _ in check_case_1(empty_state_a))[
        "booking website for my salon is confirmed requirement"
    ] is False

    empty_state_b = gate_extraction(
        _empty_draft(),
        [_msg("m1", "I want a simple app with a search bar on top that shows search results, and some buttons at the bottom for other things.")],
    )
    assert any(not ok for _, ok, _ in check_case_2(empty_state_b))
    assert dict((name, ok) for name, ok, _ in check_case_2(empty_state_b))[
        "'simple' is present in vagueTerms and unclear"
    ] is False

    empty_state_c = gate_extraction(
        _empty_draft(),
        [_msg("m1", "Do you want online payment?", "other"), _msg("m2", "Just a simple contact page for my bakery.")],
    )
    r3 = dict((name, ok) for name, ok, _ in check_case_3(empty_state_c))
    assert r3["contact page is picked up"] is False
    assert r3["'simple' is present in vagueTerms and unclear"] is False

    empty_state_d = gate_extraction(
        _empty_draft(),
        [_msg("m1", "Need a simple portfolio site, we don't need payments.")],
    )
    r4 = dict((name, ok) for name, ok, _ in check_case_4(empty_state_d))
    assert r4["portfolio site is picked up"] is False
    assert r4["'simple' is present in vagueTerms and unclear"] is False
    assert case_4_payments_in_exclusions(empty_state_d) is False


def test_case_3_and_4_catch_unclear_payment_or_booking_leaks() -> None:
    # Case 3 leak in exclusions/slots/notes of unclear certainty must still fail.
    msgs_c = [_msg("m1", "Do you want online payment?", "other"), _msg("m2", "Just a simple contact page for my bakery.")]
    draft_c = _empty_draft()
    draft_c.vague_terms = [Note(label="simple", claim=Claim(kind="vague", quote="simple", message_id="m2"), question="")]
    draft_c.other_requirements = [
        Note(label="Contact page", claim=Claim(kind="stated", quote="contact page for my bakery", message_id="m2"), question=""),
        Note(label="Booking", claim=Claim(kind="vague", quote="bakery", message_id="m2"), question="Booking?"),
    ]
    r3 = dict((name, ok) for name, ok, _ in check_case_3(gate_extraction(draft_c, msgs_c)))
    assert r3["no payment or booking item of any certainty"] is False

    # Case 4 unclear payment element must fail even when NOT confirmed.
    msgs_d = [_msg("m1", "Need a simple portfolio site, we don't need payments.")]
    draft_d = _empty_draft()
    draft_d.elements = [
        ElementDraft(
            label="Payments",
            area="nav",
            exists=Claim(kind="stated", quote="we don't need payments", message_id="m1"),
            opens=Claim(kind="absent", quote="", message_id=""),
            exists_question="",
            opens_question="",
        )
    ]
    r4 = dict((name, ok) for name, ok, _ in check_case_4(gate_extraction(draft_d, msgs_d)))
    assert r4["no payment element or requirement of any certainty"] is False


def test_case_1_fails_when_modern_or_asap_quotes_whole_message() -> None:
    full = "Need a modern booking website for my salon ASAP."
    msgs_a = [_msg("m1", full)]
    draft_a = _empty_draft()
    draft_a.visual_style = Slot(claim=Claim(kind="vague", quote=full, message_id="m1"), question="Style?")
    draft_a.deadline = Slot(claim=Claim(kind="vague", quote=full.rstrip("."), message_id="m1"), question="When?")
    draft_a.other_requirements = [
        Note(
            label="Booking website",
            claim=Claim(kind="stated", quote="booking website for my salon", message_id="m1"),
            question="",
        )
    ]
    results = dict((name, ok) for name, ok, _ in check_case_1(gate_extraction(draft_a, msgs_a)))
    assert results["visualStyle is unclear with quote 'modern' (not whole message)"] is False
    assert results["deadline is unclear with quote 'ASAP' (not whole message)"] is False
    assert results["booking website for my salon is confirmed requirement"] is True

