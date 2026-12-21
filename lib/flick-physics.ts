import {
  brakeDecel,
  coastAdvance,
  coastRestPosition,
  modStop,
  nearestEnabledNotch,
  PAYLINE_STOP_PX,
} from "@/lib/drum";
import { getReelTune, REEL_TUNE_DEFAULTS } from "@/lib/reel-tune";
import { FLICK_COAST_SPEED } from "@/lib/reel-landing";

/**
 * Stop pitch for a finger flick, in CSS pixels.
 * Metal, Weight, and Count share this. A taller or shorter painted face
 * must not change how many stops a swipe travels. Drag-follow keeps its own height.
 */
export const FLICK_REFERENCE_FACE_PX = PAYLINE_STOP_PX;

/**
 * Stops per second for a finger moving at `pxPerSecond`.
 * Positive pixels are downward, which is a negative reel velocity.
 */
export function flickStopsPerSecond(pxPerSecond: number): number {
  if (!Number.isFinite(pxPerSecond) || !(FLICK_REFERENCE_FACE_PX > 0)) return 0;
  return -pxPerSecond / FLICK_REFERENCE_FACE_PX;
}

/**
 * Movement smaller than this is not a stroke and not a reversal.
 * A finger that stays inside it before the lift has stopped.
 */
export const FLICK_MOVE_PX = 2;

/**
 * How long the frame clock watches before a finger counts as resting.
 * A hold with no pointer events still counts once this long has passed.
 */
export const FINGER_REST_MS = 60;

/**
 * An empty rest window is a still finger only after this long with no pointer
 * event. Browser moves often arrive 67–83ms apart, which is longer than
 * {@link FINGER_REST_MS}, so a shorter gap must not count as a hold.
 * A press that never moves starts this clock at the touch-down.
 */
export const FINGER_REST_EMPTY_MS = 120;

/**
 * How long a finger must already be still before a lift eases to the
 * nearest stop instead of nudging ahead. The reel does not move while
 * that finger is down. Spinning-reel braking keeps the shorter rest.
 */
export const DIAL_IN_REST_MS = 300;

/**
 * A rest is every sample in that window staying inside this spread,
 * max y minus min y. About 4px, so a ±2px wobble still counts as still.
 * The same 4px is how far a finger may wander from the rest anchor
 * before the hold ends and the reel follows 1:1 again.
 */
export const FINGER_REST_SPREAD_PX = 4;

/**
 * Net travel inside the rest window, last sample minus first.
 * Under this, with no continuing one-way step, the finger is not dragging.
 * A steady drag at any speed stays above it or keeps stepping one way.
 */
export const FINGER_REST_DRIFT_PX = 2;

/** Half a metal face. A shorter stroke can only nudge. */
export const FLICK_SHORT_STROKE_PX = FLICK_REFERENCE_FACE_PX / 2;

/** Two metal faces. A longer stroke can reach a strong flick. */
export const FLICK_LONG_STROKE_PX = FLICK_REFERENCE_FACE_PX * 2;

/**
 * Raw faces/s ceiling of a short stroke, before shaping.
 * A quick tap stays a nudge. Shaping and First flick apply afterwards.
 */
export const FLICK_SHORT_NUDGE = 2;

/**
 * Raw faces/s a long stroke is allowed to throw, before shaping.
 * At the default strength of 0.4 this is enough to reach First flick 10.
 */
export const FLICK_LONG_RAW = 30;

/**
 * Raw faces/s where the throw has grown to the full stroke average.
 * From {@link FLICK_COAST_SPEED} up to this, the throw rises smoothly from 0.
 */
export const FLICK_SPEED_KNEE = 2;

/**
 * Raw faces/s. The saved contact spin is added only at or above this.
 * 150 px/s is 1.74 faces/s and only clears the 0.4 flick line after shaping,
 * so it is a catch, not a throw. 4 faces/s is 344 px/s, more than double that
 * catch, and the same-way tests throw at 8–16.
 */
export const FLICK_BOOST_MIN_SPEED = 4;

type FlickSample = { t: number; y: number };

function finiteFlickSamples(samples: FlickSample[]): FlickSample[] {
  return samples.filter((sample) => Number.isFinite(sample.t) && Number.isFinite(sample.y));
}

function smoothstep(unit: number): number {
  const t = Math.min(1, Math.max(0, unit));
  return t * t * (3 - 2 * t);
}

function spanPx(samples: FlickSample[]): number {
  let top = samples[0]?.y ?? 0;
  let bottom = top;
  for (const sample of samples) {
    if (sample.y > top) top = sample.y;
    if (sample.y < bottom) bottom = sample.y;
  }
  return top - bottom;
}

/**
 * The finger was observed sitting still before the lift.
 * Still means the position stayed under {@link FLICK_MOVE_PX}, including a
 * held finger whose events repeat the same spot or jitter by about 1px.
 * A single pointer-up after a sample that actually moved is a late report
 * of a flick, however long the timestamp gap is. The gap is not the decision.
 */
export function stoppedBeforeLift(samples: FlickSample[]): boolean {
  const finite = finiteFlickSamples(samples);
  if (finite.length < 2) return false;
  let index = finite.length - 1;
  while (index > 0 && Math.abs(finite[index].y - finite[index - 1].y) < FLICK_MOVE_PX) index -= 1;
  const flat = finite.slice(index);
  // [last moving sample, pointer-up] is a late lift, and so is one extra
  // duplicate of that position (a late parent event) plus the lift.
  // Two or more samples sitting within 2px means the finger was held.
  if (flat.length < 4) return false;
  return spanPx(flat) < FLICK_MOVE_PX;
}

/** Drop a late stationary pointer-up so its timestamp does not dilute the stroke. */
function withoutLateLift(samples: FlickSample[]): FlickSample[] {
  if (stoppedBeforeLift(samples)) return samples;
  let lastMove = 0;
  for (let index = 1; index < samples.length; index += 1) {
    if (Math.abs(samples[index].y - samples[index - 1].y) >= FLICK_MOVE_PX) lastMove = index;
  }
  if (lastMove === 0) return samples;
  const end = samples[samples.length - 1];
  if (Math.abs(end.y - samples[lastMove].y) < FLICK_MOVE_PX) return samples.slice(0, lastMove + 1);
  return samples;
}

/** From the last reversal, or from touch-down when the finger never reversed. */
function lastStroke(samples: FlickSample[]): FlickSample[] {
  let direction = 0;
  let start = 0;
  for (let index = 1; index < samples.length; index += 1) {
    const dy = samples[index].y - samples[index - 1].y;
    if (Math.abs(dy) < FLICK_MOVE_PX) continue;
    const next = Math.sign(dy);
    if (direction !== 0 && next !== direction) start = index - 1;
    direction = next;
  }
  const slowPxPerMs = (strokeTune().line * FLICK_REFERENCE_FACE_PX) / 1000;
  while (start < samples.length - 1) {
    const dt = samples[start + 1].t - samples[start].t;
    const dy = samples[start + 1].y - samples[start].y;
    if (!(dt > 0) || Math.abs(dy) / dt >= slowPxPerMs) break;
    start += 1;
  }
  return samples.slice(start);
}

/**
 * The live stroke judge. The saved flick line is the settle threshold,
 * including the default of 2 faces/sec. A line still on the old coast
 * constant keeps that constant's knee.
 */
function strokeTune(): { line: number; knee: number; shortPx: number; longPx: number } {
  const tune = getReelTune();
  const line = tune.flickLine;
  const knee = line === FLICK_COAST_SPEED ? FLICK_SPEED_KNEE : line * (FLICK_SPEED_KNEE / FLICK_COAST_SPEED);
  const shortPx =
    tune.shortStroke === REEL_TUNE_DEFAULTS.shortStroke
      ? FLICK_SHORT_STROKE_PX
      : tune.shortStroke * FLICK_REFERENCE_FACE_PX;
  let longPx =
    tune.longStroke === REEL_TUNE_DEFAULTS.longStroke
      ? FLICK_LONG_STROKE_PX
      : tune.longStroke * FLICK_REFERENCE_FACE_PX;
  if (!(longPx > shortPx)) longPx = shortPx + 0.1 * FLICK_REFERENCE_FACE_PX;
  return { line, knee, shortPx, longPx };
}

/** The average-speed line the last stroke must clear before it throws. */
export function flickSettleLine(): number {
  return strokeTune().line;
}

/** How much of the stroke average a stroke of this length may throw, in faces/s. */
function strokeCeiling(lengthPx: number): number {
  if (!(lengthPx > 0)) return 0;
  const { shortPx, longPx } = strokeTune();
  if (lengthPx <= shortPx) return FLICK_SHORT_NUDGE;
  if (lengthPx >= longPx) return FLICK_LONG_RAW;
  const span = longPx - shortPx;
  const grew = smoothstep((lengthPx - shortPx) / span);
  return FLICK_SHORT_NUDGE + grew * (FLICK_LONG_RAW - FLICK_SHORT_NUDGE);
}

/**
 * Throw speed from the stroke's average.
 * Nothing at or below the slow line. It then rises smoothly until the knee,
 * where the throw is the average itself, and a short stroke keeps the ceiling low.
 */
function scaleThrow(average: number, lengthPx: number): number {
  const { line, knee } = strokeTune();
  const mag = Math.abs(average);
  if (!(mag > line)) return 0;
  const span = knee - line;
  const grew = !(span > 0) ? 1 : smoothstep((mag - line) / span);
  const gained = line + grew * (mag - line);
  const capped = Math.min(gained, strokeCeiling(lengthPx));
  return Math.sign(average) * capped;
}

/**
 * Samples the release may read.
 * The pointer-up is included. A stopped lift keeps only its still tail, so the
 * swipe before the pause cannot aim the settle. A moving stroke is kept whole.
 */
export function releaseFlickSamples(samples: FlickSample[], up?: FlickSample): FlickSample[] {
  const stamped = finiteFlickSamples(samples);
  if (up && Number.isFinite(up.t) && Number.isFinite(up.y)) {
    const last = stamped[stamped.length - 1];
    if (!last || last.t !== up.t || last.y !== up.y) stamped.push({ t: up.t, y: up.y });
  }
  if (!stoppedBeforeLift(stamped)) return stamped;
  let moved = 0;
  for (let index = 1; index < stamped.length; index += 1) {
    if (Math.abs(stamped[index].y - stamped[index - 1].y) >= FLICK_MOVE_PX) moved = index;
  }
  return stamped.slice(moved);
}

/**
 * Release speed of a finger flick, in stops per second.
 * Only the last stroke counts: from the last reversal, or from touch-down.
 * Its average speed is the throw. A short stroke cannot throw hard.
 * The handle pull does not call this.
 */
export function flickReleaseVelocity(samples: FlickSample[]): number {
  const finite = finiteFlickSamples(samples);
  if (finite.length < 2 || stoppedBeforeLift(finite)) return 0;
  const stroke = lastStroke(withoutLateLift(finite));
  if (stroke.length < 2) return 0;
  const first = stroke[0];
  const last = stroke[stroke.length - 1];
  const dt = last.t - first.t;
  const dy = last.y - first.y;
  if (!(dt > 0) || Math.abs(dy) < FLICK_MOVE_PX) return 0;
  return scaleThrow(flickStopsPerSecond((dy / stalledStrokeDt(stroke, dt)) * 1000), Math.abs(dy));
}

/**
 * A slow dial-in whose last motion is only a short, fast tail.
 * That tail is a lift-off thumb roll, or the last move before a pause that
 * is just too short to count as a still hold. A tail no longer than a short
 * stroke still clears the flick line, and the nudge floor then coasts
 * several faces. The body before the tail must itself stay under the line.
 * A genuine flick is that body, or a tail longer than a short stroke.
 * A gesture that is only the tail is a real short flick and returns false.
 * Short one-way nudges are decided from net travel before this is asked.
 */
export function slowDragThumbRoll(samples: FlickSample[]): boolean {
  const finite = finiteFlickSamples(samples);
  if (finite.length < 3) return false;
  if (!(Math.abs(flickReleaseVelocity(finite)) >= flickSettleLine())) return false;

  let end = finite.length - 1;
  while (end > 0 && Math.abs(finite[end].y - finite[end - 1].y) < FLICK_MOVE_PX) end -= 1;
  if (end < 1) return false;
  const moving = finite.slice(0, end + 1);

  const slowPxPerMs = (flickSettleLine() * FLICK_REFERENCE_FACE_PX) / 1000;
  let tailFrom = moving.length - 1;
  for (let index = moving.length - 1; index > 0; index -= 1) {
    const dt = moving[index].t - moving[index - 1].t;
    const dy = moving[index].y - moving[index - 1].y;
    const fast = dt > 0 && Math.abs(dy) >= FLICK_MOVE_PX && Math.abs(dy) / dt + 1e-9 >= slowPxPerMs;
    if (!fast) break;
    tailFrom = index - 1;
  }
  if (tailFrom >= moving.length - 1) return false;
  const tailDy = Math.abs(moving[moving.length - 1].y - moving[tailFrom].y);
  const limit = strokeTune().shortPx;
  if (!(tailDy >= FLICK_MOVE_PX) || tailDy > limit + 1e-6) return false;
  const body = moving.slice(0, tailFrom + 1);
  if (body.length < 2) return false;
  return Math.abs(flickReleaseVelocity(body)) < flickSettleLine();
}

/**
 * A blocked main thread inserts one long gap into an otherwise even stroke.
 * That gap is not the finger slowing down. Drop the extra wait so a medium
 * push still clears the flick line. Evenly slow strokes are unchanged.
 */
function stalledStrokeDt(samples: FlickSample[], span: number): number {
  const gaps: number[] = [];
  for (let index = 1; index < samples.length; index += 1) {
    const dt = samples[index].t - samples[index - 1].t;
    const dy = samples[index].y - samples[index - 1].y;
    if (dt > 0 && Math.abs(dy) >= FLICK_MOVE_PX) gaps.push(dt);
  }
  if (gaps.length < 4) return span;
  const ordered = gaps.slice().sort((left, right) => left - right);
  const median = ordered[Math.floor(ordered.length / 2)];
  if (!(median > 0)) return span;
  let extra = 0;
  for (const gap of gaps) {
    if (gap > median * 2 && gap - median >= 40) extra += gap - median;
  }
  const corrected = span - extra;
  return corrected > 0 ? corrected : span;
}

/**
 * How much of the final motion the release fit covers.
 * About 30ms: the fast end of a flick, not the slower start before it.
 */
const FLICK_FIT_WINDOW_MS = 32;

/**
 * Release slope in pixels per millisecond.
 * Net displacement of the final motion, ending at the last sample that
 * actually moved. A zero-motion pointer-up is not in that pool. The slower
 * start of the gesture is not averaged in. A sub-frame spike is diluted by
 * the rest of that final motion, so one short interval cannot set the speed.
 * A four-frame gap is still one missed paint frame when the finger did not
 * keep moving through it.
 */
function pointerSlope(samples: { t: number; y: number }[]): number | null {
  const finite = samples.filter((sample) => Number.isFinite(sample.t) && Number.isFinite(sample.y));
  if (finite.length < 2) return null;
  const windowed = dropInteriorSpike(finite.slice(-16));
  const intervals = mergeShortIntervals(windowed);
  if (intervals.length === 0) {
    const first = windowed[0];
    const last = windowed[windowed.length - 1];
    const dy = last.y - first.y;
    const span = last.t - first.t;
    const assumed = span >= 12 ? span : Math.max(16, (windowed.length - 1) * 16);
    if (Math.abs(dy) > 0.5 && assumed >= 12) return dy / assumed;
    return null;
  }
  const moving = intervals.filter((interval) => Math.abs(interval.dy) >= 2);
  const pool = moving.length >= 1 ? moving : intervals;
  const typicalDy = medianAbs(pool.map((interval) => interval.dy));
  const corrected = pool.map((interval) => {
    const dt = paintCorrectedDt(interval.dt, interval.dy, typicalDy);
    return { dy: interval.dy, dt, slope: dt > 0 ? interval.dy / dt : 0 };
  });
  return finalMotionSlope(dropTrailingHitch(corrected));
}

function finalMotionSlope(steps: { dy: number; dt: number; slope: number }[]): number | null {
  if (steps.length === 0) return null;
  const kept: { dy: number; dt: number; slope: number }[] = [];
  for (let index = steps.length - 1; index >= 0; index -= 1) {
    const step = steps[index];
    // A short spike is not enough to close the window. Once the tail is a
    // real stretch of motion, an older slower phase is the start of the
    // gesture, not part of the flick.
    if (motionClosed(kept) && (olderAndSlower(step, kept) || windowFull(kept))) break;
    kept.push(step);
  }
  return slopeOf(kept);
}

function stepDuration(steps: { dt: number }[]): number {
  return steps.reduce((sum, step) => sum + step.dt, 0);
}

/** Steps long enough to be the finger, not a coalesced fragment. */
function substantialSteps<T extends { dt: number }>(steps: T[]): T[] {
  const real = steps.filter((step) => step.dt >= 12);
  return real.length > 0 ? real : steps;
}

function netSlope(steps: { dy: number; dt: number }[]): number | null {
  let dy = 0;
  let dt = 0;
  for (const step of steps) {
    dy += step.dy;
    dt += step.dt;
  }
  if (!(dt > 0) || !(Math.abs(dy) > 0.5)) return null;
  return dy / dt;
}

function motionClosed(steps: { dy: number; dt: number; slope: number }[]): boolean {
  if (steps.length === 0) return false;
  const real = steps.filter((step) => step.dt >= 12);
  if (real.length >= 1 && stepDuration(real) >= 24) return true;
  return steps.length >= 3 && stepDuration(steps) >= 24;
}

function lowerMiddle(steps: { slope: number }[]): number | null {
  if (steps.length === 0) return null;
  const slopes = steps.map((step) => step.slope).sort((a, b) => a - b);
  return slopes[Math.floor((slopes.length - 1) / 2)] ?? null;
}

function olderAndSlower(
  step: { slope: number },
  kept: { dy: number; dt: number; slope: number }[],
): boolean {
  const pace = lowerMiddle(substantialSteps(kept));
  if (pace === null || !(Math.abs(pace) > 0.02)) return false;
  const reversed =
    Math.sign(step.slope) !== 0 && Math.sign(pace) !== 0 && Math.sign(step.slope) !== Math.sign(pace);
  if (reversed) return true;
  return Math.abs(step.slope) < Math.abs(pace) * 0.6;
}

function windowFull(steps: { dt: number }[]): boolean {
  return stepDuration(steps) >= FLICK_FIT_WINDOW_MS && steps.length >= 2;
}

function slopeOf(steps: { dy: number; dt: number; slope: number }[]): number | null {
  const pace = lowerMiddle(steps.filter((step) => step.dt >= 12));
  const pool =
    pace === null || steps.length < 2
      ? steps
      : steps.filter((step) => Math.abs(step.slope) <= Math.abs(pace) * 1.8);
  return netSlope(pool.length > 0 ? pool : steps);
}

function medianAbs(values: number[]): number {
  const sorted = values.map((value) => Math.abs(value)).sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/**
 * A four-frame gap is one missed paint frame only when the finger did not
 * travel a second step during it. A coarse sample of a continuing swipe
 * keeps its real duration, so batching events cannot raise the speed.
 */
function paintCorrectedDt(dt: number, dy: number, typicalDy: number): number {
  const frames = Math.round(dt / FRAME_MS);
  const oneStep = !(typicalDy > 0) || Math.abs(dy) <= typicalDy * 1.5;
  if (frames === 4 && oneStep) return 3 * FRAME_MS;
  return dt;
}

function dropTrailingHitch(
  steps: { dy: number; dt: number; slope: number }[],
): { dy: number; dt: number; slope: number }[] {
  if (steps.length < 2) return steps;
  const tail = steps[steps.length - 1];
  let priorDt = 0;
  let priorDy = 0;
  for (let index = 0; index < steps.length - 1; index += 1) {
    priorDt += steps[index].dt;
    priorDy += steps[index].dy;
  }
  if (!(priorDt > 0)) return steps;
  const priorSlope = priorDy / priorDt;
  const idleTail = tail.dt >= 2 * FRAME_MS || Math.abs(tail.dy) < 8;
  const hitch = idleTail && Math.abs(priorSlope) > 0.02 && Math.abs(tail.slope) < Math.abs(priorSlope) * 0.5;
  return hitch ? steps.slice(0, -1) : steps;
}

const FRAME_MS = 1000 / 60;

/** Steps shorter than a frame are one sample that arrived twice, when they share a pace. */

function samePace(left: number, right: number, dy: number): boolean {
  if (Math.abs(dy) < 2) return true;
  if (!(Math.abs(left) > 0.02)) return true;
  if (Math.sign(left) !== Math.sign(right)) return false;
  return Math.abs(right) <= Math.abs(left) * 2.5 && Math.abs(left) <= Math.abs(right) * 2.5;
}
function mergeShortIntervals(samples: { t: number; y: number }[]): { dt: number; dy: number }[] {
  const merged: { dt: number; dy: number }[] = [];
  for (let index = 1; index < samples.length; index += 1) {
    const dt = samples[index].t - samples[index - 1].t;
    const dy = samples[index].y - samples[index - 1].y;
    if (!(dt > 0)) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.dt < 8 && samePace(prev.dy / prev.dt, dt > 0 ? dy / dt : 0, dy)) {
      prev.dt += dt;
      prev.dy += dy;
      continue;
    }
    merged.push({ dt, dy });
  }
  const tail = merged[merged.length - 1];
  if (tail && tail.dt < 8 && merged.length > 1) {
    const prior = merged[merged.length - 2];
    if (samePace(prior.dy / prior.dt, tail.dy / tail.dt, tail.dy)) {
      prior.dt += tail.dt;
      prior.dy += tail.dy;
      merged.pop();
    }
  }
  return merged;
}

function dropInteriorSpike(samples: { t: number; y: number }[]): { t: number; y: number }[] {
  if (samples.length < 4) return samples;
  let worst = -1;
  let worstPx = 0;
  for (let index = 1; index < samples.length - 1; index += 1) {
    const prev = samples[index - 1];
    const next = samples[index + 1];
    const span = next.t - prev.t;
    if (!(span > 0)) continue;
    const expected = prev.y + ((next.y - prev.y) * (samples[index].t - prev.t)) / span;
    const error = Math.abs(samples[index].y - expected);
    if (error > worstPx) {
      worstPx = error;
      worst = index;
    }
  }
  if (!(worstPx > 40) || worst < 0) return samples;
  return samples.filter((_, index) => index !== worst);
}

/**
 * Where a flick coast ends.
 * Coast brake 0 keeps the release speed for the whole window: distance is
 * `velocity × time`. A positive brake slows toward 0 and never reverses.
 * If the brake uses up the speed before the window ends, velocity is 0 and
 * the distance is the stop under that constant deceleration.
 */
export function coastReleaseMotion(
  velocity: number,
  coastTime: number,
  coastBrake: number,
): { distance: number; velocity: number } {
  if (!Number.isFinite(velocity) || !Number.isFinite(coastTime) || !(coastTime > 0)) {
    return { distance: 0, velocity: Number.isFinite(velocity) ? velocity : 0 };
  }
  if (velocity === 0) return { distance: 0, velocity: 0 };
  const brake = Number.isFinite(coastBrake) && coastBrake > 0 ? coastBrake : 0;
  if (!(brake > 0)) return { distance: velocity * coastTime, velocity };
  const sign = Math.sign(velocity);
  const speed = Math.abs(velocity);
  if (speed / brake <= coastTime) {
    return { distance: sign * ((speed * speed) / (2 * brake)), velocity: 0 };
  }
  const distance = speed * coastTime - 0.5 * brake * coastTime * coastTime;
  return { distance: sign * distance, velocity: sign * (speed - brake * coastTime) };
}

export type FlickLandingPlan = {
  /** Integer stop the coast is aimed at. */
  stop: number;
  /** Deceleration for the ease, stops per second squared. */
  decel: number;
  /**
   * Velocity to start the ease with. Points at `stop`.
   * A momentum flick keeps the release speed when that speed already
   * points at the stop, so it is never faster than the throw.
   */
  velocity: number;
};

/**
 * Look-ahead landing for a finger flick.
 *
 * Momentum (`nearest` omitted): the stop is the enabled face nearest the
 * point where the current brake ({@link brakeDecel}) would come to rest.
 * Deceleration is then the one constant that arrives there with no speed.
 * That keeps the throw's travel within half a stop of today's brake.
 *
 * A slow release (`nearest`): the nearest enabled stop, eased with the
 * same brake. The handle pull does not call this.
 */
export function planFlickLanding(input: {
  position: number;
  velocity: number;
  /** Current brake. Travel is judged with this, then eased onto the stop. */
  decel: number;
  count: number;
  isEnabled: (index: number) => boolean;
  /** Slow release. Land on the nearest enabled stop instead of the momentum basin. */
  nearest?: boolean;
}): FlickLandingPlan {
  const count = Math.max(0, Math.floor(input.count));
  const base = input.decel > 0 && Number.isFinite(input.decel) ? input.decel : brakeDecel();
  if (count <= 0) return { stop: 0, decel: base, velocity: 0 };

  const dir = Math.sign(input.velocity);
  const stop = stopInFront({
    position: input.position,
    velocity: input.velocity,
    decel: base,
    count,
    isEnabled: input.isEnabled,
    nearest: input.nearest || !dir,
  });

  const gap = stop - input.position;
  if (!Number.isFinite(gap) || Math.abs(gap) < 1e-6) return { stop, decel: base, velocity: 0 };

  const travelDir = Math.sign(gap);
  const distance = Math.abs(gap);
  // A moving finger never eases back toward a stop it has already passed.
  if (dir && travelDir !== dir) return { stop: input.position, decel: base, velocity: 0 };
  if (input.nearest || !dir) {
    const speed = Math.sqrt(2 * base * distance);
    return { stop, decel: base, velocity: travelDir * speed };
  }

  const toward = input.velocity * travelDir;
  const speed = toward > 0 ? toward : Math.abs(input.velocity);
  return { stop, decel: (speed * speed) / (2 * distance), velocity: travelDir * speed };
}

/**
 * Integer stop in front of the finger.
 * `Math.round` is not the same on a negative position as on a positive one,
 * so a reel that has wrapped below 0 was reversing when the others were not.
 */
function stopInFront(input: {
  position: number;
  velocity: number;
  decel: number;
  count: number;
  isEnabled: (index: number) => boolean;
  nearest: boolean;
}): number {
  const { position, velocity, decel, count, isEnabled } = input;
  const dir = Math.sign(velocity);
  if (!dir || input.nearest) {
    const nearest = nearestEnabledNotch(position, count, isEnabled);
    if (!dir || (nearest - position) * dir >= -1e-6) return nearest;
  }
  const rest = dir ? coastRestPosition(position, velocity, decel) : position;
  const base = Math.floor(rest);
  const frac = rest - base;
  let stop = frac >= 0.5 ? base + 1 : base;
  if (dir && (stop - position) * dir < -1e-6) stop += dir;
  if (!dir) return nearestEnabledNotch(position, count, isEnabled);
  for (let step = 0; step <= count; step += 1) {
    const index = stop + dir * step;
    const wrapped = ((index % count) + count) % count;
    if (isEnabled(wrapped) && (index - position) * dir >= -1e-6) return index;
  }
  return stop;
}

/**
 * One step of the planned ease.
 * Speed falls and never reverses. Position reaches `stop` as speed reaches 0,
 * and does not pass the stop.
 */
export function advanceFlickLanding(input: {
  position: number;
  velocity: number;
  dt: number;
  stop: number;
  decel: number;
}): { position: number; velocity: number; done: boolean } {
  const gap = input.stop - input.position;
  const dir = Math.sign(gap) || Math.sign(input.velocity) || 1;
  if (Math.abs(gap) <= 1e-6 || !(input.dt > 0)) {
    return { position: input.stop, velocity: 0, done: true };
  }

  let speed = input.velocity * dir;
  if (!(speed > 1e-8)) speed = Math.sqrt(Math.max(0, 2 * input.decel * Math.abs(gap)));
  const step = coastAdvance(input.position, dir * speed, input.dt, () => true, 1, input.decel);
  const remain = (input.stop - step.position) * dir;
  if (step.velocity === 0 || remain <= 1e-5) {
    return { position: input.stop, velocity: 0, done: true };
  }
  const nextSpeed = Math.abs(step.velocity);
  return {
    position: step.position,
    velocity: dir * Math.min(nextSpeed, speed),
    done: false,
  };
}

/**
 * Fastest finger-flick spin before a phone strobes.
 * Half a face per frame at 60Hz is 30 stops per second. The handle pull
 * keeps {@link REEL_SPEED_CAP} and does not read this.
 */
export const FLICK_TOP_SPEED = 30;

/**
 * Relative stops per second at which the reel grabs the finger.
 * After this, the reel follows the finger 1:1 until the finger lifts.
 */
export const FINGER_GRAB_SPEED = 0.45;

/** A finger slower than this, in stops per second, is holding still. */
export const FINGER_STILL_SPEED = 0.2;

/** Same direction as the spin, and slower than the reel. Stops per second squared. */
export const FINGER_BRAKE_LIGHT = 3;

/** Finger holding still. Constant, so a faster reel takes longer to stop. */
export const FINGER_BRAKE_STILL = 8;

/** Against the spin, before the drag-speed term. Stops per second squared. */
export const FINGER_BRAKE_HARD = 11;

/**
 * Historical climb, faces per second squared per face per second.
 * The live against brake is one flat rate. 11 + 22×1 was the old default
 * of 33 at a 1 face/s backward drag. The live default is 42.
 */
export const FINGER_BRAKE_OPPOSE = 22;

export type FingerBrakeKind = "boost" | "light" | "still" | "oppose";

/**
 * How the finger is moving relative to the reel.
 * Only a finger faster than the reel, in the reel's direction, speeds it up.
 */
export function fingerBrakeKind(reelVelocity: number, fingerVelocity: number): FingerBrakeKind {
  const reelSpeed = Math.abs(reelVelocity);
  const fingerSpeed = Math.abs(fingerVelocity);
  if (fingerSpeed <= FINGER_STILL_SPEED) return "still";
  const sameWay = reelSpeed <= 1e-6 || Math.sign(fingerVelocity) === Math.sign(reelVelocity);
  if (sameWay && fingerSpeed > reelSpeed + 1e-6) return "boost";
  if (!sameWay) return "oppose";
  return "light";
}

export type HoldStillPlan = {
  /** Total deceleration for this step. The plain Hold-still rate when no face is in reach. */
  decel: number;
  /** Face center to arrive on, or null when this step keeps the plain Hold-still rate. */
  stop: number | null;
};

/**
 * Where a finger held still should come to rest.
 * The natural rest is `v² / (2 × rate)`. The target is the lit stop ahead of
 * the reel, in its direction of travel, that sits closest to that rest.
 * A stop behind the reel is never used, so the wheel does not reverse.
 * There is no half-stop cap: a slow hold may glide almost one extra stop
 * to reach the next lit face. Deceleration is `v² / (2 × distance)`, so
 * speed is 0 at the center. Pass `locked` back in on the next step so the
 * face does not change under the finger. A gray face is never a target.
 * If no lit face is ahead, the plain Hold-still rate is kept.
 */
export function holdStillPlan(input: {
  position: number;
  velocity: number;
  decel: number;
  count: number;
  isEnabled: (index: number) => boolean;
  /** Face already chosen for this hold. Kept until the wheel arrives. */
  locked?: number | null;
}): HoldStillPlan {
  const { position, velocity, isEnabled } = input;
  const count = Math.max(0, Math.floor(input.count));
  const base = input.decel > 0 && Number.isFinite(input.decel) ? input.decel : 0;
  const keep: HoldStillPlan = { decel: base, stop: null };
  const dir = Math.sign(velocity);
  if (!dir || !(base > 0) || count <= 0) return keep;

  const enabledAt = (index: number) => isEnabled(modStop(index, count));
  const travel = (index: number) => (index - position) * dir;
  const locked = input.locked;
  if (locked != null && Number.isFinite(locked) && enabledAt(locked) && travel(locked) >= -1e-6) {
    return decelOnto(position, velocity, base, locked, dir);
  }

  const rest = coastRestPosition(position, velocity, base);
  let target: number | null = null;
  let best = Number.POSITIVE_INFINITY;
  let bestTravel = Number.POSITIVE_INFINITY;
  const start = dir > 0 ? Math.floor(position) + 1 : Math.ceil(position) - 1;
  for (let step = 0; step <= count; step += 1) {
    const index = start + dir * step;
    const along = travel(index);
    if (!(along > 1e-4) || !enabledAt(index)) continue;
    const score = Math.abs(index - rest);
    if (score < best - 1e-9 || (Math.abs(score - best) <= 1e-9 && along < bestTravel)) {
      best = score;
      bestTravel = along;
      target = index;
    }
  }
  if (target === null) return keep;
  return decelOnto(position, velocity, base, target, dir);
}

/** The next lit face in `direction`, strictly ahead of `position`. */
export function nextLitStop(
  position: number,
  direction: number,
  count: number,
  isEnabled: (index: number) => boolean,
): number | null {
  const dir = Math.sign(direction);
  const faces = Math.max(0, Math.floor(count));
  if (!dir || faces <= 0) return null;
  const start = dir > 0 ? Math.floor(position) + 1 : Math.ceil(position) - 1;
  for (let step = 0; step <= faces; step += 1) {
    const index = start + dir * step;
    if ((index - position) * dir <= 1e-4) continue;
    if (isEnabled(modStop(index, faces))) return index;
  }
  return null;
}

function decelOnto(position: number, velocity: number, base: number, stop: number, dir: number): HoldStillPlan {
  const distance = (stop - position) * dir;
  if (!(distance > 1e-6)) return { decel: base, stop };
  const speed = Math.abs(velocity);
  return { decel: (speed * speed) / (2 * distance), stop };
}

/** Deceleration for a brake step. A boost returns 0; the step accelerates instead. */
export function fingerBrakeDecel(reelVelocity: number, fingerVelocity: number): number {
  const tune = getReelTune();
  const kind = fingerBrakeKind(reelVelocity, fingerVelocity);
  if (kind === "boost") return 0;
  if (kind === "light") return tune.light;
  if (kind === "still") return tune.still;
  return tune.against;
}

/**
 * Finger speed in stops per second.
 * The same cadence read as a flick, so a paint-delayed gap or a tiny
 * coalesced tail does not replace the swipe with a hold-still sample.
 */
export function fingerStopsPerSecond(samples: { t: number; y: number }[]): number {
  const slope = pointerSlope(samples);
  if (slope === null) return 0;
  return flickStopsPerSecond(slope * 1000);
}

function cappedFingerTarget(fingerVelocity: number): number {
  const speed = Math.min(getReelTune().maxSpeed, Math.abs(fingerVelocity));
  return (Math.sign(fingerVelocity) || 1) * speed;
}

/**
 * One brake step while a finger is down on a spinning reel.
 * Speed never reverses inside the step. A grab reports the finger's speed
 * and leaves the position where the brake finished, so the follow can start
 * without a jump.
 */
export function stepFingerBrake(input: {
  position: number;
  reelVelocity: number;
  fingerVelocity: number;
  dt: number;
  /**
   * Extra deceleration from a handle pull the finger landed on.
   * Added to the finger brake. A boost does not use it.
   */
  extraDecel?: number;
  /** Reel length. With `isEnabled`, a still finger aims at a face center. */
  count?: number;
  isEnabled?: (index: number) => boolean;
  /** Face chosen on the previous still step. */
  holdStop?: number | null;
}): { position: number; velocity: number; grab: boolean; decel: number; stop: number | null } {
  const position = Number.isFinite(input.position) ? input.position : 0;
  const reelVelocity = Number.isFinite(input.reelVelocity) ? input.reelVelocity : 0;
  const fingerVelocity = Number.isFinite(input.fingerVelocity) ? input.fingerVelocity : 0;
  const dt = input.dt > 0 ? input.dt : 0;
  const kind = fingerBrakeKind(reelVelocity, fingerVelocity);
  const added = input.extraDecel ?? 0;
  const extra = added > 0 && Number.isFinite(added) ? added : 0;
  const baseDecel = fingerBrakeDecel(reelVelocity, fingerVelocity) + extra;
  const aim =
    kind === "still" && input.count != null && input.isEnabled
      ? holdStillPlan({
          position,
          velocity: reelVelocity,
          decel: baseDecel,
          count: input.count,
          isEnabled: input.isEnabled,
          locked: input.holdStop,
        })
      : null;
  const dir = Math.sign(reelVelocity);
  const aimGap = aim?.stop != null && dir !== 0 ? (aim.stop - position) * dir : null;
  if (aim?.stop != null && aimGap != null && aimGap <= 1e-4 && aimGap > -1e-3) {
    return { position: aim.stop, velocity: fingerVelocity, grab: true, decel: aim.decel, stop: null };
  }
  const aiming = aimGap != null && aimGap > 1e-4;
  if (
    !aiming &&
    (Math.abs(reelVelocity) <= FINGER_GRAB_SPEED || Math.abs(reelVelocity - fingerVelocity) <= FINGER_GRAB_SPEED)
  ) {
    return { position, velocity: fingerVelocity, grab: true, decel: fingerBrakeDecel(reelVelocity, fingerVelocity), stop: null };
  }
  if (!(dt > 0)) return { position, velocity: reelVelocity, grab: false, decel: 0, stop: aiming ? aim!.stop : null };

  if (kind === "boost") {
    const target = cappedFingerTarget(fingerVelocity);
    const ahead =
      Math.sign(reelVelocity) === Math.sign(target) && Math.abs(reelVelocity) >= Math.abs(target) - 1e-9;
    if (ahead) {
      return {
        position: position + reelVelocity * dt,
        velocity: reelVelocity,
        grab: false,
        decel: 0,
        stop: null,
      };
    }
    // Reach the capped target in this step. There is no separate catch-up
    // rate. Position uses the average of the old and new speeds, so the
    // face does not jump: a 0→30 change in one 16ms frame moves
    // (0+30)/2 × 0.016 = 0.24 faces.
    let velocity = target;
    const next = position + ((reelVelocity + velocity) / 2) * dt;
    const grab = Math.abs(velocity - fingerVelocity) <= FINGER_GRAB_SPEED || Math.abs(velocity) <= FINGER_GRAB_SPEED;
    if (grab) velocity = fingerVelocity;
    return { position: next, velocity, grab, decel: 0, stop: null };
  }

  if (aiming && aim?.stop != null && dir !== 0) {
    const step = coastAdvance(position, reelVelocity, dt, () => true, 1, aim.decel);
    const remain = (aim.stop - step.position) * dir;
    const forward = step.velocity * dir;
    if (step.velocity === 0 || remain <= 1e-5 || !(forward > 0)) {
      return { position: aim.stop, velocity: fingerVelocity, grab: true, decel: aim.decel, stop: null };
    }
    return { position: step.position, velocity: step.velocity, grab: false, decel: aim.decel, stop: aim.stop };
  }

  const decel = baseDecel;
  const step = coastAdvance(position, reelVelocity, dt, () => true, 1, decel);
  // A reel the brake has stopped must grab. Boosting it toward the finger
  // afterwards walks it while the finger is held still.
  if (
    step.velocity === 0 ||
    Math.abs(step.velocity) <= FINGER_GRAB_SPEED ||
    Math.abs(step.velocity - fingerVelocity) <= FINGER_GRAB_SPEED
  ) {
    return { position: step.position, velocity: fingerVelocity, grab: true, decel, stop: null };
  }
  return { position: step.position, velocity: step.velocity, grab: false, decel, stop: null };
}

/**
 * Shape a thrown finger speed before the caps.
 * `out = strength × R × (|v| / R) ^ curve`, with R the current max speed.
 * Strength 1 and curve 1 leave the speed unchanged. The sign is kept.
 * The flick-versus-drag threshold does not use this.
 */
export function shapeFlickSpeed(speed: number): number {
  if (!Number.isFinite(speed) || speed === 0) return 0;
  const tune = getReelTune();
  const radius = tune.maxSpeed;
  if (!(radius > 0)) return 0;
  const curved = tune.flickStrength * radius * Math.pow(Math.abs(speed) / radius, tune.flickCurve);
  if (!Number.isFinite(curved)) return 0;
  return Math.sign(speed) * curved;
}

/**
 * Speed after a flick, capped at max speed.
 * From rest, or against the current spin, the flick's own speed is used
 * and is not shaped. An extra flick in the same direction adds the shaped
 * thrown speed, up to the flick-boost cap, and the total still stops at max speed.
 */
export function windFlickSpeed(current: number, flick: number): number {
  if (!Number.isFinite(current) || !Number.isFinite(flick)) return 0;
  const tune = getReelTune();
  const spinning = Math.abs(current) > 1e-6;
  const same = spinning && Math.sign(current) === Math.sign(flick) && Math.sign(flick) !== 0;
  const thrown = same ? shapeFlickSpeed(flick) : flick;
  const added = Math.min(Math.abs(thrown), tune.flickBoost);
  const sum = same ? current + Math.sign(current) * added : flick;
  return capMagnitude(sum, tune.maxSpeed);
}

function capMagnitude(speed: number, cap: number): number {
  if (!Number.isFinite(speed)) return 0;
  if (!(cap > 0) || Math.abs(speed) <= cap) return speed;
  return Math.sign(speed) * cap;
}

export type FingerReleasePlan = {
  /** Fast lift, slow lift onto the nearest stop, or a coast from the brake. */
  kind: "flick" | "nearest" | "coast";
  velocity: number;
};

/**
 * Launch speed of a flick that lets go of a still reel.
 * The thrown speed is shaped, then capped at the lower of First flick and max speed.
 */
export function firstFlickLaunch(fingerVelocity: number): number {
  const tune = getReelTune();
  return capMagnitude(shapeFlickSpeed(fingerVelocity), Math.min(tune.firstFlick, tune.maxSpeed));
}

/**
 * A reel slower than this when the finger landed was not spinning.
 * The boost is judged from that contact speed, not from the speed after a grab.
 */
export const SPIN_CONTACT_EPSILON = 1e-3;

/**
 * What a finger-up does.
 * A fast lift is at or above the flick line.
 * If the reel was spinning the same way when the finger touched it, the
 * release is that contact speed plus the shaped thrown speed, up to Flick boost,
 * even if the swipe grabbed the reel on the way. A reel that was still at
 * contact, or that the finger held still until it settled, uses
 * {@link firstFlickLaunch}. An against-direction flick keeps the thrown
 * speed. A slower lift eases to the nearest face, or coasts if the brake
 * is still working.
 */
export function planFingerRelease(input: {
  spinAtContact: number;
  braking: boolean;
  reelVelocity: number;
  fingerVelocity: number;
}): FingerReleasePlan {
  const finger = Number.isFinite(input.fingerVelocity) ? input.fingerVelocity : 0;
  const reel = Number.isFinite(input.reelVelocity) ? input.reelVelocity : 0;
  const contact = Number.isFinite(input.spinAtContact) ? input.spinAtContact : 0;
  const fast = Math.abs(finger) >= strokeTune().line;
  if (!fast) {
    if (input.braking) return { kind: "coast", velocity: reel };
    return { kind: "nearest", velocity: finger };
  }
  // A medium catch can clear the 0.4 flick line after shaping. The saved
  // spin is only added for a throw that was clearly fast on its own.
  const stacked =
    Math.abs(finger) >= FLICK_BOOST_MIN_SPEED &&
    Math.abs(contact) > SPIN_CONTACT_EPSILON &&
    Math.sign(contact) === Math.sign(finger) &&
    Math.sign(finger) !== 0;
  if (stacked) return { kind: "flick", velocity: windFlickSpeed(contact, finger) };
  if (input.braking) return { kind: "flick", velocity: windFlickSpeed(reel, finger) };
  return { kind: "flick", velocity: firstFlickLaunch(finger) };
}
