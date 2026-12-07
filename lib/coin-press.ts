/**
 * Press rhythm for the header and Download coins: press (the coin goes down), release (it pops up),
 * then the dish lights and the panel opens. Closing runs the same beat in reverse order of effect:
 * down, pop up, the light goes off. The state only flips after the pop, so the panel never opens or
 * closes under a coin that is still sunk.
 */
export const COIN_HOLD_MS = 90;
export const COIN_POP_MS = 150;

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/**
 * A tap on the coin itself already pressed it, so only wait for the pop. A close that comes from somewhere else
 * (a choice in the list) first sinks the coin with `.is-pressing` for a beat.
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
