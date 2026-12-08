/**
 * Press depth for Info, Download, and Settings is the CSS `:active` rule.
 * The face sinks while the pointer or key is down and the spring starts the
 * moment that press ends. Plate slides, dialogs, and downloads keep their own
 * clocks: none of them may add `.is-pressing` to hold the coin down, and the
 * coin's pop must not delay them.
 *
 * `afterCoinPop` is an older "wait, then run" beat. Those three coins do not
 * use it.
 */
export const COIN_HOLD_MS = 90;
export const COIN_POP_MS = 150;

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
