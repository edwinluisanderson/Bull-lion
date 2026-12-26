/** Mechanical give past the page floor, then a spring back onto the stop. */

export const FLOOR_GIVE_MAX_PX = 36;
export const FLOOR_GIVE_RESIST = 0.38;
export const FLOOR_SPRING_MS = 280;

/** Damped extra pull once the page is already sitting on the floor. */
export function floorGive(overshootPx: number, max = FLOOR_GIVE_MAX_PX, resist = FLOOR_GIVE_RESIST): number {
  if (!Number.isFinite(overshootPx) || overshootPx <= 0) return 0;
  const raw = overshootPx * resist;
  if (raw >= max) return max;
  return raw;
}

/** True when a downward pull at the floor should start the mechanical give. */
export function atPageFloor(scrollTop: number, maxScroll: number, eps = 1): boolean {
  if (!Number.isFinite(scrollTop) || !Number.isFinite(maxScroll)) return false;
  return scrollTop >= maxScroll - eps;
}
