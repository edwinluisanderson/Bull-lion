import { svgRadius } from "@/lib/svg-radius";
// Notched Bull-lion.app nameplate. Lengths are plaque-local CSS pixels.
// The plaque is 326×120 and its top-left sits 4px right and 138px down from the stage.

export const PLAQUE_W = 326;
export const PLAQUE_H = 120;
export const PLAQUE_RX = 150;
export const PLAQUE_RY = 38;
export const PLAQUE_RB = 14;
export const COIN_GAP = 3.5;
export const CHAMFER_PX = 3.4;
export const LOGO_R = 75;
export const SIDE_R = 22;
export const SIDE_X = 56;
export const STAGE_W = 334;
export const STAGE_H = 166;
export const STAGE_ORIGIN = { px: 4, py: 138 } as const;
export const HEADER_PAD = { top: 16, x: 14 } as const;
/** Plaque left edge inside the art: crest pad plus the stage's 4px side inset. */
export const PLAQUE_ART_INSET = HEADER_PAD.x + (STAGE_W - PLAQUE_W) / 2;
/** Stage plus the plaque overlap, including the crest padding, at the 390px design size. */
export const HEADER_ART_W = STAGE_W + HEADER_PAD.x * 2;
export const HEADER_ART_H = HEADER_PAD.top + STAGE_H - 28 + PLAQUE_H;
export const LOGO_SRC = "/bull-lion-coin-gold.png";
export const LOGO_ASSET = { width: 418, height: 420 } as const;
export const LOGO_BOX = { left: 92, top: 10, width: 150 } as const;
export const COIN_PX = 44;
export const INFO_COIN = { left: SIDE_X - COIN_PX / 2, top: STAGE_ORIGIN.py - COIN_PX / 2 } as const;
export const GEAR_COIN = { right: SIDE_X - COIN_PX / 2, top: STAGE_ORIGIN.py - COIN_PX / 2 } as const;
export const HEADER_TITLE = "Bull-lion.app";
export const HEADER_TAGLINE = "The whimsical bullion spot calculator";

export type HeaderNotch = { id: string; cx: number; cy: number; r: number };

export function headerNotches(): HeaderNotch[] {
  return [
    { id: "nl", cx: 167 - STAGE_ORIGIN.px, cy: 85.6 - STAGE_ORIGIN.py, r: LOGO_R + COIN_GAP },
    { id: "ni", cx: SIDE_X - STAGE_ORIGIN.px, cy: 0, r: SIDE_R + COIN_GAP },
    { id: "ng", cx: STAGE_W - SIDE_X - STAGE_ORIGIN.px, cy: 0, r: SIDE_R + COIN_GAP },
  ];
}

const feather = (ax: number, ay: number, deg: number, L: number, w: number) => {
  const t = (deg * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const n = [-s, c];
  const P = (d: number, o: number) => `${(ax + c * d + n[0] * o).toFixed(2)} ${(ay + s * d + n[1] * o).toFixed(2)}`;
  return `M${P(0, 0)}C${P(L * 0.25, -w * 1.15)} ${P(L * 0.78, -w * 1.0)} ${P(L, 0)}C${P(L * 0.78, w * 0.9)} ${P(L * 0.25, w * 1.1)} ${P(0, 0)}Z`;
};

function wingShapes() {
  const prim: Array<[number, number, number]> = [
    [-25, 54, 3.6],
    [-18, 59, 3.8],
    [-11, 61, 3.9],
    [-4, 57, 3.9],
    [3, 49, 3.8],
    [10, 38, 3.5],
  ];
  const cov: Array<[number, number, number]> = [
    [-24, 30, 3.4],
    [-14, 34, 3.6],
    [-4, 33, 3.6],
    [6, 28, 3.4],
  ];
  const sk = (parts: [number, number, number]) =>
    `<path d="${feather(2, 21, ...parts)}" fill="#3a2710" stroke="#d6b565" stroke-width=".7" stroke-linejoin="round"/>`;
  return prim.slice().reverse().map(sk).join("") + cov.slice().reverse().map(sk).join("");
}

export function wingSvg(w: number, flip: boolean) {
  const height = ((w * 31) / 64).toFixed(1);
  return `<svg class="wing" width="${w}" height="${height}" viewBox="0 0 64 31" style="transform:scaleX(${flip ? -1 : 1});overflow:visible" aria-hidden="true">
  <g transform="translate(0 .8)" opacity=".7">${wingShapes().replace(/#3a2710/g, "rgba(255,238,196,.9)")}</g><g>${wingShapes()}</g></svg>`;
}

function outline(d = 0) {
  const x0 = d;
  const y0 = d;
  const x1 = PLAQUE_W - d;
  const y1 = PLAQUE_H - d;
  const rx = PLAQUE_RX - d;
  const ry = PLAQUE_RY - d;
  const rb = PLAQUE_RB - d;
  return `M${x0} ${y0 + ry}A${rx} ${ry} 0 0 1 ${x0 + rx} ${y0}L${x1 - rx} ${y0}A${rx} ${ry} 0 0 1 ${x1} ${y0 + ry}L${x1} ${y1 - rb}A${rb} ${rb} 0 0 1 ${x1 - rb} ${y1}L${x0 + rb} ${y1}A${rb} ${rb} 0 0 1 ${x0} ${y1 - rb}Z`;
}

export function headerPlaqueSvg() {
  const notches = headerNotches();
  const defs = notches
    .map(
      (n) => `
    <linearGradient id="hp-ch-${n.id}" gradientUnits="userSpaceOnUse" x1="${n.cx - n.r}" y1="${n.cy - n.r}" x2="${n.cx + n.r}" y2="${n.cy + n.r}">
      <stop offset="0" stop-color="#3b2407"/><stop offset=".32" stop-color="#8a6521"/><stop offset=".55" stop-color="#ecd48a"/><stop offset="1" stop-color="#fff6d2"/></linearGradient>
    <linearGradient id="hp-wl-${n.id}" gradientUnits="userSpaceOnUse" x1="${n.cx - n.r}" y1="${n.cy - n.r}" x2="${n.cx + n.r}" y2="${n.cy + n.r}">
      <stop offset="0" stop-color="#000" stop-opacity=".85"/><stop offset=".55" stop-color="#000" stop-opacity=".35"/><stop offset="1" stop-color="#000" stop-opacity=".1"/></linearGradient>`,
    )
    .join("");
  const side = (n: HeaderNotch) => (n.id === "ni" || n.id === "ng" ? "hp-side" : "");
  const holes = notches.map((n) => `<circle class="${side(n)} hp-hole" cx="${n.cx}" cy="${n.cy}" r="${svgRadius(n.r)}" fill="#000"/>`).join("");
  const chamfers = notches
    .map(
      (n) => `
    <circle class="${side(n)} hp-chamfer" cx="${n.cx}" cy="${n.cy}" r="${svgRadius(n.r + 1.7)}" fill="none" stroke="url(#hp-ch-${n.id})" stroke-width="${CHAMFER_PX}"/>
    <circle class="${side(n)} hp-lip" cx="${n.cx}" cy="${n.cy}" r="${svgRadius(n.r + 3.5)}" fill="none" stroke="#fff3c4" stroke-opacity=".35" stroke-width=".6"/>
    <circle class="${side(n)} hp-groove" cx="${n.cx}" cy="${n.cy}" r="${svgRadius(n.r + 0.2)}" fill="none" stroke="#1a0f04" stroke-opacity=".9" stroke-width=".7"/>`,
    )
    .join("");
  const walls = notches
    .map((n) => `<circle class="${side(n)} hp-wall" cx="${n.cx}" cy="${n.cy}" r="${svgRadius(n.r - 1.1)}" fill="none" stroke="url(#hp-wl-${n.id})" stroke-width="2.2"/>`)
    .join("");
  return `<svg class="A-bg" width="${PLAQUE_W}" height="${PLAQUE_H}" viewBox="0 0 ${PLAQUE_W} ${PLAQUE_H}" style="overflow:visible" aria-hidden="true">
  <defs>${defs}
    <linearGradient id="hp-brass" x1="0" y1="0" x2="0" y2="${PLAQUE_H}" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#ecd596"/><stop offset=".26" stop-color="#bf9238"/><stop offset=".6" stop-color="#80601f"/><stop offset="1" stop-color="#d9bd70"/></linearGradient>
    <linearGradient id="hp-edge" x1="0" y1="0" x2="0" y2="${PLAQUE_H}" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".22" stop-color="#fff" stop-opacity=".15"/><stop offset=".7" stop-color="#4a2c08" stop-opacity=".3"/><stop offset="1" stop-color="#3a2105" stop-opacity=".55"/></linearGradient>
    <mask id="hp-pm" maskUnits="userSpaceOnUse" x="-30" y="-140" width="${PLAQUE_W + 60}" height="${PLAQUE_H + 170}">
      <path d="${outline()}" fill="#fff"/>${holes}
    </mask>
    <clipPath id="hp-po"><path d="${outline()}"/></clipPath>
  </defs>
  <g clip-path="url(#hp-po)">${walls}</g>
  <g mask="url(#hp-pm)">
    <rect x="-30" y="-140" width="${PLAQUE_W + 60}" height="${PLAQUE_H + 170}" fill="url(#hp-brass)"/>
    <path d="${outline(0)}" fill="none" stroke="url(#hp-edge)" stroke-width="4"/>
    <path d="${outline(3)}" fill="none" stroke="#5a3c10" stroke-opacity=".38" stroke-width="1"/>
    <path d="${outline(4.2)}" fill="none" stroke="#fff0b8" stroke-opacity=".28" stroke-width="1"/>
    ${chamfers}
  </g></svg>`;
}
