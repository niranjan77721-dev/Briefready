from __future__ import annotations

import json
from types import SimpleNamespace

import httpx2
import pytest
from google import genai as real_genai

from backend.extractor import (
    EXTRACTION_TIMEOUT_SECONDS,
    ExtractionError,
    ExtractionQuotaError,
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
    assert 0 < call["timeout"] <= EXTRACTION_TIMEOUT_SECONDS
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


def test_gemini_extractor_shares_one_30s_deadline_across_schema_retry(monkeypatch) -> None:
    now = [100.0]

    def fake_monotonic() -> float:
        return now[0]

    monkeypatch.setattr("backend.extractor.time.monotonic", fake_monotonic)

    class _ClockAdvancingInteractions:
        def __init__(self, advances, outputs):
            self.advances = list(advances)
            self.outputs = list(outputs)
            self.timeouts: list[float] = []

        def create(self, **kwargs):
            self.timeouts.append(kwargs["timeout"])
            now[0] += self.advances.pop(0)
            return SimpleNamespace(output_text=self.outputs.pop(0))

    # Case A: attempt 1 takes 12s and fails schema -> attempt 2 receives remaining 18s.
    rec1 = _ClockAdvancingInteractions([12.0, 2.0], ["{bad", _valid_draft_json()])
    ext1 = GeminiExtractor(client=SimpleNamespace(interactions=rec1), timeout_seconds=30.0)
    ext1.extract([Message(id="m1", kind="request", **{"from": "client"}, text="Need a site.")])
    assert rec1.timeouts == [pytest.approx(30.0), pytest.approx(18.0)]

    # Case B: attempt 1 consumes full 30s and fails schema -> NO second attempt started.
    now[0] = 200.0
    rec2 = _ClockAdvancingInteractions([30.5], ["{bad"])
    ext2 = GeminiExtractor(client=SimpleNamespace(interactions=rec2), timeout_seconds=30.0)
    with pytest.raises(ExtractionTimeoutError):
        ext2.extract([Message(id="m1", kind="request", **{"from": "client"}, text="Need a site.")])
    assert len(rec2.timeouts) == 1


@pytest.mark.parametrize(
    ("case_name", "expected_exc"),
    [
        ("429", ExtractionQuotaError),
        ("500", ExtractionError),
        ("timeout", ExtractionTimeoutError),
    ],
)
def test_interactions_transport_makes_exactly_one_request(
    monkeypatch,
    case_name: str,
    expected_exc: type[Exception],
) -> None:
    """Prove at the HTTP transport level that GeminiExtractor disables SDK retries."""
    http_calls: list[httpx2.Request] = []

    def handler(request: httpx2.Request) -> httpx2.Response:
        http_calls.append(request)
        if case_name == "429":
            return httpx2.Response(429, json={"error": {"message": "quota exceeded"}})
        if case_name == "500":
            return httpx2.Response(500, json={"error": {"message": "internal error"}})
        raise httpx2.ReadTimeout("timed out", request=request)

    mock_http_client = httpx2.Client(transport=httpx2.MockTransport(handler))
    orig_client_cls = real_genai.Client

    def wrapped_client(*args, **kwargs):
        # Preserve the exact http_options (including retry_options) built by GeminiExtractor._get_client().
        http_options = kwargs.get("http_options")
        assert http_options is not None
        updated = http_options.model_copy(update={"httpx_client": mock_http_client})
        return orig_client_cls(*args, api_key="dummy-test-key", http_options=updated)

    monkeypatch.setattr(real_genai, "Client", wrapped_client)

    ext = GeminiExtractor(model="gemini-3.5-flash-lite")
    with pytest.raises(expected_exc):
        ext.extract([Message(id="m1", kind="request", **{"from": "client"}, text="Need a site.")])

    assert len(http_calls) == 1


def test_gemini_extractor_retries_once_on_empty_output_within_deadline(monkeypatch) -> None:
    now = [100.0]

    def fake_monotonic() -> float:
        return now[0]

    monkeypatch.setattr("backend.extractor.time.monotonic", fake_monotonic)

    class _EmptyThenOk:
        def __init__(self, advances, outputs):
            self.advances = list(advances)
            self.outputs = list(outputs)
            self.timeouts: list[float] = []

        def create(self, **kwargs):
            self.timeouts.append(kwargs["timeout"])
            now[0] += self.advances.pop(0)
            return SimpleNamespace(output_text=self.outputs.pop(0))

    # Case 1: empty string taking 8s -> retries once with remaining 22s and succeeds.
    rec_ok = _EmptyThenOk([8.0, 2.0], ["", _valid_draft_json()])
    ext_ok = GeminiExtractor(client=SimpleNamespace(interactions=rec_ok), timeout_seconds=30.0)
    draft = ext_ok.extract([Message(id="m1", kind="request", **{"from": "client"}, text="Need a site.")])
    assert draft.is_web_or_app_request is True
    assert rec_ok.timeouts == [pytest.approx(30.0), pytest.approx(22.0)]

    # Case 2: whitespace then None -> raises ExtractionSchemaError after 2 attempts.
    now[0] = 200.0
    rec_fail = _EmptyThenOk([1.0, 1.0], ["   ", None])
    ext_fail = GeminiExtractor(client=SimpleNamespace(interactions=rec_fail), timeout_seconds=30.0)
    with pytest.raises(ExtractionSchemaError):
        ext_fail.extract([Message(id="m1", kind="request", **{"from": "client"}, text="Need a site.")])
    assert len(rec_fail.timeouts) == 2

    # Case 3: empty output consuming full deadline -> NO second attempt.
    now[0] = 300.0
    rec_timeout = _EmptyThenOk([30.5], [""])
    ext_timeout = GeminiExtractor(client=SimpleNamespace(interactions=rec_timeout), timeout_seconds=30.0)
    with pytest.raises(ExtractionTimeoutError):
        ext_timeout.extract([Message(id="m1", kind="request", **{"from": "client"}, text="Need a site.")])
    assert len(rec_timeout.timeouts) == 1

