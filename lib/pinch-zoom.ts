/**
 * Two fingers anywhere on the screen belong to the browser's pinch-zoom.
 * A control that is following one finger registers a release. The second
 * finger runs every release: pointer capture drops, and the drag, pull, or
 * swipe returns to where it started without firing the action it was heading toward.
 */

export function secondFinger(touchCount: number): boolean {
  return touchCount >= 2;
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
