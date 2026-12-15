import {
  brakeDecel,
  coastAdvance,
  coastRestPosition,
  nearestEnabledNotch,
  PAYLINE_STOP_PX,
} from "@/lib/drum";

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
 * Finger samples used to read a flick.
 * Long enough to cover a hard swipe whose events arrive late or unevenly,
 * so one reel's missing middle sample does not change the slope.
 */
export const FLICK_SAMPLE_WINDOW_MS = 400;

/**
 * Release speed of a finger flick, in stops per second.
 * Average of the last steps, ignoring a paint hitch. Same steps, same speed.
 * One shared pitch, no speed cap, and a single bad sample is dropped once.
 * The handle pull does not call this. `flingVelocity` still clamps and skips
 * gaps longer than 80ms; that estimate is not used for a flick.
 */
export function flickReleaseVelocity(samples: { t: number; y: number }[]): number {
  const slope = pointerSlope(samples);
  if (slope === null) return 0;
  return flickStopsPerSecond(slope * 1000);
}

/**
 * Release slope in pixels per millisecond.
 * A heavier reel paints longer, so its pointer timestamps grow a hitch the
 * lighter reels do not have. The speed is the median of the steps that kept
 * the finger's own cadence. A hitch, and one interior spike, drop out.
 * Endpoints stay, so a fast step is not treated as an outlier.
 */
function pointerSlope(samples: { t: number; y: number }[]): number | null {
  const finite = samples.filter((sample) => Number.isFinite(sample.t) && Number.isFinite(sample.y));
  if (finite.length < 2) return null;
  // The last steps, not the last N milliseconds. A heavier reel's paint
  // stretches the clock, so a time window keeps a different tail on each reel.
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
  // A tiny step on a short clock is lift jitter, not the finger's cadence.
  const moving = intervals.filter((interval) => Math.abs(interval.dy) >= 2);
  const pool = moving.length >= 2 ? moving : intervals;
  // The middle step. A fast frame and a paint hitch sit at the ends and drop out.
  // A gap of four frames is the three-frame slot plus one frame the reel was
  // painting, so that missed frame is not extra finger time.
  const slopes = pool.map((interval) => interval.dy / deliveryDt(interval.dt)).sort((a, b) => a - b);
  return slopes[Math.floor(slopes.length / 2)] ?? null;
}

const FRAME_MS = 1000 / 60;

/** A four-frame gap is one missed frame on the three-frame input slot. */
function deliveryDt(dt: number): number {
  const frames = Math.round(dt / FRAME_MS);
  if (frames === 4) return 3 * FRAME_MS;
  return dt;
}

/** Steps shorter than a frame are one sample that arrived twice. */
function mergeShortIntervals(samples: { t: number; y: number }[]): { dt: number; dy: number }[] {
  const merged: { dt: number; dy: number }[] = [];
  for (let index = 1; index < samples.length; index += 1) {
    const dt = samples[index].t - samples[index - 1].t;
    const dy = samples[index].y - samples[index - 1].y;
    if (!(dt > 0)) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.dt < 8) {
      prev.dt += dt;
      prev.dy += dy;
      continue;
    }
    merged.push({ dt, dy });
  }
  const tail = merged[merged.length - 1];
  if (tail && tail.dt < 8 && merged.length > 1) {
    const prior = merged[merged.length - 2];
    prior.dt += tail.dt;
    prior.dy += tail.dy;
    merged.pop();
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
