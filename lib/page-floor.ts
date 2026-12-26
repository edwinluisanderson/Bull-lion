/**
 * Where the page is allowed to rest. Interim: the sound sliders still sit in the
 * panel under My Stack. They move into the gear's Settings tray in a later Settings
 * round, after which My Stack is the last thing on the page and this stop becomes
 * My Stack's bottom.
 *
 * Short (the stack plus that panel fit on the screen): the top of My Stack.
 * Long (the content runs past the screen): the bottom of the sound settings panel,
 * meeting the bottom of the screen. The page ends on that line either way.
 */
export function floorScroll(input: {
  /** Document Y of the My Stack plate top, after any Download push. */
  stackTop: number;
  /** Document Y of the bottom edge of the sound settings panel. */
  settingsBottom: number;
  viewHeight: number;
}): number {
  const top = Math.max(0, input.stackTop);
  const bottom = Math.max(top, input.settingsBottom);
  if (bottom - top > input.viewHeight) return Math.max(0, bottom - input.viewHeight);
  return top;
}

/** How far a sliding panel's transform sticks out past its docked box. That extra is not part of the floor. */
export function slideInflation(transformedBottom: number, layoutBottom: number): number {
  return Math.max(0, transformedBottom - layoutBottom);
}

/** Pixels to add below the page. Negative means the document is already past the floor. */
export function floorGap(contentHeight: number, floor: number, viewHeight: number): number {
  return Math.round(floor + viewHeight - contentHeight);
}

/**
 * Tallest viewport the page may occupy after a mobile browser chrome collapses.
 * A short stack sized only to the current, smaller viewport can lose the
 * My Stack top stop once the address bar hides and the layout grows.
 */
export function pageReachHeight(heights: readonly number[]): number {
  let tallest = 0;
  for (const height of heights) {
    if (Number.isFinite(height) && height > tallest) tallest = height;
  }
  return tallest;
}

/**
 * Lowest floor that still lets My Stack's top reach the top of the screen.
 * A short stack needs that extra tail. A stack that already fills the screen
 * keeps the normal floor and does not grow a second dead tail.
 */
export function stackReachFloor(stackTop: number, floor: number): number {
  const top = Math.max(0, stackTop);
  const rest = Math.max(0, floor);
  return Math.max(top, rest);
}

/**
 * Workshop padding-bottom is already in flow. A spacer after it cannot cancel that
 * padding, so the long floor measures the page without it. The short floor keeps it.
 */
export function restedContentHeight(contentHeight: number, paddingBottom: number, long: boolean): number {
  if (!long) return contentHeight;
  return contentHeight - Math.max(0, paddingBottom);
}

/** Scroll that puts the lion logo's top edge on the viewport top. */
export function logoScrollTop(scrollTop: number, logoViewportTop: number): number {
  return Math.max(0, scrollTop + logoViewportTop);
}

/** Scroll that puts the stretched top of the My Stack plate on the viewport top. */
export function stackScrollTop(scrollTop: number, headViewportTop: number, push: number): number {
  return Math.max(0, scrollTop + headViewportTop - Math.max(0, push));
}

/**
 * Scroll that frames the open Download combo: the stretched My Stack nameplate
 * through the tray's bottom border. Stack cards below the tray are ignored.
 *
 * When the combo fits in the viewport, it is centered so the gap above the
 * nameplate matches the gap below the tray. When it does not fit, the tray
 * stays fully on screen; the nameplate may ride off the top.
 */
export function downloadComboScrollTop(input: {
  scrollTop: number;
  /** Viewport Y of the stretched nameplate top, at the docked layout. */
  comboTop: number;
  /** Viewport Y of the Download tray's bottom border, at the docked layout. */
  comboBottom: number;
  /** Viewport Y of the Download tray's top edge, at the docked layout. */
  trayTop: number;
  viewHeight: number;
}): number {
  const viewHeight = Math.max(0, input.viewHeight);
  const comboHeight = Math.max(0, input.comboBottom - input.comboTop);
  const trayOffset = input.trayTop - input.comboTop;
  const trayHeight = Math.max(0, input.comboBottom - input.trayTop);
  let targetComboTop: number;
  if (comboHeight <= viewHeight) {
    targetComboTop = (viewHeight - comboHeight) / 2;
  } else if (trayHeight <= viewHeight) {
    let comboTop = (viewHeight - comboHeight) / 2;
    const trayTop = comboTop + trayOffset;
    const trayBottom = trayTop + trayHeight;
    if (trayBottom > viewHeight) comboTop -= trayBottom - viewHeight;
    if (comboTop + trayOffset < 0) comboTop = -trayOffset;
    targetComboTop = comboTop;
  } else {
    targetComboTop = -trayOffset;
  }
  return Math.max(0, input.scrollTop + input.comboTop - targetComboTop);
}

/** Lowest max-scroll that can still put the tray's bottom border on the viewport. */
export function downloadTrayFloor(trayBottomDoc: number, viewHeight: number): number {
  return Math.max(0, trayBottomDoc - Math.max(0, viewHeight));
}
