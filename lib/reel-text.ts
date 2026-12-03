/**
 * Hybrid reel faces (Wave 1B).
 * The mark is the max-fill size. The word underneath is the balanced size,
 * with the tracking pulled in so PALLADIUM keeps about 3.8px per side at 390.
 * A narrow plate shrinks only the faces that would otherwise clip.
 */

export const SYMBOL_MARK_REM = 1.78;
export const SYMBOL_DETAIL_REM = 0.78;
export const SYMBOL_MARK_TRACKING_EM = 0.01;
export const SYMBOL_DETAIL_TRACKING_EM = 0.04;
/** Horizontal padding on the face, matching `.symbol-mark` / `.symbol-detail`. */
export const SYMBOL_PAD_PX = 8;
export const SYMBOL_ROOT_PX = 16;

/**
 * Ink width divided by font size, measured on the reference faces.
 * "1/10 oz" is the widest mark. "PALLADIUM" is the widest word.
 */
export const SYMBOL_MARK_INK_PER_EM = 2.573;
export const SYMBOL_DETAIL_INK_PER_EM = 6.45;

/** Plate content width at the two phone widths the faces were measured on. */
export const SYMBOL_PLATE_PX = { wide: 96, narrow: 72 } as const;

export function symbolRoomPx(platePx: number): number {
  return Math.max(0, platePx - SYMBOL_PAD_PX);
}

/** Preferred size, or smaller when the ink would pass the plate. */
export function fittedSymbolPx(rem: number, roomPx: number, inkPerEm: number): number {
  const preferred = rem * SYMBOL_ROOT_PX;
  if (!(inkPerEm > 0) || !(roomPx > 0)) return preferred;
  return Math.min(preferred, roomPx / inkPerEm);
}

export function symbolFacePx(platePx: number): { mark: number; detail: number } {
  const room = symbolRoomPx(platePx);
  return {
    mark: fittedSymbolPx(SYMBOL_MARK_REM, room, SYMBOL_MARK_INK_PER_EM),
    detail: fittedSymbolPx(SYMBOL_DETAIL_REM, room, SYMBOL_DETAIL_INK_PER_EM),
  };
}

/** Clear plate left of the word, per side. Positive means it does not clip. */
export function symbolClearanceEachSide(fontPx: number, roomPx: number, inkPerEm: number): number {
  return (roomPx - fontPx * inkPerEm) / 2;
}
