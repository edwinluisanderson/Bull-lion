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

/**
 * A finger moving down (`deltaY` > 0) scrolls toward the top. A finger moving up
 * scrolls toward the bottom. At either end the region cannot take that direction.
 */
export function scrollerCanMove(input: {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  deltaY: number;
}): boolean {
  if (input.deltaY === 0) return false;
  if (input.scrollHeight <= input.clientHeight + 1) return false;
  if (input.deltaY > 0) return input.scrollTop > 0;
  return input.scrollTop + input.clientHeight < input.scrollHeight - 1;
}

/**
 * True when the touch is inside a region that can still scroll in `deltaY`'s
 * direction. The page itself is not one of those regions. At the region's end
 * this is false, so the caller can cancel the move and stop the chain.
 */
export function touchTargetCanScroll(target: EventTarget | null, deltaY: number): boolean {
  if (deltaY === 0) return false;
  if (typeof Element === "undefined" || !(target instanceof Element)) return false;
  if (typeof window === "undefined" || typeof window.getComputedStyle !== "function") return false;
  const root = typeof document !== "undefined" ? document.scrollingElement : null;
  let node: Element | null = target;
  while (node && node !== root && node !== document.body && node !== document.documentElement) {
    if (node instanceof HTMLElement) {
      const overflowY = window.getComputedStyle(node).overflowY;
      const scrolls = overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay";
      if (
        scrolls &&
        scrollerCanMove({
          scrollTop: node.scrollTop,
          scrollHeight: node.scrollHeight,
          clientHeight: node.clientHeight,
          deltaY,
        })
      ) {
        return true;
      }
      if (scrolls && node.scrollHeight > node.clientHeight + 1) return false;
    }
    node = node.parentElement;
  }
  return false;
}
