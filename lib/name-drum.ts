/**
 * Metal-name roller on the melt plate (v6.6-r1).
 *
 * The cutout, weathered drum, and 45° end gears follow the locked B13 render:
 * one chamfered brass hole, a cylinder 1.75× the hole so it tucks behind every
 * lip, and gold bevels whose outer half sits under the brass. The outer plate
 * stays plain brass — the carved scroll lives on the drum, not around the hole.
 * The drum angle is the METAL reel's scroll position, so a drag, flick, snap,
 * tap, pull, or keystep rolls the names and the gears together.
 */

import { METAL_CATALOG } from "@/lib/metals";
import { playReelClick } from "@/lib/reel-click";

export const NAME_DRUM_CUT_W = 212;
export const NAME_DRUM_CUT_H = 46;
/** Cylinder height relative to the hole. The extra tucks behind the lips. */
export const NAME_DRUM_FACE_SCALE = 1.75;
/** Stock wide header the 46px hole has to live in. The live height follows the plate. */
export const NAME_DRUM_STOCK_HEADER = 72;
export const NAME_DRUM_GEAR_TEETH = 16;

/** B13 weather-metal lettering. Copper keeps that ink and gains Gold's catch-light. */
export const NAME_DRUM_INK: Readonly<Record<string, { ink: string; shadow: string }>> = {
  Gold: {
    ink: "#f3cc5e",
    shadow:
      "0 -1px 0 rgba(255,246,200,.95),0 1px 0 #5a3c0e,0 2px 3px rgba(0,0,0,.9),0 0 6px rgba(240,180,50,.35)",
  },
  Silver: {
    ink: "#e8eef4",
    shadow: "0 -1px 0 rgba(255,255,255,.95),0 1px 0 #3a424a,0 2px 3px rgba(0,0,0,.9)",
  },
  Platinum: {
    ink: "#f6fbff",
    shadow: "0 -1px 0 rgba(255,255,255,1),0 1px 0 #4a5864,0 2px 3px rgba(0,0,0,.9)",
  },
  Palladium: {
    ink: "#d6d0c4",
    shadow: "0 -1px 0 rgba(240,234,220,.9),0 1px 0 #3a342c,0 2px 3px rgba(0,0,0,.9)",
  },
  Copper: {
    ink: "#e08a56",
    shadow:
      "0 -1px 0 rgba(255,214,180,.85),0 1px 0 #5a2a10,0 2px 3px rgba(0,0,0,.9),0 0 6px rgba(224,110,48,.42)",
  },
};

/** Side-flourish width on the carved drum, in the B13 scroll's local units. */
export const NAME_DRUM_FLOURISH: Readonly<Record<string, number>> = {
  Gold: 36,
  Silver: 28,
  Copper: 32,
  Platinum: 21,
  Palladium: 16,
};

export function nameDrumInk(name: string): { ink: string; shadow: string } {
  return NAME_DRUM_INK[name] ?? NAME_DRUM_INK.Silver;
}

export function nameDrumMod(value: number, count: number): number {
  if (count <= 0) return 0;
  return ((value % count) + count) % count;
}

/**
 * Top of name `index` as a fraction of the hole height.
 * At an integer position the facing name sits at -37.5%, which is the 1.75×
 * cylinder centered in the hole.
 */
export function nameDrumCellTop(index: number, position: number): number {
  return (1 - NAME_DRUM_FACE_SCALE) / 2 + (index - position) * NAME_DRUM_FACE_SCALE;
}

/** Unwrapped indexes whose cylinders cover the hole, plus one name of bleed. */
export function nameDrumWindowIndices(position: number): number[] {
  const start = Math.floor(position) - 1;
  return [start, start + 1, start + 2, start + 3];
}

/**
 * Gear angle. One trip through the catalog is one revolution, opposite the
 * name-track sign so the teeth travel with the drum surface.
 */
export function nameDrumGearRadians(position: number, count: number): number {
  if (!(count > 0) || position === 0) return 0;
  return -(position / count) * Math.PI * 2;
}

export function nameDrumGearDegrees(position: number, count: number): number {
  return (nameDrumGearRadians(position, count) * 180) / Math.PI;
}

/** True when the roll crosses a half-stop. Integer stops belong to the reel's own tick. */
export function nameDrumHalfStopCrossed(previous: number, next: number): boolean {
  if (!Number.isFinite(previous) || !Number.isFinite(next) || previous === next) return false;
  const dir = next > previous ? 1 : -1;
  let cursor = dir > 0 ? Math.floor(previous + 0.5) + 0.5 : Math.ceil(previous - 0.5) - 0.5;
  if ((cursor - previous) * dir <= 1e-9) cursor += dir;
  for (let step = 0; step < 64; step += 1) {
    if ((cursor - next) * dir > 1e-9) return false;
    if ((cursor - previous) * dir > 1e-9) return true;
    cursor += dir;
  }
  return false;
}

export type NameDrumDrive = { position: number; velocity: number };

const REST_DRIVE: NameDrumDrive = { position: 0, velocity: 0 };
let drive: NameDrumDrive = REST_DRIVE;
const listeners = new Set<() => void>();
let lastMotion: number | null = null;

export function readNameDrum(): NameDrumDrive {
  return drive;
}

export function readNameDrumServer(): NameDrumDrive {
  return REST_DRIVE;
}

export function publishNameDrum(position: number, velocity: number): void {
  if (drive.position === position && drive.velocity === velocity) return;
  drive = { position, velocity };
  for (const listener of listeners) listener();
}

export function subscribeNameDrum(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * A dull pawl tick on the reels channel, and only on a half-stop.
 * The reel already ticks the integers, and playReelClick drops anything
 * inside its gap, so the two do not stack.
 */
export function noteNameDrumMotion(position: number, play: () => void = playNameDrumTick): void {
  const previous = lastMotion;
  lastMotion = position;
  if (previous === null || !nameDrumHalfStopCrossed(previous, position)) return;
  play();
}

export function playNameDrumTick(): void {
  playReelClick(false, true);
}

export function resetNameDrumForTests(): void {
  drive = REST_DRIVE;
  listeners.clear();
  lastMotion = null;
}

const ROOT_FONT = 16;

export function nameDrumColumn(viewport: number): number {
  return Math.min(viewport, 390) - 2 * 0.85 * ROOT_FONT;
}

/** Melt-heading min-height. At the 390px cap this is the stock ~72px header. */
export function nameDrumHeaderHeight(viewport: number): number {
  return (nameDrumColumn(viewport) * 58.25) / 292.8;
}

export type NameDrumBox = { left: number; top: number; right: number; bottom: number };

export type NameDrumLayout = {
  plateW: number;
  header: number;
  cut: NameDrumBox;
  screwLeft: NameDrumBox;
  screwRight: NameDrumBox;
  tag: NameDrumBox;
};

/** Where the centered 212×46 hole sits on the current plate, in plate pixels. */
export function nameDrumLayout(viewport: number): NameDrumLayout {
  const column = nameDrumColumn(viewport);
  const plateW = column - 2 * 0.9 * ROOT_FONT;
  const innerW = plateW - 2 * 0.6 * ROOT_FONT;
  const header = nameDrumHeaderHeight(viewport);
  const platePadTop = 8;
  const left = 0.6 * ROOT_FONT + (innerW - NAME_DRUM_CUT_W) / 2;
  const top = platePadTop + (header - NAME_DRUM_CUT_H) / 2;
  const cut = { left, top, right: left + NAME_DRUM_CUT_W, bottom: top + NAME_DRUM_CUT_H };
  const washer = 17.5;
  const box = 21;
  const visualInset = 3.5 + (box - washer) / 2;
  const screwLeft = {
    left: visualInset,
    top: visualInset,
    right: visualInset + washer,
    bottom: visualInset + washer,
  };
  const screwRight = {
    left: plateW - visualInset - washer,
    top: visualInset,
    right: plateW - visualInset,
    bottom: visualInset + washer,
  };
  const headingBottom = platePadTop + header;
  const tagTop = headingBottom - 2;
  const tag = { left: plateW / 2 - 70, top: tagTop, right: plateW / 2 + 70, bottom: tagTop + 20 };
  return { plateW, header, cut, screwLeft, screwRight, tag };
}

export function nameDrumBoxesOverlap(a: NameDrumBox, b: NameDrumBox): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

const scrollCache = new Map<string, string>();

/** Carved scroll baked into the drum face. simple rim, large cylinder, from the B13 sheet. */
export function nameDrumScrollSvg(name: string): string {
  const cached = scrollCache.get(name);
  if (cached) return cached;
  const side = NAME_DRUM_FLOURISH[name] ?? 22;
  const sx = side / 32;
  const flourish = (stroke: string, width: number, fill: string, pin: string) => {
    const thin = Math.max(0.55, width - 0.25);
    return `<g fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"><g transform="scale(${sx} 1)"><path d="M4 11.6 C10 9.2 15.2 11 15.2 16.2 C15.2 21.2 8 22 8 26.4 C8 30.2 13.2 31.6 16.8 28.8"/><path d="M5.4 14.8 C8.6 13.2 10.4 15.6 8.2 17.2 C6.6 18.2 5 16.4 5.4 14.8Z" fill="${fill}" stroke-width="${thin}"/><path d="M12 16.4 C16 13.6 19.2 16.4 16.8 19 C14.8 20.6 11.8 18.8 12 16.4Z" fill="${fill}" stroke-width="${thin}"/><circle cx="8.4" cy="21.6" r="1.1" fill="${pin}" stroke="none"/><path d="M13.6 26 C16.8 24 19.6 25.8 18.2 28.4"/></g></g>`;
  };
  const yOff = 14.5;
  const arch = (y: number, amp: number) => {
    let d = `M5 ${y.toFixed(1)}`;
    for (let x = 5; x < 171; x += 10.5) {
      d += ` C${(x + 3.2).toFixed(1)} ${(y - amp).toFixed(1)} ${(x + 7.3).toFixed(1)} ${(y - amp).toFixed(1)} ${(x + 10.5).toFixed(1)} ${y.toFixed(1)}`;
    }
    return d;
  };
  const rims = (stroke: string, width: number) =>
    `<g fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"><path d="${arch(2.1, 1.3)}"/><path d="${arch(36.9, -1.3)}"/></g>`;
  const hiF = flourish("rgba(214,196,160,.7)", 0.7, "rgba(214,196,160,.28)", "rgba(214,196,160,.75)");
  const engF = flourish("rgba(8,6,4,.9)", 0.9, "rgba(8,6,4,.45)", "rgba(10,8,6,.95)");
  const hiR = rims("rgba(214,196,160,.7)", 0.6);
  const engR = rims("rgba(8,6,4,.85)", 0.75);
  const mid = ` translate(0 ${yOff.toFixed(1)})`;
  const svg = `<svg class="name-drum-etch" viewBox="0 0 176 68" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true"><g transform="translate(.45 .5)${mid}">${hiR}${hiF}</g><g transform="${mid.trim()}">${engR}${engF}</g><g transform="translate(176 0) scale(-1 1)"><g transform="translate(.45 .5)${mid}">${hiF}</g><g transform="${mid.trim()}">${engF}</g></g></svg>`;
  scrollCache.set(name, svg);
  return svg;
}

export function nameDrumGearMetrics(): { viewW: number; viewH: number } {
  const rW = 34;
  const rN = 11.5;
  const tipR = rN + -0.06 * (rW - rN);
  const apexX = -(tipR + 12);
  return { viewW: apexX + rW + 0.3, viewH: 78 };
}

/** 45° gold bevel. `phase` rolls the teeth about the drum axis. The right end is mirrored. */
export function nameDrumGearSvg(side: "l" | "r", phase: number): string {
  const cy = 39;
  const rW = 34;
  const rN = 11.5;
  const tipR = rN + -0.06 * (rW - rN);
  const tuck = 12;
  const apexX = -(tipR + tuck);
  const { viewW, viewH } = nameDrumGearMetrics();
  const q = (value: number) => (+value).toFixed(2);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const hex = (r: number, g: number, b: number) =>
    `#${[r, g, b].map((channel) => Math.round(Math.max(0, Math.min(255, channel))).toString(16).padStart(2, "0")).join("")}`;
  const gold = (lit: number, fade = 1) => {
    const t = Math.max(0, Math.min(1, lit)) * Math.max(0.12, Math.min(1, fade));
    const stops: ReadonlyArray<readonly [number, number, number]> = [
      [18, 10, 5],
      [48, 28, 10],
      [90, 58, 16],
      [154, 106, 32],
      [216, 170, 70],
      [255, 241, 192],
    ];
    const x = t * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(x));
    const f = x - i;
    return hex(
      lerp(stops[i][0], stops[i + 1][0], f),
      lerp(stops[i][1], stops[i + 1][1], f),
      lerp(stops[i][2], stops[i + 1][2], f),
    );
  };
  const light = { x: -0.08, y: -0.55, z: 0.83 };
  const lightLen = Math.hypot(light.x, light.y, light.z);
  light.x /= lightLen;
  light.y /= lightLen;
  light.z /= lightLen;
  const lit = (normal: { x: number; y: number; z: number }, tilt = 0) =>
    Math.pow(Math.max(0, normal.x * light.x + normal.y * light.y + normal.z * light.z + tilt), 0.85);
  const fadeLip = (y: number) => {
    const t = Math.abs(y - cy) / rW;
    return t < 0.95 ? 1 : Math.max(0.35, 1 - (t - 0.95) / 0.25);
  };
  const fadeZ = (z: number, radius: number) => Math.max(0.22, Math.min(1, 0.42 + 0.58 * (z / Math.max(1, radius) + 0.08)));

  const drumPt = (phi: number, s: number) => {
    const radius = lerp(rN, rW, s);
    return {
      x: apexX + radius,
      y: cy + radius * Math.sin(phi),
      z: radius * Math.cos(phi),
      r: radius,
    };
  };
  const drumN = (phi: number) => {
    const length = Math.hypot(-1, Math.sin(phi), Math.cos(phi)) || 1;
    return { x: -1 / length, y: Math.sin(phi) / length, z: Math.cos(phi) / length };
  };
  const ring = (s: number, from: number, to: number, steps: number) => {
    const points = [];
    for (let i = 0; i <= steps; i += 1) points.push(drumPt(from + (to - from) * (i / steps), s));
    return points;
  };

  const parts: { z: number; svg: string }[] = [];
  {
    const a = ring(1, -1.45, 1.45, 28);
    const b = ring(0, 1.45, -1.45, 28);
    const d = `M${[...a, ...b].map((point) => `${q(point.x)},${q(point.y)}`).join(" L")} Z`;
    parts.push({ z: -8, svg: `<path d="${d}" fill="${gold(0.42, 0.95)}" stroke="#5a3c10" stroke-width="0.45"/>` });
  }
  {
    const a = ring(1, -1.5, 1.5, 28);
    const b = a.map((point) => ({ ...point, x: point.x + 0.7 }));
    const d = `M${a.map((point) => `${q(point.x)},${q(point.y)}`).join(" L")} L${[...b].reverse().map((point) => `${q(point.x)},${q(point.y)}`).join(" L")} Z`;
    parts.push({ z: -6, svg: `<path d="${d}" fill="${gold(0.62, 0.95)}" stroke="${gold(0.4, 0.9)}" stroke-width="0.35"/>` });
  }
  {
    const a = ring(0, -1.4, 1.4, 24);
    const b = ring(0.1, 1.4, -1.4, 24);
    const d = `M${[...a, ...b].map((point) => `${q(point.x)},${q(point.y)}`).join(" L")} Z`;
    parts.push({ z: -5, svg: `<path d="${d}" fill="${gold(0.7, 0.95)}" stroke="${gold(0.45, 0.9)}" stroke-width="0.4"/>` });
  }
  {
    const topW = drumPt(-Math.PI / 2, 1);
    const topN = drumPt(-Math.PI / 2, 0);
    const botW = drumPt(Math.PI / 2, 1);
    const botN = drumPt(Math.PI / 2, 0);
    parts.push({
      z: 20,
      svg:
        `<path d="M${q(topW.x)},${q(topW.y)} L${q(topN.x)},${q(topN.y)}" fill="none" stroke="${gold(0.75, 0.55)}" stroke-width="0.35" stroke-linecap="round"/>` +
        `<path d="M${q(botW.x)},${q(botW.y)} L${q(botN.x)},${q(botN.y)}" fill="none" stroke="${gold(0.5, 0.55)}" stroke-width="0.35" stroke-linecap="round"/>`,
    });
  }

  const toothStep = (Math.PI * 2) / NAME_DRUM_GEAR_TEETH;
  for (let i = 0; i < NAME_DRUM_GEAR_TEETH; i += 1) {
    const mid = -Math.PI + (i + 0.5) * toothStep + phase;
    if (Math.cos(mid) < -0.12) continue;
    const halfRoot = toothStep * 0.36;
    const halfTip = toothStep * 0.16;
    const tip = drumPt(mid, -0.06);
    const p00 = drumPt(mid - halfTip, 0.02);
    const p01 = drumPt(mid - halfRoot, 0.99);
    const p10 = drumPt(mid + halfTip, 0.02);
    const p11 = drumPt(mid + halfRoot, 0.99);
    const pm0 = drumPt(mid, 0.02);
    const pm1 = drumPt(mid, 0.99);
    const z = (p01.z + p11.z + tip.z) / 3;
    const fade = (0.7 + 0.3 * fadeZ(z, rW)) * fadeLip((p01.y + p11.y) / 2);
    const normal = drumN(mid);
    const dHi = `M${q(tip.x)},${q(tip.y)} L${q(p00.x)},${q(p00.y)} L${q(pm0.x)},${q(pm0.y)} L${q(pm1.x)},${q(pm1.y)} L${q(p01.x)},${q(p01.y)} Z`;
    const dLo = `M${q(tip.x)},${q(tip.y)} L${q(pm0.x)},${q(pm0.y)} L${q(pm1.x)},${q(pm1.y)} L${q(p11.x)},${q(p11.y)} L${q(p10.x)},${q(p10.y)} Z`;
    parts.push({
      z,
      svg:
        `<path d="${dLo}" fill="${gold(lit(normal, -0.16) * 0.55 + 0.08, fade)}" stroke="#3a240c" stroke-width="0.22" stroke-linejoin="round"/>` +
        `<path d="${dHi}" fill="${gold(lit(normal, 0.14) * 0.72 + 0.22, fade)}" stroke="#7a5014" stroke-width="0.22" stroke-linejoin="round"/>` +
        `<path d="M${q(tip.x)},${q(tip.y)} L${q(pm1.x)},${q(pm1.y)}" fill="none" stroke="${gold(0.96, fade)}" stroke-width="0.4" stroke-linecap="round"/>`,
    });
  }

  parts.sort((a, b) => a.z - b.z);
  const flip = side === "r" ? ` transform="translate(${q(viewW)} 0) scale(-1 1)"` : "";
  return `<svg viewBox="0 0 ${q(viewW)} ${viewH}" width="${viewW.toFixed(1)}" height="${viewH}" aria-hidden="true"><g${flip}>${parts.map((part) => part.svg).join("")}</g></svg>`;
}

/** Catalog order the METAL reel uses, so a test can walk every face. */
export const NAME_DRUM_METALS: readonly string[] = METAL_CATALOG.map((metal) => metal.name);
