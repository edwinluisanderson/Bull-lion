import { cylinderPose } from "@/lib/drum";
import { HOUSING_GAP } from "@/lib/drum-housing";
import { REEL_ITEM_HEIGHT } from "@/lib/metals";

/** Long-press a count, then pull. The near stop stays pinned; the pressed number moves with the finger. */

/** Release snap. Long enough to read as a mechanical ease, short of a second move. */
export const STRETCH_SNAP_MS = 110;

/**
 * Ease-out that passes the center by a little, then settles on it.
 * 0 and 1 are exact, so the face ends dead center.
 */
export function snapEase(progress: number): number {
  const t = Math.min(1, Math.max(0, progress));
  const overshoot = 0.85;
  const cubic = overshoot + 1;
  return 1 + cubic * (t - 1) ** 3 + overshoot * (t - 1) ** 2;
}

/** Position along a release snap. `center` is the integer slot of the chosen face. */
export function stretchSnap(from: number, center: number, progress: number): number {
  return from + (center - from) * snapEase(progress);
}

/** One landing cue per release. A second call in the same release stays quiet. */
export function stretchLandingGate(state: { played: boolean }): { state: { played: boolean }; play: boolean } {
  if (state.played) return { state, play: false };
  return { state: { played: true }, play: true };
}

export const STRETCH_HOLD_MS = 400;
export const STRETCH_SLOP_PX = 10;

export type GestureMode = "pending" | "drag" | "stretch";
export type StretchDirection = "down" | "up";

export function nextGestureMode(
  mode: GestureMode,
  elapsedMs: number,
  travelPx: number,
): GestureMode {
  if (mode !== "pending") return mode;
  if (travelPx > STRETCH_SLOP_PX) return "drag";
  if (elapsedMs >= STRETCH_HOLD_MS) return "stretch";
  return "pending";
}

/** The selected number sits in the middle third of the reel window. */
export function pressHitsCenter(localY: number, height: number): boolean {
  if (height <= 0) return false;
  const band = height / 3;
  return localY >= band && localY < band * 2;
}

/** Highest count a stretch may generate. Reaching it hands off like any printed stop. */
export const COUNT_STRETCH_CAP = 1000;

/**
 * Step locked from the gap to the next face on the reel.
 * Over 100 → 100, over 10 → 10, and 10 or less → 1.
 */
export function gapStep(gap: number): number {
  const size = Math.abs(gap);
  if (!(size > 0) || !Number.isFinite(size)) return 1;
  if (size > 100) return 100;
  if (size > 10) return 10;
  return 1;
}

/** Round multiples of `step` from `from` toward `to`. `from` itself is not included. */
function roundWalk(from: number, to: number, step: number, includeEnd: boolean): number[] {
  if (!Number.isFinite(from) || !Number.isFinite(to) || !(step > 0) || to === from) return [];
  const up = to > from;
  const eps = Math.max(1e-6, step * 1e-8);
  let value = up
    ? Math.floor(from / step + 1e-9) * step + step
    : Math.ceil(from / step - 1e-9) * step - step;
  const values: number[] = [];
  for (let guard = 0; guard < 5000; guard += 1) {
    if (up ? value > to + eps : value < to - eps) break;
    const landed = Math.abs(value - to) <= eps;
    if (landed && !includeEnd) break;
    values.push(value);
    if (landed) break;
    value += up ? step : -step;
  }
  return values;
}

/**
 * Round multiples of the gap step, strictly between two stops.
 * The step is chosen once from the size of this gap and does not change along the walk.
 * A neighbor with nothing on that grid leaves nothing to slide out.
 */
export function gapIntegers(from: number, to: number): number[] {
  return roundWalk(from, to, gapStep(to - from), false);
}

/** Steps from `from` up through `cap`. Nothing past the cap, and nothing when `from` is already there. */
export function ascendToCap(from: number, cap: number): number[] {
  if (!Number.isFinite(from) || !Number.isFinite(cap) || from >= cap) return [];
  return roundWalk(from, cap, gapStep(cap - from), true);
}

/**
 * The pressed stop and the real stops on either side.
 * Down walks toward the stop above. Up walks toward the stop below.
 * Pulling down off the bottom still has nothing to slide out.
 */
export type StretchOrigin = {
  anchor: number;
  /** Set when the anchor is a real stop. */
  anchorIndex: number | null;
  lower: number;
  upper: number;
  lowerIndex: number;
  upperIndex: number;
  /** Set when the anchor sits between two real stops. */
  slot: number | null;
};

/** The real stops on either side of a pressed value, wrapping at the ends of the list. */
export function originFor(stops: readonly number[], value: number): StretchOrigin {
  const count = stops.length;
  const index = stops.indexOf(value);
  if (index >= 0) {
    const lowerIndex = (index - 1 + count) % count;
    const upperIndex = (index + 1) % count;
    return {
      anchor: value,
      anchorIndex: index,
      lower: stops[lowerIndex] ?? value,
      upper: stops[upperIndex] ?? value,
      lowerIndex,
      upperIndex,
      slot: null,
    };
  }
  let lowerIndex = -1;
  for (let i = 0; i < count; i += 1) {
    if ((stops[i] ?? Infinity) < value) lowerIndex = i;
  }
  const upperIndex = lowerIndex + 1;
  return {
    anchor: value,
    anchorIndex: null,
    lower: stops[lowerIndex] ?? value,
    upper: stops[upperIndex] ?? value,
    lowerIndex,
    upperIndex,
    slot: lowerIndex + 0.5,
  };
}

/**
 * Gap steps from the pressed value toward the stop on that side.
 * A custom `between` replaces the walk (the weight reel). Counts omit it.
 * Pulling up past the last printed stop keeps stepping to the cap. It does not wrap.
 */
export function sequenceFrom(
  origin: StretchOrigin,
  direction: StretchDirection,
  between?: (anchor: number, toward: number, direction: StretchDirection) => number[],
): number[] {
  const toward = direction === "down" ? origin.lower : origin.upper;
  if (between) return between(origin.anchor, toward, direction);
  if (direction === "up" && toward <= origin.anchor) return ascendToCap(origin.anchor, COUNT_STRETCH_CAP);
  if (direction === "down" && toward >= origin.anchor) return [];
  return gapIntegers(origin.anchor, toward);
}

export function stretchSequence(
  stops: readonly number[],
  index: number,
  direction: StretchDirection,
): number[] {
  const from = stops[index];
  if (from === undefined) return [];
  return sequenceFrom(originFor(stops, from), direction);
}

/**
 * Where a released in-between sits on the cylinder.
 * Real-stop coordinates stay put; the face is inserted just after the lower stop.
 */
export function projectGuest(position: number, guest: GuestCount): number {
  const lower = Math.floor(guest.slot);
  if (position <= lower) return position;
  if (position >= lower + 1) return position + 1;
  return lower + (position - lower) * 2;
}

/** Screen top of a cylinder face, in reel pixels. Offset 0 is the center row. */
export function faceTop(offset: number, itemHeight = REEL_ITEM_HEIGHT): number {
  const pose = cylinderPose(offset);
  return itemHeight * 1.5 + pose.shift * itemHeight - itemHeight / 2;
}

/**
 * Offsets from the floor stop that the reel cylinder paints.
 * The three-row viewport clips anything that does not intersect it.
 */
export const REEL_WINDOW_OFFSETS = [-2, -1, 0, 1, 2, 3] as const;

/** True when a cylinder face at `offset` from the scroll position still meets the viewport. */
export function faceIntersectsWindow(offset: number, itemHeight = REEL_ITEM_HEIGHT): boolean {
  const top = faceTop(offset, itemHeight);
  return top + itemHeight > 0 && top < itemHeight * 3;
}

function modCount(value: number, count: number): number {
  if (!(count > 0) || !Number.isFinite(value)) return 0;
  return ((value % count) + count) % count;
}

/** Pixels the center face sits off the payline. An exact notch is 0. */
export function centerFaceOffset(position: number, itemHeight = REEL_ITEM_HEIGHT): number {
  if (!Number.isFinite(position) || !(itemHeight > 0)) return 0;
  const fraction = position - Math.floor(position);
  return faceTop(-fraction, itemHeight) + itemHeight / 2 - itemHeight * 1.5;
}

/** Snap a painted offset onto the device-pixel grid so a notch cannot sit a fraction off the bar. */
export function alignDevicePixel(value: number, devicePixelRatio = 1): number {
  const ratio = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.round(value * ratio) / ratio;
}

/**
 * Settled faces use the shared reel plate.
 * Stretch fills and clips belong only to the stretch overlay.
 */
export function settledPlateStyle(): null {
  return null;
}

export type StretchRole = "pin" | "between" | "anchor" | "pushed";

export type StretchRow = {
  value: number;
  screenTop: number;
  role: StretchRole;
  centered: boolean;
};

export type StretchLayout = {
  rows: StretchRow[];
  centered: number;
  handoff: boolean;
  remainderPx: number;
  /** Sliding past a caught stop. Nothing is pinned, so the blue rim stays off. */
  passing?: boolean;
};

/**
 * Flat three-row window. `travel` is how far the finger has pulled.
 * The pin does not move. The pressed number and the far stop move with it.
 * In-between counts slide out from behind the pin, one row at a time.
 * The highlighted value is whichever row contains the center line.
 * After the last in-between has reached that line, further travel is a normal drag.
 */
export function stretchLayout(input: {
  direction: StretchDirection;
  anchor: number;
  pin: number;
  pushed: number;
  sequence: readonly number[];
  travel: number;
  itemHeight: number;
}): StretchLayout {
  const { direction, anchor, pin, pushed, sequence, itemHeight } = input;
  const travel = Math.max(0, input.travel);
  const sign = direction === "down" ? 1 : -1;
  const pinTop = direction === "down" ? 0 : itemHeight * 2;
  const anchorTop = itemHeight + sign * travel;
  const pushedTop = direction === "down" ? itemHeight * 2 + travel : -travel;
  const payline = itemHeight * 1.5;
  const handoff = sequence.length === 0 ? travel > 0 : travel >= sequence.length * itemHeight;
  const remainderPx = sequence.length === 0 ? travel : Math.max(0, travel - sequence.length * itemHeight);

  const rows: Omit<StretchRow, "centered">[] = [
    { value: pin, screenTop: pinTop, role: "pin" },
    { value: anchor, screenTop: anchorTop, role: "anchor" },
    { value: pushed, screenTop: pushedTop, role: "pushed" },
  ];
  sequence.forEach((value, index) => {
    if (travel <= index * itemHeight) return;
    const screenTop = anchorTop - sign * (index + 1) * itemHeight;
    if (screenTop >= itemHeight * 3 || screenTop + itemHeight <= 0) return;
    rows.push({ value, screenTop, role: "between" });
  });

  let centeredIndex = 0;
  let best = Number.POSITIVE_INFINITY;
  rows.forEach((row, index) => {
    const center = row.screenTop + itemHeight / 2;
    const distance = Math.abs(center - payline);
    const contains = row.screenTop <= payline && payline < row.screenTop + itemHeight;
    const score = contains ? distance : distance + itemHeight;
    if (score < best) {
      best = score;
      centeredIndex = index;
    }
  });
  const laid = rows.map((row, index) => ({ ...row, centered: index === centeredIndex }));
  return {
    rows: laid,
    centered: laid[centeredIndex]?.value ?? anchor,
    handoff,
    remainderPx,
  };
}

function emergedScreenTop(
  direction: StretchDirection,
  index: number,
  travel: number,
  itemHeight: number,
): number {
  const sign = direction === "down" ? 1 : -1;
  const anchorTop = itemHeight + sign * travel;
  return anchorTop - sign * (index + 1) * itemHeight;
}

/**
 * An in-between face is on screen when at least half its row is outside the pin.
 * A few pixels peeking past the pin is not a face the release should keep.
 */
export function betweenFaceVisible(
  screenTop: number,
  itemHeight: number,
  direction: StretchDirection,
): boolean {
  if (!(itemHeight > 0)) return false;
  if (screenTop >= itemHeight * 3 || screenTop + itemHeight <= 0) return false;
  const clip = stretchRowClip(screenTop, itemHeight, direction, "between");
  const visible = itemHeight - clip.clipTop - clip.clipBottom;
  return visible >= itemHeight / 2;
}

function rowOnScreen(screenTop: number, itemHeight: number): boolean {
  return screenTop < itemHeight * 3 && screenTop + itemHeight > 0;
}

/**
 * Faces the stretch is painting, top to bottom.
 * A neighbor that has left the window is absent.
 */
export function visibleStretchFaces(input: {
  direction: StretchDirection;
  origin: StretchOrigin;
  sequence: readonly number[];
  travel: number;
  itemHeight: number;
}): number[] {
  const { direction, origin, sequence, travel, itemHeight } = input;
  if (!(itemHeight > 0)) return [];
  const sign = direction === "down" ? 1 : -1;
  const anchorTop = itemHeight + sign * travel;
  const pushedTop = direction === "down" ? itemHeight * 2 + travel : -travel;
  const pushed = direction === "down" ? origin.upper : origin.lower;
  const painted: { value: number; top: number }[] = [];
  const pinTop = direction === "down" ? 0 : itemHeight * 2;
  if (rowOnScreen(pinTop, itemHeight)) painted.push({ value: direction === "down" ? origin.lower : origin.upper, top: pinTop });
  sequence.forEach((value, index) => {
    if (travel <= index * itemHeight) return;
    const top = emergedScreenTop(direction, index, travel, itemHeight);
    if (!betweenFaceVisible(top, itemHeight, direction)) return;
    painted.push({ value, top });
  });
  if (rowOnScreen(anchorTop, itemHeight)) painted.push({ value: origin.anchor, top: anchorTop });
  if (pushed !== origin.anchor && rowOnScreen(pushedTop, itemHeight)) painted.push({ value: pushed, top: pushedTop });
  painted.sort((a, b) => a.top - b.top || a.value - b.value);
  return painted.map((row) => row.value);
}

/**
 * Resting stretch whose pin, center, and pushed face are the ones already on screen.
 * Further travel still reveals the integers hidden behind the pin.
 */
export function originFromWindow(input: {
  above: number;
  center: number;
  below: number;
  insertAfter: number;
  upperIndex: number;
}): StretchOrigin {
  return {
    anchor: input.center,
    anchorIndex: null,
    lower: input.above,
    upper: input.below,
    lowerIndex: input.insertAfter,
    upperIndex: input.upperIndex,
    slot: null,
  };
}

/**
 * Keep the in-between faces that are on screen when the finger lets go.
 * The run is pin-side first, and `position` leaves the centered value centered.
 * Faces that have already left the window are not kept.
 */
/** Release lands on the three faces that were in the window, in that order. */
export function releaseWindowPlacement(input: {
  window: readonly [number, number, number];
  stops: readonly number[];
  origin: StretchOrigin;
  centerTop: number;
  itemHeight: number;
}): { position: number; center: number; guest: GuestCount | null } | null {
  const [above, center, below] = input.window;
  const printed = (value: number) => input.stops.some((stop) => sameStop(stop, value));
  const run: number[] = [];
  for (const value of [above, center, below]) {
    if (printed(value) || run.some((kept) => sameStop(kept, value))) continue;
    run.push(value);
  }
  const delta = (input.centerTop + input.itemHeight / 2 - input.itemHeight * 1.5) / input.itemHeight;
  if (run.length === 0) {
    const index = input.stops.findIndex((stop) => sameStop(stop, center));
    if (index < 0) return null;
    return { position: index - delta, center: index, guest: null };
  }
  const at = run.findIndex((value) => sameStop(value, center));
  if (at < 0) return null;
  const insertAfter = printed(above)
    ? input.stops.findIndex((stop) => sameStop(stop, above))
    : (input.origin.anchorIndex ?? input.origin.lowerIndex);
  if (insertAfter < 0) return null;
  const centerIndex = insertAfter + 1 + at;
  return {
    position: centerIndex - delta,
    center: centerIndex,
    guest: {
      value: center,
      slot: input.origin.slot ?? insertAfter + 0.5,
      run,
      insertAfter,
    },
  };
}

export function releasePlacement(input: {
  direction: StretchDirection;
  origin: StretchOrigin;
  sequence: readonly number[];
  stops: readonly number[];
  travel: number;
  itemHeight: number;
  centered: number;
}): { position: number; center: number; guest: GuestCount } | null {
  const { direction, origin, sequence, stops, travel, itemHeight, centered } = input;
  if (!(itemHeight > 0)) return null;
  const sign = direction === "down" ? 1 : -1;
  const anchorTop = itemHeight + sign * travel;
  const painted = visibleStretchFaces({ direction, origin, sequence, travel, itemHeight });
  const permanent = (value: number) => stops.includes(value);
  const pushedValue = direction === "down" ? origin.upper : origin.lower;
  const pushedTop = direction === "down" ? itemHeight * 2 + travel : -travel;
  const pinValue = direction === "down" ? origin.lower : origin.upper;
  const pinTop = direction === "down" ? 0 : itemHeight * 2;
  const topOf = (value: number): number | null => {
    if (value === origin.anchor) return anchorTop;
    if (value === pushedValue) return pushedTop;
    if (value === pinValue) return pinTop;
    const index = sequence.indexOf(value);
    if (index >= 0) return emergedScreenTop(direction, index, travel, itemHeight);
    return null;
  };
  const centeredTop = topOf(centered) ?? anchorTop;
  // The pin stays the outer face. A number still coming out behind it is not
  // the neighbor yet, so release must not swap the pin for that next face.
  const anchorPrinted = permanent(origin.anchor);
  const run = painted.filter((value) => {
    if (permanent(value)) return false;
    if (value === centered) return true;
    // A saved face on the far side of a printed stop belongs to the other gap.
    if (anchorPrinted && value === pushedValue) return false;
    const top = topOf(value);
    if (top == null) return false;
    return direction === "down" ? top >= centeredTop - 0.5 : top <= centeredTop + 0.5;
  });
  const at = run.indexOf(centered);
  if (at < 0 || run.length === 0) return null;
  const insertAfter = direction === "down" ? origin.lowerIndex : (origin.anchorIndex ?? origin.lowerIndex);
  if (insertAfter == null) return null;
  const payline = itemHeight * 1.5;
  const delta = (centeredTop + itemHeight / 2 - payline) / itemHeight;
  const center = insertAfter + 1 + at;
  return {
    position: center - delta,
    center,
    guest: {
      value: centered,
      slot: origin.slot ?? (direction === "down" ? origin.lowerIndex + 0.5 : insertAfter + 0.5),
      run,
      insertAfter,
    },
  };
}

/** The three cylinder faces around `position` after a guest run is inserted. */
export function guestWindow(stops: readonly number[], position: number, guest: GuestCount): number[] {
  const items = stops.slice();
  const at = (guest.insertAfter ?? Math.floor(guest.slot)) + 1;
  const run = guest.run?.length ? [...guest.run] : [guest.value];
  items.splice(at, 0, ...run);
  const center = Math.round(position);
  return [-1, 0, 1].map((delta) => {
    const index = center + delta;
    return items[((index % items.length) + items.length) % items.length] ?? items[0];
  });
}

/**
 * Nearest index of the faces on screen. Release snaps here and does not
 * step onward in the drag direction, and it does not wrap the index.
 */
export function releaseNotch(position: number): number {
  if (!Number.isFinite(position)) return 0;
  return Math.round(position);
}

/**
 * Main-list index of an unwrapped position.
 * A stretch that crosses 100 → 1 (or 1 → 100) keeps counting past the seam,
 * so three steps up from ×100 sit at index 10. That is the same face as
 * index 2. Folding whole revolutions maps it back; adding the seam again
 * would land two stops further on.
 */
export function canonicalNotch(position: number, count: number): number {
  if (!(count > 0) || !Number.isFinite(position)) return 0;
  const rounded = Math.round(position);
  return ((rounded % count) + count) % count;
}

/**
 * Slide a resting run when the visible faces are already consecutive.
 * The run stays; travel only changes which face is centered.
 */
export function rollGuestWindow(input: {
  position: number;
  guest: GuestCount;
  direction: StretchDirection;
  travel: number;
  itemHeight: number;
}): { position: number; guest: GuestCount } {
  return {
    position: input.position + handoffShift(input.direction, input.travel, input.itemHeight),
    guest: input.guest,
  };
}

/** Extra travel once the in-betweens are done. Down moves the reel toward lower indexes. */
export function handoffShift(direction: StretchDirection, remainderPx: number, itemHeight: number): number {
  if (itemHeight <= 0) return 0;
  const stops = remainderPx / itemHeight;
  return direction === "down" ? -stops : stops;
}

/**
 * The pinned stop covers its whole row at full opacity.
 * An emerging count is clipped to the area outside that row, so the part
 * still behind the pin is hidden and the part in the center slot is solid.
 */
/**
 * A plate that has cleared the housing band and only remains above it
 * is clipped away. A plate still inside the band stays, partly clipped by
 * the window, until the next face reaches the top.
 */
export const TOP_EDGE_SLIVER = HOUSING_GAP;

export function stretchRowClip(
  screenTop: number,
  itemHeight: number,
  direction: StretchDirection,
  role: StretchRole = "between",
): { opacity: 1; clipTop: number; clipBottom: number } {
  if (direction === "up" && screenTop < 0 && screenTop + itemHeight <= TOP_EDGE_SLIVER) {
    return { opacity: 1, clipTop: itemHeight, clipBottom: 0 };
  }
  if (role !== "between") return { opacity: 1, clipTop: 0, clipBottom: 0 };
  const pinTop = direction === "down" ? 0 : itemHeight * 2;
  const pinBottom = pinTop + itemHeight;
  if (direction === "down") {
    return { opacity: 1, clipTop: Math.max(0, pinBottom - screenTop), clipBottom: 0 };
  }
  return { opacity: 1, clipTop: 0, clipBottom: Math.max(0, screenTop + itemHeight - pinTop) };
}

/** The three faces whose centers sit in the reel window, top to bottom. */
export function stretchWindow(layout: StretchLayout, itemHeight: number): [number, number, number] | null {
  const rows = layout.rows
    .filter((row) => {
      const mid = row.screenTop + itemHeight / 2;
      return mid >= 0 && mid < itemHeight * 3;
    })
    .sort((a, b) => a.screenTop - b.screenTop || a.value - b.value);
  const center = rows.findIndex((row) => row.centered);
  if (center <= 0 || center >= rows.length - 1) return null;
  return [rows[center - 1].value, rows[center].value, rows[center + 1].value];
}

function sameStop(left: number, right: number): boolean {
  return Math.abs(left - right) <= 1e-6 * Math.max(1, Math.abs(left), Math.abs(right));
}

/**
 * After the gap to a saved custom opens, further travel slides through that
 * custom and the locked steps beyond it. The saved value is not drawn twice.
 */
export function stretchPassLayout(input: {
  direction: StretchDirection;
  anchor: number;
  pin: number;
  pushed: number;
  sequence: readonly number[];
  continued: readonly number[];
  /** The printed stop the stretch is heading for. It fills the leading slot. */
  terminal: number;
  travel: number;
  itemHeight: number;
}): StretchLayout {
  const gap = input.sequence.length * input.itemHeight;
  if (input.continued.length === 0 || input.travel < gap) return stretchLayout(input);
  const atGap = stretchLayout({ ...input, travel: gap });
  const boundary = stretchWindow(atGap, input.itemHeight);
  if (!boundary) return stretchLayout(input);
  const chain: number[] = [];
  const push = (value: number) => {
    if (chain.length === 0 || !sameStop(chain[chain.length - 1], value)) chain.push(value);
  };
  // The real next stop sits in the leading slot, so the last row is never empty.
  if (input.direction === "down") {
    push(input.terminal);
    for (const value of [...input.continued].reverse()) push(value);
  }
  for (const value of boundary) push(value);
  if (input.direction === "up") {
    for (const value of input.continued) push(value);
    push(input.terminal);
  }
  const base = chain.findIndex((value) => sameStop(value, boundary[1]));
  if (base < 0) return stretchLayout(input);
  const terminalIndex = chain.findIndex((value) => sameStop(value, input.terminal));
  const lastGenerated = input.direction === "up" ? terminalIndex - 1 : terminalIndex + 1;
  if (terminalIndex < 0 || lastGenerated < 0 || lastGenerated >= chain.length) return stretchLayout(input);
  const extra = input.travel - gap;
  const shift = extra / input.itemHeight;
  // Stop with the last generated value centered and the real stop already beside it.
  const endShift = Math.max(0, input.direction === "up" ? lastGenerated - base : base - lastGenerated);
  const used = Math.min(shift, Math.max(0, endShift));
  const centerIndex = input.direction === "up" ? base + used : base - used;
  const handoff = shift >= endShift && endShift >= 0;
  const remainderPx = handoff ? (shift - endShift) * input.itemHeight : 0;
  const rows: StretchRow[] = [];
  for (let index = 0; index < chain.length; index += 1) {
    const screenTop = (index - centerIndex + 1) * input.itemHeight;
    if (screenTop >= input.itemHeight * 3 || screenTop + input.itemHeight <= 0) continue;
    const leading = input.direction === "up" ? index === Math.ceil(centerIndex) + 1 : index === Math.floor(centerIndex) - 1;
    rows.push({
      value: chain[index],
      screenTop,
      role: leading ? "pin" : Math.abs(index - centerIndex) < 0.5 ? "anchor" : "pushed",
      centered: false,
    });
  }
  const payline = input.itemHeight * 1.5;
  let centeredIndex = 0;
  let best = Number.POSITIVE_INFINITY;
  rows.forEach((row, index) => {
    const mid = row.screenTop + input.itemHeight / 2;
    const distance = Math.abs(mid - payline);
    const contains = row.screenTop <= payline && payline < row.screenTop + input.itemHeight;
    const score = contains ? distance : distance + input.itemHeight;
    if (score < best) {
      best = score;
      centeredIndex = index;
    }
  });
  const laid = rows.map((row, index) => ({ ...row, centered: index === centeredIndex }));
  return {
    rows: laid,
    centered: laid[centeredIndex]?.value ?? boundary[1],
    handoff,
    remainderPx,
    passing: true,
  };
}

/** The face a count stretch meets after the generated values. A wrap past x100 is x1. */
export function countPassFace(stops: readonly number[], anchor: number, direction: StretchDirection): number {
  const origin = originFor(stops, anchor);
  const toward = direction === "down" ? origin.lower : origin.upper;
  if (direction === "up" && toward <= anchor) return stops[0] ?? anchor;
  return toward;
}

function nearestBound(bounds: readonly number[], anchor: number, direction: StretchDirection): number | null {
  let end: number | null = null;
  for (const stop of bounds) {
    if (direction === "up" && stop > anchor && (end == null || stop < end)) end = stop;
    if (direction === "down" && stop < anchor && (end == null || stop > end)) end = stop;
  }
  return end;
}

/**
 * Values past a saved custom, on the step this stretch already locked, until a printed stop or the cap.
 * `bounds` are the printed stops that belong to this stretch. A gram stretch does not treat a troy ounce as one.
 */
export function passThroughValues(input: {
  anchor: number;
  pin: number;
  sequence: readonly number[];
  direction: StretchDirection;
  stops: readonly number[];
  bounds: readonly number[];
  cap: number;
  step: number;
}): number[] {
  const { anchor, pin, direction, stops, bounds, cap, step } = input;
  if (!(step > 0) || !Number.isFinite(step)) return [];
  if (stops.some((stop) => sameStop(stop, pin))) return [];
  const end = nearestBound(bounds, anchor, direction);
  const includeCap = end == null && direction === "up";
  if (end == null && !includeCap) return [];
  const limit = end ?? cap;
  const up = direction === "up";
  if (up ? pin >= limit : pin <= limit) return [];
  return roundWalk(pin, limit, step, includeCap);
}

/**
 * Bucket for {@link sameStop}. A pair inside that tolerance shares a key or a
 * neighbor; the push still confirms with `sameStop`, so order and tolerance
 * match the old scan. Distinct gram steps stay in different buckets.
 */
function stopKeys(value: number): { primary: string; probes: string[] } {
  if (!Number.isFinite(value)) return { primary: "x", probes: ["x"] };
  const abs = Math.abs(value);
  const probes = new Set<string>();
  const addAbs = (base: number) => {
    for (let delta = -2; delta <= 2; delta += 1) probes.add(`a:${base + delta}`);
  };
  const addLog = (signed: number) => {
    for (let delta = -2; delta <= 2; delta += 1) probes.add(`l:${signed + delta}`);
  };
  let primary: string;
  if (!(abs > 0)) {
    primary = "a:0";
    addAbs(0);
    return { primary, probes: [...probes] };
  }
  if (abs < 1) primary = `a:${Math.round(value / 1e-6)}`;
  else {
    const sign = value < 0 ? -1 : 1;
    primary = `l:${sign * Math.round(Math.log(abs) / 1e-6)}`;
  }
  if (abs < 1.000002) addAbs(Math.round(value / 1e-6));
  if (abs >= 0.999998) {
    const sign = value < 0 ? -1 : 1;
    addLog(sign * Math.round(Math.log(abs) / 1e-6));
  }
  return { primary, probes: [...probes] };
}

/**
 * Every custom this stretch has crossed, in pull order, with nothing repeated.
 * The printed stop at the end is not included; it is the next face after the run.
 * Dedup is a Set of tolerance buckets, in first-seen order.
 */
export function passRun(input: {
  anchor: number;
  pin: number;
  sequence: readonly number[];
  continued: readonly number[];
  stops: readonly number[];
}): number[] {
  const printed = (value: number) => input.stops.some((stop) => sameStop(stop, value));
  const run: number[] = [];
  const seen = new Set<string>();
  const kept = new Map<string, number[]>();
  const push = (value: number) => {
    if (printed(value)) return;
    const keys = stopKeys(value);
    for (const key of keys.probes) {
      if (!seen.has(key)) continue;
      const list = kept.get(key);
      if (list?.some((prior) => sameStop(prior, value))) return;
    }
    run.push(value);
    seen.add(keys.primary);
    const list = kept.get(keys.primary);
    if (list) list.push(value);
    else kept.set(keys.primary, [value]);
  };
  push(input.anchor);
  for (const value of input.sequence) push(value);
  push(input.pin);
  for (const value of input.continued) push(value);
  return run;
}

/** Lowest the stretch glow gets after the finger has started to move. */
export const STRETCH_RIM_FLOOR = 0.18;

export type StretchRim = { edge: "top" | "bottom"; opacity: number };

/**
 * Soft glow on the pinned count, along the edge the next number leaves.
 * A held press with no travel has none. The first movement lights it,
 * it eases toward a floor as that number comes into view, and a release removes it.
 */
export function stretchRim(
  direction: StretchDirection,
  travel: number,
  itemHeight: number,
): StretchRim {
  const edge = direction === "down" ? "bottom" : "top";
  if (!(itemHeight > 0) || !(travel > 0)) return { edge, opacity: 0 };
  const into = travel % itemHeight;
  const revealed = into === 0 ? 1 : into / itemHeight;
  const opacity = STRETCH_RIM_FLOOR + (1 - STRETCH_RIM_FLOOR) * (1 - revealed);
  return { edge, opacity };
}

export function activeStretchRim(
  stretching: boolean,
  direction: StretchDirection,
  travel: number,
  itemHeight: number,
): StretchRim | null {
  if (!stretching || !(travel > 0)) return null;
  return stretchRim(direction, travel, itemHeight);
}

/** A count this reel already prints. Stretch-made numbers are not stops. */
export function isPrintedReelStop(stops: readonly number[], value: number): boolean {
  return stops.some((stop) => sameStop(stop, value));
}

/** Faces already sitting on the reel when this stretch began, including an earlier custom run. */
export function stopsAlreadyShowing(input: {
  run?: readonly number[] | null;
  anchor?: number | null;
  lower?: number | null;
  upper?: number | null;
}): number[] {
  const values: number[] = [];
  const push = (value: number | null | undefined) => {
    if (value == null || !Number.isFinite(value)) return;
    values.push(value);
  };
  if (input.run) for (const value of input.run) push(value);
  push(input.anchor);
  push(input.lower);
  push(input.upper);
  return values;
}

/**
 * Pack-ice glow for the count the stretch is showing.
 * A new in-between count keeps today's rim.
 * A printed stop, a count already pulled out, or any face already sitting on the reel has none.
 */
export function stretchCountGlow(input: {
  direction: StretchDirection;
  travel: number;
  itemHeight: number;
  centered: number;
  stops: readonly number[];
  /** Counts already pulled out on an earlier visit. They glow only the first time. */
  seen?: readonly number[];
  /** Faces already on the reel, including a custom stop from an earlier stretch. */
  present?: readonly number[];
}): StretchRim {
  const rim = stretchRim(input.direction, input.travel, input.itemHeight);
  const seenBefore = input.seen?.some((value) => sameStop(value, input.centered)) ?? false;
  const sitting = input.present?.some((value) => sameStop(value, input.centered)) ?? false;
  if (isPrintedReelStop(input.stops, input.centered) || seenBefore || sitting) return { ...rim, opacity: 0 };
  return rim;
}

/**
 * The row the blue rim belongs on: the new custom currently centered.
 * An existing pin, even one the stretch is pulling toward, does not carry it.
 */
export function stretchGlowFace(
  rows: readonly { value: number; centered: boolean }[],
  rim: StretchRim,
): number | null {
  if (!(rim.opacity > 0)) return null;
  const centered = rows.find((row) => row.centered);
  return centered ? centered.value : null;
}

/**
 * Counts this drag has already moved past, not including the one still centered.
 * A jump that skips faces still counts those faces as pulled out.
 */
export function countsRevealedBeforeCenter(input: {
  sequence: readonly number[];
  centered: number;
  stops: readonly number[];
  travel: number;
  itemHeight: number;
}): number[] {
  const index = input.sequence.findIndex((value) => sameStop(value, input.centered));
  const prior =
    index >= 0
      ? input.sequence.slice(0, index)
      : input.itemHeight > 0 && input.travel + 1e-6 >= input.sequence.length * input.itemHeight
        ? input.sequence
        : [];
  return prior.filter((value) => !isPrintedReelStop(input.stops, value));
}

/** Numbers already pulled onto this reel, plus the face the current visit is still on. */
export type StretchGlowMemory = {
  seen: number[];
  current: number | null;
};

export function createStretchGlowMemory(): StretchGlowMemory {
  return { seen: [], current: null };
}

export function clearStretchGlowMemory(): StretchGlowMemory {
  return createStretchGlowMemory();
}

function rememberPulled(seen: number[], value: number, stops: readonly number[]): number[] {
  if (!Number.isFinite(value) || isPrintedReelStop(stops, value)) return seen;
  if (seen.some((kept) => sameStop(kept, value))) return seen;
  return [...seen, value];
}

/**
 * Glow for this frame, then remember faces already left behind.
 * The centered face stays out of `seen` until the visit moves on or closes,
 * so the first time it is pulled out it still glows.
 */
export function noteStretchGlow(
  memory: StretchGlowMemory,
  input: {
    direction: StretchDirection;
    travel: number;
    itemHeight: number;
    centered: number;
    stops: readonly number[];
    sequence: readonly number[];
    present?: readonly number[];
  },
): { rim: StretchRim; memory: StretchGlowMemory } {
  let seen = memory.seen;
  for (const value of countsRevealedBeforeCenter(input)) seen = rememberPulled(seen, value, input.stops);
  if (memory.current != null && !sameStop(memory.current, input.centered)) {
    seen = rememberPulled(seen, memory.current, input.stops);
  }
  const rim = stretchCountGlow({ ...input, seen, present: input.present });
  return { rim, memory: { seen, current: input.centered } };
}

/** The finger let go. The face it landed on has been pulled out. */
export function closeStretchGlow(memory: StretchGlowMemory, stops: readonly number[]): StretchGlowMemory {
  return {
    seen: memory.current == null ? memory.seen : rememberPulled(memory.seen, memory.current, stops),
    current: null,
  };
}

/** How long the glow takes to leave once a printed stop is centered again. */
export const STRETCH_GLOW_FADE_MS = 200;

export type StretchGlowFade = { from: number; startedAt: number };

/**
 * Follow the live glow. An in-between count takes today's opacity at once.
 * A printed stop eases whatever is already showing down to zero.
 */
export function stepStretchGlow(input: {
  shown: number;
  target: number;
  fade: StretchGlowFade | null;
  now: number;
  fadeMs?: number;
}): { opacity: number; fade: StretchGlowFade | null } {
  const fadeMs = input.fadeMs ?? STRETCH_GLOW_FADE_MS;
  if (input.target > 0) return { opacity: input.target, fade: null };
  const from = input.fade?.from ?? input.shown;
  if (!(from > 0)) return { opacity: 0, fade: null };
  const startedAt = input.fade?.startedAt ?? input.now;
  const fade = { from, startedAt };
  const t = fadeMs <= 0 ? 1 : Math.min(1, Math.max(0, (input.now - startedAt) / fadeMs));
  const opacity = from * (1 - t);
  if (t >= 1) return { opacity: 0, fade: null };
  return { opacity, fade };
}

export type CountRow = { slot: number; value: number };
export type GuestCount = {
  value: number;
  slot: number;
  /** Temporary rows in the gap, pin-side first. Includes `value`. */
  run?: readonly number[];
  /** Permanent index the run is inserted after. Position is then an index in that expanded list. */
  insertAfter?: number;
};

/**
 * Cylinder position when the stretch overlay hands off to the reel.
 * Every revealed temporary stays in the gap, pin-side first, so the row
 * that was centered stays centered. Further finger travel is the remainder.
 * An empty sequence keeps the old base and only applies that remainder.
 */
export function handoffPlacement(input: {
  direction: StretchDirection;
  anchorIndex: number;
  origin: StretchOrigin;
  sequence: readonly number[];
  stops: readonly number[];
  remainderPx: number;
  itemHeight: number;
}): { position: number; guest: GuestCount | null } {
  const shift = handoffShift(input.direction, input.remainderPx, input.itemHeight);
  const base = input.origin.slot ?? input.origin.anchorIndex ?? input.anchorIndex;
  const sequence = input.sequence;
  if (sequence.length === 0) {
    return { position: base + shift, guest: null };
  }
  const emerged = sequence[sequence.length - 1] ?? null;
  const permanent =
    emerged != null &&
    input.stops.some(
      (stop) => Math.abs(stop - emerged) <= 1e-6 * Math.max(1, Math.abs(stop), Math.abs(emerged)),
    );
  if (emerged == null || permanent) {
    const towardPin = input.direction === "down" ? -sequence.length : sequence.length;
    return { position: base + towardPin + shift, guest: null };
  }
  const insertAfter = input.direction === "down" ? input.origin.lowerIndex : (input.origin.anchorIndex ?? input.anchorIndex);
  const run = input.direction === "down" ? [...sequence].reverse() : [...sequence];
  const centeredIndex = input.direction === "down" ? insertAfter + 1 : insertAfter + sequence.length;
  const slot =
    input.origin.slot ??
    (input.direction === "down" ? input.origin.lowerIndex + 0.5 : insertAfter + 0.5);
  return {
    position: centeredIndex + shift,
    guest: { value: emerged, slot, run, insertAfter },
  };
}

/** Real stops, plus at most one temporary count inserted between them. */
export function countRows(stops: readonly number[], guest: GuestCount | null): CountRow[] {
  const rows = stops.map((value, index) => ({ slot: index, value }));
  if (guest) rows.push({ slot: guest.slot, value: guest.value });
  rows.sort((a, b) => a.slot - b.slot || a.value - b.value);
  return rows;
}

/** The top, center, and bottom numbers for the current scroll position. */
export function visibleTriple(position: number, rows: readonly CountRow[]): number[] {
  if (rows.length === 0) return [];
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  rows.forEach((row, index) => {
    const distance = Math.abs(row.slot - position);
    const realTie = distance === bestDistance && Number.isInteger(row.slot) && !Number.isInteger(rows[best]?.slot);
    if (distance < bestDistance || realTie) {
      best = index;
      bestDistance = distance;
    }
  });
  return [-1, 0, 1].map((delta) => rows[(best + delta + rows.length) % rows.length]?.value ?? rows[best].value);
}

/**
 * True when any face of a bubble-pop run still intersects the three-row window.
 * `position` is an index on the expanded reel (core stops, with the run inserted).
 * A run is contiguous, so this walks the same slots the cylinder paints.
 */
export function guestRunVisible(
  position: number,
  expandedCount: number,
  guest: GuestCount | null,
): boolean {
  if (!guest?.run?.length || guest.insertAfter == null || !(expandedCount > 0) || !Number.isFinite(position)) {
    return false;
  }
  const first = guest.insertAfter + 1;
  const base = Math.floor(position);
  const fraction = position - base;
  for (let i = 0; i < guest.run.length; i += 1) {
    const index = first + i;
    if (index < 0 || index >= expandedCount) continue;
    for (const slot of REEL_WINDOW_OFFSETS) {
      if (modCount(base + slot, expandedCount) !== index) continue;
      if (faceIntersectsWindow(slot - fraction)) return true;
    }
  }
  return false;
}

/**
 * Expanded-reel position back to a core-stop position, once the run is off screen.
 * An index past the run shifts back by the run length. An index before it stays.
 * Whole revolutions fold in, which is the same face with the guests removed.
 */
export function collapseGuestPosition(
  position: number,
  guest: GuestCount,
  expandedCount: number,
): number {
  const runLength = guest.run?.length ?? 0;
  if (!(runLength > 0) || guest.insertAfter == null || !(expandedCount > runLength) || !Number.isFinite(position)) {
    return position;
  }
  const last = guest.insertAfter + runLength;
  const at = modCount(position, expandedCount);
  return at > last ? at - runLength : at;
}

/**
 * Values painted in the viewport, top to bottom, including faces that only clip the edge.
 * A run guest is already indexed in expanded space. A single guest is projected.
 */
export function visibleCylinderFaces(
  stops: readonly number[],
  position: number,
  guest: GuestCount | null = null,
): number[] {
  const items = stops.slice();
  let shown = position;
  if (guest?.run?.length && guest.insertAfter != null) {
    items.splice(guest.insertAfter + 1, 0, ...guest.run);
  } else if (guest) {
    items.splice(Math.floor(guest.slot) + 1, 0, guest.value);
    shown = projectGuest(position, guest);
  }
  const count = items.length;
  if (!(count > 0) || !Number.isFinite(shown)) return [];
  const base = Math.floor(shown);
  const fraction = shown - base;
  const faces: number[] = [];
  for (const slot of REEL_WINDOW_OFFSETS) {
    if (!faceIntersectsWindow(slot - fraction)) continue;
    const value = items[modCount(base + slot, count)];
    if (value !== undefined) faces.push(value);
  }
  return faces;
}

export function guestStillVisible(
  position: number,
  stops: readonly number[],
  guest: GuestCount | null,
): boolean {
  if (!guest) return false;
  if (guest.run?.length && guest.insertAfter != null) {
    return guestRunVisible(position, stops.length + guest.run.length, guest);
  }
  const offset = Math.floor(guest.slot) + 1 - projectGuest(position, guest);
  return faceIntersectsWindow(offset);
}

/**
 * Keep a valid centered count. A gray one falls back to the nearest real stop.
 * Ties prefer the higher stop.
 */
export function valueAfterRelease(
  anchor: number,
  ended: number | null,
  stops: readonly number[],
  isEnabled: (value: number) => boolean,
): number {
  const value = ended ?? anchor;
  if (isEnabled(value)) return value;
  let best: number | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const stop of stops) {
    if (!isEnabled(stop)) continue;
    const distance = Math.abs(stop - value);
    if (distance < bestDistance || (distance === bestDistance && best !== null && stop > best)) {
      best = stop;
      bestDistance = distance;
    }
  }
  return best ?? anchor;
}
