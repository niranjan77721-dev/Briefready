from __future__ import annotations

import logging

from fastapi.testclient import TestClient

from backend.extractor import (
    ExtractionQuotaError,
    ExtractionTimeoutError,
    FakeExtractor,
)
from backend.main import create_app
from backend.models import Claim, ElementDraft, ExtractionDraft, Note, Slot


def _absent(q: str = "") -> Slot:
    return Slot(claim=Claim(kind="absent", quote="", message_id=""), question=q)


def _sample_draft(supported: bool = True) -> ExtractionDraft:
    return ExtractionDraft(
        is_web_or_app_request=supported,
        elements=[
            ElementDraft(
                label="Search",
                area="top",
                exists=Claim(kind="stated", quote="search bar on top", message_id="m2"),
                opens=Claim(kind="absent", quote="", message_id=""),
                exists_question="",
                opens_question="What should Search open?",
            )
        ]
        if supported
        else [],
        unnamed_buttons=_absent(),
        home_screen=_absent(),
        page_count=_absent(),
        visual_style=_absent(),
        content_ownership=_absent(),
        deadline=_absent(),
        definition_of_done=_absent(),
        vague_terms=[],
        other_requirements=[
            Note(
                label="Payment",
                claim=Claim(kind="stated", quote="online payment", message_id="m1"),
                question="",
            )
        ]
        if supported
        else [],
        exclusions=[],
    )


def test_health_endpoint(monkeypatch) -> None:
    monkeypatch.setenv("GEMINI_TIER", "free")
    monkeypatch.setenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
    client = TestClient(create_app(extractor=FakeExtractor(_sample_draft())))
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {
        "status": "ok",
        "tier": "free",
        "model": "gemini-3.5-flash-lite",
    }


def test_extract_filters_other_messages_and_never_logs_client_text(caplog) -> None:
    secret_phrase = "CONFIDENTIAL_SALON_CLIENT_TEXT_98765"
    fake = FakeExtractor(_sample_draft())
    client = TestClient(create_app(extractor=fake))

    with caplog.at_level(logging.DEBUG):
        res = client.post(
            "/api/extract",
            json={
                "messages": [
                    {"id": "m1", "kind": "request", "from": "other", "text": "Do you want online payment?"},
                    {"id": "m2", "kind": "request", "from": "client", "text": f"Need a search bar on top. {secret_phrase}"},
                ]
            },
        )

    assert res.status_code == 200
    data = res.json()
    assert data["supported"] is True
    state = data["state"]
    assert state["elements"][0]["exists"]["certainty"] == "confirmed"
    # "online payment" came from freelancer (from: "other") -> must NOT be confirmed!
    assert state["otherRequirements"] == []
    assert any(u["label"] == "Payment" for u in state["unverified"])
    # Extractor only received client messages
    assert len(fake.received_messages[0]) == 1
    assert fake.received_messages[0][0].id == "m2"
    # Logs contain zero client text
    assert secret_phrase not in caplog.text
    assert "online payment" not in caplog.text


def test_extract_unsupported_and_error_codes(caplog) -> None:
    client_unsup = TestClient(create_app(extractor=FakeExtractor(_sample_draft(supported=False))))
    res_unsup = client_unsup.post(
        "/api/extract",
        json={"messages": [{"id": "m1", "kind": "request", "from": "client", "text": "Bake me a cake."}]},
    )
    assert res_unsup.status_code == 200
    assert res_unsup.json() == {
        "supported": False,
        "message": "BriefReady only handles web and app requests",
    }

    # Validation error returns 400 and does NOT echo input
    with caplog.at_level(logging.DEBUG):
        res_bad = client_unsup.post("/api/extract", json={"messages": [{"bad": "SECRET_ECHO_CHECK"}]})
    assert res_bad.status_code == 400
    assert "SECRET_ECHO_CHECK" not in res_bad.text
    assert "SECRET_ECHO_CHECK" not in caplog.text
    assert "error" in res_bad.json()

    # Source > 20,000 chars -> 413
    res_big = client_unsup.post(
        "/api/extract",
        json={"messages": [{"id": "m1", "kind": "request", "from": "client", "text": "x" * 20_001}]},
    )
    assert res_big.status_code == 413

    # Timeout -> 504, Quota -> 429
    c_timeout = TestClient(create_app(extractor=FakeExtractor(error=ExtractionTimeoutError("boom"))))
    r_to = c_timeout.post(
        "/api/extract",
        json={"messages": [{"id": "m1", "kind": "request", "from": "client", "text": "Need a site."}]},
    )
    assert r_to.status_code == 504

    c_quota = TestClient(create_app(extractor=FakeExtractor(error=ExtractionQuotaError("boom"))))
    r_q = c_quota.post(
        "/api/extract",
        json={"messages": [{"id": "m1", "kind": "request", "from": "client", "text": "Need a site."}]},
    )
    assert r_q.status_code == 429


def test_health_endpoint_paid_tier(monkeypatch) -> None:
    monkeypatch.setenv("GEMINI_TIER", "paid")
    monkeypatch.setenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
    client = TestClient(create_app(extractor=FakeExtractor(_sample_draft())))
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {
        "status": "ok",
        "tier": "paid",
        "model": "gemini-3.5-flash-lite",
    }


def test_extract_rejects_raw_body_over_100kb() -> None:
    client = TestClient(create_app(extractor=FakeExtractor(_sample_draft())))
    # Small message text (<20,000 chars), padded JSON body (>100,000 bytes).
    padding = " " * 100_100
    raw = f'{{"messages":[{{"id":"m1","kind":"request","from":"client","text":"hi"}}]{padding}}}'
    res = client.post(
        "/api/extract",
        content=raw.encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    assert res.status_code == 413
    assert res.json()["error"]["code"] == "payload_too_large"

