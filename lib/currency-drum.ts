/**
 * Currency drum motion. Position is a continuous face index.
 * A drag follows the finger, a flick coasts, and release snaps to the nearest detent.
 */

export const CURRENCY_DRUM_CELL = 28;
export const CURRENCY_FLICK_MIN = 0.35;
export const CURRENCY_COAST_FRICTION = 0.0028;
export const CURRENCY_SNAP_MS = 180;

export function wrapCurrencyIndex(index: number, count: number): number {
  if (count <= 0) return 0;
  return ((index % count) + count) % count;
}

export function currencyDrumStep(position: number, deltaPx: number, cell = CURRENCY_DRUM_CELL): number {
  return position - deltaPx / cell;
}

export function currencyFlickVelocity(samples: ReadonlyArray<{ y: number; t: number }>, cell = CURRENCY_DRUM_CELL): number {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  const first = samples[Math.max(0, samples.length - 4)];
  if (!last || !first) return 0;
  const dt = last.t - first.t;
  if (dt <= 0) return 0;
  return -(last.y - first.y) / dt / cell;
}

/** Coast until the flick dies, then land on the nearest face. */
export function currencyCoastTarget(position: number, velocity: number, count: number): number {
  if (count <= 0) return 0;
  let next = position;
  let speed = velocity;
  if (Math.abs(speed) >= CURRENCY_FLICK_MIN) {
    const direction = speed < 0 ? -1 : 1;
    while (Math.abs(speed) >= CURRENCY_FLICK_MIN) {
      next += speed * 16;
      speed -= direction * CURRENCY_COAST_FRICTION * 16 * Math.abs(speed) * 8;
      if (direction > 0 && speed < 0) break;
      if (direction < 0 && speed > 0) break;
    }
  }
  return Math.round(next);
}

export function currencyDrumWindow(position: number, radius = 3): number[] {
  const center = Math.round(position);
  const indices: number[] = [];
  for (let index = center - radius; index <= center + radius; index += 1) indices.push(index);
  return indices;
}

/** Cylinder pose for a face `offset` steps from the current position. */
export function currencyCylinderPose(offset: number): { y: number; scaleY: number; opacity: number; z: number } {
  const angle = offset * 0.72;
  const y = Math.sin(angle) * 26;
  const depth = Math.cos(angle);
  return {
    y,
    scaleY: Math.max(0.42, depth),
    opacity: Math.abs(offset) < 1.45 ? Math.max(0.78, depth) : Math.max(0.12, depth * 0.4),
    z: depth,
  };
}
