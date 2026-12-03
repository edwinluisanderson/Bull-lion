/**
 * Reel-ring and pull-handle geometry for v6.5.1-r4.
 * Numbers follow the rev 7 fastener mockup, with two later overrides:
 * five 6px rivets on the top lip (22 total), and the chrome rod in front of r1.
 */

export type Rgb = [number, number, number];

export type RivetGroup = "corner" | "left" | "right" | "bottom" | "top";

export type RingRivet = {
  id: string;
  x: number;
  y: number;
  size: number;
  group: RivetGroup;
  /** Right-side rivets the swept mount plate tabs land on. */
  mount?: boolean;
};

export const RING = {
  band: 14,
  topPad: 12,
  outerR: 18,
  innerR: 10,
  /** Straight-run rivet center, measured from the outer edge. */
  run: 7,
  rivet: 7,
  topRivet: 6,
  /** Sprite box is the head plus room for the drop shadow. */
  shadowPad: 4,
  handleShift: 4,
  ear: { out: 10, half: 44, bulge: 20, fillet: 8 },
  mount: { boss: 10, bossHalf: 13, cap: 6.5, sweep: 11 },
} as const;

/** Aged-ochre frame fill. Stops are fractions of the frame height. */
export const BRASS_STOPS: readonly [number, string][] = [
  [0, "#6f4f1b"],
  [0.035, "#82601f"],
  [0.13, "#a97f31"],
  [0.28, "#c4963e"],
  [0.62, "#7a5a22"],
  [1, "#e6cb82"],
];

/** Deep shade under the overhanging name tags. All five top-lip rivets use it. */
export const TOP_LIP_TONE: Rgb = [70, 50, 15];

/**
 * The chrome rod paints over these ring rivets.
 * r1 used to sit in front (rev 7). It now sits behind the rod, so at rest the
 * rod covers it and a pull uncovers it. r4 stays on that same side of the rod
 * so the descending rod passes over it.
 */
export const ROD_COVERS = ["r1", "r4"] as const;

export const FASTENER = {
  cabinet: { washerD: 20, hexD: 17, radius: 28, box: 25 },
  glass: { gasketD: 15, headD: 12, inset: 3, box: 20, teeth: 12 },
  nameplate: { size: 14.5, washerD: 17.5, box: 21, radius: 14 },
  stack: { size: 8, washerD: 10.2, box: 14, radius: 14 },
  angles: {
    cabinet: { tl: 8, tr: -14, bl: 18, br: -7 },
    glass: { tl: 12, tr: -38, bl: 28, br: -18 },
    nameplate: { tl: 17, tr: -34, bl: 51, br: -12 },
    stack: { tl: -28, tr: 44, bl: 9, br: -57 },
  },
} as const;

/** Box top/left so a sprite box is centered on the corner-radius center. */
export function concentricOffset(radius: number, box: number): number {
  return radius - box / 2;
}

/** Glass thumbscrew box offset. The gasket's outer edge lands `inset` px in. */
export function glassBoxOffset(inset = FASTENER.glass.inset): number {
  return inset - (FASTENER.glass.box - FASTENER.glass.gasketD) / 2;
}

export function spriteBox(size: number): number {
  return size + RING.shadowPad;
}

function hexToRgb(hex: string): Rgb {
  return [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16)) as Rgb;
}

/** Inner arc point on the 45° ray from an outer corner toward (cx, cy). */
function diagonalInner(cx: number, cy: number, innerR: number): number {
  const s = cx + cy;
  const q = cx * cx + cy * cy - innerR * innerR;
  return (s - Math.sqrt(s * s - 2 * q)) / 2;
}

export function cornerCenters() {
  const outerT = RING.outerR - RING.outerR / Math.SQRT2;
  const innerTop = diagonalInner(RING.band + RING.innerR, RING.topPad + RING.innerR, RING.innerR);
  const innerBot = diagonalInner(RING.band + RING.innerR, RING.band + RING.innerR, RING.innerR);
  return {
    outerT,
    innerTop,
    innerBot,
    cTop: (outerT + innerTop) / 2,
    cBot: (outerT + innerBot) / 2,
  };
}

export function ringLayout(frame: { W: number; H: number }): {
  rivets: RingRivet[];
  cTop: number;
  cBot: number;
  sidePitch: number;
  topPitch: number;
  botPitch: number;
} {
  const { cTop, cBot } = cornerCenters();
  const { W, H } = frame;
  const rivets: RingRivet[] = [];
  const add = (id: string, x: number, y: number, size: number, group: RivetGroup, mount = false) => {
    rivets.push({ id, x, y, size, group, ...(mount ? { mount: true } : {}) });
  };

  add("tl", cTop, cTop, RING.rivet, "corner");
  add("tr", W - cTop, cTop, RING.rivet, "corner");
  add("bl", cBot, H - cBot, RING.rivet, "corner");
  add("br", W - cBot, H - cBot, RING.rivet, "corner");

  const sidePitch = (H - cBot - cTop) / 5;
  for (let k = 1; k <= 4; k++) {
    add(`l${k}`, RING.run, cTop + k * sidePitch, RING.rivet, "left");
    add(`r${k}`, W - RING.run, cTop + k * sidePitch, RING.rivet, "right", k === 2 || k === 3);
  }

  const botPitch = (W - 2 * cBot) / 6;
  for (let i = 1; i <= 5; i++) add(`b${i}`, cBot + i * botPitch, H - RING.run, RING.rivet, "bottom");

  // Five across the 12px lip: the same even rhythm as the bottom, between the top corners.
  // That lands two rivets in the tag gaps and one under each of METAL, WEIGHT, and STACK.
  const topPitch = (W - 2 * cTop) / 6;
  for (let i = 1; i <= 5; i++) add(`t${i}`, cTop + i * topPitch, RING.topPad / 2, RING.topRivet, "top");

  return { rivets, cTop, cBot, sidePitch, topPitch, botPitch };
}

export function stopColorAt(fraction: number): Rgb {
  const stops = BRASS_STOPS;
  for (let i = 1; i < stops.length; i++) {
    if (fraction <= stops[i][0] || i === stops.length - 1) {
      const [o0, c0] = stops[i - 1];
      const [o1, c1] = stops[i];
      const span = o1 - o0;
      const k = span === 0 ? 0 : Math.min(1, Math.max(0, (fraction - o0) / span));
      const a = hexToRgb(c0);
      const b = hexToRgb(c1);
      return a.map((channel, index) => Math.round(channel + (b[index] - channel) * k)) as Rgb;
    }
  }
  return hexToRgb(stops[stops.length - 1][1]);
}

/** Local brass under a rivet. Top-lip rivets stay in the overhang shadow. */
export function rivetTone(rivet: RingRivet, frameH: number): Rgb {
  if (rivet.group === "top") return TOP_LIP_TONE;
  const fraction = frameH <= 0 ? 0 : rivet.y / frameH;
  return stopColorAt(fraction);
}

export function rodCovers(id: string): boolean {
  return (ROD_COVERS as readonly string[]).includes(id);
}

export type MountGeom = {
  xl: number;
  xr: number;
  xb: number;
  y1: number;
  y2: number;
  hubX: number;
  hubY: number;
  ymid: number;
};

/** Swept plate whose round tabs center on the two middle right-side rivets. */
export function mountGeometry(frameW: number, hubX: number, hubY: number, y1: number, y2: number): MountGeom {
  const { cap, boss, bossHalf } = RING.mount;
  return {
    xl: frameW - RING.run - cap,
    xr: frameW - RING.run + cap,
    xb: hubX + boss,
    y1,
    y2,
    hubX,
    hubY,
    ymid: (y1 + y2) / 2,
  };
}

export function mountPlatePath(g: MountGeom): string {
  const { cap, sweep, bossHalf } = RING.mount;
  const { xl, xr, xb, y1, y2, hubY } = g;
  return [
    `M ${xl} ${y1}`,
    `A ${cap} ${cap} 0 0 1 ${xr} ${y1}`,
    `C ${xr} ${y1 + sweep} ${xb} ${hubY - bossHalf - sweep} ${xb} ${hubY - bossHalf}`,
    `L ${xb} ${hubY + bossHalf}`,
    `C ${xb} ${hubY + bossHalf + sweep} ${xr} ${y2 - sweep} ${xr} ${y2}`,
    `A ${cap} ${cap} 0 0 1 ${xl} ${y2}`,
    "Z",
  ].join(" ");
}

/**
 * Dog-ear blended into the riveted ring as one stamped plate.
 * The fill laps onto the ring so there is no seam. Each end is a concave
 * fillet off the vertical ring edge, then a convex curve into the ear.
 * The stroked edge is only that outer silhouette. It does not close across the ring.
 */
export function earGeometry(frameW: number, ymid: number) {
  const { out, half, bulge, fillet } = RING.ear;
  const y0 = ymid - half;
  const y1 = ymid + half;
  const lap = 8;
  const outer = frameW + out;
  const topFillet = [
    `M ${frameW} ${y0 + fillet}`,
    `C ${frameW} ${y0 + fillet * 0.2} ${frameW + out * 0.35} ${y0} ${frameW + out * 0.72} ${y0 + fillet * 1.6}`,
    `C ${outer} ${y0 + fillet * 2.8} ${outer} ${ymid - bulge - fillet * 0.3} ${outer} ${ymid - bulge}`,
  ];
  const bottomFillet = [
    `L ${outer} ${ymid + bulge}`,
    `C ${outer} ${ymid + bulge + fillet * 0.3} ${outer} ${y1 - fillet * 2.8} ${frameW + out * 0.72} ${y1 - fillet * 1.6}`,
    `C ${frameW + out * 0.35} ${y1} ${frameW} ${y1 - fillet * 0.2} ${frameW} ${y1 - fillet}`,
  ];
  const body = [
    `M ${frameW - lap} ${y0 + fillet}`,
    `L ${frameW} ${y0 + fillet}`,
    ...topFillet.slice(1),
    ...bottomFillet,
    `L ${frameW - lap} ${y1 - fillet}`,
    "Z",
  ].join(" ");
  const edge = [...topFillet, ...bottomFillet].join(" ");
  return { y0, y1, out, body, edge, height: half * 2, straight: bulge * 2, fillet, lap };
}

export function brassStopsXml(height: number): string {
  return BRASS_STOPS.map(([offset, color]) => `<stop offset="${offset}" stop-color="${color}"/>`).join("");
}

export function frameGradientCss(): string {
  const stops = BRASS_STOPS.map(([offset, color]) => `${color} ${(offset * 100).toFixed(1)}%`).join(", ");
  return `linear-gradient(180deg, ${stops})`;
}
