/**
 * Detent click for a reel stop.
 * Silent when the Vibration API is missing.
 *
 * Reduced motion is intentionally not checked. Android reports
 * `prefers-reduced-motion: reduce` when "Remove animations" is on,
 * and that setting should not mute these taps.
 *
 * A new vibrate() call cancels the one in progress. Stops during a
 * fast spin arrive closer together than the gap, which restarts the
 * pulse before an Android motor can spin up. Those late ticks are
 * dropped. Nothing is queued, so a stopped wheel cannot keep buzzing.
 * A reel landing and the lever's stage B snap are forced, and the stop
 * that follows either one does not cancel it.
 * Gray stops never call this.
 */
/** Finger lift, keyboard step, jump to a face, and the start of a lever pull. */
export const HAPTIC_STOP_MS = 15;
/** Minimum time between ordinary stops. Reel-click gating uses the same gap. */
export const HAPTIC_MIN_GAP_MS = 40;
/** Light page tick while a finger or a hard fling passes a stop. */
export const HAPTIC_PAGE_TICK_MS = 6;
/** Lit reel stop during a spin, drag, or flick. Same length as the page tick. */
export const HAPTIC_DETENT_MS = HAPTIC_PAGE_TICK_MS;
/** Reel landing and the stretch-release snap: one buzz. */
export const HAPTIC_REEL_LANDING_MS = 20;
/** Lever stage B snap: one buzz. A settle cannot cut it off. */
export const HAPTIC_STAGE_MS = 40;

let lastAt = Number.NEGATIVE_INFINITY;
let protectUntil = Number.NEGATIVE_INFINITY;
let ticksOpen = true;

export function reelTicksOpen(): boolean {
  return ticksOpen;
}

export function setReelTicksOpen(open: boolean): void {
  ticksOpen = open;
}

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function play(pattern: number | readonly number[]): void {
  try {
    if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
    navigator.vibrate(pattern as number | number[]);
  } catch {
    /* Haptics are optional. */
  }
}

export function resetHapticQueue(): void {
  lastAt = Number.NEGATIVE_INFINITY;
  protectUntil = Number.NEGATIVE_INFINITY;
  ticksOpen = true;
}

/** Stop the motor. A landing or stage B snap that just started is left to finish. */
export function stopHaptics(): void {
  if (nowMs() < protectUntil) return;
  try {
    if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
    navigator.vibrate(0);
  } catch {
    /* Haptics are optional. */
  }
}

/**
 * Call when a reel reports motion. Cancels haptics only on the transition
 * from "something is moving" to "every reel is idle".
 */
export function settleReels(previous: readonly boolean[], next: readonly boolean[]): boolean {
  const wasMoving = previous.some(Boolean);
  const moving = next.some(Boolean);
  if (!wasMoving && moving) {
    setReelTicksOpen(true);
    return false;
  }
  if (!wasMoving || moving) return false;
  setReelTicksOpen(false);
  stopHaptics();
  return true;
}

/**
 * Six-millisecond buzz. Dropped inside {@link HAPTIC_MIN_GAP_MS} so it cannot
 * restart the motor. Returns whether the pulse was started.
 */
export function hapticPageTick(): boolean {
  return pulse(HAPTIC_PAGE_TICK_MS, false);
}

/**
 * Page landing. Always the 15ms stop pulse, including inside the tick gap,
 * so a pass tick a moment earlier cannot swallow the landing.
 * Page soft stops do not use this. They use {@link hapticSoftStop}.
 */
export function hapticPageLand(): void {
  lastAt = nowMs();
  play(HAPTIC_STOP_MS);
}

/**
 * A page soft stop. The same 6ms minimum whether the page is flung onto it
 * or dragged across it. Forced, so the landing is not dropped after a tick.
 */
export function hapticSoftStop(): void {
  lastAt = nowMs();
  play(HAPTIC_PAGE_TICK_MS);
}

/**
 * Lit detent. Same gap as the other ordinary ticks, and a shorter buzz.
 * Gray stops never call this.
 */
export function hapticDetent(): boolean {
  return pulse(HAPTIC_DETENT_MS, false);
}

/**
 * Reel landing and the stretch-release snap. One buzz, outside the gap,
 * held long enough that the settle after it cannot cut it off.
 */
export function hapticReelLanding(): boolean {
  return pulse(HAPTIC_REEL_LANDING_MS, true, HAPTIC_REEL_LANDING_MS);
}

/** Lever stage B. One buzz, held long enough that a settle cannot cut it off. */
export function hapticStageSnap(): boolean {
  return pulse(HAPTIC_STAGE_MS, true, HAPTIC_STAGE_MS);
}

/** One ordinary tap. A tick closer than the gap is dropped. */
export function hapticClick(): boolean {
  return pulse(HAPTIC_STOP_MS, false);
}

function pulse(pattern: number | readonly number[], force: boolean, protectMs = 0): boolean {
  const now = nowMs();
  if (!force && now - lastAt < HAPTIC_MIN_GAP_MS) return false;
  lastAt = now;
  if (force) protectUntil = now + protectMs;
  play(pattern);
  return true;
}
