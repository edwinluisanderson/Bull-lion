import { cylinderPose } from "@/lib/drum";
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

/** Integers strictly between two stops, walking from `from` toward `to`. */
export function gapIntegers(from: number, to: number): number[] {
  if (to === from) return [];
  const step = to > from ? 1 : -1;
  const values: number[] = [];
  for (let value = from + step; value !== to; value += step) {
    values.push(value);
    if (values.length > 400) break;
  }
  return values;
}

/**
 * How many place-value steps one hold can reveal.
 * Long enough to walk past 100 and on through the kilograms, and finite so a hold cannot run away.
 */
export const PLACE_RUN_LIMIT = 36;

/** Ones under 10, tens from 10 to 99, hundreds from 100 to 999, and so on. */
export function placeUnit(value: number): number {
  const magnitude = Math.abs(value);
  if (!Number.isFinite(magnitude) || magnitude < 10) return 1;
  const exp = Math.floor(Math.log10(magnitude));
  return 10 ** Math.max(0, exp);
}

/**
 * Step for this grab. `fineness` 0 is the number's own place.
 * Each re-grab divides that place by ten, and the step never drops below one.
 */
export function stretchStep(value: number, fineness = 0): number {
  const unit = placeUnit(value);
  const levels = Math.max(0, Math.floor(fineness));
  const step = unit / 10 ** levels;
  if (!Number.isFinite(step) || step < 1) return 1;
  return step;
}

export function sameStretchValue(left: number, right: number): boolean {
  return Math.abs(left - right) <= 1e-6 * Math.max(1, Math.abs(left), Math.abs(right));
}

/**
 * The next place-aligned value in `direction`.
 * The step is the place of the value being left, made finer by `fineness`.
 * Nothing below 1, and the walk never folds back to the other end of a stop list.
 */
export function nextPlaceValue(
  value: number,
  direction: StretchDirection,
  fineness = 0,
): number | null {
  if (!Number.isFinite(value)) return null;
  const step = stretchStep(value, fineness);
  if (!(step > 0)) return null;
  if (direction === "up") {
    const next = (Math.floor(value / step + 1e-9) + 1) * step;
    if (!(next > value) || !Number.isFinite(next)) return null;
    return Math.round(next);
  }
  const next = (Math.ceil(value / step - 1e-9) - 1) * step;
  if (!(next >= 1) || !(next < value)) return null;
  return Math.round(next);
}

/** Place-value steps from `anchor`, not including `anchor`, never wrapping. */
export function placeSequence(
  anchor: number,
  direction: StretchDirection,
  fineness = 0,
  limit = PLACE_RUN_LIMIT,
): number[] {
  const values: number[] = [];
  let current = anchor;
  const cap = Math.max(0, Math.floor(limit));
  for (let i = 0; i < cap; i += 1) {
    const next = nextPlaceValue(current, direction, fineness);
    if (next == null) break;
    values.push(next);
    current = next;
  }
  return values;
}

/**
 * Milliseconds from one auto step to the next, once a stretch direction is set.
 * 280, then 210, 160, 120, 90, and 80 from then on.
 */
export const STRETCH_ACCEL_FIRST_MS = 280;
export const STRETCH_ACCEL_MIN_MS = 80;
export const STRETCH_ACCEL_RATIO = 0.75;

export function holdAccelDelay(stepIndex: number): number {
  const index = Math.max(0, Math.floor(stepIndex));
  const raw = STRETCH_ACCEL_FIRST_MS * STRETCH_ACCEL_RATIO ** index;
  const rounded = Math.round(raw / 10) * 10;
  return Math.max(STRETCH_ACCEL_MIN_MS, rounded);
}

/** How many auto steps a hold of `elapsedMs` has completed. The clock starts when the direction is chosen. */
export function holdAccelSteps(elapsedMs: number, limit = PLACE_RUN_LIMIT): number {
  if (!(elapsedMs > 0)) return 0;
  let steps = 0;
  let elapsed = 0;
  const cap = Math.max(0, Math.floor(limit));
  while (steps < cap) {
    const delay = holdAccelDelay(steps);
    if (elapsed + delay > elapsedMs) break;
    elapsed += delay;
    steps += 1;
  }
  return steps;
}

/** True when every step sits strictly between the anchor and its real neighbor. An open end does not. */
export function sequenceHoldsToNeighbor(
  origin: StretchOrigin,
  direction: StretchDirection,
  sequence: readonly number[],
): boolean {
  if (sequence.length === 0) return false;
  const toward = direction === "down" ? origin.lower : origin.upper;
  if (direction === "down" && !(toward < origin.anchor)) return false;
  if (direction === "up" && !(toward > origin.anchor)) return false;
  return sequence.every((value) =>
    direction === "down" ? value > toward && value < origin.anchor : value < toward && value > origin.anchor,
  );
}

/**
 * The pressed stop and the printed stops on either side, if they exist.
 * The ends do not wrap: past the last stop there is no neighbor on that side.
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

/** The real stops on either side of a pressed value. The ends stay open and do not wrap. */
export function originFor(stops: readonly number[], value: number): StretchOrigin {
  const count = stops.length;
  const index = stops.indexOf(value);
  if (index >= 0) {
    const lowerIndex = index - 1;
    const upperIndex = index + 1;
    return {
      anchor: value,
      anchorIndex: index,
      lower: lowerIndex >= 0 ? (stops[lowerIndex] ?? value) : value,
      upper: upperIndex < count ? (stops[upperIndex] ?? value) : value,
      lowerIndex: lowerIndex >= 0 ? lowerIndex : index,
      upperIndex: upperIndex < count ? upperIndex : index,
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
 * Place-value steps from the pressed value. Counts use that walk directly.
 * A custom `between` replaces it (the weight reel's troy gaps).
 * `fineness` is how many places finer this re-grab is. Zero is the coarse place.
 */
export function sequenceFrom(
  origin: StretchOrigin,
  direction: StretchDirection,
  between?: (
    anchor: number,
    toward: number,
    direction: StretchDirection,
    fineness?: number,
  ) => number[],
  fineness = 0,
): number[] {
  const toward = direction === "down" ? origin.lower : origin.upper;
  if (between) return between(origin.anchor, toward, direction, fineness);
  return placeSequence(origin.anchor, direction, fineness);
}

export function stretchSequence(
  stops: readonly number[],
  index: number,
  direction: StretchDirection,
  fineness = 0,
): number[] {
  const from = stops[index];
  if (from === undefined) return [];
  return sequenceFrom(originFor(stops, from), direction, undefined, fineness);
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
  const run = painted.filter((value) => {
    if (permanent(value)) return false;
    if (value === centered) return true;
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

/** The cylinder faces around `position` after a guest run is inserted. An open high end does not wrap. */
export function guestWindow(stops: readonly number[], position: number, guest: GuestCount): number[] {
  const items = stops.slice();
  const at = (guest.insertAfter ?? Math.floor(guest.slot)) + 1;
  const run = guest.run?.length ? [...guest.run] : [guest.value];
  items.splice(at, 0, ...run);
  const openHigh = guestExtendsPastEnd(stops, guest);
  let center = Math.round(position);
  if (openHigh && items.length > 0) {
    center = ((center % items.length) + items.length) % items.length;
  }
  const faces: number[] = [];
  for (const delta of [-1, 0, 1]) {
    const index = center + delta;
    if (openHigh && (index < 0 || index >= items.length)) continue;
    const value = items[((index % items.length) + items.length) % items.length];
    if (value !== undefined) faces.push(value);
  }
  return faces;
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
 * Stretch index of a position. It does not fold around the stop list:
 * past the last stop stays on the last stop, and below the first stays on the first.
 * A spinning reel still parks full revolutions on its own, in the reel engine.
 */
export function canonicalNotch(position: number, count: number): number {
  if (!(count > 0) || !Number.isFinite(position)) return 0;
  const rounded = Math.round(position);
  if (rounded < 0) return 0;
  if (rounded >= count) return count - 1;
  return rounded;
}

/** True when a guest value sits past the highest printed stop, so the window must not wrap. */
export function guestExtendsPastEnd(stops: readonly number[], guest: GuestCount | null): boolean {
  if (!guest || stops.length === 0) return false;
  let top = Number.NEGATIVE_INFINITY;
  for (const stop of stops) {
    if (stop > top) top = stop;
  }
  const values = guest.run?.length ? guest.run : [guest.value];
  return values.some((value) => value > top + 1e-6 * Math.max(1, Math.abs(top)));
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
export function stretchRowClip(
  screenTop: number,
  itemHeight: number,
  direction: StretchDirection,
  role: StretchRole = "between",
): { opacity: 1; clipTop: number; clipBottom: number } {
  if (role !== "between") return { opacity: 1, clipTop: 0, clipBottom: 0 };
  const pinTop = direction === "down" ? 0 : itemHeight * 2;
  const pinBottom = pinTop + itemHeight;
  if (direction === "down") {
    return { opacity: 1, clipTop: Math.max(0, pinBottom - screenTop), clipBottom: 0 };
  }
  return { opacity: 1, clipTop: 0, clipBottom: Math.max(0, screenTop + itemHeight - pinTop) };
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
  const openHigh = guestExtendsPastEnd(stops, guest);
  if (openHigh) {
    shown = shown % count;
    if (shown < 0) shown += count;
  }
  const base = Math.floor(shown);
  const fraction = shown - base;
  const faces: number[] = [];
  for (const slot of REEL_WINDOW_OFFSETS) {
    if (!faceIntersectsWindow(slot - fraction)) continue;
    const raw = base + slot;
    if (openHigh && (raw < 0 || raw >= count)) continue;
    const value = items[modCount(raw, count)];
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
