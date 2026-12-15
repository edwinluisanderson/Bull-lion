import {
  brakeDecel,
  coastAdvance,
  coastRestPosition,
  nearestEnabledNotch,
  PAYLINE_STOP_PX,
} from "@/lib/drum";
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
export const FINGER_BRAKE_LIGHT = 5;

/** Finger holding still. Stops per second squared. */
export const FINGER_BRAKE_STILL = 14;

/** Against the spin, before the drag-speed term. Stops per second squared. */
export const FINGER_BRAKE_HARD = 32;

/** Extra deceleration for each stop per second the finger drags against the spin. */
export const FINGER_BRAKE_OPPOSE = 22;

/** Acceleration toward a finger that is faster than the reel. Stops per second squared. */
export const FINGER_BOOST_ACCEL = 48;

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

/** Deceleration for a brake step. A boost returns 0; the step accelerates instead. */
export function fingerBrakeDecel(reelVelocity: number, fingerVelocity: number): number {
  const kind = fingerBrakeKind(reelVelocity, fingerVelocity);
  if (kind === "boost") return 0;
  if (kind === "light") return FINGER_BRAKE_LIGHT;
  if (kind === "still") return FINGER_BRAKE_STILL;
  return FINGER_BRAKE_HARD + FINGER_BRAKE_OPPOSE * Math.abs(fingerVelocity);
}

/**
 * Finger speed in stops per second from the last pointer step.
 * Same pitch as a flick, so metal, weight, and count agree.
 */
export function fingerStopsPerSecond(samples: { t: number; y: number }[]): number {
  const finite = samples.filter((sample) => Number.isFinite(sample.t) && Number.isFinite(sample.y));
  if (finite.length < 2) return 0;
  const last = finite[finite.length - 1];
  const prev = finite[finite.length - 2];
  const dt = last.t - prev.t;
  if (!(dt > 0)) return 0;
  return flickStopsPerSecond(((last.y - prev.y) / dt) * 1000);
}

function cappedFingerTarget(fingerVelocity: number): number {
  const speed = Math.min(FLICK_TOP_SPEED, Math.abs(fingerVelocity));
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
}): { position: number; velocity: number; grab: boolean; decel: number } {
  const position = Number.isFinite(input.position) ? input.position : 0;
  const reelVelocity = Number.isFinite(input.reelVelocity) ? input.reelVelocity : 0;
  const fingerVelocity = Number.isFinite(input.fingerVelocity) ? input.fingerVelocity : 0;
  const dt = input.dt > 0 ? input.dt : 0;
  if (Math.abs(reelVelocity) <= FINGER_GRAB_SPEED || Math.abs(reelVelocity - fingerVelocity) <= FINGER_GRAB_SPEED) {
    return { position, velocity: fingerVelocity, grab: true, decel: fingerBrakeDecel(reelVelocity, fingerVelocity) };
  }
  if (!(dt > 0)) return { position, velocity: reelVelocity, grab: false, decel: 0 };

  const kind = fingerBrakeKind(reelVelocity, fingerVelocity);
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
      };
    }
    const delta = target - reelVelocity;
    const step = Math.sign(delta) * Math.min(Math.abs(delta), FINGER_BOOST_ACCEL * dt);
    let velocity = reelVelocity + step;
    const next = position + ((reelVelocity + velocity) / 2) * dt;
    const grab = Math.abs(velocity - fingerVelocity) <= FINGER_GRAB_SPEED || Math.abs(velocity) <= FINGER_GRAB_SPEED;
    if (grab) velocity = fingerVelocity;
    return { position: next, velocity, grab, decel: 0 };
  }

  const decel = fingerBrakeDecel(reelVelocity, fingerVelocity);
  const step = coastAdvance(position, reelVelocity, dt, () => true, 1, decel);
  // A reel the brake has stopped must grab. Boosting it toward the finger
  // afterwards walks it while the finger is held still.
  if (
    step.velocity === 0 ||
    Math.abs(step.velocity) <= FINGER_GRAB_SPEED ||
    Math.abs(step.velocity - fingerVelocity) <= FINGER_GRAB_SPEED
  ) {
    return { position: step.position, velocity: fingerVelocity, grab: true, decel };
  }
  return { position: step.position, velocity: step.velocity, grab: false, decel };
}

/**
 * Speed after a flick. The flick's own speed is added in full, then held
 * at {@link FLICK_TOP_SPEED}. A flick already at or above the cap does not
 * go faster. From rest, the result is the flick itself, capped, so a light
 * flick stays light and only a hard flick reaches the top.
 */
export function windFlickSpeed(current: number, flick: number): number {
  if (!Number.isFinite(current) || !Number.isFinite(flick)) return 0;
  const sum = current + flick;
  const cap = FLICK_TOP_SPEED;
  if (!(cap > 0)) return sum;
  const currentAbs = Math.abs(current);
  const sumAbs = Math.abs(sum);
  if (currentAbs >= cap - 1e-9 && sumAbs > currentAbs + 1e-9 && Math.sign(sum) === Math.sign(current)) {
    return current;
  }
  const limit = currentAbs >= cap ? currentAbs : cap;
  if (sumAbs <= limit + 1e-9) return sum;
  const sign = Math.sign(sum) || Math.sign(flick) || Math.sign(current) || 1;
  return sign * limit;
}

export type FingerReleasePlan = {
  /** Fast lift, slow lift onto the nearest stop, or a coast from the brake. */
  kind: "flick" | "nearest" | "coast";
  velocity: number;
};

/**
 * What a finger-up does.
 * A fast lift is a flick. On a reel that is still braking, that flick is added
 * to the reel's current speed and capped. A grabbed reel throws the finger's
 * own speed, the same on metal, weight, and count. A slow lift eases to the
 * nearest stop. Letting go while the brake is still working coasts from the
 * reel's current speed.
 */
export function planFingerRelease(input: {
  spinAtContact: number;
  braking: boolean;
  reelVelocity: number;
  fingerVelocity: number;
}): FingerReleasePlan {
  const finger = Number.isFinite(input.fingerVelocity) ? input.fingerVelocity : 0;
  const reel = Number.isFinite(input.reelVelocity) ? input.reelVelocity : 0;
  const fast = Math.abs(finger) >= FLICK_COAST_SPEED;
  if (input.braking) {
    if (fast) return { kind: "flick", velocity: windFlickSpeed(reel, finger) };
    return { kind: "coast", velocity: reel };
  }
  if (!fast) return { kind: "nearest", velocity: finger };
  // A grabbed reel throws the finger's own speed. Capping here made one
  // reel, still carrying a little spin, land short of the others.
  return { kind: "flick", velocity: finger };
}
