/** Approved hint arrows: stage coordinates from the 412×915 mockup, drawn in each fog window. */

export type FogArtKind = "melt" | "reels";

const MELT_ORIGIN = { x: 41.6, y: 401.9 };
const REEL_ORIGIN = { x: 50.6, y: 627.8 };

export const MELT_ART_SIZE = { w: 328.8, h: 108.8 };
export const REEL_ART_SIZE = { w: 310.8, h: 258 };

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

function strokePath(ctx: CanvasRenderingContext2D, d: string, width: number, color: string): void {
  const path = new Path2D(d);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke(path);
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

const MELT_SHAFT =
  "M 78.00 429.00 C 108.00 444.00 190.00 437.00 265.00 435.00 C 276.40 435.00 287.34 439.53 295.41 447.59 C 303.47 455.66 308.00 466.60 308.00 478.00 C 308.00 484.03 306.73 489.98 304.28 495.49";
const MELT_HEAD = "M 319.13 484.08 C 313.12 487.89, 308.23 491.53, 304.28 495.49 C 303.48 489.96, 301.73 484.11, 299.19 477.47";

const REEL_LEFT_SHAFT = "M 77.18 663.76 C 76.16 710.79 78.20 756.80 77.18 802.81 C 76.67 823.25 77.18 838.59 77.18 853.92";
const REEL_LEFT_TOP = "M 65.94 678.08 C 71.05 672.97 75.14 666.83 77.18 660.70 C 79.23 666.83 83.32 672.97 88.43 678.08";
const REEL_LEFT_BOT = "M 65.94 839.61 C 71.05 844.72 75.14 850.86 77.18 856.99 C 79.23 850.86 83.32 844.72 88.43 839.61";
const REEL_RIGHT_SHAFT = "M 290.86 663.76 C 289.83 685.23 291.88 710.79 290.86 736.35 C 290.45 746.58 290.86 752.71 290.86 757.82";
const REEL_RIGHT_TOP = "M 279.61 678.08 C 284.72 672.97 288.81 666.83 290.86 660.70 C 292.90 666.83 296.99 672.97 302.10 678.08";
const REEL_RIGHT_BOT = "M 279.61 743.51 C 284.72 748.62 288.81 754.76 290.86 760.89 C 292.90 754.76 296.99 748.62 302.10 743.51";
const REEL_PULL_SHAFT = "M 279.61 830.41 C 318.46 840.63 345.04 805.87 336.86 752.71 C 329.71 709.77 332.77 691.37 343.00 675.01";
const REEL_PULL_HEAD = "M 331.75 683.19 C 335.84 679.10 339.93 676.03 343.00 671.94 C 344.02 678.08 345.04 683.19 348.11 688.30";

function paintArrow(ctx: CanvasRenderingContext2D, parts: { d: string; w: number }[]): void {
  for (const part of parts) strokePath(ctx, part.d, part.w + 2.4, "#ffffff");
  for (const part of parts) strokePath(ctx, part.d, part.w, "#0a2024");
}

/** Draw the locked lettering, clean arrows, and the Live Wire glow into the fog art canvas. */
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
    paintArrow(ctx, [
      { d: shiftPath(MELT_SHAFT, MELT_ORIGIN.x, MELT_ORIGIN.y), w: 4.0 },
      { d: shiftPath(MELT_HEAD, MELT_ORIGIN.x, MELT_ORIGIN.y), w: 3.8 },
    ]);
    paintHintText(ctx, family, 196 - MELT_ORIGIN.x, 484 - MELT_ORIGIN.y, 28.88, "start there");
    return;
  }
  paintArrow(ctx, [
    { d: shiftPath(REEL_LEFT_SHAFT, REEL_ORIGIN.x, REEL_ORIGIN.y), w: 3.68 },
    { d: shiftPath(REEL_LEFT_TOP, REEL_ORIGIN.x, REEL_ORIGIN.y), w: 3.58 },
    { d: shiftPath(REEL_LEFT_BOT, REEL_ORIGIN.x, REEL_ORIGIN.y), w: 3.58 },
  ]);
  paintArrow(ctx, [
    { d: shiftPath(REEL_RIGHT_SHAFT, REEL_ORIGIN.x, REEL_ORIGIN.y), w: 3.68 },
    { d: shiftPath(REEL_RIGHT_TOP, REEL_ORIGIN.x, REEL_ORIGIN.y), w: 3.58 },
    { d: shiftPath(REEL_RIGHT_BOT, REEL_ORIGIN.x, REEL_ORIGIN.y), w: 3.58 },
  ]);
  paintArrow(ctx, [
    { d: shiftPath(REEL_PULL_SHAFT, REEL_ORIGIN.x, REEL_ORIGIN.y), w: 3.68 },
    { d: shiftPath(REEL_PULL_HEAD, REEL_ORIGIN.x, REEL_ORIGIN.y), w: 3.58 },
  ]);
  paintHintText(ctx, family, 183.51 - REEL_ORIGIN.x, 719.99 - REEL_ORIGIN.y, 29.65, "spin these");
  paintHintText(ctx, family, 195.78 - REEL_ORIGIN.x, 836.54 - REEL_ORIGIN.y, 29.65, "pull that");
}
