/**
 * Two fingers anywhere on the screen belong to the browser's pinch-zoom.
 * A control that is following one finger registers a release. The second
 * finger runs every release: pointer capture drops, and the drag, pull, or
 * swipe returns to where it started without firing the action it was heading toward.
 */

export function secondFinger(touchCount: number): boolean {
  return touchCount >= 2;
}

/**
 * Android Chrome treats a resting edge finger as a pinch. Cancel that gesture.
 * One finger is left alone so the page can still scroll vertically.
 */
export function preventMultiTouchZoom(event: {
  touches: ArrayLike<unknown>;
  cancelable?: boolean;
  preventDefault: () => void;
}): boolean {
  if (event.touches.length < 2 || event.cancelable === false) return false;
  event.preventDefault();
  return true;
}

/** Safari's gesture event. Same rule: a pinch does not zoom the page. */
export function preventGestureZoom(event: { preventDefault: () => void }): void {
  event.preventDefault();
}

type Release = () => void;

const releases = new Set<Release>();

/** Drop this control when a second finger lands. Returns the unsubscribe. */
export function onPinchRelease(release: Release): () => void {
  releases.add(release);
  return () => {
    releases.delete(release);
  };
}

export function releaseForPinch(): void {
  for (const release of [...releases]) {
    try {
      release();
    } catch {
      /* A control may already have ended. */
    }
  }
}

export function pinchReleaseCount(): number {
  return releases.size;
}
