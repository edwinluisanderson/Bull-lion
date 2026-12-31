/** Pass 11 furnace geometry, locked at the 1179 px mockup and scaled into the live cabinet. */

export const MOCKUP_WIDTH = 1179;
export const MOCKUP_CAB_L = 54;
export const MOCKUP_CAB_R = 1124;
export const MOCKUP_CAB_W = MOCKUP_CAB_R - MOCKUP_CAB_L;

export const GRATE_PNG_W = 995;
export const GRATE_PNG_H = 382;
export const GRATE_BORDER = 22;
export const GRATE_SLOT_W = 61;
export const GRATE_BAR_W = 28;
export const GRATE_SLOT_COUNT = 11;
export const PILOT_SLOTS = [3, 6, 9] as const;

export const DRUM_TOP = 3388;
export const DRUM_R = 54;
export const DRUM_CY = DRUM_TOP + DRUM_R;
export const DRUM_BOT = DRUM_CY + DRUM_R;
export const DRUM_L = 106;
export const DRUM_RIGHT = 1072;

export const TUBE_CY = 3030;
export const TUBE_TOP = 3018.5;
export const TUBE_BOT = 3040.5;
export const SPHERE_R = 8.5;
export const SPHERE_CLEAR = 3.5;
export const TUBES = [
  [156, 403],
  [467, 712],
  [776, 1024],
] as const;

export const STACK_CORNER_MOCKUP = 33;
export const STACK_COIN_PX = 44;

export const FORGE_EVENT = "bull-lion-forge";

export type ForgePhase = "idle" | "docking" | "rolling" | "docked" | "feeding" | "melting" | "saving" | "canceling";

export type ForgeCard = {
  metal: string;
  mark: string;
  weight: string;
  qty: number;
  description: string;
  purity: string;
  price: string;
};

export type ForgeDetail = {
  phase: ForgePhase;
  ms: number;
  reverse: boolean;
  card: ForgeCard | null;
};

/** Convert a Pass 11 mockup pixel into live CSS pixels for the current cabinet width. */
export function mockupPx(mockup: number, cabinetWidth = MOCKUP_CAB_W / 3): number {
  return (mockup / 3) * (cabinetWidth / (MOCKUP_CAB_W / 3));
}

export function stackCornerPx(cabinetWidth?: number): number {
  return mockupPx(STACK_CORNER_MOCKUP, cabinetWidth);
}

/** 0 at rest, 1 at the reel's live max. Slow speed stays around the centre sphere. */
export function dynoLevel(velocity: number, maxSpeed = 14): number {
  if (!Number.isFinite(velocity) || maxSpeed <= 0) return 0;
  return Math.min(1, Math.abs(velocity) / maxSpeed);
}

/** How far the Tesla arc reaches from the centre toward each end, 0..1. */
export function dynoReach(level: number): number {
  const clamped = Math.min(1, Math.max(0, level));
  if (clamped <= 0) return 0;
  return 0.22 + 0.78 * clamped;
}

export function publishForge(detail: ForgeDetail): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(FORGE_EVENT, { detail }));
  const root = document.documentElement;
  root.dataset.furnace = detail.phase === "idle" || detail.phase === "docked" || detail.phase === "feeding" ? "pilot" : "roar";
  root.dataset.forgePhase = detail.phase;
  root.dataset.forgeReverse = detail.reverse ? "1" : "0";
}

export function restForge(): void {
  publishForge({ phase: "idle", ms: 0, reverse: false, card: null });
}
