export type Certainty = "confirmed" | "unclear" | "missing";
export type Origin = "client" | "user" | "none";
export type Area = "top" | "nav";
export type UnverifiedTarget = "element" | "screen" | "slot" | "note";

export interface Message {
  id: string;
  kind: "request" | "reply";
  from: "client" | "other";
  text: string;
}

/** UTF-16 code-unit offsets into Message.text. */
export interface Evidence {
  messageId: string;
  start: number;
  end: number;
  quote: string;
}

export interface Conflict {
  text: string | null;
  evidence: Evidence | null;
  action: "update" | "remove";
}

export interface Item {
  id: string;
  certainty: Certainty;
  origin: Origin;
  text: string | null;
  evidence: Evidence | null;
  question: string;
  changed: boolean;
  conflict: Conflict | null;
}

export interface NamedItem extends Item {
  label: string;
}

export interface Element {
  id: string;
  label: string;
  area: Area;
  exists: Item;
  opens: Item;
}

/** Suggestion whose quote failed verification. Never stores the failed quote. */
export interface UnverifiedItem {
  id: string;
  label: string;
  target: UnverifiedTarget;
  targetId: string | null;
  area: Area | null;
  question: string;
}

export interface Slots {
  pageCount: Item;
  visualStyle: Item;
  contentOwnership: Item;
  deadline: Item;
  definitionOfDone: Item;
}

export interface ProjectState {
  schemaVersion: 1;
  messages: Message[];
  elements: Element[];
  unnamedButtons: Item;
  homeScreen: Item;
  slots: Slots;
  vagueTerms: NamedItem[];
  otherRequirements: NamedItem[];
  exclusions: NamedItem[];
  unverified: UnverifiedItem[];
}
