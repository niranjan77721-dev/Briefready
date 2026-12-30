from __future__ import annotations

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from backend.models import ExtractionDraft, ProjectState, UnverifiedItem

FIXTURES_DIR = Path(__file__).resolve().parents[2] / "fixtures"
FIXTURE_FILES = ["sample-a.json", "sample-b-before.json", "sample-b-after.json"]


def _utf16_slice(text: str, start: int, end: int) -> str:
    raw = text.encode("utf-16-le")
    return raw[start * 2 : end * 2].decode("utf-16-le")


def _iter_evidences(state: ProjectState):
    def check_item(item):
        if item.evidence is not None:
            yield item.evidence
        if item.conflict and item.conflict.evidence is not None:
            yield item.conflict.evidence

    for el in state.elements:
        yield from check_item(el.exists)
        yield from check_item(el.opens)
    yield from check_item(state.unnamed_buttons)
    yield from check_item(state.home_screen)
    for slot_name in (
        "page_count",
        "visual_style",
        "content_ownership",
        "deadline",
        "definition_of_done",
    ):
        yield from check_item(getattr(state.slots, slot_name))
    for group in (state.vague_terms, state.other_requirements, state.exclusions):
        for note in group:
            yield from check_item(note)


@pytest.mark.parametrize("filename", FIXTURE_FILES)
def test_fixture_validates_against_project_state(filename: str) -> None:
    raw = json.loads((FIXTURES_DIR / filename).read_text(encoding="utf-8"))
    state = ProjectState.model_validate(raw)
    assert state.schema_version == 1

    # Round-trip back to camelCase JSON and confirm key shape.
    dumped = state.model_dump(by_alias=True)
    assert "schemaVersion" in dumped
    assert set(dumped["slots"].keys()) == {
        "pageCount",
        "visualStyle",
        "contentOwnership",
        "deadline",
        "definitionOfDone",
    }

    messages = {m.id: m for m in state.messages}
    for ev in _iter_evidences(state):
        msg = messages[ev.message_id]
        assert msg.from_ == "client", f"Evidence references non-client message {msg.id}"
        assert _utf16_slice(msg.text, ev.start, ev.end) == ev.quote


def test_sample_b_reply_preserves_ids_and_untouched_items() -> None:
    before = json.loads((FIXTURES_DIR / "sample-b-before.json").read_text(encoding="utf-8"))
    after = json.loads((FIXTURES_DIR / "sample-b-after.json").read_text(encoding="utf-8"))

    # Search element is untouched and keeps identical IDs/fields.
    assert after["elements"][0] == before["elements"][0]
    assert after["unnamedButtons"] == before["unnamedButtons"]
    assert after["homeScreen"] == before["homeScreen"]
    assert after["slots"] == before["slots"]
    assert after["vagueTerms"] == before["vagueTerms"]
    assert after["otherRequirements"] == before["otherRequirements"]
    assert after["exclusions"] == before["exclusions"]
    assert after["messages"][0] == before["messages"][0]

    # Per §18.9, both Feed and Library cite "Put Feed and Library at the bottom."
    by_label = {el["label"]: el for el in after["elements"]}
    assert by_label["Feed"]["exists"]["evidence"]["quote"] == "Put Feed and Library at the bottom."
    assert by_label["Library"]["exists"]["evidence"]["quote"] == "Put Feed and Library at the bottom."


def test_unverified_item_forbids_quote_field() -> None:
    with pytest.raises(ValidationError):
        UnverifiedItem.model_validate(
            {
                "id": "u1",
                "label": "Payment",
                "target": "note",
                "targetId": None,
                "area": None,
                "question": "Is payment needed?",
                "quote": "pay online",
            }
        )


def test_project_state_requires_all_five_slots() -> None:
    raw = json.loads((FIXTURES_DIR / "sample-a.json").read_text(encoding="utf-8"))
    del raw["slots"]["deadline"]
    with pytest.raises(ValidationError):
        ProjectState.model_validate(raw)


def test_extraction_draft_uses_snake_case_without_aliases() -> None:
    schema = ExtractionDraft.model_json_schema()
    props = set(schema["properties"].keys())
    assert "is_web_or_app_request" in props
    assert "unnamed_buttons" in props
    assert "home_screen" in props
    assert "page_count" in props
    assert "visual_style" in props
    assert "content_ownership" in props
    assert "definition_of_done" in props
    assert "vague_terms" in props
    assert "other_requirements" in props
    assert "isWebOrAppRequest" not in props
    assert "unnamedButtons" not in props
