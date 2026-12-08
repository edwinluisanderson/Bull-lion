// Download panel: one casting that docks under the My Stack nameplate. Its flat top is exactly as wide as the
// nameplate, with the Download coin's notch cut in (built like the Info plate's notch). At each end of the flat
// top a short chamfered shoulder turns down and outward at 60 degrees from horizontal to the wider body. Every
// bend is a soft radius, and each is larger than the rim's inset so the inner bands keep the outline's shape. Lengths are CSS pixels; y = 0 is the top edge, which sits on the coin's centre line.

import { RIM_BANDS } from "@/lib/info-plate";

/** The coin's notch: the hole radius in the nameplate (--stack-hole), so the coin sits in one round socket. */
export const DL_NOTCH_R = 25.5;
/** How far each shoulder reaches outward. The body is 12px wider than the nameplate on each side. */
export const DL_SHOULDER = 12;
/** The shoulder's steepness, in degrees from horizontal. */
export const DL_SHOULDER_ANGLE = 60;
/** How far each shoulder drops: its outward reach times tan(angle). */
export const DL_SHOULDER_RISE = DL_SHOULDER * Math.tan((DL_SHOULDER_ANGLE * Math.PI) / 180);
/** Soft radius where the flat top turns down onto the shoulder. Above the 10px rim inset, so the bands stay round. */
export const DL_TOP_BEND_R = 13;
/** Soft radius where the shoulder meets the straight side of the body. */
export const DL_SIDE_BEND_R = 13;
/** Corner radius at the bottom of the body. */
export const DL_BOTTOM_R = 14;
/** The rim's width all round: the sunken tray's edge sits this far inside the outer outline. */
export const DL_RIM_W = 10;
/** Extra room around the coin's notch: the tray wall stands this much further from the notch than the rim does. */
export const DL_TRAY_CLEAR = 4;
/** Soft radius where the tray's flat top meets the notch wall. */
export const DL_TRAY_FILLET = 6;
/** Opening ease. The panel softens as it docks. Matches the Info plate. */
export const DL_SLIDE_EASE_IN = "ease-out";
/** Closing ease. The panel starts slowly on the way down. */
export const DL_SLIDE_EASE_OUT = "ease-in";

export type DownloadPlateBox = {
  /** Body width: the nameplate plus a shoulder on each side. */
  w: number;
  /** Body height from the top edge. */
  h: number;
  /** The coin's centre, measured from the body's left edge. */
  cx: number;
};

type Pt = readonly [number, number];

/** A corner of a polyline, rounded with a true arc of radius r (tangent lengths from the turn angle). */
function bend(prev: Pt, at: Pt, next: Pt, r: number): { from: Pt; to: Pt; sweep: 0 | 1 } {
  const unit = (a: Pt, b: Pt): Pt => {
    const dx = a[0] - b[0];
    const dy = a[1] - b[1];
    const len = Math.hypot(dx, dy);
    return [dx / len, dy / len];
  };
  const u1 = unit(prev, at);
  const u2 = unit(next, at);
  const cos = u1[0] * u2[0] + u1[1] * u2[1];
  const theta = Math.acos(Math.max(-1, Math.min(1, cos)));
  const t = r / Math.tan(theta / 2);
  const cross = u1[0] * u2[1] - u1[1] * u2[0];
  return {
    from: [at[0] + u1[0] * t, at[1] + u1[1] * t],
    to: [at[0] + u2[0] * t, at[1] + u2[1] * t],
    sweep: cross > 0 ? 0 : 1,
  };
}

const f = (n: number) => +n.toFixed(3);

/**
 * Clockwise outline: left side up, left shoulder, flat top to the notch, the notch, flat top, right shoulder,
 * right side down, rounded base. The notch is a half circle centred on the top edge.
 */
export function downloadPlateOutline({ w, h, cx }: DownloadPlateBox): string {
  const s = DL_SHOULDER;
  const rise = DL_SHOULDER_RISE;
  const bottom = h;
  const lowerLeft: Pt = [0, bottom];
  const sideLeft: Pt = [0, rise];
  const topLeft: Pt = [s, 0];
  const topRight: Pt = [w - s, 0];
  const sideRight: Pt = [w, rise];
  const lowerRight: Pt = [w, bottom];

  const a = bend(lowerLeft, sideLeft, topLeft, DL_SIDE_BEND_R);
  const b = bend(sideLeft, topLeft, [cx - DL_NOTCH_R, 0], DL_TOP_BEND_R);
  const c = bend([cx + DL_NOTCH_R, 0], topRight, sideRight, DL_TOP_BEND_R);
  const d = bend(topRight, sideRight, lowerRight, DL_SIDE_BEND_R);
  const r = DL_BOTTOM_R;

  const arc = (rad: number, sweep: number, p: Pt) => `A${rad} ${rad} 0 0 ${sweep} ${f(p[0])} ${f(p[1])}`;
  return [
    `M0 ${bottom - r}`,
    `L${f(a.from[0])} ${f(a.from[1])}`,
    arc(DL_SIDE_BEND_R, a.sweep, a.to),
    `L${f(b.from[0])} ${f(b.from[1])}`,
    arc(DL_TOP_BEND_R, b.sweep, b.to),
    `L${f(cx - DL_NOTCH_R)} 0`,
    // The notch dips below the top edge, counter-clockwise on screen, like the Info plate's notches.
    `A${DL_NOTCH_R} ${DL_NOTCH_R} 0 0 0 ${f(cx + DL_NOTCH_R)} 0`,
    `L${f(c.from[0])} ${f(c.from[1])}`,
    arc(DL_TOP_BEND_R, c.sweep, c.to),
    `L${f(d.from[0])} ${f(d.from[1])}`,
    arc(DL_SIDE_BEND_R, d.sweep, d.to),
    `L${w} ${bottom - r}A${r} ${r} 0 0 1 ${w - r} ${bottom}L${r} ${bottom}A${r} ${r} 0 0 1 0 ${bottom - r}Z`,
  ].join("");
}

/** The casting: the same flat rim bands as the Info plate, so the shading is even around notch and shoulders. */
export function downloadPlateSvg(box: DownloadPlateBox): string {
  const d = downloadPlateOutline(box);
  return `<svg class="drop-plate-art" viewBox="0 0 ${box.w} ${box.h}" width="${box.w}" height="${box.h}" aria-hidden="true" focusable="false" style="overflow:visible">
  <defs><clipPath id="dp-clip"><path d="${d}"/></clipPath></defs>
  <path d="${d}" fill="#d4a845"/>
  <g clip-path="url(#dp-clip)" fill="none" stroke-linejoin="round">
    ${RIM_BANDS.map(([sw, c]) => `<path d="${d}" stroke="${c}" stroke-width="${sw}"/>`).join("")}
  </g>
  <path d="${d}" fill="none" stroke="#2a1804" stroke-width=".9"/>
</svg>`;
}

/**
 * The sunken tray's outline: the outer outline pulled in by one rim width, so it is concentric with it all round.
 * Flat top, the notch wall (extra clearance around the coin), the 60 degree shoulders and the straight sides. Each
 * bend keeps its centre and loses one rim width of radius (13 becomes 3, 14 becomes 4). The notch wall is a circle
 * about the coin: rim width plus clearance beyond the notch, joined to the flat top by a soft fillet.
 */
export function downloadTrayOutline({ w, h, cx }: DownloadPlateBox): string {
  const W = DL_RIM_W;
  const a = (DL_SHOULDER_ANGLE * Math.PI) / 180;
  const u: Pt = [Math.cos(a), -Math.sin(a)];
  const nrm: Pt = [Math.sin(a), Math.cos(a)];
  // The outer shoulder runs from (0, rise) up to (S, 0). Its offset line passes through p0.
  const p0: Pt = [W * nrm[0], DL_SHOULDER_RISE + W * nrm[1]];
  const sideL: Pt = [W, p0[1] + u[1] * ((W - p0[0]) / u[0])];
  const topL: Pt = [p0[0] + u[0] * ((W - p0[1]) / u[1]), W];
  const sideR: Pt = [w - sideL[0], sideL[1]];
  const topR: Pt = [w - topL[0], W];
  const rt = DL_TOP_BEND_R - W;
  const rs = DL_SIDE_BEND_R - W;
  const rb = DL_BOTTOM_R - W;
  const bottom = h - W;

  const rn = DL_NOTCH_R + W + DL_TRAY_CLEAR;
  const f = DL_TRAY_FILLET;
  const dx = Math.sqrt((rn + f) ** 2 - (W + f) ** 2);
  const xl = cx - dx;
  const xr = cx + dx;
  const k = rn / (rn + f);
  const t1: Pt = [cx - dx * k, (W + f) * k];
  const t2: Pt = [cx + dx * k, (W + f) * k];

  const A = bend([W, bottom], sideL, topL, rs);
  const B = bend(sideL, topL, [xl, W], rt);
  const C = bend([xr, W], topR, sideR, rt);
  const D = bend(topR, sideR, [w - W, bottom], rs);
  const arc = (rad: number, sweep: number, p: Pt) => `A${f2(rad)} ${f2(rad)} 0 0 ${sweep} ${f2(p[0])} ${f2(p[1])}`;
  return [
    `M${W} ${f2(bottom - rb)}`,
    `L${f2(A.from[0])} ${f2(A.from[1])}`,
    arc(rs, A.sweep, A.to),
    `L${f2(B.from[0])} ${f2(B.from[1])}`,
    arc(rt, B.sweep, B.to),
    `L${f2(xl)} ${W}`,
    arc(f, 1, t1),
    `A${f2(rn)} ${f2(rn)} 0 0 0 ${f2(t2[0])} ${f2(t2[1])}`,
    arc(f, 1, [xr, W]),
    `L${f2(C.from[0])} ${f2(C.from[1])}`,
    arc(rt, C.sweep, C.to),
    `L${f2(D.from[0])} ${f2(D.from[1])}`,
    arc(rs, D.sweep, D.to),
    `L${w - W} ${f2(bottom - rb)}A${rb} ${rb} 0 0 1 ${f2(w - W - rb)} ${bottom}L${W + rb} ${bottom}A${rb} ${rb} 0 0 1 ${W} ${f2(bottom - rb)}Z`,
  ].join("");
}

const f2 = (n: number) => +n.toFixed(3);

/** The sunken tray: a light lip outside its edge, brass floor, a dark edge line and a soft inner shadow, all following the contour. */
export function downloadTraySvg(box: DownloadPlateBox): string {
  const d = downloadTrayOutline(box);
  return `<svg class="drop-tray-art" viewBox="0 0 ${box.w} ${box.h}" width="${box.w}" height="${box.h}" aria-hidden="true" focusable="false" style="overflow:visible">
  <defs>
    <clipPath id="dt-clip"><path d="${d}"/></clipPath>
    <filter id="dt-blur" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="5"/></filter>
  </defs>
  <path d="${d}" fill="none" stroke="rgba(255,240,190,.8)" stroke-width="3" stroke-linejoin="round"/>
  <path d="${d}" fill="#b98d34"/>
  <g clip-path="url(#dt-clip)" fill="none" stroke-linejoin="round">
    <path d="${d}" stroke="rgba(74,46,8,.6)" stroke-width="4" filter="url(#dt-blur)"/>
    <path d="${d}" stroke="#4e3209" stroke-width="3"/>
  </g>
</svg>`;
}
