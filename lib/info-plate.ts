// Info plate: one casting with the Bull-lion.app nameplate's exact curved top (the same ellipse arcs as
// lib/header-plate.ts), the Info coin's notch and the logo's notch cut in. On the gear side the top simply
// follows the arch down: no ear, no notch. The gear coin slides down behind the plate instead.
// Lengths are plaque-local CSS pixels.

import { PLAQUE_RX, PLAQUE_RY, PLAQUE_W, headerNotches, type HeaderNotch } from "@/lib/header-plate";

/** Room above the plaque's y = 0 line for the outer stroke. */
export const PLATE_HEADROOM = 4;
/** Even rim, the same width all the way round. */
export const RIM_W = 10;
/** Gap kept below the plate, in screen pixels. */
export const PLATE_BOTTOM_GAP = 10;
/** The gear coin's trip down behind the plate, and back. */
export const GEAR_SLIDE_MS = 250;
/** The plate's trip up from the bottom of the screen, and back down. */
export const PLATE_SLIDE_MS = 350;
/** Opening: ease-out, so the plate softens as it docks. */
export const PLATE_SLIDE_IN = "ease-out";
/** Closing: ease-in, so the plate starts slowly. */
export const PLATE_SLIDE_OUT = "ease-in";
/** How long the name-slot crystal glow fades in or out. */
export const NAME_GLOW_MS = 180;
/** How far the gear travels, in stage pixels: from its spot on the arch to fully under the plate's edge. */
export const GEAR_SLIDE_PX = 46;
const BOTTOM_R = 14;

/** The casting's rim: flat stroked bands clipped inside the outline, the same everywhere round. */
export const RIM_BANDS: ReadonlyArray<[number, string]> = [
  [RIM_W * 2, "#a87a26"],
  [RIM_W * 2 - 3, "#c99a3c"],
  [RIM_W * 2 - 7, "#ecd08a"],
  [8, "#f6e2a6"],
  [4.5, "#c79736"],
  [2.4, "#3a2406"],
];

/** The nameplate's top edge (plaque y for a plaque x): two quarter-ellipses joined by a flat crown. */
export function archTop(x: number): number {
  const flatL = PLAQUE_RX;
  const flatR = PLAQUE_W - PLAQUE_RX;
  const k = x < flatL ? (flatL - x) / PLAQUE_RX : x > flatR ? (x - flatR) / PLAQUE_RX : 0;
  return PLAQUE_RY - PLAQUE_RY * Math.sqrt(Math.max(0, 1 - k * k));
}

const notchBottom = (n: HeaderNotch, x: number) => n.cy + Math.sqrt(Math.max(0, n.r * n.r - (x - n.cx) ** 2));

/** Where a notch's lower arc meets the arch, on one side (bisection on the height difference). */
function meet(n: HeaderNotch, side: -1 | 1): [number, number] {
  let inside = n.cx;
  let outside = n.cx + side * n.r;
  for (let i = 0; i < 60; i++) {
    const mid = (inside + outside) / 2;
    if (notchBottom(n, mid) > archTop(mid)) inside = mid;
    else outside = mid;
  }
  const x = (inside + outside) / 2;
  return [+x.toFixed(3), +archTop(x).toFixed(3)];
}

function notch(id: string): HeaderNotch {
  const n = headerNotches().find((item) => item.id === id);
  if (!n) throw new Error(`missing header notch ${id}`);
  return n;
}

/** The two notches the plate keeps: Info (left) and the logo coin (centre). */
export function plateNotchPoints() {
  const info = notch("ni");
  const logo = notch("nl");
  return {
    info,
    logo,
    i0: meet(info, -1),
    i1: meet(info, 1),
    l0: meet(logo, -1),
    l1: meet(logo, 1),
  };
}

/** Full outline down to height `h`, as exact SVG arcs: arch, Info notch, arch, logo notch, arch, sides, base. */
export function plateOutline(h: number): string {
  const { info, logo, i0, i1, l0, l1 } = plateNotchPoints();
  const rx = PLAQUE_RX;
  const ry = PLAQUE_RY;
  const w = PLAQUE_W;
  const b = BOTTOM_R;
  return [
    `M0 ${h - b}L0 ${ry}`,
    `A${rx} ${ry} 0 0 1 ${i0[0]} ${i0[1]}`,
    `A${info.r} ${info.r} 0 0 0 ${i1[0]} ${i1[1]}`,
    `A${rx} ${ry} 0 0 1 ${l0[0]} ${l0[1]}`,
    `A${logo.r} ${logo.r} 0 0 0 ${l1[0]} ${l1[1]}`,
    `A${rx} ${ry} 0 0 1 ${w} ${ry}`,
    `L${w} ${h - b}A${b} ${b} 0 0 1 ${w - b} ${h}L${b} ${h}A${b} ${b} 0 0 1 0 ${h - b}Z`,
  ].join("");
}

/**
 * The casting. The rim is the outline stroked and clipped inside, in flat bands, so the shading is the same
 * everywhere: no light direction and no dip in the middle of the arch.
 */
export function infoPlateSvg(h: number): string {
  const d = plateOutline(h);
  const top = -PLATE_HEADROOM;
  const height = h + PLATE_HEADROOM;
  const bands = RIM_BANDS;
  return `<svg class="info-plate-art" viewBox="0 ${top} ${PLAQUE_W} ${height}" width="${PLAQUE_W}" height="${height}" aria-hidden="true" focusable="false" style="overflow:visible">
  <defs><clipPath id="ip-clip"><path d="${d}"/></clipPath></defs>
  <path d="${d}" fill="#d4a845"/>
  <g clip-path="url(#ip-clip)" fill="none" stroke-linejoin="round">
    ${bands.map(([sw, c]) => `<path d="${d}" stroke="${c}" stroke-width="${sw}"/>`).join("")}
  </g>
  <path d="${d}" fill="none" stroke="#2a1804" stroke-width=".9"/>
</svg>`;
}
