/**
 * Where the page is allowed to rest.
 * A short My Stack stops with its top (after any Download push) at the top of the screen.
 * A tall one stops with its bottom on the bottom of the screen. The plate's layout size does not change.
 */
export function floorScroll(input: {
  stackTop: number;
  stackHeight: number;
  viewHeight: number;
  push?: number;
}): number {
  const push = Math.max(0, input.push ?? 0);
  const visualTop = input.stackTop - push;
  const bottom = input.stackTop + Math.max(0, input.stackHeight);
  const visualHeight = bottom - visualTop;
  if (visualHeight < input.viewHeight) return Math.max(0, visualTop);
  return Math.max(0, bottom - input.viewHeight);
}

/** Pixels to add below the page. Negative means the document is already past the floor. */
export function floorGap(contentHeight: number, floor: number, viewHeight: number): number {
  return Math.round(floor + viewHeight - contentHeight);
}

/** Scroll that puts the lion logo's top edge on the viewport top. */
export function logoScrollTop(scrollTop: number, logoViewportTop: number): number {
  return Math.max(0, scrollTop + logoViewportTop);
}

/** Scroll that puts the stretched top of the My Stack plate on the viewport top. */
export function stackScrollTop(scrollTop: number, headViewportTop: number, push: number): number {
  return Math.max(0, scrollTop + headViewportTop - Math.max(0, push));
}
