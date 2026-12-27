/** SVG circle radii must stay finite and non-negative. */
export function svgRadius(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}
