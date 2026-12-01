/** Mechanical drum: 20 stops, 18 degrees each, on one shared shaft. */

export const CYLINDER_STOPS = 20;
export const STOP_DEGREES = 360 / CYLINDER_STOPS;

export const STAGE_A_END = 0.75;
export const STAGE_B_END = 0.85;

export type PullStage = "a" | "b" | "c";

export function clamp01(value: number): number {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

/** 0–75% locked, 75–85% kicker, 85%+ free spin. */
export function pullStage(travel: number): PullStage {
  const t = clamp01(travel);
  if (t < STAGE_A_END) return "a";
  if (t < STAGE_B_END) return "b";
  return "c";
}

export function releaseCommitsSpin(travel: number): boolean {
  return pullStage(travel) === "c";
}

export type PointerPullEnd = "release" | "cancel";

/**
 * A finger or mouse button adds a card only when a real drag is released
 * at stage C. A tap, a click, and a scroll cancel add nothing.
 */
export function pointerPullCommits(dragged: boolean, travel: number, end: PointerPullEnd): boolean {
  if (end !== "release" || !dragged) return false;
  return releaseCommitsSpin(travel);
}

/**
 * A parent correction (copper count fallback) is a new token.
 * A flick that only changes the selected index must not jump the reel again.
 */
export function shouldApplyGuard(token: number, applied: number): boolean {
  return token > 0 && token !== applied;
}

/** Rounded stop while a reel is moving. Disabled stops return null so the reel keeps traveling. */
export function commitIndex(
  position: number,
  count: number,
  isEnabled: (index: number) => boolean,
): number | null {
  if (count <= 0) return null;
  const index = modStop(Math.round(position), count);
  return isEnabled(index) ? index : null;
}

/**
 * Stage A: at most a fraction of a degree of strain, not a stop of rotation.
 * Stage B: 2–5 degrees backward (negative). Stage C is the free spin, so the bend is 0.
 */
export function stageBendDegrees(travel: number): number {
  const t = clamp01(travel);
  if (t < STAGE_A_END) return t * 0.45;
  if (t < STAGE_B_END) {
    const across = (t - STAGE_A_END) / (STAGE_B_END - STAGE_A_END);
    return -(2 + across * 3);
  }
  return 0;
}

export function modStop(value: number, count: number): number {
  if (count <= 0) return 0;
  return ((value % count) + count) % count;
}

/**
 * One stop is the cell the eye tracks. At the payline the cylinder moves
 * `paylineSpacing()` symbol heights per stop, which is just over 1
 * (d(sin θ)/d(stop) at the facing angle, θ = 18°). Measured on the glass,
 * at both 320px and 412px, that pitch is 86px on the facing face, 83.6px
 * to the face above it, and 88.4px to the face below it. All three reels
 * share that pitch. The viewport is 258px tall.
 *
 * A frame that travels a whole stop looks frozen. Half a stop is where the
 * direction flips. For a 1-stop cell that is 30 stops/s at 60Hz, 45 at 90Hz,
 * and 60 at 120Hz. The cap is a third of a stop per 60Hz frame (20 stops/s):
 * 0.222 stops/frame at 90Hz and 0.167 at 120Hz.
 *
 * The metal reel is the one that looked like it ran backward. Its strip is
 * only five faces (Au, Ag, Pt, Pd, Cu), and Ag, Pt, and Pd are all pale, so
 * a half-cell jump is easy to read as the wrong direction. The tick used to
 * catch up as much as 50ms after the pull's price update and clicks. At the
 * left reel's old cruise of about 12 stops/s that one paint moved ~0.59
 * stops, just past the half-stop flip. The faster reels jumped closer to a
 * whole cell, so the backward read was weaker. A frame is now capped at
 * 1/60s, which keeps every reel under a third of a stop even at its cap.
 */
export const REEL_ALIAS_FRACTION = 0.5;
export const REEL_CAP_FRACTION = 1 / 3;
export const REEL_REFERENCE_HZ = 60;
export const REEL_CHECK_HZ = [60, 90, 120] as const;
export const REEL_MAX_FRAME_DT = 1 / REEL_REFERENCE_HZ;
export const REEL_SPEED_CAP = REEL_CAP_FRACTION * REEL_REFERENCE_HZ;
/** Facing-face height. The payline pitch measured above is this, in CSS pixels. */
export const PAYLINE_STOP_PX = 86;

export type ReelProfile = {
  order: number;
  name: "metal" | "weight" | "count";
  stops: number;
  /** Stops between repeats of the pattern that aliases first. The cell is 1. */
  patternStops: number;
  itemHeightPx: number;
};

export const REEL_PROFILES: readonly ReelProfile[] = [
  { order: 0, name: "metal", stops: 5, patternStops: 1, itemHeightPx: PAYLINE_STOP_PX },
  { order: 1, name: "weight", stops: 16, patternStops: 1, itemHeightPx: PAYLINE_STOP_PX },
  { order: 2, name: "count", stops: 8, patternStops: 1, itemHeightPx: PAYLINE_STOP_PX },
];

/** Stops per second where one frame covers half of this reel's pattern. */
export function reelAliasSpeed(patternStops: number, hz: number): number {
  return REEL_ALIAS_FRACTION * patternStops * hz;
}

/** One third of this reel's pattern per 60Hz frame. */
export function reelSpeedCap(patternStops: number): number {
  return REEL_CAP_FRACTION * patternStops * REEL_REFERENCE_HZ;
}

export const REEL_SPEED_CAPS = REEL_PROFILES.map((profile) => reelSpeedCap(profile.patternStops));

/** Symbol heights the payline travels per stop, measured on the facing face. */
export function paylineSpacing(): number {
  const radians = (STOP_DEGREES * Math.PI) / 180;
  return radians / Math.sin(radians);
}

/** Stops per second at which one frame covers `fraction` of a stop. */
export function stopsPerSecond(fraction: number, hz: number): number {
  return fraction * hz;
}

/** Flick brake, stops per second squared. Locked to the light preset. The lever uses this. */
export const BRAKE_PRESETS = { light: 8 } as const;
/**
 * Old finger-flick ceiling. Finger flicks are no longer clamped to it.
 * The lever keeps {@link REEL_SPEED_CAP}.
 */
export const FINGER_FLICK_CAP = 28;
/**
 * Exponential decay rate. Distance during the brake is speed / decay.
 * 1.7 sits between the short 2.7 coast and the long 1.1 coast.
 */
export const FINGER_FLICK_DECAY = 1.7;
/** Constant speed at the start of a finger flick, before the brake. */
export const FINGER_FREE_SPIN_S = 0.12;
/** Last stretch of a finger coast. Constant brake, so it arrives and stops. */
const FINGER_EASE_STOPS = 0.4;
export const COAST_SETTLE_SPEED = 0.5;

export function brakeDecel(): number {
  return BRAKE_PRESETS.light;
}

/** The integer stop whose half-stop basin contains `position`. */
export function basinIndex(position: number): number {
  return Math.floor(position + 0.5);
}

/**
 * Advance a coast by `dt` seconds under constant deceleration.
 * Gray stops have the same friction as lit ones. Speed never reverses.
 * `isEnabled` is unused; it stays so callers can pass the stop mask.
 */
export function coastAdvance(
  position: number,
  velocity: number,
  dt: number,
  _isEnabled: (index: number) => boolean,
  count: number,
  decel = brakeDecel(),
): { position: number; velocity: number } {
  if (count <= 0 || dt <= 0 || velocity === 0) return { position, velocity };
  if (!(decel > 0)) return { position: position + velocity * dt, velocity };
  const sign = Math.sign(velocity);
  const speed = Math.abs(velocity);
  const drop = decel * dt;
  if (drop >= speed) {
    return { position: position + sign * ((0.5 * speed * speed) / decel), velocity: 0 };
  }
  const distance = speed * dt - 0.5 * decel * dt * dt;
  return { position: position + sign * distance, velocity: sign * (speed - drop) };
}

/**
 * Brake from the speed a flick already has.
 * One step never covers more than a 60Hz frame, so a slow paint cannot alias.
 * A lever pull does not come through here. Its pose is taken from wall-clock time.
 */
export function flywheelAdvance(
  position: number,
  velocity: number,
  dt: number,
  decel = brakeDecel(),
  cap = REEL_SPEED_CAP,
): { position: number; velocity: number } {
  if (dt <= 0 || velocity === 0) return { position, velocity };
  const stepDt = Math.min(dt, REEL_MAX_FRAME_DT);
  const limited = Math.min(cap, Math.abs(velocity));
  const signed = Math.sign(velocity) * limited;
  return coastAdvance(position, signed, stepDt, () => true, 1, decel);
}

/**
 * The next lit stop in the direction of travel.
 * Never rounds backward, never stops on a gray face, never stops halfway.
 */
export function glideSettleNotch(
  position: number,
  velocity: number,
  count: number,
  isEnabled: (index: number) => boolean,
): number {
  if (count <= 0) return 0;
  const direction = velocity < 0 ? -1 : 1;
  const epsilon = 1e-6;
  const nearest = Math.round(position);
  if (Math.abs(position - nearest) <= epsilon && isEnabled(modStop(nearest, count))) return nearest;
  let cursor = direction > 0 ? Math.ceil(position - epsilon) : Math.floor(position + epsilon);
  if (Math.abs(cursor - position) <= epsilon) cursor += direction;
  for (let step = 0; step <= count; step += 1) {
    const candidate = cursor + direction * step;
    if (isEnabled(modStop(candidate, count))) return candidate;
  }
  return cursor;
}

export type GrayGlidePlan = {
  /** Deceleration for this frame. The base brake when the predicted stop is lit. */
  decel: number;
  /** Lit stop the retarget is aiming at, or null when the natural stop is already lit. */
  target: number | null;
  /**
   * The predicted stop is gray and no reachable lit stop can be braked onto.
   * The caller keeps the base brake and rolls through with the settle cam.
   */
  fallback: boolean;
};

/** Where a finger flick comes to rest: a short free spin, then the exponential brake. */
export function fingerFlickRest(
  position: number,
  velocity: number,
  decay = FINGER_FLICK_DECAY,
  freeSpin = FINGER_FREE_SPIN_S,
): number {
  if (velocity === 0 || !(decay > 0)) return position;
  const speed = Math.abs(velocity);
  const distance = speed * Math.max(0, freeSpin) + speed / decay;
  return position + Math.sign(velocity) * distance;
}

/**
 * The enabled face a finger flick is heading for.
 * Chosen once, from the exponential rest, and never behind the wheel.
 */
export function fingerFlickTarget(
  position: number,
  velocity: number,
  count: number,
  isEnabled: (index: number) => boolean,
  locked?: number | null,
  freeSpin = FINGER_FREE_SPIN_S,
): number {
  if (locked != null) return locked;
  if (count <= 0) return Math.round(position);
  const direction = velocity < 0 ? -1 : 1;
  const rest = fingerFlickRest(position, velocity, FINGER_FLICK_DECAY, freeSpin);
  let best: number | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  const origin = direction > 0 ? Math.floor(position) : Math.ceil(position);
  const reach = Math.ceil(Math.abs(velocity) * Math.max(0, freeSpin) + Math.abs(velocity) / FINGER_FLICK_DECAY) + 3;
  for (let step = 0; step <= reach; step += 1) {
    const index = origin + direction * step;
    if ((index - position) * direction < -1e-4) continue;
    if (!isEnabled(modStop(index, count))) continue;
    const score = Math.abs(index - rest);
    if (score < bestScore) {
      bestScore = score;
      best = index;
    }
  }
  return best ?? Math.round(rest);
}

/**
 * One frame of a finger coast. Exponential until the last fraction of a stop,
 * then a constant brake that lands on the predicted face and does not pass it.
 */
export function fingerCoastStep(input: {
  position: number;
  velocity: number;
  dt: number;
  count: number;
  isEnabled: (index: number) => boolean;
  locked: number | null;
  /** Seconds of uncapped free spin still left. Zero goes straight to the brake. */
  freeLeft?: number;
}): { position: number; velocity: number; locked: number; done: boolean; freeLeft: number } {
  const sign = Math.sign(input.velocity) || 1;
  const speed = Math.abs(input.velocity);
  const freeLeft = Math.max(0, input.freeLeft ?? 0);
  const locked = fingerFlickTarget(
    input.position,
    sign * speed,
    input.count,
    input.isEnabled,
    input.locked,
    input.locked == null ? freeLeft : 0,
  );
  const dt = Math.min(Math.max(0, input.dt), REEL_MAX_FRAME_DT);
  const remaining = (locked - input.position) * sign;
  const finish = () => ({ position: locked, velocity: 0, locked, done: true as const, freeLeft: 0 });
  if (remaining <= 1e-4 || dt <= 0 || speed <= 0.02) return finish();
  if (freeLeft > 0 && remaining > FINGER_EASE_STOPS) {
    const spin = Math.min(dt, freeLeft);
    const room = remaining - FINGER_EASE_STOPS;
    const dist = Math.min(speed * spin, room);
    const used = speed > 0 ? dist / speed : spin;
    return {
      position: input.position + sign * dist,
      velocity: sign * speed,
      locked,
      done: false,
      freeLeft: Math.max(0, freeLeft - used),
    };
  }
  if (speed <= 3 || remaining <= FINGER_EASE_STOPS) {
    const decel = (speed * speed) / (2 * remaining);
    const step = coastAdvance(input.position, sign * speed, dt, () => true, Math.max(1, input.count), decel);
    const traveled = (step.position - input.position) * sign;
    const nextRemaining = (locked - step.position) * sign;
    if (step.velocity === 0 || nextRemaining <= 1e-4 || traveled >= remaining - 1e-6) return finish();
    return { position: step.position, velocity: step.velocity, locked, done: false, freeLeft: 0 };
  }
  const nextSpeed = speed * Math.exp(-FINGER_FLICK_DECAY * dt);
  let dist = (speed - nextSpeed) / FINGER_FLICK_DECAY;
  const room = remaining - FINGER_EASE_STOPS;
  if (dist >= room) {
    return {
      position: input.position + sign * room,
      velocity: sign * Math.max(0.2, Math.min(speed, nextSpeed)),
      locked,
      done: false,
      freeLeft: 0,
    };
  }
  return { position: input.position + sign * dist, velocity: sign * nextSpeed, locked, done: false, freeLeft: 0 };
}

/**
 * Where constant deceleration from here comes to rest.
 * Speed never reverses, so the sign follows the current velocity.
 */
export function coastRestPosition(position: number, velocity: number, decel: number): number {
  if (velocity === 0 || decel <= 0) return position;
  const speed = Math.abs(velocity);
  return position + Math.sign(velocity) * ((speed * speed) / (2 * decel));
}

/**
 * Brake so a gray landing rolls onto the nearest lit face still ahead.
 * One constant deceleration, chosen from the speed the wheel already has.
 * A target behind the wheel, or one this frame cannot reach, is a fallback.
 */
export function grayGlidePlan(input: {
  position: number;
  velocity: number;
  decel: number;
  count: number;
  isEnabled: (index: number) => boolean;
  /** Lit stop already chosen for this coast. Kept until the wheel arrives. */
  locked?: number | null;
}): GrayGlidePlan {
  const { position, velocity, decel, count, isEnabled } = input;
  const keep = { decel, target: null, fallback: false };
  if (count <= 0 || velocity === 0 || decel <= 0) return keep;
  const direction = velocity < 0 ? -1 : 1;
  let target = input.locked ?? null;
  if (target === null) {
    const rest = coastRestPosition(position, velocity, decel);
    const natural = Math.round(rest);
    if (isEnabled(modStop(natural, count))) return keep;
    let best = Number.POSITIVE_INFINITY;
    const start = direction > 0 ? Math.floor(position) + 1 : Math.ceil(position) - 1;
    for (let step = 0; step <= count; step += 1) {
      const index = start + direction * step;
      if ((index - position) * direction <= 1e-4) continue;
      if (!isEnabled(modStop(index, count))) continue;
      const score = Math.abs(index - natural);
      if (score < best) {
        best = score;
        target = index;
      }
    }
  }
  if (target === null) return { decel, target: null, fallback: true };
  const distance = (target - position) * direction;
  const speed = Math.abs(velocity);
  const frame = speed * REEL_MAX_FRAME_DT;
  if (distance <= 1e-4) return { decel, target, fallback: true };
  // Stop short of the face so the settle eases onto it instead of stepping past.
  const aim = distance > 0.45 ? distance - 0.3 : distance * 0.65;
  if (!(aim > frame)) return { decel, target, fallback: true };
  return { decel: (speed * speed) / (2 * aim), target, fallback: false };
}

/** Integer stops the wheel moved onto between two positions. */
export function stopsCrossed(previous: number, next: number): number[] {
  if (next === previous) return [];
  const direction = next > previous ? 1 : -1;
  const stops: number[] = [];
  let cursor = direction > 0 ? Math.floor(previous) + 1 : Math.ceil(previous) - 1;
  const last = direction > 0 ? Math.floor(next) : Math.ceil(next);
  while ((direction > 0 ? cursor <= last : cursor >= last) && stops.length < 12) {
    stops.push(cursor);
    cursor += direction;
  }
  return stops;
}

/** Flick speed uses this much of the lift, as one distance over one time. */
export const FLING_WINDOW_MS = 50;

/** A trailing wobble or creep smaller than this is the finger leaving, not the flick. */
const PAUSE_TAIL_PX = 2.5;

/** A short stroke of at least this many pixels, inside this long, is the flick. */
const BURST_PX = 12;
const BURST_MS = 80;
const BURST_MIN_DT = 8;

/**
 * Last sample of the real stroke.
 * A 0.4–0.8px wobble, in either direction, stays inside {@link PAUSE_TAIL_PX}
 * of the final point, so it does not become the speed window. A slow drag
 * eases across more than that and keeps its release speed.
 */
function movingEnd(samples: { t: number; y: number }[]): number {
  const end = samples.length - 1;
  if (end <= 0) return end;
  const y = samples[end].y;
  let cursor = end;
  while (cursor > 0 && Math.abs(y - samples[cursor - 1].y) < PAUSE_TAIL_PX) cursor -= 1;
  return cursor > 0 ? cursor : end;
}

/** Speed of a 12px+ stroke in the last {@link BURST_MS}, ignoring a slow tail. */
function burstVelocity(
  samples: { t: number; y: number }[],
  endIndex: number,
  itemHeight: number,
): number {
  const end = samples[endIndex];
  if (!end) return 0;
  let best = 0;
  for (let index = endIndex - 1; index >= 0; index -= 1) {
    const start = samples[index];
    if (!start) continue;
    const dt = end.t - start.t;
    if (dt > BURST_MS) break;
    if (dt < BURST_MIN_DT) continue;
    const dy = end.y - start.y;
    if (Math.abs(dy) < BURST_PX) continue;
    const speed = -(dy / dt) * (1000 / itemHeight);
    if (Math.abs(speed) > Math.abs(best)) best = speed;
  }
  return best;
}

/**
 * Speed of the recent pointer samples, in stops per second.
 * The window ends at the last sample that moved, so a paused lift does not
 * zero a short flick. A 1ms jitter spike is part of the distance, not the
 * whole speed. A flick shorter than the window still counts.
 */
export function flingVelocity(
  samples: { t: number; y: number }[],
  itemHeight: number,
  max = REEL_SPEED_CAP,
): number {
  if (samples.length < 2 || itemHeight <= 0) return 0;
  const endIndex = movingEnd(samples);
  if (endIndex < 1) return 0;
  const end = samples[endIndex];
  const span = end.t - samples[0].t;
  let start = samples[0];
  if (span > FLING_WINDOW_MS) {
    for (let i = endIndex; i >= 0; i -= 1) {
      start = samples[i];
      if (end.t - samples[i].t >= FLING_WINDOW_MS) break;
    }
  }
  const dt = end.t - start.t;
  const windowed = dt > 0 ? -((end.y - start.y) / dt) * (1000 / itemHeight) : 0;
  const burst = burstVelocity(samples, endIndex, itemHeight);
  const slots = Math.abs(burst) > Math.abs(windowed) ? burst : windowed;
  return Math.min(max, Math.max(-max, slots));
}

/** Nearest enabled integer stop. Ties keep the stop closer to `position`. */
export function nearestEnabledNotch(
  position: number,
  count: number,
  isEnabled: (index: number) => boolean,
): number {
  if (count <= 0) return 0;
  const enabled = (index: number) => isEnabled(modStop(index, count));
  const rounded = Math.round(position);
  if (enabled(rounded)) return rounded;
  for (let delta = 1; delta < count; delta += 1) {
    const ahead = rounded + delta;
    const behind = rounded - delta;
    const aheadOk = enabled(ahead);
    const behindOk = enabled(behind);
    if (aheadOk && behindOk) {
      return Math.abs(ahead - position) <= Math.abs(position - behind) ? ahead : behind;
    }
    if (aheadOk) return ahead;
    if (behindOk) return behind;
  }
  return rounded;
}

/**
 * Point just past the notch in the direction of travel, before the drum
 * eases back to the stop center.
 */
export function camPastNotch(position: number, notch: number, overshoot = 0.07): number {
  if (position === notch) return notch;
  const direction = Math.sign(notch - position) || 1;
  return notch + direction * overshoot;
}

const RADIUS_PER_HEIGHT = 1 / Math.sin((STOP_DEGREES * Math.PI) / 180);

export function cylinderPose(offsetStops: number): {
  scaleY: number;
  brightness: number;
  /** Symbol-heights from the payline. Edges are closer together than a flat strip. */
  shift: number;
} {
  const theta = offsetStops * STOP_DEGREES * (Math.PI / 180);
  const facing = Math.max(0, Math.cos(theta));
  return {
    scaleY: Math.max(0.5, facing ** 1.15),
    brightness: 0.2 + 0.8 * facing ** 1.35,
    shift: Math.sin(theta) * RADIUS_PER_HEIGHT,
  };
}
