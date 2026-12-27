/** Cold-load roll-up shutter. Lengths are CSS pixels at the 393px phone mockup. */

export const SHUTTER_ROLL_MS = 2500;
export const SHUTTER_SOUND_URL = "/audio/shutter-open.mp3";
export const SHUTTER_SOUND_SHA256 = "1415ddf899c93b0f46342011d39d29fff03fe517df591da1b4479b4b8045bcf9";
export const SHUTTER_SOUND_BYTES = 20643;
export const SHUTTER_SOUND_SECONDS = 2.54;

/** Extra brass so the machined slot and thicker pull handle are not cramped. */
export const MELT_CONTROLS_MARGIN_TOP_PX = 46.6;
export const SHUTTER_STRIP_PX = 20;
export const SHUTTER_SLOT_HEIGHT_PX = 12.2;
export const SHUTTER_SLOT_WIDTH_AT_393 = 288.4;
export const SHUTTER_HANDLE_WIDTH_AT_393 = 72;
export const SHUTTER_HANDLE_THICKNESS_PX = 6.3;
export const SHUTTER_RAIL_HEIGHT_PX = 11.2;
export const SHUTTER_PHONE_WIDTH = 393;
export const SHUTTER_PLATE_WIDTH_AT_393 = 338.03125;

export type ShutterPhase = "closed" | "rolling" | "open";

export function shutterScale(plateWidth: number): number {
  if (!(plateWidth > 0)) return 1;
  return plateWidth / SHUTTER_PLATE_WIDTH_AT_393;
}

export function shutterSlotWidth(plateWidth: number): number {
  return SHUTTER_SLOT_WIDTH_AT_393 * shutterScale(plateWidth);
}

export function shutterHandleWidth(plateWidth: number): number {
  return SHUTTER_HANDLE_WIDTH_AT_393 * shutterScale(plateWidth);
}

/** Closed shutter drops this far past the reel-bay top so the nameplate frames stay covered. */
export const SHUTTER_BOTTOM_EXTEND_PX = 6;

export function shutterCoverHeight(slotTop: number, reelBayTop: number): number {
  return Math.max(0, reelBayTop - slotTop + SHUTTER_BOTTOM_EXTEND_PX);
}

export function shutterIsBlocking(phase: ShutterPhase): boolean {
  return phase !== "open";
}
