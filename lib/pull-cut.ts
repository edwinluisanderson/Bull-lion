/** The grab ring sticks out this far past the ball. The stylesheet clips the same pad. */
export const PULL_RING_PAD_PX = 12;

export type PullBox = { left: number; top: number; width: number; height: number };

/**
 * Pixels of the ball that sit on the Stack reel.
 * The cut is a straight vertical line at the reel's right edge.
 * Zero means the ball is already clear of the reel.
 */
export function pullReelCutPx(ballLeft: number, reelRight: number): number {
  if (!Number.isFinite(ballLeft) || !Number.isFinite(reelRight)) return 0;
  const cut = reelRight - ballLeft;
  if (!(cut > 0)) return 0;
  return cut;
}

/**
 * Clip for the ball and its grab ring.
 * Negative insets keep the ring's top and right side hittable.
 * The left inset is the flat cut, so nothing left of the reel edge receives a touch.
 */
export function pullBallReelClip(cutPx: number, pad = PULL_RING_PAD_PX): string | null {
  if (!(cutPx > 0) || !Number.isFinite(cutPx)) return null;
  const reach = Number.isFinite(pad) && pad > 0 ? pad : 0;
  return `inset(-${reach}px -${reach}px -${reach}px ${cutPx}px)`;
}

/**
 * True when this point lands on the ball or the grab ring after the flat cut.
 * The ring's own left and bottom pad stay clipped, matching the stylesheet.
 */
export function pullTouchHitsBall(input: {
  ball: PullBox;
  reelRight: number;
  x: number;
  y: number;
  pad?: number;
}): boolean {
  const pad = input.pad ?? PULL_RING_PAD_PX;
  const { ball, x, y } = input;
  if (!(ball.width > 0) || !(ball.height > 0)) return false;
  const cut = pullReelCutPx(ball.left, input.reelRight);
  const left = ball.left + cut;
  const right = ball.left + ball.width + pad;
  const top = ball.top - pad;
  const bottom = ball.top + ball.height;
  return x >= left && x < right && y >= top && y < bottom;
}
