from __future__ import annotations

import json
from types import SimpleNamespace

import httpx2
import pytest

from backend.extractor import (
    EXTRACTION_TIMEOUT_SECONDS,
    ExtractionSchemaError,
    ExtractionTimeoutError,
    GeminiExtractor,
)
from backend.models import Claim, ExtractionDraft, Message, Slot
from backend.prompts import EXTRACTOR_SYSTEM_PROMPT


def _valid_draft_json() -> str:
    absent = Slot(claim=Claim(kind="absent", quote="", message_id=""), question="")
    draft = ExtractionDraft(
        is_web_or_app_request=True,
        elements=[],
        unnamed_buttons=absent,
        home_screen=absent,
        page_count=absent,
        visual_style=absent,
        content_ownership=absent,
        deadline=absent,
        definition_of_done=absent,
        vague_terms=[],
        other_requirements=[],
        exclusions=[],
    )
    return draft.model_dump_json()


class _RecordingInteractions:
    def __init__(self, responses):
        self.responses = list(responses)
        self.calls = []

    def create(self, **kwargs):
        self.calls.append(kwargs)
        item = self.responses.pop(0)
        if isinstance(item, Exception):
            raise item
        return SimpleNamespace(output_text=item)


def test_gemini_extractor_uses_store_false_and_excludes_other_messages() -> None:
    rec = _RecordingInteractions([_valid_draft_json()])
    fake_client = SimpleNamespace(interactions=rec)
    ext = GeminiExtractor(model="gemini-3.5-flash-lite", client=fake_client)

    msgs = [
        Message(id="m1", kind="request", **{"from": "other"}, text="Do you want online payment?"),
        Message(id="m2", kind="request", **{"from": "client"}, text="Need a contact page."),
    ]
    draft = ext.extract(msgs)
    assert draft.is_web_or_app_request is True

    assert len(rec.calls) == 1
    call = rec.calls[0]
    assert call["store"] is False
    assert call["model"] == "gemini-3.5-flash-lite"
    assert call["system_instruction"] == EXTRACTOR_SYSTEM_PROMPT
    assert call["timeout"] == EXTRACTION_TIMEOUT_SECONDS
    assert "temperature" not in call
    assert "top_p" not in call
    assert "top_k" not in call

    payload = json.loads(call["input"])
    assert len(payload["messages"]) == 1
    assert payload["messages"][0]["message_id"] == "m2"
    assert "online payment" not in call["input"]


def test_gemini_extractor_retries_once_on_schema_error() -> None:
    rec = _RecordingInteractions(["{bad json", _valid_draft_json()])
    ext = GeminiExtractor(client=SimpleNamespace(interactions=rec))
    draft = ext.extract([Message(id="m1", kind="request", **{"from": "client"}, text="Need a site.")])
    assert draft.is_web_or_app_request is True
    assert len(rec.calls) == 2

    rec_fail = _RecordingInteractions(["{bad json", "{still bad"])
    ext_fail = GeminiExtractor(client=SimpleNamespace(interactions=rec_fail))
    with pytest.raises(ExtractionSchemaError):
        ext_fail.extract([Message(id="m1", kind="request", **{"from": "client"}, text="Need a site.")])
    assert len(rec_fail.calls) == 2


def test_gemini_extractor_maps_timeout() -> None:
    rec = _RecordingInteractions([httpx2.ReadTimeout("timed out")])
    ext = GeminiExtractor(client=SimpleNamespace(interactions=rec))
    with pytest.raises(ExtractionTimeoutError):
        ext.extract([Message(id="m1", kind="request", **{"from": "client"}, text="Need a site.")])
