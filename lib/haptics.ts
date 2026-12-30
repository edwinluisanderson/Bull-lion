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
/**
 * Light tick at the bottom of a coin or logo press.
 * Shorter than the lever stage buzz and the reel landing buzz.
 */
export const HAPTIC_PRESS_MS = 10;

let lastAt = Number.NEGATIVE_INFINITY;
let protectUntil = Number.NEGATIVE_INFINITY;
let ticksOpen = true;
/** Master gate. There is no cabinet control; tests and a host can close it. */
let hapticsOpen = true;
let iosSwitch: HTMLLabelElement | null = null;

export function hapticsEnabled(): boolean {
  return hapticsOpen;
}

export function setHapticsEnabled(open: boolean): void {
  hapticsOpen = open;
}

/** Stop the motor immediately. Used when the HAPTICS switch turns off. */
export function cancelHaptics(): void {
  try {
    if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
    navigator.vibrate(0);
  } catch {
    /* Haptics are optional. */
  }
}

/** Lever ratchet buzz. Silent when the HAPTICS switch is off. */
export function hapticLeverTick(pattern: number): void {
  if (!hapticsOpen) return;
  try {
    if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
    navigator.vibrate(pattern);
  } catch {
    /* Haptics are optional. */
  }
}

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
  if (!hapticsOpen) return;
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
  hapticsOpen = true;
  iosSwitch?.parentElement?.removeChild(iosSwitch);
  iosSwitch = null;
}

function isIphone(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPhone/.test(navigator.userAgent);
}

/** Hidden iOS 18 switch. A label click inside the user gesture produces the system tap-tick. */
function ensureIosSwitch(): HTMLLabelElement | null {
  if (iosSwitch) return iosSwitch;
  if (typeof document === "undefined") return null;
  const label = document.createElement("label");
  label.className = "haptic-ios-switch";
  label.setAttribute("aria-hidden", "true");
  label.tabIndex = -1;
  const input = document.createElement("input");
  input.type = "checkbox";
  input.setAttribute("switch", "");
  input.tabIndex = -1;
  input.setAttribute("tabindex", "-1");
  input.setAttribute("aria-hidden", "true");
  label.appendChild(input);
  document.body.appendChild(label);
  iosSwitch = label;
  return label;
}

/** Toggle the hidden switch. iPhone only, and only from a direct user gesture. */
export function iosSwitchTick(): boolean {
  if (!hapticsOpen || !isIphone()) return false;
  const label = ensureIosSwitch();
  if (!label) return false;
  const input = label.querySelector("input");
  const previous = document.activeElement;
  label.click();
  const restore = previous as { focus?: (opts?: { preventScroll?: boolean }) => void } | null;
  if (previous && previous !== input && previous !== label && typeof restore?.focus === "function") {
    try {
      restore.focus({ preventScroll: true });
    } catch {
      /* Focus restore is optional. The tick already happened. */
    }
  }
  const active = document.activeElement as { blur?: () => void } | null;
  if ((active === input || active === label) && typeof active?.blur === "function") {
    try {
      active.blur();
    } catch {
      /* Leaving the hidden switch unfocused is enough. */
    }
  }
  return true;
}

function directCoin(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(".hp-coin, .stack-download, .hp-logo-coin") != null;
}

function directButton(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("button, .hp-logo-coin, .pull-ball") != null;
}

/**
 * Coins and the logo: a 10ms tick on Android at pointer-up (the bottom of the press).
 * iPhone uses the switch trick instead of vibrate. Other buttons and the lever pull
 * get the switch on iPhone only; Android keeps its own vibrate calls.
 */
function onDirectPointerUp(event: PointerEvent): void {
  if (!event.isTrusted || event.button !== 0) return;
  if (!hapticsOpen) return;
  // The lever ticks on pointerdown, once, at the start of the pull.
  if (event.target instanceof Element && event.target.closest(".pull-ball")) return;
  if (isIphone()) {
    if (directButton(event.target)) iosSwitchTick();
    return;
  }
  if (directCoin(event.target)) hapticPressTick();
}

function onDirectPointerDown(event: PointerEvent): void {
  if (!event.isTrusted || event.button !== 0) return;
  if (!hapticsOpen || !isIphone()) return;
  if (!(event.target instanceof Element)) return;
  if (event.target.closest(".pull-ball")) iosSwitchTick();
}

let directTapsInstalled = false;

/** Listen for real taps. Synthetic events are ignored. */
export function installDirectTapHaptics(): () => void {
  if (typeof window === "undefined" || directTapsInstalled) return () => {};
  directTapsInstalled = true;
  window.addEventListener("pointerup", onDirectPointerUp, true);
  window.addEventListener("pointerdown", onDirectPointerDown, true);
  return () => {
    window.removeEventListener("pointerup", onDirectPointerUp, true);
    window.removeEventListener("pointerdown", onDirectPointerDown, true);
    directTapsInstalled = false;
  };
}

/** Stop the motor. A landing or stage B snap that just started is left to finish. */
export function stopHaptics(): void {
  if (!hapticsOpen) return;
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

/**
 * Bottom of a coin or logo press. 10ms on Android, lighter than the lever and reel buzzes.
 * iPhone uses the hidden switch instead of vibrate.
 */
export function hapticPressTick(): boolean {
  if (!hapticsOpen) return false;
  if (isIphone()) return iosSwitchTick();
  return pulse(HAPTIC_PRESS_MS, false);
}

function pulse(pattern: number | readonly number[], force: boolean, protectMs = 0): boolean {
  if (!hapticsOpen) return false;
  const now = nowMs();
  if (!force && now - lastAt < HAPTIC_MIN_GAP_MS) return false;
  lastAt = now;
  if (force) protectUntil = now + protectMs;
  play(pattern);
  return true;
}
