import { getEditSpeeds, machineDurations, type EditSpeeds } from "@/lib/edit-speeds";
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
  dock: 520,
  seat: 280,
  tuck: 1200,
  saving: 1500,
  canceling: 1500,
};

/** Steady climb: each slot the lifted flop board passes takes this long. */
export const EDIT_CLIMB_BASE_MS = 0;
export const EDIT_CLIMB_PER_CARD_MS = 425;
export const EDIT_CLIMB_CAP_MS = 4250;
export const EDIT_BUMP_MS = 180;

export type EditFeedTiming = Record<Exclude<EditFeedPhase, "idle" | "editing">, number> & {
  climb: number;
};

/** Constant physical climb speed: deeper cards take longer, one slot at a time. */
export function editClimbMs(fromIndex: number, perCardMs = getEditSpeeds().climbMs): number {
  const passed = Math.max(0, Math.floor(fromIndex));
  const step = Number.isFinite(perCardMs) ? perCardMs : EDIT_CLIMB_PER_CARD_MS;
  if (step === EDIT_CLIMB_PER_CARD_MS) return Math.min(EDIT_CLIMB_CAP_MS, passed * EDIT_CLIMB_PER_CARD_MS);
  return passed * step;
}

export function editFeedTiming(fromIndex: number, speeds: Pick<EditSpeeds, "climbMs" | "machineMs"> = getEditSpeeds()): EditFeedTiming {
  const climb = editClimbMs(fromIndex, speeds.climbMs);
  const drift = fromIndex > 0 ? climb : Math.round(EDIT_FEED_MS.pop * 0.7);
  const machine = machineDurations(speeds.machineMs);
  return {
    pop: EDIT_FEED_MS.pop,
    drift,
    shuffle: 0,
    dock: EDIT_FEED_MS.dock,
    seat: EDIT_FEED_MS.seat,
    tuck: machine.tuck,
    saving: machine.saving,
    canceling: machine.canceling,
    climb,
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
  return { text, custom: true };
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
  if (fromIndex <= 0) return ["pop", "drift", "dock", "tuck", "editing"];
  return ["pop", "drift", "seat", "dock", "tuck", "editing"];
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
  return phase === "dock" || phase === "tuck" || phase === "editing" || phase === "saving" || phase === "canceling";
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
