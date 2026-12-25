/** Q4 Two-Tone Bullion edit quill: louvered platinum blades on an antique-gold shaft. */

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const A: [number, number] = [29, 71];
const B: [number, number] = [48, 55];
const C: [number, number] = [68, 43];
const D: [number, number] = [88, 9];
const bez = (t: number): [number, number] => {
  const u = 1 - t;
  return [
    u * u * u * A[0] + 3 * u * u * t * B[0] + 3 * u * t * t * C[0] + t * t * t * D[0],
    u * u * u * A[1] + 3 * u * u * t * B[1] + 3 * u * t * t * C[1] + t * t * t * D[1],
  ];
};
const der = (t: number): [number, number] => {
  const u = 1 - t;
  const d: [number, number] = [
    3 * u * u * (B[0] - A[0]) + 6 * u * t * (C[0] - B[0]) + 3 * t * t * (D[0] - C[0]),
    3 * u * u * (B[1] - A[1]) + 6 * u * t * (C[1] - B[1]) + 3 * t * t * (D[1] - C[1]),
  ];
  const l = Math.hypot(d[0], d[1]);
  return [d[0] / l, d[1] / l];
};
const f = (n: number) => (+n).toFixed(2);
const TB = 0.07;
const prof = (t: number) => {
  const u = Math.max(0, Math.min(1, (t - TB) / (1 - TB)));
  return Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.62))), 0.72);
};
const WL = 15.5;
const WR = 10.8;
const SWEEP = 0.82;

function frame(t: number) {
  const S = bez(t);
  const T = der(t);
  const N: [number, number] = [T[1], -T[0]];
  return { S, T, N };
}

function tipPt(t: number, side: number, wscale = 1, extra = 0) {
  const { S, T, N } = frame(t);
  const w = (side < 0 ? WL : WR) * prof(t) * wscale;
  const s = side < 0 ? 1 : -1;
  return {
    S,
    T,
    N: [N[0] * s, N[1] * s] as [number, number],
    tip: [S[0] + N[0] * s * w + T[0] * (w * SWEEP + extra), S[1] + N[1] * s * w + T[1] * (w * SWEEP + extra)] as [number, number],
    w,
  };
}

type Barb = {
  side: number;
  t: number;
  S: [number, number];
  tip: [number, number];
  ctrl: [number, number];
  w: number;
  T: [number, number];
  N: [number, number];
  r: number;
};

function barbs(n: number, seed: number): Barb[] {
  const r = rng(seed);
  const out: Barb[] = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const t = TB + 0.012 + ((i + 0.5) / n) * (0.985 - TB - 0.012);
      const ws = 0.93 + r() * 0.1;
      let ex = 0;
      if (side > 0 && Math.abs(t - 0.62) < 0.011) ex = 2.6;
      const b = tipPt(t, side, ws, ex);
      const bow = 0.1 + r() * 0.1;
      const ctrl: [number, number] = [
        b.S[0] + (b.tip[0] - b.S[0]) * 0.5 + b.N[0] * b.w * 0.05 + b.T[0] * b.w * bow,
        b.S[1] + (b.tip[1] - b.S[1]) * 0.5 + b.N[1] * b.w * 0.05 + b.T[1] * b.w * bow,
      ];
      out.push({ side, t, S: b.S, tip: b.tip, ctrl, w: b.w, T: b.T, N: b.N, r: r() });
    }
  }
  return out;
}

function vanePath(bs: Barb[], side: number) {
  return bs.filter((b) => b.side === side).sort((a, b) => a.t - b.t);
}

function vaneShape(bs: Barb[]): string {
  const L = vanePath(bs, -1);
  const R = vanePath(bs, 1);
  const p0 = bez(TB);
  const p1 = bez(1);
  let d = `M${f(p0[0])},${f(p0[1])}`;
  L.forEach((b) => {
    d += `L${f(b.tip[0])},${f(b.tip[1])}`;
  });
  d += `L${f(p1[0])},${f(p1[1])}`;
  [...R].reverse().forEach((b) => {
    d += `L${f(b.tip[0])},${f(b.tip[1])}`;
  });
  d += "Z";
  return d;
}

function spinePoly(w0: number, w1: number, t0 = 0, t1 = 1, n = 26): string {
  const L: [number, number][] = [];
  const R: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = t0 + ((t1 - t0) * i) / n;
    const { S, N } = frame(t);
    const w = (w0 + (w1 - w0) * (i / n)) / 2;
    L.push([S[0] + N[0] * w, S[1] + N[1] * w]);
    R.push([S[0] - N[0] * w, S[1] - N[1] * w]);
  }
  return "M" + [...L, ...R.reverse()].map((p) => f(p[0]) + "," + f(p[1])).join("L") + "Z";
}

function spineLine(t0: number, t1: number, n = 30, off = 0): string {
  let d = "";
  for (let i = 0; i <= n; i++) {
    const t = t0 + ((t1 - t0) * i) / n;
    const { S, N } = frame(t);
    d += (i ? "L" : "M") + f(S[0] + N[0] * off) + "," + f(S[1] + N[1] * off);
  }
  return d;
}

const back = (() => {
  const T = der(0);
  return [-T[0], -T[1]] as [number, number];
})();
const COLLAR: [number, number] = [A[0] + back[0] * 7, A[1] + back[1] * 7];
const ANG = (Math.atan2(back[1], back[0]) * 180) / Math.PI;
const nibG = (inner: string) => `<g transform="translate(${f(COLLAR[0])},${f(COLLAR[1])}) rotate(${f(ANG)})">${inner}</g>`;
const NIB =
  "M0,-2.5C3.6,-2.9 7.4,-2.2 10.5,-1.3C12.6,-.7 13.8,-.25 14.6,0C13.8,.25 12.6,.7 10.5,1.3C7.4,2.2 3.6,2.9 0,2.5Z";

/** Bottom-left nib point and top-right feather point in the 100×100 quill viewBox. */
export const QUILL_NIB: [number, number] = [COLLAR[0] + back[0] * 14.6, COLLAR[1] + back[1] * 14.6];
export const QUILL_FEATHER: [number, number] = [D[0], D[1]];

export function quillSVG(id = "q"): string {
  const U = (s: string) => `${id}${s}`;
  const bs = barbs(34, 5);
  const shape = vaneShape(bs);
  const cMid = bez(0.45);
  const Nm = frame(0.45).N;
  const gx = (k: number): [number, number] => [cMid[0] + Nm[0] * k, cMid[1] + Nm[1] * k];
  const g1 = gx(18);
  const g2 = gx(-14);
  let defs = "";
  let body = "";
  const sil = `<path d="${shape}"/><path d="${spinePoly(2.4, 0.5, 0, 1)}"/><path d="${spinePoly(3.0, 3.0, -0.0, 0.0)}"/>${nibG(`<path d="${NIB}"/><rect x="-7.5" y="-2.2" width="7.8" height="4.4"/>`)}`;
  defs += `<filter id="${U("sh")}" x="-20%" y="-20%" width="150%" height="150%"><feGaussianBlur stdDeviation="1.25"/></filter>
  <filter id="${U("sh2")}" x="-20%" y="-20%" width="150%" height="150%"><feGaussianBlur stdDeviation=".45"/></filter>
  <filter id="${U("soft")}" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation=".16"/></filter>
  <filter id="${U("glow")}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="2.2"/></filter>
  <filter id="${U("glow2")}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation=".9"/></filter>`;
  const shadow = `<g transform="translate(2.1,3.1)" filter="url(#${U("sh")})" fill="rgba(0,0,0,.78)">${sil}</g><g transform="translate(.9,1.3)" filter="url(#${U("sh2")})" fill="rgba(0,0,0,.6)">${sil}</g>`;
  const grad = (gid: string, stops: [number, string][], x1: number, y1: number, x2: number, y2: number) =>
    `<linearGradient id="${U(gid)}" gradientUnits="userSpaceOnUse" x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("")}</linearGradient>`;

  defs += grad(
    "pt",
    [
      [0, "#ffffff"],
      [0.35, "#e3e8ee"],
      [0.62, "#a1abb7"],
      [1, "#d9dfe6"],
    ],
    g1[0],
    g1[1],
    g2[0],
    g2[1],
  );
  defs += grad(
    "vsh",
    [
      [0, "rgba(255,255,255,.0)"],
      [0.5, "rgba(50,64,84,.0)"],
      [1, "rgba(60,170,255,.40)"],
    ],
    g1[0],
    g1[1],
    g2[0],
    g2[1],
  );
  defs += grad(
    "gold",
    [
      [0, "#fff0b4"],
      [0.32, "#e8bb55"],
      [0.64, "#a8721f"],
      [1, "#5f390c"],
    ],
    A[0] - 2,
    A[1] - 2,
    A[0] + 2,
    A[1] + 2,
  );
  defs += grad(
    "metal",
    [
      [0, "#fff0b8"],
      [0.3, "#e8bf62"],
      [0.62, "#a9741f"],
      [1, "#5f3a0e"],
    ],
    0,
    -2.8,
    0,
    2.8,
  );
  defs += grad(
    "metalH",
    [
      [0, "#5f3a0e"],
      [0.35, "#d9ad55"],
      [0.5, "#fff4c8"],
      [0.7, "#bd8431"],
      [1, "#4b2c08"],
    ],
    0,
    -3,
    0,
    3,
  );

  let bl = "";
  const order = [...bs].sort((a, b) => b.t - a.t);
  order.forEach((b) => {
    const wBase = 0.95;
    const wTip = 0.28;
    const dx = b.tip[0] - b.S[0];
    const dy = b.tip[1] - b.S[1];
    const L = Math.hypot(dx, dy);
    const nx = -dy / L;
    const ny = dx / L;
    const m = [b.ctrl[0], b.ctrl[1]];
    const d = `M${f(b.S[0] + nx * wBase)},${f(b.S[1] + ny * wBase)}Q${f(m[0]! + nx * ((wBase + wTip) / 2))},${f(m[1]! + ny * ((wBase + wTip) / 2))} ${f(b.tip[0] + nx * wTip * 0.2)},${f(b.tip[1] + ny * wTip * 0.2)}L${f(b.tip[0] - nx * wTip * 0.2)},${f(b.tip[1] - ny * wTip * 0.2)}Q${f(m[0]! - nx * ((wBase + wTip) / 2))},${f(m[1]! - ny * ((wBase + wTip) / 2))} ${f(b.S[0] - nx * wBase)},${f(b.S[1] - ny * wBase)}Z`;
    const lit = b.r;
    bl += `<path d="${d}" fill="url(#${U("pt")})" stroke="rgba(38,48,62,.75)" stroke-width=".2"/><path d="M${f(b.S[0] + nx * 0.05 - 0.18)},${f(b.S[1] + ny * 0.05 - 0.18)}Q${f(m[0]! - 0.22)},${f(m[1]! - 0.22)} ${f(b.tip[0] - 0.12)},${f(b.tip[1] - 0.12)}" fill="none" stroke="rgba(255,255,255,${f(0.55 + lit * 0.4)})" stroke-width=".22"/>`;
  });
  body += `<path d="${shape}" fill="url(#${U("pt")})"/><path d="${shape}" fill="rgba(30,40,56,.35)"/>` + bl;
  body += `<path d="${shape}" fill="url(#${U("vsh")})"/>`;
  body += `<path d="${spinePoly(3.2, 0.85, 0, 1)}" fill="url(#${U("gold")})" stroke="#4b2c08" stroke-width=".3"/>`;
  body += `<path d="${spineLine(0, 0.97, 34, 0.7)}" fill="none" stroke="#fff7d2" stroke-width=".42" stroke-linecap="round" opacity=".95"/><path d="${spineLine(0, 0.97, 34, -0.8)}" fill="none" stroke="rgba(70,40,8,.7)" stroke-width=".35" stroke-linecap="round"/>`;
  for (const t of [0.2, 0.36, 0.52, 0.68, 0.82]) {
    const { S, N } = frame(t);
    const w = (3.2 + (0.85 - 3.2) * t) / 2 + 1.4;
    body += `<path d="M${f(S[0] + N[0] * w)},${f(S[1] + N[1] * w)}L${f(S[0] - N[0] * w)},${f(S[1] - N[1] * w)}" stroke="#3d2406" stroke-width="1.55" stroke-linecap="round"/><path d="M${f(S[0] + N[0] * w)},${f(S[1] + N[1] * w)}L${f(S[0] - N[0] * w)},${f(S[1] - N[1] * w)}" stroke="url(#${U("metalH")})" stroke-width="1.1" stroke-linecap="round" gradientTransform="rotate(0)"/>`;
    body += `<circle cx="${f(S[0])}" cy="${f(S[1])}" r=".55" fill="#fff0b8" stroke="#3d2406" stroke-width=".2"/>`;
  }
  body += nibG(`<path d="M-7.8,-1.7L0,-2.3L0,2.3L-7.8,1.7Z" fill="url(#${U("metalH")})" stroke="#3a2206" stroke-width=".3"/>
      <path d="M-6.4,-1.5L-6.4,1.5M-4.7,-1.8L-4.7,1.8M-3,-2.05L-3,2.05" stroke="#3a2206" stroke-width=".3"/>
      <rect x="-1.7" y="-3" width="2.6" height="6" rx=".6" fill="url(#${U("metalH")})" stroke="#3a2206" stroke-width=".3"/>
      <path d="${NIB}" fill="url(#${U("metal")})" stroke="#3a2206" stroke-width=".32"/>
      <path d="M2.2,-2.0C5,-2.3 8,-1.75 11,-.9" fill="none" stroke="#fff6cf" stroke-width=".45" stroke-linecap="round" opacity=".95"/>
      <path d="M5.4,0L14.5,0" stroke="#2b1704" stroke-width=".42"/><circle cx="5" cy="0" r=".62" fill="#1d0f03"/><circle cx="4.85" cy="-.12" r=".24" fill="#ffe6a2"/>
      <path d="M2,1.7C5,2 8,1.3 10.4,.6" fill="none" stroke="rgba(140,226,255,.6)" stroke-width=".4"/>`);

  const rimLight = `<g transform="translate(.55,.7)" fill="none" stroke="rgba(150,224,255,.7)" stroke-width=".5" stroke-linejoin="round" opacity=".75" filter="url(#${U("sh2")})"><path d="${shape}"/></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%" style="overflow:visible"><defs>${defs}</defs>${shadow}${rimLight}<g filter="none">${body}</g></svg>`;
}

/** Option A Light Hand-Scored crystal cut along the quill well's left (inside) edge. */
export function scoredLeftEdge(id: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 48" preserveAspectRatio="none" width="100%" height="100%" aria-hidden="true"><path d="M3.2,0.4 L2.4,6.2 L3.6,11.8 L2.1,18.4 L3.4,24.1 L2.6,30.6 L3.8,36.8 L2.3,42.4 L3.1,47.6" fill="none" stroke="rgba(210,236,250,.55)" stroke-width=".7" stroke-linecap="round"/><path d="M3.6,0.4 L2.8,6.2 L4.0,11.8 L2.5,18.4 L3.8,24.1 L3.0,30.6 L4.2,36.8 L2.7,42.4 L3.5,47.6" fill="none" stroke="rgba(20,8,0,.45)" stroke-width=".45"/><linearGradient id="${id}score" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="rgba(209,236,250,.0)"/><stop offset="1" stop-color="rgba(209,236,250,.18)"/></linearGradient><rect width="8" height="48" fill="url(#${id}score)"/></svg>`;
}
