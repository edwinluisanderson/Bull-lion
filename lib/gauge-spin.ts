import { WEIGHT_DIAL_MIN_DEG, WEIGHT_DIAL_SWEEP_DEG, weightDialAngle } from "@/lib/weight-dial";

/**
 * How a gauge lays its stops on the shared dial.
 * `index` is Weight and Stack: even steps, first stop at the light end.
 * `segment` is Metal: the needle sits in the middle of each wedge.
 */
export type GaugeFace = "index" | "segment";

export type ReelSpinFrame = {
  position: number;
  velocity: number;
  /** How many faces this spin is walking. One full turn of the reel is one turn of the needle. */
  count: number;
  active: boolean;
};

/** A flick, a finger brake, or a handle pull. A slow drag stays on the stops. */
export function reelNeedleFreeSpin(input: { phase: string; braking: boolean }): boolean {
  return input.braking || input.phase === "coast";
}

/** The angle a settled stop uses. Index 0 is the light end of the arc. */
export function gaugeFaceAngle(index: number, count: number, face: GaugeFace): number {
  const n = Math.max(1, Math.round(count));
  const i = ((Math.round(index) % n) + n) % n;
  if (face === "segment") return WEIGHT_DIAL_MIN_DEG + ((i + 0.5) / n) * WEIGHT_DIAL_SWEEP_DEG;
  return weightDialAngle(i, n);
}

/**
 * Unwrapped needle angle for a fractional reel position.
 * Increasing position (numbers getting bigger) increases the angle, which is clockwise.
 * Decreasing position decreases the angle, which is counterclockwise.
 * A full revolution continues through the bottom gap instead of jumping backward.
 */
export function freeSpinNeedleAngle(position: number, count: number, face: GaugeFace): number {
  const n = Math.max(1, Math.round(count));
  if (!Number.isFinite(position) || n <= 1) return gaugeFaceAngle(0, n, face);
  const rev = Math.floor(position / n);
  const frac = position - rev * n;
  const sweep = WEIGHT_DIAL_SWEEP_DEG;
  const gap = 360 - sweep;
  if (face === "segment") {
    if (frac <= n - 1) return WEIGHT_DIAL_MIN_DEG + rev * 360 + ((frac + 0.5) / n) * sweep;
    const last = ((n - 0.5) / n) * sweep;
    const wrap = gap + sweep / n;
    return WEIGHT_DIAL_MIN_DEG + rev * 360 + last + (frac - (n - 1)) * wrap;
  }
  if (frac <= n - 1) return WEIGHT_DIAL_MIN_DEG + rev * 360 + (frac / (n - 1)) * sweep;
  return WEIGHT_DIAL_MIN_DEG + rev * 360 + sweep + (frac - (n - 1)) * gap;
}

/**
 * Same direction as {@link freeSpinNeedleAngle}, folded into one revolution.
 * The fold lands on the settled stop angle, so the last frame of a spin
 * already lines up with the stop the reel is easing onto.
 */
export function freeSpinDisplayAngle(position: number, count: number, face: GaugeFace): number {
  const raw = freeSpinNeedleAngle(position, count, face);
  const span = raw - WEIGHT_DIAL_MIN_DEG;
  const turns = Math.floor(span / 360);
  return raw - turns * 360;
}
