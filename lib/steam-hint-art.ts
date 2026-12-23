/** Approved v4 hint arrows: stage coordinates from the 412×915 mockup, drawn in each fog window. */

export type FogArtKind = "melt" | "reels";

type Point = [number, number];
type TendrilSpot = { at: number; side: number };

const MELT_ORIGIN = { x: 41.6, y: 401.9 };
const REEL_ORIGIN = { x: 50.6, y: 627.8 };

export const MELT_ART_SIZE = { w: 328.8, h: 108.8 };
export const REEL_ART_SIZE = { w: 310.8, h: 258 };

const TENDRIL = {
  departDeg: 24,
  Lb: 11,
  kb: 0.03,
  R0: 8.5,
  tight: 0.42,
  curlSense: 1,
  len: 62,
  w0: 2.3,
  w1: 1,
};

function smooth(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

function shiftPath(d: string, ox: number, oy: number): string {
  const nums = d.match(/-?\d*\.?\d+/g) ?? [];
  let i = 0;
  return d.replace(/-?\d*\.?\d+/g, () => {
    const n = Number(nums[i]);
    const shifted = i % 2 === 0 ? n - ox : n - oy;
    i += 1;
    return shifted.toFixed(2);
  });
}

function cubic(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  return [
    u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
    u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
  ];
}

function sampleShaft(d: string): { p: Point; t: Point; s: number }[] {
  const nums = (d.match(/-?\d*\.?\d+/g) ?? []).map(Number);
  const samples: { p: Point; t: Point; s: number }[] = [];
  let prev: Point = [nums[0] ?? 0, nums[1] ?? 0];
  let length = 0;
  samples.push({ p: prev, t: [1, 0], s: 0 });
  for (let i = 2; i + 5 < nums.length; i += 6) {
    const p0 = prev;
    const p1: Point = [nums[i]!, nums[i + 1]!];
    const p2: Point = [nums[i + 2]!, nums[i + 3]!];
    const p3: Point = [nums[i + 4]!, nums[i + 5]!];
    const steps = 32;
    for (let step = 1; step <= steps; step += 1) {
      const point = cubic(p0, p1, p2, p3, step / steps);
      const dx = point[0] - prev[0];
      const dy = point[1] - prev[1];
      const seg = Math.hypot(dx, dy) || 1;
      length += seg;
      samples.push({ p: point, t: [dx / seg, dy / seg], s: length });
      prev = point;
    }
  }
  return samples;
}

function shaftAt(samples: { p: Point; t: Point; s: number }[], at: number): { origin: Point; tangent: Point } {
  const total = samples[samples.length - 1]?.s ?? 1;
  const target = total * at;
  let best = samples[0]!;
  for (const sample of samples) {
    best = sample;
    if (sample.s >= target) break;
  }
  return { origin: best.p, tangent: best.t };
}

function tendril(origin: Point, tangent: Point, side: number): { p: Point; s: number }[] {
  const out: { p: Point; s: number }[] = [];
  const ds = 0.25;
  let pos: Point = [origin[0], origin[1]];
  let th = Math.atan2(tangent[1], tangent[0]) + side * ((TENDRIL.departDeg * Math.PI) / 180);
  out.push({ p: [pos[0], pos[1]], s: 0 });
  let s = 0;
  while (s < TENDRIL.len) {
    let kap: number;
    if (s < TENDRIL.Lb) kap = side * TENDRIL.kb * smooth(s / (TENDRIL.Lb * 0.6));
    else {
      const u = (s - TENDRIL.Lb) / (TENDRIL.len - TENDRIL.Lb);
      const radius = TENDRIL.R0 * (1 - TENDRIL.tight * u);
      kap = (side * TENDRIL.curlSense) / radius;
    }
    th += kap * ds;
    pos = [pos[0] + Math.cos(th) * ds, pos[1] + Math.sin(th) * ds];
    s += ds;
    out.push({ p: [pos[0], pos[1]], s });
  }
  return out;
}

function ribbon(center: { p: Point; s: number }[]): Point[] {
  const left: Point[] = [];
  const right: Point[] = [];
  const total = center[center.length - 1]?.s || 1;
  for (let i = 0; i < center.length; i += 1) {
    const prev = center[Math.max(0, i - 1)]!.p;
    const next = center[Math.min(center.length - 1, i + 1)]!.p;
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    const u = center[i]!.s / total;
    const width = TENDRIL.w0 + (TENDRIL.w1 - TENDRIL.w0) * Math.pow(u, 1.2);
    const nx = (-dy / len) * (width / 2);
    const ny = (dx / len) * (width / 2);
    left.push([center[i]!.p[0] + nx, center[i]!.p[1] + ny]);
    right.push([center[i]!.p[0] - nx, center[i]!.p[1] - ny]);
  }
  return left.concat(right.reverse());
}

function strokePath(ctx: CanvasRenderingContext2D, d: string, width: number, color: string): void {
  const path = new Path2D(d);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke(path);
}

function fillRibbon(ctx: CanvasRenderingContext2D, points: Point[], fill: string, stroke: string, strokeWidth: number): void {
  if (points.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(points[0]![0], points[0]![1]);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i]![0], points[i]![1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = strokeWidth;
  ctx.lineJoin = "round";
  ctx.stroke();
}

function paintTendrils(ctx: CanvasRenderingContext2D, shaft: string, spots: TendrilSpot[], halo: boolean): void {
  const samples = sampleShaft(shaft);
  for (const spot of spots) {
    const { origin, tangent } = shaftAt(samples, spot.at);
    const poly = ribbon(tendril(origin, tangent, spot.side));
    if (halo) fillRibbon(ctx, poly, "#ffffff", "#ffffff", 2.4);
    else fillRibbon(ctx, poly, "#0a2024", "#0a2024", 0.6);
  }
}

function paintHintText(
  ctx: CanvasRenderingContext2D,
  family: string,
  x: number,
  y: number,
  size: number,
  copy: string,
): void {
  ctx.font = `400 ${size}px ${family}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.letterSpacing = "0.04em";
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = "#ffffff";
  ctx.fillStyle = "#ffffff";
  ctx.lineWidth = 5.1;
  ctx.strokeText(copy, x, y);
  ctx.fillText(copy, x, y);
  ctx.strokeStyle = "#0a2024";
  ctx.fillStyle = "#0a2024";
  ctx.lineWidth = 2.5;
  ctx.strokeText(copy, x, y);
  ctx.fillText(copy, x, y);
}

const MELT_SHAFT = "M 78.00 436.00 C 108.00 451.00 181.00 445.00 256.00 443.00 C 269.26 443.00 281.98 448.27 291.36 457.64 C 299.67 465.96 304.79 476.93 305.81 488.64";
const MELT_HEAD = "M 313.50 471.57 C 310.01 477.76, 307.42 483.29, 305.81 488.64 C 302.49 484.14, 298.18 479.82, 292.81 475.17";

const REEL_LEFT_SHAFT = "M 77.18 663.76 C 76.16 710.79 78.20 756.80 77.18 802.81 C 76.67 823.25 77.18 838.59 77.18 853.92";
const REEL_LEFT_TOP = "M 65.94 678.08 C 71.05 672.97 75.14 666.83 77.18 660.70 C 79.23 666.83 83.32 672.97 88.43 678.08";
const REEL_LEFT_BOT = "M 65.94 839.61 C 71.05 844.72 75.14 850.86 77.18 856.99 C 79.23 850.86 83.32 844.72 88.43 839.61";
const REEL_RIGHT_SHAFT = "M 290.86 663.76 C 289.83 685.23 291.88 710.79 290.86 736.35 C 290.45 746.58 290.86 752.71 290.86 757.82";
const REEL_RIGHT_TOP = "M 279.61 678.08 C 284.72 672.97 288.81 666.83 290.86 660.70 C 292.90 666.83 296.99 672.97 302.10 678.08";
const REEL_RIGHT_BOT = "M 279.61 743.51 C 284.72 748.62 288.81 754.76 290.86 760.89 C 292.90 754.76 296.99 748.62 302.10 743.51";
const REEL_PULL_SHAFT = "M 279.61 830.41 C 318.46 840.63 345.04 805.87 336.86 752.71 C 329.71 709.77 332.77 691.37 343.00 675.01";
const REEL_PULL_HEAD = "M 331.75 683.19 C 335.84 679.10 339.93 676.03 343.00 671.94 C 344.02 678.08 345.04 683.19 348.11 688.30";

function paintArrow(
  ctx: CanvasRenderingContext2D,
  parts: { d: string; w: number }[],
  shaft: string,
  spots: TendrilSpot[],
): void {
  for (const part of parts) strokePath(ctx, part.d, part.w + 2.4, "#ffffff");
  paintTendrils(ctx, shaft, spots, true);
  for (const part of parts) strokePath(ctx, part.d, part.w, "#0a2024");
  paintTendrils(ctx, shaft, spots, false);
}

/** Draw the locked lettering, vine arrows, and the Live Wire glow into the fog art canvas. */
export function paintSteamHintArt(
  ctx: CanvasRenderingContext2D,
  kind: FogArtKind,
  family: string,
  canvasW: number,
  canvasH: number,
): void {
  const ref = kind === "melt" ? MELT_ART_SIZE : REEL_ART_SIZE;
  const scale = Math.min(canvasW / ref.w, canvasH / ref.h);
  ctx.setTransform(scale, 0, 0, scale, (canvasW - ref.w * scale) / 2, (canvasH - ref.h * scale) / 2);
  if (kind === "melt") {
    const glowX = 74.85 - MELT_ORIGIN.x;
    const glowY = 496.75 - MELT_ORIGIN.y;
    const glow = ctx.createRadialGradient(glowX, glowY, 0, glowX, glowY, 17);
    glow.addColorStop(0, "rgba(150,255,90,0.85)");
    glow.addColorStop(0.25, "rgba(120,240,70,0.45)");
    glow.addColorStop(0.6, "rgba(110,220,70,0.16)");
    glow.addColorStop(1, "rgba(110,220,70,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(glowX, glowY, 17, 0, Math.PI * 2);
    ctx.fill();
    const shaft = shiftPath(MELT_SHAFT, MELT_ORIGIN.x, MELT_ORIGIN.y);
    paintArrow(
      ctx,
      [
        { d: shaft, w: 4.0 },
        { d: shiftPath(MELT_HEAD, MELT_ORIGIN.x, MELT_ORIGIN.y), w: 3.8 },
      ],
      shaft,
      [
        { at: 0.12, side: -1 },
        { at: 0.42, side: 1 },
        { at: 0.755, side: -1 },
      ],
    );
    paintHintText(ctx, family, 196 - MELT_ORIGIN.x, 497 - MELT_ORIGIN.y, 28.88, "start there");
    return;
  }
  const left = shiftPath(REEL_LEFT_SHAFT, REEL_ORIGIN.x, REEL_ORIGIN.y);
  paintArrow(
    ctx,
    [
      { d: left, w: 3.68 },
      { d: shiftPath(REEL_LEFT_TOP, REEL_ORIGIN.x, REEL_ORIGIN.y), w: 3.58 },
      { d: shiftPath(REEL_LEFT_BOT, REEL_ORIGIN.x, REEL_ORIGIN.y), w: 3.58 },
    ],
    left,
    [
      { at: 0.33, side: -1 },
      { at: 0.5, side: 1 },
      { at: 0.67, side: -1 },
    ],
  );
  const right = shiftPath(REEL_RIGHT_SHAFT, REEL_ORIGIN.x, REEL_ORIGIN.y);
  paintArrow(
    ctx,
    [
      { d: right, w: 3.68 },
      { d: shiftPath(REEL_RIGHT_TOP, REEL_ORIGIN.x, REEL_ORIGIN.y), w: 3.58 },
      { d: shiftPath(REEL_RIGHT_BOT, REEL_ORIGIN.x, REEL_ORIGIN.y), w: 3.58 },
    ],
    right,
    [
      { at: 0.4, side: -1 },
      { at: 0.62, side: 1 },
    ],
  );
  const pull = shiftPath(REEL_PULL_SHAFT, REEL_ORIGIN.x, REEL_ORIGIN.y);
  paintArrow(
    ctx,
    [
      { d: pull, w: 3.68 },
      { d: shiftPath(REEL_PULL_HEAD, REEL_ORIGIN.x, REEL_ORIGIN.y), w: 3.58 },
    ],
    pull,
    [
      { at: 0.3, side: 1 },
      { at: 0.46, side: -1 },
      { at: 0.62, side: 1 },
    ],
  );
  paintHintText(ctx, family, 183.51 - REEL_ORIGIN.x, 719.99 - REEL_ORIGIN.y, 29.65, "spin these");
  paintHintText(ctx, family, 195.78 - REEL_ORIGIN.x, 836.54 - REEL_ORIGIN.y, 29.65, "pull that");
}
