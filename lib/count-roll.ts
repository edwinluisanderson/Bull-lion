/** How long the gray count sits before the cylinder starts moving. */
export const METAL_ROLL_GRAY_MS = 180;

/**
 * Scripted roll onto the count the new metal still offers.
 * The first card is long enough to read, and each further stop adds the
 * same beat, so the reel travels through the faces instead of cutting.
 */
export function metalRollDurationMs(stops: number): number {
  const steps = Math.max(1, Math.abs(stops));
  return 280 + (steps - 1) * 160;
}
