import {
  brakeDecel,
  coastAdvance,
  coastRestPosition,
  flingVelocity,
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
 * Release speed of a finger flick, in stops per second.
 * Same sample window as {@link flingVelocity}, with no max-speed clamp,
 * and always divided by {@link FLICK_REFERENCE_FACE_PX}.
 * The handle pull does not call this.
 */
export function flickReleaseVelocity(samples: { t: number; y: number }[]): number {
  return flingVelocity(samples, FLICK_REFERENCE_FACE_PX, Number.POSITIVE_INFINITY);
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

  const stop = input.nearest
    ? nearestEnabledNotch(input.position, count, input.isEnabled)
    : nearestEnabledNotch(
        coastRestPosition(input.position, input.velocity, base),
        count,
        input.isEnabled,
      );

  const gap = stop - input.position;
  if (!Number.isFinite(gap) || Math.abs(gap) < 1e-6) return { stop, decel: base, velocity: 0 };

  const dir = Math.sign(gap);
  const distance = Math.abs(gap);
  if (input.nearest) {
    const speed = Math.sqrt(2 * base * distance);
    return { stop, decel: base, velocity: dir * speed };
  }

  const toward = input.velocity * dir;
  const matching = Math.sqrt(2 * base * distance);
  let speed = toward > 0 ? toward : Math.min(Math.abs(input.velocity), matching);
  if (!(speed > 1e-8)) speed = matching;
  return { stop, decel: (speed * speed) / (2 * distance), velocity: dir * speed };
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
