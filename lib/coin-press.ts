/**
 * Press depth for Info, Download, and Settings.
 * The face sinks on pointerdown and the spring starts the moment that press
 * ends: pointerup, pointercancel, pointerleave, or pointerout. These coins do
 * not capture the pointer. A drag that leaves the coin and releases outside
 * is not a click, same as a button on main. Coming back onto the coin while
 * the button is still held may sink it again.
 *
 * A mouse also matches `:active` with the same transform, so the two do not
 * add. Chromium on a phone does not apply `:active` while a finger is down,
 * and only pulses it after touchend; the pointer class is the press those
 * phones show, and a coarse pointer keeps that late `:active` from sinking
 * the coin again.
 *
 * Plate slides, dialogs, and downloads keep their own clocks. None of them
 * hold this class, and the coin's pop must not delay them.
 *
 * `afterCoinPop` is an older "wait, then run" beat. Those three coins do not
 * use it.
 */
export const COIN_HOLD_MS = 90;
export const COIN_POP_MS = 150;
/** How long the face takes to reach the pressed spot. Close effects snap off then. */
export const COIN_PRESS_BOTTOM_MS = 60;

/** Class that sinks the face. Same rules as `:active`. */
export const COIN_PRESS_CLASS = "is-pressing";

/** Info, Download, and Settings. The logo coin is not in this set. */
export const INSTANT_POP_COINS = ["info", "download", "settings"] as const;
export type InstantPopCoin = (typeof INSTANT_POP_COINS)[number];

/**
 * What can be happening when we ask whether the face is still sunk.
 * Only the pointer (or key) being down holds it. Releasing, a panel slide,
 * a dialog, or a download in flight all leave the coin free to spring back.
 */
export type CoinPressPhase = "pointerdown" | "pointerup" | "panel" | "dialog" | "download";

/** True only while the press itself is in progress. The panel never keeps the face down. */
export function coinFaceSunk(_coin: InstantPopCoin, phase: CoinPressPhase): boolean {
  return phase === "pointerdown";
}

/** Events that end the press immediately. None of them wait on a panel. */
export const COIN_PRESS_RELEASES = ["pointerup", "pointercancel", "pointerleave", "pointerout"] as const;
export type CoinPressRelease = (typeof COIN_PRESS_RELEASES)[number];

export type CoinPointerEventLike = {
  button?: number;
  /** Buttons still held. Pointer enter uses this so a plain hover does not sink the coin. */
  buttons?: number;
  pointerId?: number;
  currentTarget?: { contains?: (node: Node | null) => boolean };
  relatedTarget?: unknown;
};

/** Primary button only. Touch and pen report button 0. A right click does not sink the coin. */
export function beginCoinPress(event: { button?: number }): boolean {
  return (event.button ?? 0) === 0;
}

/**
 * The coin's click runs only when the pointer comes up on the coin.
 * Dragging off and releasing outside does not activate it.
 */
export function coinActivates(pointerUpOnCoin: boolean): boolean {
  return pointerUpOnCoin;
}

/**
 * Moving between the coin's own SVG parts is not leaving.
 * `contains` has to be called on the coin. A bare call throws Illegal invocation,
 * and that used to be treated as a drag off the Download coin.
 */
function pointerStillInside(event: CoinPointerEventLike): boolean {
  const related = event.relatedTarget;
  const current = event.currentTarget;
  if (related == null || current == null || typeof current.contains !== "function") return false;
  try {
    return current.contains(related as Node);
  } catch {
    return false;
  }
}

/**
 * Pointer handlers for Info, Download, and Settings.
 * `setDown(true)` runs on pointerdown. Release, cancel, leave, and out call
 * `setDown(false)` in that same turn. There is no pointer capture, so a drag
 * off does not route the click back to the coin.
 */
export function coinPressProps(setDown: (down: boolean) => void): {
  onPointerDown: (event: CoinPointerEventLike) => void;
  onPointerUp: (event: CoinPointerEventLike) => void;
  onPointerCancel: (event: CoinPointerEventLike) => void;
  onPointerLeave: (event: CoinPointerEventLike) => void;
  onPointerOut: (event: CoinPointerEventLike) => void;
  onPointerEnter: (event: CoinPointerEventLike) => void;
} {
  const release = (event: CoinPointerEventLike) => {
    if (pointerStillInside(event)) return;
    setDown(false);
  };
  return {
    onPointerDown(event) {
      if (!beginCoinPress(event)) return;
      setDown(true);
    },
    onPointerUp: release,
    onPointerCancel: release,
    onPointerLeave: release,
    onPointerOut: release,
    onPointerEnter(event) {
      if ((event.buttons ?? 0) & 1) setDown(true);
    },
  };
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/**
 * Older beat: sink a coin, then run `run` after the pop. Info, Download, and
 * Settings do not call this. Their panels start immediately, and their faces
 * follow `:active` instead of a timer.
 */
export function afterCoinPop(run: () => void, opts: { coin?: HTMLElement | null; press?: boolean } = {}): number {
  if (prefersReducedMotion()) {
    run();
    return 0;
  }
  const { coin, press } = opts;
  if (press && coin) {
    coin.classList.add("is-pressing");
    window.setTimeout(() => coin.classList.remove("is-pressing"), COIN_HOLD_MS);
    return window.setTimeout(run, COIN_HOLD_MS + COIN_POP_MS);
  }
  return window.setTimeout(run, COIN_POP_MS);
}
