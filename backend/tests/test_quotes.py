from __future__ import annotations

import pytest

from backend.models import Message
from backend.quotes import (
    has_negation_context,
    is_open_wording_only,
    normalise_source,
    verify_quote,
)


def _msg(text: str, msg_id: str = "m1", sender: str = "client") -> Message:
    return Message(id=msg_id, kind="request", **{"from": sender}, text=text)


def _utf16_slice(text: str, start: int, end: int) -> str:
    return text.encode("utf-16-le")[start * 2 : end * 2].decode("utf-16-le")


@pytest.mark.parametrize(
    ("name", "messages", "quote", "preferred", "expected_quote"),
    [
        (
            "exact",
            [_msg("Need a booking website for my salon.")],
            "booking website",
            "m1",
            "booking website",
        ),
        (
            "case_insensitive",
            [_msg("Need a Booking Website for my salon.")],
            "booking website",
            "m1",
            "Booking Website",
        ),
        (
            "whitespace_collapse",
            [_msg("Need a   booking\nwebsite for my salon.")],
            "booking website",
            "m1",
            "booking\nwebsite",
        ),
        (
            "curly_quotes_and_dash",
            [_msg("It’s a “salon — booking” site.")],
            "It's a \"salon - booking\" site.",
            "m1",
            "It’s a “salon — booking” site.",
        ),
        (
            "emoji_utf16_offsets",
            [_msg("Hi 🚀🎉! Need a search bar on top.")],
            "search bar on top",
            "m1",
            "search bar on top",
        ),
        (
            "partial_word_rejected",
            [_msg("Need a booking website.")],
            "book",
            "m1",
            None,
        ),
        (
            "too_short_rejected",
            [_msg("Go to the top.")],
            "Go",
            "m1",
            None,
        ),
        (
            "too_long_rejected",
            [_msg("a " * 200)],
            "a " * 151,
            "m1",
            None,
        ),
        (
            "fabricated_rejected",
            [_msg("Need a salon website.")],
            "online payment",
            "m1",
            None,
        ),
        (
            "empty_rejected",
            [_msg("Need a salon website.")],
            "   ",
            "m1",
            None,
        ),
        (
            "non_latin_indic_combining_marks",
            [_msg("मुझे बुकिंग वेबसाइट चाहिए।")],
            "बुकिंग वेबसाइट",
            "m1",
            "बुकिंग वेबसाइट",
        ),
        (
            "indic_partial_vowel_sign_rejected",
            [_msg("मुझे बुकिंग चाहिए।")],
            "बुक",
            "m1",
            None,
        ),
        (
            "repeated_phrase_rejected_not_first_match",
            [_msg("Add booking on home. Also add booking in footer.")],
            "booking",
            "m1",
            None,
        ),
        (
            "repeated_phrase_across_messages_rejected_without_preferred",
            [_msg("Add booking here.", "m1"), _msg("Add booking there.", "m2")],
            "booking",
            "",
            None,
        ),
        (
            "unique_in_preferred_message_even_if_in_other",
            [_msg("Add booking here.", "m1"), _msg("Add booking there.", "m2")],
            "booking",
            "m1",
            "booking",
        ),
        (
            "never_matches_freelancer_other_line",
            [
                _msg("Do you want online payment?", "m1", "other"),
                _msg("Just a contact page.", "m2", "client"),
            ],
            "online payment",
            "m1",
            None,
        ),
        (
            "preferred_other_falls_back_to_unique_client_message",
            [
                _msg("Do you want a contact page?", "m1", "other"),
                _msg("Yes, a contact page please.", "m2", "client"),
            ],
            "contact page",
            "m1",
            "contact page",
        ),
    ],
)
def test_verify_quote_table(
    name: str,
    messages: list[Message],
    quote: str,
    preferred: str,
    expected_quote: str | None,
) -> None:
    norm_msgs = [m.model_copy(update={"text": normalise_source(m.text)}) for m in messages]
    ev = verify_quote(quote, norm_msgs, preferred_message_id=preferred)
    if expected_quote is None:
        assert ev is None, f"Case {name} should have been rejected"
    else:
        assert ev is not None, f"Case {name} should have matched"
        msg = next(m for m in norm_msgs if m.id == ev.message_id)
        assert msg.from_ == "client"
        assert ev.quote == expected_quote
        assert _utf16_slice(msg.text, ev.start, ev.end) == ev.quote


@pytest.mark.parametrize(
    ("text", "quote", "expected"),
    [
        ("we don't need payments", "need payments", True),
        ("we don't need payments", "we don't need payments", True),
        ("Online payment is not needed", "Online payment", True),
        ("a search bar on top", "search bar", False),
        ("No login required. Add a search bar.", "search bar", False),
        ("Need booking website, without online payment.", "online payment", True),
        # Newly required negation cues (without/with apostrophe)
        ("we dont need payments", "payments", True),
        ("it doesnt take payments", "payments", True),
        ("we didnt ask for payments", "payments", True),
        ("we wont use payments", "payments", True),
        ("users cant make payments", "payments", True),
        ("online payment isnt required", "online payment", True),
        ("online payments arent required", "online payments", True),
        ("it shouldn't have payments", "payments", True),
        ("it shouldnt have payments", "payments", True),
        ("we needn't add payments", "payments", True),
        ("we neednt add payments", "payments", True),
        ("clients wouldn't use payments", "payments", True),
        ("clients wouldnt use payments", "payments", True),
        # Whole-clause scan beyond 40 characters before and after quote
        (
            "We do not plan to build extra customer modules, dashboards, or payments",
            "payments",
            True,
        ),
        (
            "Online payment processing with cards, wallets, and bank transfers is not needed",
            "Online payment",
            True,
        ),
        (
            "We do not want login screens or user profiles at all. Add a search bar.",
            "search bar",
            False,
        ),
    ],
)
def test_has_negation_context(text: str, quote: str, expected: bool) -> None:
    msgs = [_msg(text)]
    ev = verify_quote(quote, msgs, preferred_message_id="m1")
    assert ev is not None
    assert has_negation_context(ev, msgs) is expected


def test_is_open_wording_only() -> None:
    assert is_open_wording_only("modern") is True
    assert is_open_wording_only("ASAP") is True
    assert is_open_wording_only("simple and clean") is True
    assert is_open_wording_only("booking website for my salon") is False
