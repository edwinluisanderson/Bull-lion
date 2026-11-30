/**
 * Fallback swipe stop before the Card base well has been measured.
 * At the 320px reference the well is 46.25px, so this matches round 19.
 * The live stop is the well's rendered height (`wellSide`), not this constant.
 */
export const SWIPE_REVEAL_PX = 46.25;

/**
 * Delete button side: the Card base well, which is the Card minus the
 * Card base ring on the top and the bottom. The swipe stops on that edge.
 */
export function wellSide(cardHeight: number, ring = 6, fallback = SWIPE_REVEAL_PX): number {
  if (!Number.isFinite(cardHeight) || cardHeight <= 0) return fallback;
  const band = Number.isFinite(ring) && ring > 0 ? ring : 0;
  const side = cardHeight - band * 2;
  if (!Number.isFinite(side) || side <= 0) return fallback;
  return side;
}
/** Movement below this stays undecided so a vertical scroll can win. */
export const SWIPE_AXIS_SLOP = 8;
/** Ignore a lever click that is really the pointerup ending a drag. */
export const LEVER_TAP_GUARD_MS = 400;

export type SwipeAxis = "undecided" | "scroll" | "drag";
export type SwipeEnd = "shut" | "open";

/** Horizontal intent drags the card. A taller move keeps the page scrolling. */
export function lockSwipeAxis(dx: number, dy: number, slop = SWIPE_AXIS_SLOP): SwipeAxis {
  if (Math.abs(dx) < slop && Math.abs(dy) < slop) return "undecided";
  return Math.abs(dx) > Math.abs(dy) ? "drag" : "scroll";
}

/** Rightward travel only, and never past the end of the track. */
export function clampSwipe(dx: number, reveal = SWIPE_REVEAL_PX): number {
  if (!Number.isFinite(dx)) return 0;
  return Math.min(reveal, Math.max(0, dx));
}

/**
 * Opening means the board was dragged all the way onto the lock before release.
 * The lock is the full reveal distance. Anything short of that, even by a pixel,
 * springs shut. There is no pull-in from near the lock.
 * Speed never deletes; the lever is the only swipe control that removes a card.
 */
export function settleSwipe(offset: number, reveal = SWIPE_REVEAL_PX): SwipeEnd {
  const span = Number.isFinite(reveal) && reveal > 0 ? reveal : SWIPE_REVEAL_PX;
  if (offset <= -span) return "open";
  if (clampSwipe(offset, span) >= span) return "open";
  return "shut";
}

/** True the sample a leftward drag first lands on the Edit lock. Holding there does not repeat. */
export function crossedEditLock(previous: number, next: number, reveal = SWIPE_REVEAL_PX): boolean {
  const span = Number.isFinite(reveal) && reveal > 0 ? reveal : SWIPE_REVEAL_PX;
  return previous > -span && next <= -span;
}

/** True the sample the drag first lands on the lock. Holding there does not repeat. */
export function crossedLock(previous: number, next: number, reveal = SWIPE_REVEAL_PX): boolean {
  const span = Number.isFinite(reveal) && reveal > 0 ? reveal : SWIPE_REVEAL_PX;
  return previous < span && next >= span;
}

/** A later tap on the lever deletes. The pointerup that ends the drag does not. */
export function leverTapDeletes(msSinceDragEnd: number, guard = LEVER_TAP_GUARD_MS): boolean {
  return msSinceDragEnd >= guard;
}

/**
 * The click that follows a swipe or a lift is swallowed so it cannot land on the board.
 * A click on the Delete lever is never swallowed. The lever's own guard ignores the
 * pointerup that ended the drag, and a later tap deletes on the first try.
 */
export function swallowGestureClick(onDeleteLever: boolean): boolean {
  return !onDeleteLever;
}

/** The brass detent sits at halfway. Play the click once each time it is crossed. */
export function crossedDetent(previous: number, next: number, reveal = SWIPE_REVEAL_PX): boolean {
  const mid = reveal / 2;
  if (previous >= 0 && next >= 0) {
    return (previous < mid && next >= mid) || (previous >= mid && next < mid);
  }
  if (previous <= 0 && next <= 0) {
    return (previous > -mid && next <= -mid) || (previous <= -mid && next > -mid);
  }
  return false;
}
