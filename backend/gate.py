"""Deterministic code gate converting ExtractionDraft into ProjectState (§7 & §18)."""

from __future__ import annotations

import re

from backend.models import (
    Claim,
    Conflict,
    Element,
    ExtractionDraft,
    Item,
    Message,
    NamedItem,
    Note,
    ProjectState,
    Slot,
    Slots,
    UnverifiedItem,
)
from backend.quotes import has_negation_context, is_open_wording_only, verify_quote

MAX_LABEL_WORDS = 4

_SLOT_FALLBACK_QUESTIONS = {
    "pageCount": "How many pages or screens should this include?",
    "visualStyle": "What visual style should this use?",
    "contentOwnership": "Who will provide the text and images?",
    "deadline": "When do you need this finished?",
    "definitionOfDone": "How will we know when the project is finished?",
}

_NEGATION_NON_EXCLUSION_QUESTION = (
    "Possible negation in this sentence — did you want to include or exclude this?"
)
_EXCLUSION_NO_NEGATION_QUESTION = (
    "Please confirm whether you want to exclude or include this."
)


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.casefold()).strip("-")
    return slug or "item"


def _clamp_label(label: str) -> str:
    words = label.strip().split()
    if not words:
        return "Unnamed"
    return " ".join(words[:MAX_LABEL_WORDS])


def _missing_item(item_id: str, question: str) -> Item:
    return Item(
        id=item_id,
        certainty="missing",
        origin="none",
        text=None,
        evidence=None,
        question=question.strip(),
        changed=False,
        conflict=None,
    )


def _evaluate_claim(
    *,
    item_id: str,
    claim: Claim,
    question: str,
    fallback_question: str,
    messages: list[Message],
    cap_unclear: bool = False,
    is_exclusion: bool = False,
) -> tuple[Item, bool]:
    """Return (Item, quote_failed_verification)."""
    q_text = question.strip() or fallback_question

    if claim.kind == "absent":
        return _missing_item(item_id, fallback_question if not question.strip() else q_text), False

    ev = verify_quote(claim.quote, messages, preferred_message_id=claim.message_id)
    if ev is None:
        return _missing_item(item_id, q_text), True

    if claim.kind == "vague":
        return (
            Item(
                id=item_id,
                certainty="unclear",
                origin="client",
                text=ev.quote,
                evidence=ev,
                question=q_text,
                changed=False,
                conflict=None,
            ),
            False,
        )

    # claim.kind == "stated" with a verified unique client quote.
    certainty = "confirmed"
    final_question = ""

    if cap_unclear:
        certainty = "unclear"
        final_question = q_text
    elif is_open_wording_only(ev.quote):
        certainty = "unclear"
        final_question = q_text
    elif is_exclusion:
        # Exclusions may be confirmed ONLY if the quote or its clause has a negation cue.
        if not has_negation_context(ev, messages):
            certainty = "unclear"
            final_question = _EXCLUSION_NO_NEGATION_QUESTION
    else:
        # Non-exclusion claims with a negation cue inside, before, or after must NOT be confirmed.
        if has_negation_context(ev, messages):
            certainty = "unclear"
            final_question = _NEGATION_NON_EXCLUSION_QUESTION

    return (
        Item(
            id=item_id,
            certainty=certainty,
            origin="client",
            text=ev.quote,
            evidence=ev,
            question=final_question,
            changed=False,
            conflict=None,
        ),
        False,
    )


def _items_disagree(a: Item, b: Item) -> bool:
    return a.certainty != b.certainty or a.text != b.text


def _merge_item_conflict(existing: Item, incoming: Item) -> Item:
    if not _items_disagree(existing, incoming):
        return existing
    if incoming.certainty == "missing" and incoming.text is None:
        return existing
    if existing.certainty == "missing" and existing.text is None:
        return incoming
    return existing.model_copy(
        update={
            "conflict": Conflict(
                text=incoming.text,
                evidence=incoming.evidence,
                action="update",
            )
        }
    )


def _gate_slot(
    *,
    item_id: str,
    label: str,
    slot: Slot | None,
    fallback_question: str,
    messages: list[Message],
    unverified: list[UnverifiedItem],
) -> Item:
    if slot is None:
        return _missing_item(item_id, fallback_question)
    item, failed = _evaluate_claim(
        item_id=item_id,
        claim=slot.claim,
        question=slot.question,
        fallback_question=fallback_question,
        messages=messages,
    )
    if failed:
        unverified.append(
            UnverifiedItem(
                id=f"unv-{len(unverified) + 1}",
                label=label,
                target="slot",
                target_id=item_id,
                area=None,
                question=slot.question.strip() or fallback_question,
            )
        )
    return item


def _gate_notes(
    *,
    prefix: str,
    target_list: str,
    notes: list[Note],
    messages: list[Message],
    unverified: list[UnverifiedItem],
    cap_unclear: bool = False,
    is_exclusion: bool = False,
) -> list[NamedItem]:
    out: list[NamedItem] = []
    for idx, note in enumerate(notes, start=1):
        label = _clamp_label(note.label)
        item_id = f"{prefix}-{_slugify(label)}-{idx}"
        fallback = f"What did you mean by \"{label}\"?"
        item, failed = _evaluate_claim(
            item_id=item_id,
            claim=note.claim,
            question=note.question,
            fallback_question=fallback,
            messages=messages,
            cap_unclear=cap_unclear,
            is_exclusion=is_exclusion,
        )
        if failed:
            unverified.append(
                UnverifiedItem(
                    id=f"unv-{len(unverified) + 1}",
                    label=label,
                    target="note",
                    target_id=target_list,
                    area=None,
                    question=note.question.strip() or fallback,
                )
            )
            continue
        if note.claim.kind == "absent":
            continue
        out.append(NamedItem(label=label, **item.model_dump()))
    return out


def gate_extraction(draft: ExtractionDraft, messages: list[Message]) -> ProjectState:
    """Convert an AI ExtractionDraft into a verified ProjectState."""
    unverified: list[UnverifiedItem] = []
    elements_by_key: dict[tuple[str, str], Element] = {}

    for draft_el in draft.elements:
        label = _clamp_label(draft_el.label)
        key = (label.casefold(), draft_el.area)
        if key in elements_by_key:
            el_id = elements_by_key[key].id
        else:
            used_ids = {e.id for e in elements_by_key.values()}
            slug = _slugify(label)
            base_id = f"el-{slug}"
            if base_id not in used_ids:
                el_id = base_id
            else:
                area_id = f"el-{draft_el.area}-{slug}"
                if area_id not in used_ids:
                    el_id = area_id
                else:
                    suffix = 2
                    while f"{area_id}-{suffix}" in used_ids:
                        suffix += 1
                    el_id = f"{area_id}-{suffix}"

        exists_fallback = f"Should there be a {label} control?"
        opens_fallback = f"What should {label} show?"

        exists_item, exists_failed = _evaluate_claim(
            item_id=f"{el_id}-exists",
            claim=draft_el.exists,
            question=draft_el.exists_question,
            fallback_question=exists_fallback,
            messages=messages,
        )

        # If exists is absent, do not draw and discard text.
        if draft_el.exists.kind == "absent":
            continue

        # If exists failed quote verification, do not draw; send to unverified without the quote.
        if exists_failed:
            unverified.append(
                UnverifiedItem(
                    id=f"unv-{len(unverified) + 1}",
                    label=label,
                    target="element",
                    target_id=None,
                    area=draft_el.area,
                    question=draft_el.exists_question.strip() or exists_fallback,
                )
            )
            continue

        opens_item, opens_failed = _evaluate_claim(
            item_id=f"{el_id}-opens",
            claim=draft_el.opens,
            question=draft_el.opens_question,
            fallback_question=opens_fallback,
            messages=messages,
        )
        if opens_failed:
            unverified.append(
                UnverifiedItem(
                    id=f"unv-{len(unverified) + 1}",
                    label=f"{label} screen",
                    target="screen",
                    target_id=el_id,
                    area=draft_el.area,
                    question=draft_el.opens_question.strip() or opens_fallback,
                )
            )

        candidate = Element(
            id=el_id,
            label=label,
            area=draft_el.area,
            exists=exists_item,
            opens=opens_item,
        )

        if key in elements_by_key:
            prev = elements_by_key[key]
            elements_by_key[key] = Element(
                id=prev.id,
                label=prev.label,
                area=prev.area,
                exists=_merge_item_conflict(prev.exists, candidate.exists),
                opens=_merge_item_conflict(prev.opens, candidate.opens),
            )
        else:
            elements_by_key[key] = candidate

    # unnamedButtons is capped at unclear (never confirmed).
    unnamed_fallback = "Which unnamed buttons or navigation items should appear?"
    unnamed_item, unnamed_failed = _evaluate_claim(
        item_id="unnamed-buttons",
        claim=draft.unnamed_buttons.claim,
        question=draft.unnamed_buttons.question,
        fallback_question=unnamed_fallback,
        messages=messages,
        cap_unclear=True,
    )
    if unnamed_failed:
        unverified.append(
            UnverifiedItem(
                id=f"unv-{len(unverified) + 1}",
                label="Other buttons",
                target="slot",
                target_id="unnamed-buttons",
                area=None,
                question=draft.unnamed_buttons.question.strip() or unnamed_fallback,
            )
        )

    home_screen = _gate_slot(
        item_id="home-screen",
        label="Home screen",
        slot=draft.home_screen,
        fallback_question="What should the main screen show when it first opens?",
        messages=messages,
        unverified=unverified,
    )

    slots = Slots(
        page_count=_gate_slot(
            item_id="slot-page-count",
            label="Page count",
            slot=draft.page_count,
            fallback_question=_SLOT_FALLBACK_QUESTIONS["pageCount"],
            messages=messages,
            unverified=unverified,
        ),
        visual_style=_gate_slot(
            item_id="slot-visual-style",
            label="Visual style",
            slot=draft.visual_style,
            fallback_question=_SLOT_FALLBACK_QUESTIONS["visualStyle"],
            messages=messages,
            unverified=unverified,
        ),
        content_ownership=_gate_slot(
            item_id="slot-content-ownership",
            label="Content ownership",
            slot=draft.content_ownership,
            fallback_question=_SLOT_FALLBACK_QUESTIONS["contentOwnership"],
            messages=messages,
            unverified=unverified,
        ),
        deadline=_gate_slot(
            item_id="slot-deadline",
            label="Deadline",
            slot=draft.deadline,
            fallback_question=_SLOT_FALLBACK_QUESTIONS["deadline"],
            messages=messages,
            unverified=unverified,
        ),
        definition_of_done=_gate_slot(
            item_id="slot-definition-of-done",
            label="Definition of done",
            slot=draft.definition_of_done,
            fallback_question=_SLOT_FALLBACK_QUESTIONS["definitionOfDone"],
            messages=messages,
            unverified=unverified,
        ),
    )

    vague_terms = _gate_notes(
        prefix="vague",
        target_list="vagueTerms",
        notes=draft.vague_terms,
        messages=messages,
        unverified=unverified,
        cap_unclear=True,
    )
    other_requirements = _gate_notes(
        prefix="req",
        target_list="otherRequirements",
        notes=draft.other_requirements,
        messages=messages,
        unverified=unverified,
    )
    exclusions = _gate_notes(
        prefix="excl",
        target_list="exclusions",
        notes=draft.exclusions,
        messages=messages,
        unverified=unverified,
        is_exclusion=True,
    )

    return ProjectState(
        schema_version=1,
        messages=messages,
        elements=list(elements_by_key.values()),
        unnamed_buttons=unnamed_item,
        home_screen=home_screen,
        slots=slots,
        vague_terms=vague_terms,
        other_requirements=other_requirements,
        exclusions=exclusions,
        unverified=unverified,
    )
