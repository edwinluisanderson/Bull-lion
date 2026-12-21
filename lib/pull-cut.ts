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
 * Clip for the invisible hit layer, whose box is already the ball plus the grab ring.
 * `cutPx` is how far the reel's right edge sits in from that layer's left.
 * The painted ball is not clipped.
 */
export function pullBallReelClip(cutPx: number): string | null {
  if (!(cutPx > 0) || !Number.isFinite(cutPx)) return null;
  return `inset(0 0 0 ${cutPx}px)`;
}

/**
 * True when this point lands on the ball or the grab ring after the flat cut.
 * Anything left of the Stack reel's right edge misses, including the ring.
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
  const layerLeft = ball.left - pad;
  const cut = pullReelCutPx(layerLeft, input.reelRight);
  const left = layerLeft + cut;
  const right = ball.left + ball.width + pad;
  const top = ball.top - pad;
  const bottom = ball.top + ball.height + pad;
  return x >= left && x < right && y >= top && y < bottom;
}
