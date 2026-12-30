from __future__ import annotations

from backend.gate import gate_extraction
from backend.models import Claim, ElementDraft, ExtractionDraft, Message, Note, ProjectState, Slot


def _msg(text: str, msg_id: str = "m1", sender: str = "client") -> Message:
    return Message(id=msg_id, kind="request", **{"from": sender}, text=text)


def _absent_slot(question: str = "") -> Slot:
    return Slot(claim=Claim(kind="absent", quote="", message_id=""), question=question)


def _base_draft(**overrides) -> ExtractionDraft:
    defaults = dict(
        is_web_or_app_request=True,
        elements=[],
        unnamed_buttons=_absent_slot("Which buttons should appear?"),
        home_screen=_absent_slot("What should the home screen show?"),
        page_count=_absent_slot("How many pages?"),
        visual_style=_absent_slot("What visual style?"),
        content_ownership=_absent_slot("Who provides content?"),
        deadline=_absent_slot("When is it due?"),
        definition_of_done=_absent_slot("How do we know it is done?"),
        vague_terms=[],
        other_requirements=[],
        exclusions=[],
    )
    defaults.update(overrides)
    return ExtractionDraft(**defaults)


def _count_statuses(state: ProjectState) -> tuple[int, int, int]:
    """Mirror §18.3 frontend countStatuses (confirmed, unclear, missing)."""
    confirmed = unclear = missing = 0

    def tally(item):
        nonlocal confirmed, unclear, missing
        if item.certainty == "confirmed":
            confirmed += 1
        elif item.certainty == "unclear":
            unclear += 1
        else:
            missing += 1

    def overlaps_slot(note) -> bool:
        ev = note.evidence
        if not ev:
            return False
        for slot in (
            state.slots.page_count,
            state.slots.visual_style,
            state.slots.content_ownership,
            state.slots.deadline,
            state.slots.definition_of_done,
        ):
            sev = slot.evidence
            if sev and sev.message_id == ev.message_id and ev.start < sev.end and sev.start < ev.end:
                return True
        return False

    for el in state.elements:
        tally(el.exists)
        tally(el.opens)
    tally(state.home_screen)
    for slot in (
        state.slots.page_count,
        state.slots.visual_style,
        state.slots.content_ownership,
        state.slots.deadline,
        state.slots.definition_of_done,
    ):
        tally(slot)
    for req in state.other_requirements:
        tally(req)
    for term in state.vague_terms:
        if not overlaps_slot(term):
            tally(term)
    if state.unnamed_buttons.certainty == "unclear":
        tally(state.unnamed_buttons)

    return confirmed, unclear, missing


def test_gate_table_rows_section_7() -> None:
    msgs = [_msg("Put a Search bar on top. Make the look clean and sharp.")]
    draft = _base_draft(
        elements=[
            # stated + pass
            ElementDraft(
                label="Search bar on top here extra",
                area="top",
                exists=Claim(kind="stated", quote="Search bar on top", message_id="m1"),
                # stated + fail -> screen missing + unverified
                opens=Claim(kind="stated", quote="invented results screen", message_id="m1"),
                exists_question="",
                opens_question="What does Search open?",
            ),
            # stated + fail on exists -> not drawn + unverified (no failed quote stored)
            ElementDraft(
                label="Checkout",
                area="nav",
                exists=Claim(kind="stated", quote="secret fabricated quote", message_id="m1"),
                opens=Claim(kind="absent", quote="", message_id=""),
                exists_question="Need checkout?",
                opens_question="",
            ),
            # absent -> not drawn
            ElementDraft(
                label="Profile",
                area="nav",
                exists=Claim(kind="absent", quote="discard me", message_id="m1"),
                opens=Claim(kind="absent", quote="", message_id=""),
                exists_question="",
                opens_question="",
            ),
        ],
        # vague + pass
        visual_style=Slot(
            claim=Claim(kind="vague", quote="clean and sharp", message_id="m1"),
            question="What do you mean by clean and sharp?",
        ),
        # vague + fail -> missing + unverified
        deadline=Slot(
            claim=Claim(kind="vague", quote="next Friday", message_id="m1"),
            question="Exact date?",
        ),
    )

    state = gate_extraction(draft, msgs)
    assert len(state.elements) == 1
    el = state.elements[0]
    assert el.label == "Search bar on top"  # clamped to <= 4 words
    assert el.exists.certainty == "confirmed"
    assert el.opens.certainty == "missing"
    assert el.opens.text is None
    assert state.slots.visual_style.certainty == "unclear"
    assert state.slots.deadline.certainty == "missing"

    # Unverified never stores failed quotes (§18.1)
    assert len(state.unverified) == 3
    dumped = state.model_dump_json()
    assert "secret fabricated quote" not in dumped
    assert "invented results screen" not in dumped
    assert "next Friday" not in dumped


def test_vague_terms_unnamed_buttons_and_open_wording_downgraded() -> None:
    msgs = [_msg("Need a modern site with some buttons at the bottom ASAP.")]
    draft = _base_draft(
        unnamed_buttons=Slot(
            claim=Claim(kind="stated", quote="some buttons at the bottom", message_id="m1"),
            question="Which buttons?",
        ),
        deadline=Slot(
            claim=Claim(kind="stated", quote="ASAP", message_id="m1"),
            question="What exact date?",
        ),
        vague_terms=[
            Note(
                label="modern",
                claim=Claim(kind="stated", quote="modern", message_id="m1"),
                question="What does modern mean?",
            )
        ],
    )
    state = gate_extraction(draft, msgs)
    assert state.unnamed_buttons.certainty == "unclear"
    assert state.slots.deadline.certainty == "unclear"
    assert state.vague_terms[0].certainty == "unclear"


def test_duplicate_elements_merge_with_conflict() -> None:
    msgs = [_msg("Add Feed at the bottom. Feed shows posts. Actually Feed opens a grid.")]
    draft = _base_draft(
        elements=[
            ElementDraft(
                label="Feed",
                area="nav",
                exists=Claim(kind="stated", quote="Add Feed at the bottom", message_id="m1"),
                opens=Claim(kind="stated", quote="Feed shows posts", message_id="m1"),
                exists_question="",
                opens_question="",
            ),
            ElementDraft(
                label="feed",
                area="nav",
                exists=Claim(kind="stated", quote="Add Feed at the bottom", message_id="m1"),
                opens=Claim(kind="stated", quote="Feed opens a grid", message_id="m1"),
                exists_question="",
                opens_question="",
            ),
        ]
    )
    state = gate_extraction(draft, msgs)
    assert len(state.elements) == 1
    assert state.elements[0].opens.conflict is not None
    assert state.elements[0].opens.conflict.text == "Feed opens a grid"


def test_repeated_quote_goes_to_unverified() -> None:
    msgs = [_msg("Show gallery here and gallery there.")]
    draft = _base_draft(
        elements=[
            ElementDraft(
                label="Gallery",
                area="nav",
                exists=Claim(kind="stated", quote="gallery", message_id="m1"),
                opens=Claim(kind="absent", quote="", message_id=""),
                exists_question="Where should Gallery appear?",
                opens_question="",
            )
        ]
    )
    state = gate_extraction(draft, msgs)
    assert state.elements == []
    assert len(state.unverified) == 1
    assert state.unverified[0].label == "Gallery"


def test_negation_prevents_confirmed_non_exclusion() -> None:
    # 1. Negation BEFORE quote
    m1 = _msg("Need a portfolio site, we don't need payments.")
    d1 = _base_draft(
        elements=[
            ElementDraft(
                label="Payments",
                area="nav",
                exists=Claim(kind="stated", quote="need payments", message_id="m1"),
                opens=Claim(kind="absent", quote="", message_id=""),
                exists_question="",
                opens_question="",
            )
        ]
    )
    s1 = gate_extraction(d1, [m1])
    assert s1.elements[0].exists.certainty == "unclear"

    # 2. Negation INSIDE full quote proposed as stated element
    d2 = _base_draft(
        elements=[
            ElementDraft(
                label="Payments",
                area="nav",
                exists=Claim(kind="stated", quote="we don't need payments", message_id="m1"),
                opens=Claim(kind="absent", quote="", message_id=""),
                exists_question="",
                opens_question="",
            )
        ]
    )
    s2 = gate_extraction(d2, [m1])
    assert s2.elements[0].exists.certainty == "unclear"

    # 3. Negation AFTER quote in same clause
    m3 = _msg("Online payment is not needed.")
    d3 = _base_draft(
        other_requirements=[
            Note(
                label="Online payment",
                claim=Claim(kind="stated", quote="Online payment", message_id="m1"),
                question="",
            )
        ]
    )
    s3 = gate_extraction(d3, [m3])
    assert s3.other_requirements[0].certainty == "unclear"


def test_exclusion_requires_negation_cue_to_be_confirmed() -> None:
    # Valid exclusion with negation cue -> confirmed
    m_neg = _msg("Need a portfolio site, we don't need payments.")
    d_neg = _base_draft(
        exclusions=[
            Note(
                label="Payments",
                claim=Claim(kind="stated", quote="we don't need payments", message_id="m1"),
                question="",
            )
        ]
    )
    s_neg = gate_extraction(d_neg, [m_neg])
    assert s_neg.exclusions[0].certainty == "confirmed"

    # Positive statement mistakenly put in exclusions -> MUST be unclear
    m_pos = _msg("We need online payment.")
    d_pos = _base_draft(
        exclusions=[
            Note(
                label="Online payment",
                claim=Claim(kind="stated", quote="online payment", message_id="m1"),
                question="",
            )
        ]
    )
    s_pos = gate_extraction(d_pos, [m_pos])
    assert s_pos.exclusions[0].certainty == "unclear"
    assert "exclude" in s_pos.exclusions[0].question.casefold()


def test_sample_a_and_sample_b_before_reply_counts_through_gate() -> None:
    # Sample A: expected (1 confirmed, 2 unclear, 4 missing)
    msg_a = _msg("Need a modern booking website for my salon ASAP.")
    draft_a = _base_draft(
        visual_style=Slot(
            claim=Claim(kind="vague", quote="modern", message_id="m1"),
            question="What do you mean by modern?",
        ),
        deadline=Slot(
            claim=Claim(kind="vague", quote="ASAP", message_id="m1"),
            question="What exact date?",
        ),
        vague_terms=[
            Note(
                label="modern",
                claim=Claim(kind="vague", quote="modern", message_id="m1"),
                question="What do you mean by modern?",
            ),
            Note(
                label="ASAP",
                claim=Claim(kind="vague", quote="ASAP", message_id="m1"),
                question="What exact date?",
            ),
        ],
        other_requirements=[
            Note(
                label="Booking website",
                claim=Claim(kind="stated", quote="booking website for my salon", message_id="m1"),
                question="",
            )
        ],
    )
    state_a = gate_extraction(draft_a, [msg_a])
    assert _count_statuses(state_a) == (1, 2, 4)

    # Sample B before reply: expected (2 confirmed, 2 unclear, 6 missing)
    msg_b = _msg(
        "I want a simple app with a search bar on top that shows search results, "
        "and some buttons at the bottom for other things."
    )
    draft_b = _base_draft(
        elements=[
            ElementDraft(
                label="Search",
                area="top",
                exists=Claim(kind="stated", quote="a search bar on top", message_id="m1"),
                opens=Claim(kind="stated", quote="shows search results", message_id="m1"),
                exists_question="",
                opens_question="",
            )
        ],
        unnamed_buttons=Slot(
            claim=Claim(kind="vague", quote="some buttons at the bottom for other things", message_id="m1"),
            question="Which buttons?",
        ),
        vague_terms=[
            Note(
                label="simple",
                claim=Claim(kind="vague", quote="simple", message_id="m1"),
                question="What does simple mean?",
            )
        ],
    )
    state_b = gate_extraction(draft_b, [msg_b])
    assert _count_statuses(state_b) == (2, 2, 6)


def test_failed_notes_record_target_list_in_target_id() -> None:
    msg = _msg("We need a simple booking site without payments.")
    draft = _base_draft(
        vague_terms=[
            Note(
                label="clean",
                claim=Claim(kind="vague", quote="super clean layout", message_id="m1"),
                question="What does clean mean?",
            )
        ],
        other_requirements=[
            Note(
                label="Analytics",
                claim=Claim(kind="stated", quote="monthly analytics dashboard", message_id="m1"),
                question="",
            )
        ],
        exclusions=[
            Note(
                label="Payments",
                claim=Claim(kind="stated", quote="never charge cards", message_id="m1"),
                question="",
            )
        ],
    )
    state = gate_extraction(draft, [msg])
    assert [(u.label, u.target, u.target_id, u.area) for u in state.unverified] == [
        ("clean", "note", "vagueTerms", None),
        ("Analytics", "note", "otherRequirements", None),
        ("Payments", "note", "exclusions", None),
    ]
    assert state.vague_terms == []
    assert state.other_requirements == []
    assert state.exclusions == []


def test_non_english_element_labels_get_unique_ids() -> None:
    msg = _msg("नीचे खोज, फ़ीड और प्रोफ़ाइल बटन रखें।")
    draft = _base_draft(
        elements=[
            ElementDraft(
                label="खोज",
                area="nav",
                exists=Claim(kind="stated", quote="खोज", message_id="m1"),
                opens=Claim(kind="absent", quote="", message_id=""),
                exists_question="",
                opens_question="खोज क्या दिखाए?",
            ),
            ElementDraft(
                label="फ़ीड",
                area="nav",
                exists=Claim(kind="stated", quote="फ़ीड", message_id="m1"),
                opens=Claim(kind="absent", quote="", message_id=""),
                exists_question="",
                opens_question="फ़ीड क्या दिखाए?",
            ),
            ElementDraft(
                label="प्रोफ़ाइल",
                area="nav",
                exists=Claim(kind="stated", quote="प्रोफ़ाइल", message_id="m1"),
                opens=Claim(kind="stated", quote="not in message", message_id="m1"),
                exists_question="",
                opens_question="प्रोफ़ाइल क्या दिखाए?",
            ),
        ]
    )
    state = gate_extraction(draft, [msg])
    ids = [el.id for el in state.elements]
    assert len(ids) == 3
    assert len(set(ids)) == 3
    assert len({el.exists.id for el in state.elements}) == 3
    assert len({el.opens.id for el in state.elements}) == 3
    # Failed opens unverified entry points at the third element's unique id
    assert state.unverified[0].target == "screen"
    assert state.unverified[0].target_id == state.elements[2].id

