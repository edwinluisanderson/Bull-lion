/**
 * Sphere-mapped PULL/SAVE lettering from the approved ball-spin mockup.
 * Projection, masks, and spin curves follow ball-spin-v1.html.
 */

import { BALL_GLYPHS } from "@/lib/ball-glyphs";
import { legendRoll } from "@/lib/lever-motion";

const SIZE = 39.0;
const SPHERE_R = 46;
const NUDGE_X = 1.25;
const NUDGE_Y = 1.0;
const TW = 2048;
const TH = 512;
const LAT0 = -0.75;
const LAT1 = 0.75;
export const BALL_LEGEND_PX = 288;

type Glyph = { adv: number; c: number[][][] };

function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}
function smooth(t: number) {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
}

function wordContours(word: string) {
  const s = SIZE / 1000;
  const contours: { x: number; y: number }[][] = [];
  let x = 0;
  for (const ch of word) {
    const g = (BALL_GLYPHS as Record<string, Glyph>)[ch];
    for (const c of g.c) contours.push(c.map(([px, py]) => ({ x: px * s + x, y: py * s })));
    x += g.adv * s;
  }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const c of contours) for (const p of c) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  return contours.map((c) => c.map((p) => ({
    lon: (p.x - cx) / SPHERE_R + NUDGE_X / SPHERE_R,
    lat: (p.y - cy) / SPHERE_R - NUDGE_Y / SPHERE_R,
  })));
}

const WORDS = { PULL: wordContours("PULL"), SAVE: wordContours("SAVE") };

function lonToU(lon: number) { return (lon + Math.PI) / (2 * Math.PI) * TW; }
function latToV(lat: number) { return (LAT1 - lat) / (LAT1 - LAT0) * TH; }

function makeMask(word: "PULL" | "SAVE") {
  const c = document.createElement("canvas");
  c.width = TW; c.height = TH;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("ball mask");
  const draw = ctx;
  ctx.clearRect(0, 0, TW, TH);
  const contours = WORDS[word];
  function trace() {
    draw.beginPath();
    for (const cont of contours) {
      cont.forEach((p, i) => {
        const u = lonToU(p.lon), v = latToV(p.lat);
        if (i === 0) draw.moveTo(u, v); else draw.lineTo(u, v);
      });
      draw.closePath();
    }
  }
  const pxPerUnitLon = TW / (2 * Math.PI * SPHERE_R);
  const pxPerUnitLat = TH / (LAT1 - LAT0) / SPHERE_R;
  ctx.save();
  trace();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.lineWidth = 6 * (pxPerUnitLon + pxPerUnitLat) / 2;
  ctx.strokeStyle = "rgba(42, 3, 6, 0.9)";
  ctx.stroke();
  ctx.restore();
  trace();
  const grad = ctx.createLinearGradient(0, latToV(0.28), 0, latToV(-0.28));
  grad.addColorStop(0, "#fff4d2");
  grad.addColorStop(0.55, "#f3d488");
  grad.addColorStop(1, "#c4963e");
  ctx.fillStyle = grad;
  ctx.fill("nonzero");
  return ctx.getImageData(0, 0, TW, TH);
}

let MASKS: { PULL: ImageData; SAVE: ImageData } | null = null;
let OCC: { PULL: Uint8Array; SAVE: Uint8Array } | null = null;
let LAT_BAND: { min: number; max: number } | null = null;
let GEOM: { key: string; lon: Float32Array; lat: Float32Array; on: Uint8Array } | null = null;
let FRAME: ImageData | null = null;

function latBand(occ: Uint8Array) {
  let min = TH;
  let max = 0;
  for (let y = 0; y < TH; y++) {
    for (let x = 0; x < TW; x++) {
      if (!occ[y * TW + x]) continue;
      if (y < min) min = y;
      if (y > max) max = y;
      break;
    }
  }
  const latMax = LAT1 - (min / TH) * (LAT1 - LAT0);
  const latMin = LAT1 - ((max + 1) / TH) * (LAT1 - LAT0);
  return { min: latMin, max: latMax };
}

function maskOccupancy(mask: ImageData) {
  const occ = new Uint8Array(TW * TH);
  const d = mask.data;
  for (let y = 0; y < TH; y++) {
    for (let x = 0; x < TW; x++) {
      if (d[(y * TW + x) * 4 + 3]! > 0) occ[y * TW + x] = 1;
    }
  }
  const wide = new Uint8Array(TW * TH);
  for (let y = 0; y < TH; y++) {
    for (let x = 0; x < TW; x++) {
      let hit = 0;
      for (let oy = -1; oy <= 1 && !hit; oy++) {
        const yy = y + oy;
        if (yy < 0 || yy >= TH) continue;
        for (let ox = -1; ox <= 1; ox++) {
          const xx = (x + ox + TW) % TW;
          if (occ[yy * TW + xx]) {
            hit = 1;
            break;
          }
        }
      }
      wide[y * TW + x] = hit;
    }
  }
  return wide;
}

const TAU = Math.PI * 2;

function wrapLon(lon: number) {
  let L = lon % TAU;
  if (L < -Math.PI) L += TAU;
  if (L >= Math.PI) L -= TAU;
  return L;
}

export type BallLegendOpts = {
  spin: number;
  blur: number;
  roll: number;
  pullAlpha: number;
  saveAlpha: number;
  pullLon?: number;
  saveLon?: number;
};

export function drawBallLegend(canvas: HTMLCanvasElement, opts: BallLegendOpts) {
  if (!MASKS) {
    MASKS = { PULL: makeMask("PULL"), SAVE: makeMask("SAVE") };
    OCC = { PULL: maskOccupancy(MASKS.PULL), SAVE: maskOccupancy(MASKS.SAVE) };
    const pullBand = latBand(OCC.PULL);
    const saveBand = latBand(OCC.SAVE);
    LAT_BAND = { min: Math.min(pullBand.min, saveBand.min), max: Math.max(pullBand.max, saveBand.max) };
  }
  const lctx = canvas.getContext("2d");
  if (!lctx) return;
  const OUT = BALL_LEGEND_PX;
  if (!FRAME || FRAME.width !== OUT) FRAME = lctx.createImageData(OUT, OUT);
  const img = FRAME;
  const data = img.data;
  data.fill(0);
  const roll = legendRoll(opts.roll);
  const cx = OUT / 2, cy = OUT / 2;
  const ballR = OUT / 2;
  const sphereR = ballR * (SPHERE_R / 50);
  const clipR = ballR * (48 / 50);
  const blur = opts.blur || 0;
  const samples = blur > 0.01 ? 9 : 1;
  const pullOn = opts.pullAlpha > 0.01;
  const saveOn = opts.saveAlpha > 0.01;
  if (!pullOn && !saveOn) {
    lctx.putImageData(img, 0, 0);
    void sphereR;
    return;
  }

  const pullMask = MASKS.PULL.data;
  const saveMask = MASKS.SAVE.data;
  const pullOcc = OCC!.PULL;
  const saveOcc = OCC!.SAVE;
  const pullLon = opts.pullLon || 0;
  const saveLon = opts.saveLon || 0;
  const pullAlpha = opts.pullAlpha;
  const saveAlpha = opts.saveAlpha;

  function ink(mask: Uint8ClampedArray, occ: Uint8Array, lon: number, lat: number, out: Float64Array) {
    const L = wrapLon(lon);
    const u = lonToU(L);
    const v = latToV(lat);
    if (v < 0 || v >= TH - 1) {
      out[0] = 0;
      out[1] = 0;
      out[2] = 0;
      out[3] = 0;
      return;
    }
    const y0 = Math.floor(v);
    const fx = u - Math.floor(u);
    const fy = v - y0;
    const x0 = ((Math.floor(u) % TW) + TW) % TW;
    const x1 = (x0 + 1) % TW;
    const y1 = y0 + 1 < TH ? y0 + 1 : TH - 1;
    if (!occ[y0 * TW + x0] && !occ[y0 * TW + x1] && !occ[y1 * TW + x0] && !occ[y1 * TW + x1]) {
      out[0] = 0;
      out[1] = 0;
      out[2] = 0;
      out[3] = 0;
      return;
    }
    const i00 = (y0 * TW + x0) * 4;
    const i10 = (y0 * TW + x1) * 4;
    const i01 = (y1 * TW + x0) * 4;
    const i11 = (y1 * TW + x1) * 4;
    const w00 = (1 - fx) * (1 - fy);
    const w10 = fx * (1 - fy);
    const w01 = (1 - fx) * fy;
    const w11 = fx * fy;
    out[0] = mask[i00]! * w00 + mask[i10]! * w10 + mask[i01]! * w01 + mask[i11]! * w11;
    out[1] = mask[i00 + 1]! * w00 + mask[i10 + 1]! * w10 + mask[i01 + 1]! * w01 + mask[i11 + 1]! * w11;
    out[2] = mask[i00 + 2]! * w00 + mask[i10 + 2]! * w10 + mask[i01 + 2]! * w01 + mask[i11 + 2]! * w11;
    out[3] = mask[i00 + 3]! * w00 + mask[i10 + 3]! * w10 + mask[i01 + 3]! * w01 + mask[i11 + 3]! * w11;
  }

  const pullPx = new Float64Array(4);
  const savePx = new Float64Array(4);
  const geomKey = `${roll.shift.toFixed(3)}:${roll.scaleY.toFixed(4)}`;
  if (!GEOM || GEOM.key !== geomKey) {
    const lon = new Float32Array(OUT * OUT);
    const lat = new Float32Array(OUT * OUT);
    const on = new Uint8Array(OUT * OUT);
    for (let y = 0; y < OUT; y++) {
      for (let x = 0; x < OUT; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        if (dx * dx + dy * dy > clipR * clipR) continue;
        const vx = dx / ballR * 50;
        const vy = dy / ballR * 50;
        const sy = (vy - roll.shift) / roll.scaleY;
        const nx = vx / SPHERE_R;
        const ny = -sy / SPHERE_R;
        const rr = nx * nx + ny * ny;
        if (rr >= 1) continue;
        const nz = Math.sqrt(1 - rr);
        const i = y * OUT + x;
        lon[i] = Math.atan2(nx, nz);
        lat[i] = Math.asin(clamp(ny, -1, 1));
        on[i] = 1;
      }
    }
    GEOM = { key: geomKey, lon, lat, on };
  }

  for (let y = 0; y < OUT; y++) {
    for (let x = 0; x < OUT; x++) {
      const gi = y * OUT + x;
      if (!GEOM.on[gi]) continue;
      const lon = GEOM.lon[gi]!;
      const lat = GEOM.lat[gi]!;
      if (LAT_BAND && (lat < LAT_BAND.min || lat > LAT_BAND.max)) continue;
      let acc0 = 0, acc1 = 0, acc2 = 0, acc3 = 0;
      for (let s = 0; s < samples; s++) {
        const off = samples === 1 ? 0 : (s / (samples - 1) - 0.5) * 2 * blur;
        const spin = opts.spin + off;
        let col0 = 0, col1 = 0, col2 = 0, col3 = 0;
        if (pullOn) {
          ink(pullMask, pullOcc, lon - spin - pullLon, lat, pullPx);
          const a = pullPx[3]! / 255 * pullAlpha;
          col0 = pullPx[0]!;
          col1 = pullPx[1]!;
          col2 = pullPx[2]!;
          col3 = a * 255;
        }
        if (saveOn) {
          ink(saveMask, saveOcc, lon - spin - saveLon, lat, savePx);
          const a = savePx[3]! / 255 * saveAlpha;
          const oa = a + (col3 / 255) * (1 - a);
          if (oa > 0) {
            col0 = (savePx[0]! * a + col0 * (col3 / 255) * (1 - a)) / oa;
            col1 = (savePx[1]! * a + col1 * (col3 / 255) * (1 - a)) / oa;
            col2 = (savePx[2]! * a + col2 * (col3 / 255) * (1 - a)) / oa;
            col3 = oa * 255;
          }
        }
        acc0 += col0;
        acc1 += col1;
        acc2 += col2;
        acc3 += col3;
      }
      const i = (y * OUT + x) * 4;
      data[i] = acc0 / samples;
      data[i + 1] = acc1 / samples;
      data[i + 2] = acc2 / samples;
      data[i + 3] = acc3 / samples * roll.opacity;
    }
  }
  lctx.putImageData(img, 0, 0);
  void sphereR;
}

export const BALL_SPIN_MS = 1900;
/** Reverse spin uses the same slower glide so blue returns to red through purple. */
export const BALL_SAVE_SPIN_MS = 1900;

function spinEaseA(t: number) {
  t = clamp(t, 0, 1);
  if (t < 0.38) {
    const u = t / 0.38;
    return 0.58 * (u * u);
  }
  const u = (t - 0.38) / 0.62;
  return 0.58 + 0.42 * (1 - (1 - u) ** 3);
}
function spinSpeedA(t: number) {
  const d = 0.002;
  return (spinEaseA(t + d) - spinEaseA(t - d)) / (2 * d);
}
function spinEaseB(t: number) {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
}

export type BallSpinState = {
  blue: number;
  spin: number;
  blur: number;
  pullAlpha: number;
  saveAlpha: number;
  pullLon: number;
  saveLon: number;
  word: "PULL" | "SAVE" | "";
};

/** PULL to SAVE. `t` is 0..1 across the 1.90 s spin. */
export function ballSpinToSave(t: number): BallSpinState {
  if (t <= 0) return { blue: 0, spin: 0, blur: 0, pullAlpha: 1, saveAlpha: 0, pullLon: 0, saveLon: Math.PI, word: "PULL" };
  if (t >= 1) return { blue: 1, spin: 0, blur: 0, pullAlpha: 0, saveAlpha: 1, pullLon: 0, saveLon: 0, word: "SAVE" };
  const e = spinEaseA(t);
  const angle = e * Math.PI * 3;
  const spd = spinSpeedA(t);
  const pullAlpha = angle < Math.PI * 0.92 ? 1 : 0;
  const saveAlpha = angle > Math.PI * 2.35 ? 1 : 0;
  const wrapping = pullAlpha > 0 || saveAlpha > 0;
  return {
    blue: smooth((t - 0.08) / 0.5),
    spin: angle,
    blur: wrapping ? 0 : clamp(spd * 0.12, 0, 0.18),
    pullAlpha,
    saveAlpha,
    pullLon: 0,
    saveLon: Math.PI,
    word: pullAlpha || saveAlpha ? (saveAlpha ? "SAVE" : "PULL") : "",
  };
}

/** SAVE to PULL. `t` is 0..1 across the spin. */
export function ballSpinToPull(t: number): BallSpinState {
  if (t <= 0) return { blue: 1, spin: 0, blur: 0, pullAlpha: 0, saveAlpha: 1, pullLon: Math.PI, saveLon: 0, word: "SAVE" };
  if (t >= 1) return { blue: 0, spin: 0, blur: 0, pullAlpha: 1, saveAlpha: 0, pullLon: 0, saveLon: 0, word: "PULL" };
  const e = spinEaseB(t);
  const angle = e * Math.PI * 3;
  const spd = Math.sin(Math.PI * t);
  const saveAlpha = angle < Math.PI * 0.95 ? 1 : 0;
  const pullAlpha = angle > Math.PI * 2.35 ? 1 : 0;
  const wrapping = pullAlpha > 0 || saveAlpha > 0;
  return {
    blue: 1 - smooth((t - 0.08) / 0.5),
    spin: angle,
    blur: wrapping ? 0 : clamp(spd * 0.12, 0, 0.18),
    pullAlpha,
    saveAlpha,
    pullLon: Math.PI,
    saveLon: 0,
    word: pullAlpha || saveAlpha ? (pullAlpha ? "PULL" : "SAVE") : "",
  };
}

export function ballWordVisible(state: BallSpinState) {
  return state.word;
}
