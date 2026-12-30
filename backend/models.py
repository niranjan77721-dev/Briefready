"""Pydantic v2 schemas for BriefReady.

- ProjectState and its nested models serialize/validate in camelCase.
- ExtractionDraft and its nested models stay in snake_case (no alias generator)
  to match the extractor system prompt.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

Certainty = Literal["confirmed", "unclear", "missing"]
Origin = Literal["client", "user", "none"]
Area = Literal["top", "nav"]
UnverifiedTarget = Literal["element", "screen", "slot", "note"]


class StateModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra="forbid",
    )


class Message(StateModel):
    id: str
    kind: Literal["request", "reply"]
    from_: Literal["client", "other"] = Field(alias="from")
    text: str


class Evidence(StateModel):
    message_id: str
    start: int = Field(ge=0)
    end: int = Field(ge=0)
    quote: str


class Conflict(StateModel):
    text: str | None
    evidence: Evidence | None
    action: Literal["update", "remove"]


class Item(StateModel):
    id: str
    certainty: Certainty
    origin: Origin
    text: str | None
    evidence: Evidence | None
    question: str
    changed: bool
    conflict: Conflict | None


class NamedItem(Item):
    label: str


class Element(StateModel):
    id: str
    label: str
    area: Area
    exists: Item
    opens: Item


class UnverifiedItem(StateModel):
    """Suggestion whose quote failed verification. Never stores the failed quote."""

    id: str
    label: str
    target: UnverifiedTarget
    target_id: str | None
    area: Area | None
    question: str


class Slots(StateModel):
    page_count: Item
    visual_style: Item
    content_ownership: Item
    deadline: Item
    definition_of_done: Item


class ProjectState(StateModel):
    schema_version: Literal[1]
    messages: list[Message]
    elements: list[Element]
    unnamed_buttons: Item
    home_screen: Item
    slots: Slots
    vague_terms: list[NamedItem]
    other_requirements: list[NamedItem]
    exclusions: list[NamedItem]
    unverified: list[UnverifiedItem]


# --- Extractor output schema (snake_case, no alias generator) ---


class DraftModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Claim(DraftModel):
    kind: Literal["stated", "vague", "absent"]
    quote: str
    message_id: str


class ElementDraft(DraftModel):
    label: str
    area: Area
    exists: Claim
    opens: Claim
    exists_question: str
    opens_question: str


class Slot(DraftModel):
    claim: Claim
    question: str


class Note(DraftModel):
    label: str
    claim: Claim
    question: str


class ExtractionDraft(DraftModel):
    is_web_or_app_request: bool
    elements: list[ElementDraft]
    unnamed_buttons: Slot
    home_screen: Slot
    page_count: Slot
    visual_style: Slot
    content_ownership: Slot
    deadline: Slot
    definition_of_done: Slot
    vague_terms: list[Note]
    other_requirements: list[Note]
    exclusions: list[Note]
