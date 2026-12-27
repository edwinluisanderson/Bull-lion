import { compactWeight } from "@/lib/stack-face";
import { flapText, padFlap } from "@/lib/split-flap";

/** Calculator flop board under the dyno tubes. */
export const DESC_FLAP_COUNT = 14;
/** ~3% narrower than a 20.3px tile, flush with the brass reel frame. */
export const DESC_FLAP_W = 19.7;
export const DESC_FLAP_H = 26;
/** Lettering trim on the calculator board. */
export const DESC_FLAP_TRIM = 0.945;

export const PACK_ICE = "#6ebbe8";
export const PACK_ICE_PALE = "#d1ecfa";
export const PACK_ICE_DEEP = "#2283bf";
export const PACK_ICE_DARK = "#154566";

export const SAVE_WORD = "SAVE";
/** Painted SAVE width as a fraction of the sphere, matching the locked PULL legend. */
export const SAVE_WORD_SPHERE = 0.81;

export type DescDraft = {
  text: string;
  custom: boolean;
};

export type DescBoardLayout = {
  weight: string;
  gap: string;
  description: string;
  descriptionCap: number;
  purity: string;
  row: string;
};

export type EditFeedPhase =
  | "idle"
  | "pop"
  | "drift"
  | "shuffle"
  | "dock"
  | "seat"
  | "tuck"
  | "editing"
  | "saving"
  | "canceling";

export type EditSession = {
  id: string;
  fromIndex: number;
  phase: EditFeedPhase;
  originalDescription: string;
};

export const EDIT_FEED_MS: Record<Exclude<EditFeedPhase, "idle" | "editing">, number> = {
  pop: 400,
  drift: 286,
  shuffle: 0,
  dock: 234,
  seat: 280,
  tuck: 540,
  saving: 720,
  canceling: 720,
};

/** Base climb for Card #1, plus this many ms for each card the edited row must pass. */
export const EDIT_CLIMB_BASE_MS = 520;
export const EDIT_CLIMB_PER_CARD_MS = 240;
export const EDIT_CLIMB_CAP_MS = 1700;

export type EditFeedTiming = Record<Exclude<EditFeedPhase, "idle" | "editing">, number> & {
  climb: number;
};

/** Constant physical climb speed: deeper cards take longer, capped for huge stacks. */
export function editClimbMs(fromIndex: number): number {
  const passed = Math.max(0, Math.floor(fromIndex));
  return Math.min(EDIT_CLIMB_CAP_MS, EDIT_CLIMB_BASE_MS + passed * EDIT_CLIMB_PER_CARD_MS);
}

export function editFeedTiming(fromIndex: number): EditFeedTiming {
  const climb = editClimbMs(fromIndex);
  const shuffle = fromIndex > 0 ? Math.round(climb * 0.33) : 0;
  const drift = fromIndex > 0 ? Math.round(climb * 0.34) : Math.round(climb * 0.55);
  const dock = Math.max(160, climb - drift - shuffle);
  return {
    pop: EDIT_FEED_MS.pop,
    drift,
    shuffle,
    dock,
    seat: EDIT_FEED_MS.seat,
    tuck: EDIT_FEED_MS.tuck,
    saving: EDIT_FEED_MS.saving,
    canceling: EDIT_FEED_MS.canceling,
    climb: drift + shuffle + dock,
  };
}

/** Autofill text from the metal reel. Weight stays on the locked brass slots. */
export function autofillDescription(metalName: string): string {
  return flapText(metalName).trim();
}

export function openDescDraft(metalName: string): DescDraft {
  return { text: autofillDescription(metalName), custom: false };
}

/** Default card lines and reel names stay autofill until the user saves custom text. */
export function draftFromCard(description: string, metalName: string, weightLabel: string): DescDraft {
  const stored = flapText(description).trim();
  const auto = autofillDescription(metalName);
  const named = flapText(`${metalName} ${weightLabel}`).trim();
  if (!stored || stored === auto || stored === named) return openDescDraft(metalName);
  return { text: stored, custom: true };
}

/** Live reel changes rewrite the flaps until the user types. */
export function syncDescDraft(draft: DescDraft, metalName: string): DescDraft {
  if (draft.custom) return draft;
  return { text: autofillDescription(metalName), custom: false };
}

export function typeDescDraft(draft: DescDraft, raw: string, cap: number): DescDraft {
  const incoming = flapText(raw);
  if (!incoming) return draft;
  const base = draft.custom ? flapText(draft.text) : "";
  const next = `${base}${incoming}`.slice(0, Math.max(0, cap));
  return { text: next.replace(/ +$/g, ""), custom: true };
}

export function replaceDescDraft(text: string, custom = true): DescDraft {
  return { text: flapText(text).trim(), custom };
}

export function backspaceDescDraft(draft: DescDraft): DescDraft {
  const chars = [...flapText(draft.text)];
  chars.pop();
  const text = chars.join("").replace(/ +$/g, "");
  return { text, custom: text.length > 0 };
}

/** Fineness marks drop the leading dot. Karat marks stay 24K, 9K, and the rest. */
export function compactPurityMark(label: string): string {
  const clean = flapText(label).replace(/\s+/g, "");
  return clean.startsWith(".") ? clean.slice(1) : clean;
}

/** Locked weight on the left, locked purity on the right, editable flaps between. No spacer flaps. */
export function layoutDescBoard(
  weightLabel: string,
  description: string,
  purityLabel = "",
  width = DESC_FLAP_COUNT,
): DescBoardLayout {
  const weight = compactWeight(weightLabel);
  const purity = compactPurityMark(purityLabel);
  const descriptionCap = Math.max(0, width - [...weight].length - [...purity].length);
  const shown = [...flapText(description)].slice(0, descriptionCap).join("");
  const row = padFlap(`${weight}${shown.padEnd(descriptionCap, " ")}${purity}`, width);
  return { weight, gap: "", description: shown, descriptionCap, purity, row };
}

export function feedPlan(fromIndex: number): EditFeedPhase[] {
  const phases: EditFeedPhase[] = ["pop", "drift"];
  if (fromIndex > 0) phases.push("shuffle");
  phases.push("dock", "seat", "tuck", "editing");
  return phases;
}

/** Original-slot quill stays visible until the neighbor above covers that well. */
export function quillHeldUntilCovered(fromIndex: number, phase: EditFeedPhase): boolean {
  if (phase === "idle") return false;
  if (fromIndex <= 0) {
    return phase === "pop" || phase === "drift" || phase === "dock" || phase === "seat" || phase === "tuck" || phase === "editing";
  }
  return phase === "pop" || phase === "drift";
}

export function neighborCoversOriginal(fromIndex: number, phase: EditFeedPhase): boolean {
  return fromIndex > 0 && (phase === "shuffle" || phase === "dock" || phase === "seat" || phase === "tuck" || phase === "editing");
}

export function chainsDocked(phase: EditFeedPhase): boolean {
  return phase === "seat" || phase === "tuck" || phase === "editing";
}

export function cardTucked(phase: EditFeedPhase): boolean {
  return phase === "tuck" || phase === "editing";
}

export function isEditingPhase(phase: EditFeedPhase): boolean {
  return phase === "editing";
}

export function saveDescription(boardText: string, fallback: string): string {
  const next = flapText(boardText).trim();
  return next || flapText(fallback).trim();
}
