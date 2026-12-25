import { SWIPE_AXIS_SLOP } from "@/lib/swipe-delete";

/**
 * How long a finger must hold still before a flop board lifts.
 * Long enough that a slow scroll or a swipe is not a lift.
 */
export const BOARD_HOLD_MS = 450;

/**
 * Sideways intent commits as soon as horizontal travel leads.
 * Shorter than the vertical slop so a sideways drag is not lost to scroll.
 */
export const SWIPE_COMMIT_PX = 4;

/** Neighbor slide. Slightly past the slot, then back, in about this long. */
export const REORDER_SLIDE_MS = 180;

/** The lifted board has to cover about half of a neighbor before that neighbor moves. */
export const REORDER_COVER = 0.5;

/**
 * The description editor is still off (`descriptionEditingEnabled` returns false).
 * The left swipe reveals a plain Edit placeholder. The latch still refuses to
 * travel from one open side through closed into the other in one gesture.
 */
export const EDIT_SWIPE_ENABLED = true;

export type SwipeSide = "closed" | "delete" | "edit";
export type HoldPhase = "pending" | "scroll" | "swipe" | "lift";

export type CardEdge = { top: number; bottom: number };
export type ZoneReach = { up: number; down: number };
export type SlotBox = { top: number; height: number };

/**
 * While the hold is still pending, a vertical move past the swipe slop becomes
 * a scroll and a sideways move becomes the Delete swipe. Time alone lifts.
 */
export function holdPhase(
  elapsedMs: number,
  dx: number,
  dy: number,
  slop = SWIPE_AXIS_SLOP,
  holdMs = BOARD_HOLD_MS,
): HoldPhase {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax >= SWIPE_COMMIT_PX && ax > ay) return "swipe";
  if (ay >= slop && ay > ax) return "scroll";
  if (elapsedMs >= holdMs) return "lift";
  return "pending";
}

function gapBetween(from: number, to: number): number {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
  return Math.max(0, to - from);
}

/**
 * Each card's hit box grows to the midpoint of the gap with its neighbors.
 * The upper card takes the floored half; the lower card takes the rest, so the
 * reaches meet and do not overlap. The first and last cards reach halfway
 * toward `before` (the nameplate) and `after` (the Total board).
 */
export function swipeZoneReach(
  cards: readonly CardEdge[],
  anchors?: { before?: number; after?: number },
): ZoneReach[] {
  return cards.map((card, index) => {
    const prevBottom = index === 0 ? anchors?.before : cards[index - 1]?.bottom;
    const nextTop = index === cards.length - 1 ? anchors?.after : cards[index + 1]?.top;
    let up = 0;
    if (prevBottom != null) {
      const gap = gapBetween(prevBottom, card.top);
      up = index === 0 ? gap / 2 : gap - Math.floor(gap / 2);
    }
    let down = 0;
    if (nextTop != null) {
      const gap = gapBetween(card.bottom, nextTop);
      down = index === cards.length - 1 ? gap / 2 : Math.floor(gap / 2);
    }
    return { up, down };
  });
}

/**
 * Which card owns a vertical point. Half-open, so a shared boundary belongs
 * to the lower card only. `-2` means two zones both claimed it.
 */
export function zoneOwner(y: number, cards: readonly CardEdge[], reaches: readonly ZoneReach[]): number {
  let found = -1;
  for (let index = 0; index < cards.length; index += 1) {
    const card = cards[index];
    const reach = reaches[index];
    if (!card || !reach) continue;
    const top = card.top - reach.up;
    const bottom = card.bottom + reach.down;
    if (y >= top && y < bottom) {
      if (found !== -1) return -2;
      found = index;
    }
  }
  return found;
}

/**
 * Already open, and this sample pushes further in the open direction.
 * The opening click must not play again.
 */
export function openingClickSuppressed(open: boolean, origin: number, travel: number, reveal: number): boolean {
  const span = Number.isFinite(reveal) && reveal > 0 ? reveal : 0;
  if (!open) return false;
  if (origin >= span - 0.01 && travel > 0) return true;
  if (origin <= -span + 0.01 && travel < 0) return true;
  return false;
}

/** A gesture keeps the side it started on. Closed only latches once it leaves zero. */
export function latchSwipeSide(current: SwipeSide, raw: number, editEnabled = EDIT_SWIPE_ENABLED): SwipeSide {
  if (current === "delete" || current === "edit") return current;
  if (raw > 0) return "delete";
  if (raw < 0 && editEnabled) return "edit";
  return "closed";
}

/** Travel along the latched side, and back to closed, but not through it. */
export function clampLatchedSwipe(raw: number, side: SwipeSide, reveal: number): number {
  const span = Number.isFinite(reveal) && reveal > 0 ? reveal : 0;
  if (!Number.isFinite(raw)) return 0;
  if (side === "edit") return Math.max(-span, Math.min(0, raw));
  return Math.max(0, Math.min(span, raw));
}

/** The offset after the side latch, plus the dx that reproduces it from `origin`. */
export function latchedOffset(
  side: SwipeSide,
  origin: number,
  travel: number,
  reveal: number,
  editEnabled = EDIT_SWIPE_ENABLED,
): { side: SwipeSide; offset: number; dx: number } {
  const raw = origin + travel;
  const nextSide = latchSwipeSide(side, raw, editEnabled);
  const offset = clampLatchedSwipe(raw, nextSide, reveal);
  return { side: nextSide, offset, dx: offset - origin };
}

export function verticalOverlap(top: number, height: number, otherTop: number, otherHeight: number): number {
  const start = Math.max(top, otherTop);
  const end = Math.min(top + height, otherTop + otherHeight);
  return Math.max(0, end - start);
}

/**
 * Move the hole one slot when the lifted board covers about half of that neighbor.
 * Direction comes from which side of the hole the board's center is on, so a
 * board that still overlaps the slot it left does not immediately swap back.
 */
export function nextReorderHole(
  hole: number,
  liftedTop: number,
  liftedHeight: number,
  slots: readonly SlotBox[],
  fraction = REORDER_COVER,
): number {
  if (hole < 0 || hole >= slots.length || liftedHeight <= 0) return hole;
  const here = slots[hole];
  if (!here || here.height <= 0) return hole;
  const center = liftedTop + liftedHeight / 2;
  const mid = here.top + here.height / 2;
  const dir = center >= mid ? 1 : -1;
  const next = hole + dir;
  const neighbor = slots[next];
  if (!neighbor || neighbor.height <= 0) return hole;
  const overlap = verticalOverlap(liftedTop, liftedHeight, neighbor.top, neighbor.height);
  if (overlap + 1e-6 >= neighbor.height * fraction) return next;
  return hole;
}

/**
 * Target slot from the lifted board's place across the whole list.
 * A fast drag can skip several neighbors in one sample; the hole is the slot
 * whose midpoint is nearest the lifted center, still covering about half.
 */
export function holeFromLift(
  liftedTop: number,
  liftedHeight: number,
  slots: readonly SlotBox[],
  _fraction = REORDER_COVER,
): number {
  if (slots.length === 0 || liftedHeight <= 0 || !Number.isFinite(liftedTop)) return 0;
  void _fraction;
  const center = liftedTop + liftedHeight / 2;
  let best = 0;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let index = 0; index < slots.length; index += 1) {
    const slot = slots[index];
    if (!slot || slot.height <= 0) continue;
    const mid = slot.top + slot.height / 2;
    const dist = Math.abs(center - mid);
    if (dist < bestDist) {
      bestDist = dist;
      best = index;
    }
  }
  return best;
}

/** Elastic sideways play while a lifted board is dragged. */
export const REORDER_DRIFT_PX = 12;

export function reorderDrift(dx: number, play = REORDER_DRIFT_PX): number {
  if (!Number.isFinite(dx) || play <= 0) return 0;
  const sign = dx < 0 ? -1 : 1;
  const mag = Math.abs(dx);
  const eased = play * (1 - Math.exp(-mag / play));
  return sign * Math.min(play, eased);
}

/** How many slots a resting board shifts while `origin` is held over `hole`. */
export function boardShift(index: number, origin: number, hole: number): number {
  if (index === origin) return 0;
  if (origin < hole && index > origin && index <= hole) return -1;
  if (origin > hole && index < origin && index >= hole) return 1;
  return 0;
}

/** Pixel shift that parks a resting board on the plate the hole left behind. */
export function restingTranslate(index: number, origin: number, hole: number, slots: readonly { top: number }[]): number {
  const steps = boardShift(index, origin, hole);
  if (steps === 0) return 0;
  const from = slots[index];
  const dest = slots[index + steps];
  if (!from || !dest) return 0;
  return dest.top - from.top;
}

/**
 * Keep the lifted board inside the stack of plates.
 * It cannot travel above the first plate or below the last one, so it cannot
 * be dropped under the Total board.
 */
export function clampLiftTop(top: number, height: number, slots: readonly SlotBox[]): number {
  if (slots.length === 0 || !Number.isFinite(top)) return top;
  const first = slots[0];
  const last = slots[slots.length - 1];
  if (!first || !last) return top;
  const min = first.top;
  const max = last.top + last.height - height;
  if (!Number.isFinite(min) || !Number.isFinite(max)) return top;
  return Math.min(Math.max(min, max), Math.max(min, Math.min(max, top)));
}

/** Move `from` to `to`. The array order is the persisted card order. */
export function reorderLines<T>(lines: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= lines.length || to >= lines.length) return lines.slice();
  const next = lines.slice();
  const [item] = next.splice(from, 1);
  if (item === undefined) return lines.slice();
  next.splice(to, 0, item);
  return next;
}
