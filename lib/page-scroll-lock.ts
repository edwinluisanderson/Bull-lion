/**
 * Vertical page scrolling pauses while a flop board is lifted.
 * The pause starts when the board pops up and ends when it is back in its slot.
 */
let paused = false;
const listeners = new Set<(paused: boolean) => void>();

export function pageScrollPaused(): boolean {
  return paused;
}

export function pausePageScroll(): void {
  if (paused) return;
  paused = true;
  for (const listener of listeners) listener(true);
}

export function resumePageScroll(): void {
  if (!paused) return;
  paused = false;
  for (const listener of listeners) listener(false);
}

export function subscribePageScroll(listener: (paused: boolean) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
