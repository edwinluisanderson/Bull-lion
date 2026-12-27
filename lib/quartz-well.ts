import { svgRadius } from "@/lib/svg-radius";
/** Procedural smoky-quartz well: convex facets by BSP slicing, lit per facet.
 *  soft=true: mineral finish (soft plane transitions, smoky veils, fracture glints). */

type Point = [number, number];

const W = 340;
const H = 48;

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

const area = (p: Point[]) =>
  Math.abs(
    p.reduce((s, [x, y], i) => {
      const [x2, y2] = p[(i + 1) % p.length]!;
      return s + x * y2 - x2 * y;
    }, 0),
  ) / 2;

const centroid = (p: Point[]): Point => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];

function clip(poly: Point[], nx: number, ny: number, d: number): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const da = nx * a[0] + ny * a[1] - d;
    const db = nx * b[0] + ny * b[1] - d;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

export function facets(seed = 7): Point[][] {
  const r = rng(seed);
  const ANG = [66, 66, 66, 114, 114, 114, 90, 152, 26].map((a) => (a * Math.PI) / 180);
  const polys: Point[][] = [
    [
      [0, 0],
      [W, 0],
      [W, H],
      [0, H],
    ],
  ];
  const done: Point[][] = [];
  while (polys.length) {
    const p = polys.pop()!;
    const A = area(p);
    const small = A < 260 + r() * 620;
    if (small && r() > 0.1) {
      done.push(p);
      continue;
    }
    if (A < 46) {
      done.push(p);
      continue;
    }
    let ok = false;
    for (let tries = 0; tries < 14 && !ok; tries++) {
      const [cx, cy] = centroid(p);
      const th = ANG[Math.floor(r() * ANG.length)]! + (r() - 0.5) * 0.12;
      const nx = Math.cos(th);
      const ny = Math.sin(th);
      const off = (r() - 0.5) * Math.sqrt(A) * 0.7;
      const d = nx * cx + ny * cy + off;
      const a = clip(p, nx, ny, d);
      const b = clip(p, -nx, -ny, -d);
      const per = (q: Point[]) =>
        q.reduce((s, [x, y], i) => {
          const [x2, y2] = q[(i + 1) % q.length]!;
          return s + Math.hypot(x2 - x, y2 - y);
        }, 0);
      const thick = (q: Point[]) => (2 * area(q)) / per(q);
      if (a.length < 3 || b.length < 3 || thick(a) < 2.6 || thick(b) < 2.6) continue;
      polys.push(a, b);
      ok = true;
    }
    if (!ok) done.push(p);
  }
  return done;
}

const hex = (c: number[]) => c.map((v) => Math.round(Math.max(0, Math.min(255, v)))).join(",");
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i]! - v) * t);
const SMOKE_D = [8, 5, 3];
const SMOKE_M = [34, 24, 16];
const SMOKE_L = [78, 60, 42];
const BRASS = [196, 150, 76];
const ICE = [196, 238, 255];
const ICE2 = [98, 184, 244];

function gearPath(cx: number, cy: number, R: number, teeth: number, th: number, hub: number): string {
  const pts: Point[] = [];
  const n = teeth * 4;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = i % 4;
    const rr = k === 1 || k === 2 ? R + th : R;
    const aa = a + (k === 1 ? -0.0 : 0);
    pts.push([cx + Math.cos(aa) * rr, cy + Math.sin(aa) * rr]);
  }
  let d = "M" + pts.map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join("L") + "Z";
  d += `M${cx + hub},${cy}A${hub},${hub} 0 1 0 ${cx - hub},${cy}A${hub},${hub} 0 1 0 ${cx + hub},${cy}Z`;
  const ri = R * 0.78;
  d += `M${cx + ri},${cy}A${ri},${ri} 0 1 0 ${cx - ri},${cy}A${ri},${ri} 0 1 0 ${cx + ri},${cy}Z`;
  return d;
}

function spokesPath(cx: number, cy: number, R: number, hub: number, n: number, w: number): string {
  let d = "";
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.3;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const nx = (-s * w) / 2;
    const ny = (c * w) / 2;
    d += `M${cx + c * hub + nx},${cy + s * hub + ny}L${cx + c * R * 0.8 + nx},${cy + s * R * 0.8 + ny}L${cx + c * R * 0.8 - nx},${cy + s * R * 0.8 - ny}L${cx + c * hub - nx},${cy + s * hub - ny}Z`;
  }
  return d;
}

function walkFracture(r: () => number, x0: number, y0: number, ang: number, len: number, wobble: number): Point[] {
  const pts: Point[] = [[x0, y0]];
  let x = x0;
  let y = y0;
  let a = ang;
  let left = len;
  while (left > 0) {
    const step = 2.4 + r() * 3.4;
    a += (r() - 0.5) * wobble;
    x += Math.cos(a) * step;
    y += Math.sin(a) * step;
    pts.push([x, y]);
    left -= step;
    if (x < -20 || x > W + 20 || y < -20 || y > H + 20) break;
  }
  return pts;
}

function pathOf(pts: Point[]): string {
  return "M" + pts.map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join("L");
}

export function quartzSVG({
  lit = false,
  gears = false,
  seed = 7,
  id = "q",
  soft = false,
}: {
  lit?: boolean;
  gears?: boolean;
  seed?: number;
  id?: string;
  soft?: boolean;
} = {}): string {
  const F = facets(seed);
  const r = rng(seed * 13 + 1);
  const cores = lit
    ? [
        { x: 34, y: 24, r: 62, k: 1.05 },
        { x: 128, y: 22, r: 64, k: 1.05 },
        { x: 224, y: 22, r: 64, k: 1.05 },
        { x: 308, y: 24, r: 62, k: 1.0 },
      ]
    : [];
  const glowAt = (x: number, y: number) =>
    cores.reduce((s, c) => s + c.k * Math.exp(-(((x - c.x) / c.r) ** 2 + (((y - c.y) * 1.5) / c.r) ** 2)), 0);
  const L = [-0.55, -0.75];
  let defs = "";
  let under = "";
  let over = "";
  let edges = "";
  let spec = "";
  let veils = "";
  let fracs = "";
  let glints = "";
  F.forEach((p, i) => {
    const [cx, cy] = centroid(p);
    const A = area(p);
    const nx = (r() - 0.5) * 2;
    const ny = (r() - 0.5) * 2;
    const lamb = Math.max(0, Math.min(1, 0.5 + 0.5 * (nx * L[0]! + ny * L[1]!) * 1.1));
    const g = Math.min(1, glowAt(cx, cy));
    const rr = r();
    const baseL = Math.pow(lamb, 1.6) * 0.7 + rr * 0.12;
    let top = mix(SMOKE_D, SMOKE_L, baseL * 0.78);
    const bot = mix(SMOKE_D, SMOKE_M, baseL * 0.8);
    if (rr > 0.86 && !lit) {
      top = mix(top, BRASS, 0.38);
    }
    if (rr > 0.93 && lit === false) top = mix(top, [210, 168, 98], 0.35);
    const ang = r() * Math.PI * 2;
    const gx = Math.cos(ang) * 0.5;
    const gy = Math.sin(ang) * 0.5;
    const gid = `${id}f${i}`;
    const pass = lit ? Math.min(0.92, Math.pow(g, 1.5) * (0.55 + r() * 0.65)) : 0;
    const alpha = lit ? (soft ? 0.93 - 0.78 * pass : 0.95 - 0.86 * pass) : soft ? 0.955 : 0.97;
    let tt = top;
    let bb = bot;
    if (lit) {
      if (soft) {
        tt = mix(top, ICE2, Math.min(0.8, pass * 0.82));
        bb = mix(bot, [36, 88, 128], Math.min(0.64, pass * 0.64));
      } else {
        tt = mix(top, ICE2, Math.min(0.85, pass * 0.9));
        bb = mix(bot, [40, 96, 140], Math.min(0.7, pass * 0.7));
      }
    }
    defs += `<linearGradient id="${gid}" x1="${0.5 - gx}" y1="${0.5 - gy}" x2="${0.5 + gx}" y2="${0.5 + gy}"><stop offset="0" stop-color="rgb(${hex(tt)})"/><stop offset="1" stop-color="rgb(${hex(bb)})"/></linearGradient>`;
    const pts = p.map((q) => q[0].toFixed(2) + "," + q[1].toFixed(2)).join(" ");
    over += `<polygon points="${pts}" fill="url(#${gid})" fill-opacity="${alpha.toFixed(2)}"/>`;

    if (!soft) {
      if (A > 360 && r() > 0.7) {
        const s = 0.5 + r() * 0.25;
        const ox = (r() - 0.5) * 5;
        const oy = (r() - 0.5) * 4;
        const q = p
          .map(([x, y]) => [cx + (x - cx) * s + ox, cy + (y - cy) * s + oy].map((v) => v.toFixed(2)).join(","))
          .join(" ");
        over += `<polygon points="${q}" fill="none" stroke="${lit ? `rgba(${hex(mix(ICE, [255, 255, 255], 0.2))},${(0.1 + 0.38 * g).toFixed(2)})` : `rgba(230,190,130,${(0.07 + 0.06 * r()).toFixed(2)})`}" stroke-width=".5"/>`;
      }
      if (lit && g > 0.2 && A > 200 && r() > 0.4) {
        const s = 0.35 + r() * 0.2;
        const q = p.map(([x, y]) => [cx + (x - cx) * s, cy + (y - cy) * s].map((v) => v.toFixed(2)).join(",")).join(" ");
        over += `<polygon points="${q}" fill="rgba(${hex(ICE)},${(0.08 + 0.2 * g * r()).toFixed(2)})"/>`;
      }
      if (A > 150 && r() > 0.72) {
        const cid = `${id}c${i}`;
        defs += `<clipPath id="${cid}"><polygon points="${pts}"/></clipPath>`;
        const sa = ((r() > 0.5 ? 64 : 116) * Math.PI) / 180;
        let ln = "";
        const n = 4 + Math.floor(r() * 4);
        for (let k = 0; k < n; k++) {
          const off = (k - n / 2) * 3.1 + (r() - 0.5);
          const px = cx + Math.cos(sa + Math.PI / 2) * off;
          const py = cy + Math.sin(sa + Math.PI / 2) * off;
          ln += `<line x1="${(px - Math.cos(sa) * 60).toFixed(1)}" y1="${(py - Math.sin(sa) * 60).toFixed(1)}" x2="${(px + Math.cos(sa) * 60).toFixed(1)}" y2="${(py + Math.sin(sa) * 60).toFixed(1)}"/>`;
        }
        over += `<g clip-path="url(#${cid})" stroke="${lit ? `rgba(${hex(ICE)},${(0.1 + 0.3 * g).toFixed(2)})` : "rgba(230,190,130,.10)"}" stroke-width=".5">${ln}</g>`;
      }
      if (r() > 0.9 && A > 120)
        spec += `<polygon points="${pts}" fill="${lit ? `rgba(235,250,255,${(0.1 + 0.16 * g).toFixed(2)})` : `rgba(255,226,170,${(0.08 + 0.1 * r()).toFixed(2)})`}"/>`;
      const pl = p.map((q) => q);
      for (let k = 0; k < pl.length; k++) {
        const a = pl[k]!;
        const b = pl[(k + 1) % pl.length]!;
        const edgeOnBorder =
          (a[0] < 0.4 && b[0] < 0.4) || (a[0] > W - 0.4 && b[0] > W - 0.4) || (a[1] < 0.4 && b[1] < 0.4) || (a[1] > H - 0.4 && b[1] > H - 0.4);
        if (edgeOnBorder) continue;
        const mx = (a[0] + b[0]) / 2;
        const my = (a[1] + b[1]) / 2;
        const ge = Math.min(1, glowAt(mx, my));
        const key = r();
        const bright = key > 0.7;
        let col: string;
        let w: number;
        if (lit) {
          const aa = 0.03 + 0.8 * Math.pow(ge, 1.5) * (bright ? 1 : 0.45);
          col = `rgba(${hex(mix(ICE, [255, 255, 255], bright ? 0.5 : 0))},${aa.toFixed(2)})`;
          w = bright ? 0.8 : 0.5;
        } else {
          const aa = bright ? 0.2 + 0.14 * r() : 0.07;
          col = bright ? `rgba(224,180,120,${aa.toFixed(2)})` : `rgba(0,0,0,.55)`;
          w = bright ? 0.6 : 0.5;
        }
        edges += `<line x1="${a[0].toFixed(2)}" y1="${a[1].toFixed(2)}" x2="${b[0].toFixed(2)}" y2="${b[1].toFixed(2)}" stroke="${col}" stroke-width="${w}"/>`;
        if (!lit && !bright && key < 0.4)
          edges += `<line x1="${(a[0] + 0.7).toFixed(2)}" y1="${(a[1] + 0.7).toFixed(2)}" x2="${(b[0] + 0.7).toFixed(2)}" y2="${(b[1] + 0.7).toFixed(2)}" stroke="rgba(255,225,180,.045)" stroke-width=".5"/>`;
      }
    } else {
      if (A > 220 && r() > 0.55) {
        const s = 0.55 + r() * 0.22;
        const ox = (r() - 0.5) * 3;
        const oy = (r() - 0.5) * 2.4;
        const q = p
          .map(([x, y]) => [cx + (x - cx) * s + ox, cy + (y - cy) * s + oy].map((v) => v.toFixed(2)).join(","))
          .join(" ");
        const sheen = lit ? `rgba(${hex(mix(ICE2, ICE, 0.4))},${(0.05 + 0.16 * g).toFixed(2)})` : `rgba(180,140,90,${(0.04 + 0.05 * r()).toFixed(2)})`;
        over += `<polygon points="${q}" fill="${sheen}"/>`;
      }
      if (A > 240 && r() > 0.82) {
        const cid = `${id}c${i}`;
        defs += `<clipPath id="${cid}"><polygon points="${pts}"/></clipPath>`;
        const sa = ((r() > 0.5 ? 64 : 116) * Math.PI) / 180;
        let ln = "";
        const n = 2 + Math.floor(r() * 3);
        for (let k = 0; k < n; k++) {
          const off = (k - n / 2) * 4.6 + (r() - 0.5);
          const px = cx + Math.cos(sa + Math.PI / 2) * off;
          const py = cy + Math.sin(sa + Math.PI / 2) * off;
          ln += `<line x1="${(px - Math.cos(sa) * 60).toFixed(1)}" y1="${(py - Math.sin(sa) * 60).toFixed(1)}" x2="${(px + Math.cos(sa) * 60).toFixed(1)}" y2="${(py + Math.sin(sa) * 60).toFixed(1)}"/>`;
        }
        const col = lit ? `rgba(${hex(mix(ICE, ICE2, 0.5))},${(0.04 + 0.09 * g).toFixed(2)})` : `rgba(160,120,80,${(0.04 + 0.03 * r()).toFixed(2)})`;
        over += `<g clip-path="url(#${cid})" stroke="${col}" stroke-width="2.2" stroke-linecap="round">${ln}</g>`;
      }
      if (r() > 0.88 && A > 140) {
        spec += `<polygon points="${pts}" fill="${lit ? `rgba(220,242,255,${(0.05 + 0.09 * g).toFixed(2)})` : `rgba(255,226,170,${(0.05 + 0.06 * r()).toFixed(2)})`}"/>`;
      }
      const pl = p.map((q) => q);
      for (let k = 0; k < pl.length; k++) {
        const a = pl[k]!;
        const b = pl[(k + 1) % pl.length]!;
        const edgeOnBorder =
          (a[0] < 0.4 && b[0] < 0.4) || (a[0] > W - 0.4 && b[0] > W - 0.4) || (a[1] < 0.4 && b[1] < 0.4) || (a[1] > H - 0.4 && b[1] > H - 0.4);
        if (edgeOnBorder) continue;
        const mx = (a[0] + b[0]) / 2;
        const my = (a[1] + b[1]) / 2;
        const ge = Math.min(1, glowAt(mx, my));
        const key = r();
        if (key > 0.78) {
          const aa = lit ? 0.03 + 0.1 * ge : 0.025 + 0.05 * r();
          const col = lit ? `rgba(${hex(ICE2)},${aa.toFixed(2)})` : `rgba(200,160,100,${aa.toFixed(2)})`;
          edges += `<line x1="${a[0].toFixed(2)}" y1="${a[1].toFixed(2)}" x2="${b[0].toFixed(2)}" y2="${b[1].toFixed(2)}" stroke="${col}" stroke-width="1.1" stroke-linecap="round"/>`;
        } else if (key < 0.28) {
          const aa = lit ? 0.07 : 0.12;
          edges += `<line x1="${a[0].toFixed(2)}" y1="${a[1].toFixed(2)}" x2="${b[0].toFixed(2)}" y2="${b[1].toFixed(2)}" stroke="rgba(0,0,0,${aa})" stroke-width="1.3" stroke-linecap="round"/>`;
        }
      }
    }
  });

  let u = `<rect width="${W}" height="${H}" fill="${lit ? "#06141c" : "#050302"}"/>`;
  if (lit) {
    defs += `<radialGradient id="${id}core"><stop offset="0" stop-color="rgb(238,251,255)" stop-opacity="1"/><stop offset=".18" stop-color="rgb(${hex(ICE)})" stop-opacity=".95"/><stop offset=".5" stop-color="rgb(${hex(ICE2)})" stop-opacity=".62"/><stop offset="1" stop-color="rgb(40,110,180)" stop-opacity="0"/></radialGradient>`;
    cores.forEach((c) => {
      u += `<ellipse cx="${c.x}" cy="${c.y}" rx="${c.r}" ry="${c.r * 0.62}" fill="url(#${id}core)" opacity="${c.k * (soft ? 0.93 : 0.95)}"/>`;
    });
  } else {
    defs += `<radialGradient id="${id}warm"><stop offset="0" stop-color="rgb(120,84,44)" stop-opacity=".30"/><stop offset="1" stop-color="rgb(60,40,20)" stop-opacity="0"/></radialGradient>`;
    u += `<ellipse cx="210" cy="14" rx="150" ry="30" fill="url(#${id}warm)"/><ellipse cx="60" cy="40" rx="90" ry="22" fill="url(#${id}warm)" opacity=".6"/>`;
  }
  under = u;

  if (soft) {
    const vr = rng(seed * 29 + 3);
    defs += `<filter id="${id}veil" x="-20%" y="-40%" width="140%" height="180%">
      <feTurbulence type="fractalNoise" baseFrequency="0.012 0.038" numOctaves="3" seed="${seed + 11}" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.16  0 0 0 0 0.10  0 0 0 0 0.06  0 0 0 0.55 0" result="c"/>
      <feGaussianBlur in="c" stdDeviation="1.4"/>
    </filter>`;
    const veilTint = lit ? "rgba(22,12,8,.28)" : "rgba(12,7,4,.34)";
    veils += `<rect width="${W}" height="${H}" fill="${veilTint}" filter="url(#${id}veil)" style="mix-blend-mode:multiply"/>`;
    for (let k = 0; k < 6; k++) {
      const cx = 24 + vr() * 292;
      const cy = 8 + vr() * 32;
      const rx = 22 + vr() * 58;
      const ry = 4.5 + vr() * 10;
      const rot = (vr() - 0.5) * 48;
      const g = Math.min(1, glowAt(cx, cy));
      const col = lit
        ? vr() > 0.72
          ? `rgba(${hex(mix(SMOKE_M, ICE2, 0.2))},${(0.07 + 0.08 * g).toFixed(2)})`
          : `rgba(16,9,5,${(0.1 + 0.08 * vr()).toFixed(2)})`
        : `rgba(${hex(mix(SMOKE_D, SMOKE_L, vr() * 0.35))},${(0.08 + 0.08 * vr()).toFixed(2)})`;
      veils += `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" transform="rotate(${rot.toFixed(1)} ${cx.toFixed(1)} ${cy.toFixed(1)})" fill="${col}"/>`;
    }

    const fr = rng(seed * 17 + 5);
    const starts: [number, number, number, number][] = [
      [30, 38, -0.35, 120],
      [110, 8, 0.55, 90],
      [175, 40, -0.2, 110],
      [250, 10, 0.7, 80],
      [300, 36, -0.6, 70],
      [70, 22, 0.15, 55],
      [210, 28, -0.9, 65],
    ];
    starts.forEach(([x, y, ang, len]) => {
      const pts = walkFracture(fr, x + (fr() - 0.5) * 8, y + (fr() - 0.5) * 6, ang + (fr() - 0.5) * 0.25, len * (0.7 + fr() * 0.35), 0.48);
      const mid = pts[Math.floor(pts.length / 2)] || pts[0]!;
      const ge = Math.min(1, glowAt(mid[0], mid[1]));
      const stroke = lit ? `rgba(${hex(mix([30, 44, 58], ICE2, 0.45))},${(0.08 + 0.14 * ge).toFixed(2)})` : `rgba(6,3,2,${(0.1 + 0.08 * fr()).toFixed(2)})`;
      fracs += `<path d="${pathOf(pts)}" fill="none" stroke="${stroke}" stroke-width="${(0.35 + fr() * 0.28).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`;
      if (pts.length > 4 && fr() > 0.35) {
        const a = Math.floor(fr() * (pts.length - 3)) + 1;
        const seg = pts.slice(a, a + 2 + (fr() > 0.55 ? 1 : 0));
        const gcol = lit ? `rgba(${hex(mix(ICE, [255, 255, 255], 0.3))},${(0.18 + 0.32 * ge).toFixed(2)})` : `rgba(230,190,120,${(0.1 + 0.14 * fr()).toFixed(2)})`;
        glints += `<path d="${pathOf(seg)}" fill="none" stroke="${gcol}" stroke-width="${(0.45 + fr() * 0.35).toFixed(2)}" stroke-linecap="round"/>`;
      }
    });
  }

  if (gears) {
    const G: [number, number, number, number, number, number, number][] = [
      [78, 26, 23, 14, 4.2, 5, 5],
      [132, 12, 15, 10, 3.4, 3.6, 4],
      [196, 36, 19, 12, 3.8, 4.4, 5],
      [252, 14, 13, 9, 3.2, 3.2, 4],
      [306, 34, 22, 13, 4.2, 5, 6],
      [24, -6, 16, 10, 3.4, 3.6, 4],
    ];
    defs += `<radialGradient id="${id}gear" gradientUnits="userSpaceOnUse" cx="190" cy="24" r="190"><stop offset="0" stop-color="rgb(150,214,238)"/><stop offset=".22" stop-color="rgb(176,150,92)"/><stop offset=".6" stop-color="rgb(112,82,40)"/><stop offset="1" stop-color="rgb(58,40,18)"/></radialGradient>
    <filter id="${id}blur" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation=".4"/></filter>`;
    let gs = "";
    G.forEach(([cx, cy, R, t, th, hub, sp], i) => {
      const rot = i * 11;
      gs += `<g transform="rotate(${rot} ${cx} ${cy})"><path d="${gearPath(cx, cy, R, t, th, hub)}" fill="url(#${id}gear)" fill-rule="evenodd" stroke="rgba(20,12,4,.7)" stroke-width=".7"/><path d="${spokesPath(cx, cy, R, hub + 1, sp, 2.4)}" fill="url(#${id}gear)" stroke="rgba(20,12,4,.6)" stroke-width=".5"/><circle cx="${cx}" cy="${cy}" r="${svgRadius(hub * 0.5)}" fill="rgb(40,28,12)"/></g>`;
    });
    gs += `<path d="M0,44 C40,34 70,50 120,40 S210,30 250,44 S320,36 340,40" fill="none" stroke="rgba(210,170,96,.55)" stroke-width=".8" stroke-dasharray="2 2.4"/><path d="M110,0 C120,16 150,22 170,8" fill="none" stroke="rgba(210,170,96,.5)" stroke-width=".7"/>`;
    under += `<g filter="url(#${id}blur)" opacity="${lit ? 0.95 : 0}">${gs}</g>`;
  }

  if (!soft) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" width="100%" height="100%"><defs>${defs}<filter id="${id}eb" x="-5%" y="-10%" width="110%" height="120%"><feGaussianBlur stdDeviation="1.1"/></filter></defs>${under}${over}${spec}${lit ? `<g filter="url(#${id}eb)" opacity=".9">${edges}</g>` : ""}${edges}</svg>`;
  }
  defs += `<filter id="${id}plane" x="-4%" y="-16%" width="108%" height="132%"><feGaussianBlur stdDeviation="0.34"/></filter>`;
  defs += `<filter id="${id}ridge" x="-6%" y="-20%" width="112%" height="140%"><feGaussianBlur stdDeviation="0.85"/></filter>`;
  defs += `<filter id="${id}vblur" x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="0.9"/></filter>`;
  defs += `<filter id="${id}fblur" x="-8%" y="-24%" width="116%" height="148%"><feGaussianBlur stdDeviation="0.35"/></filter>`;
  defs += `<filter id="${id}gblur" x="-8%" y="-24%" width="116%" height="148%"><feGaussianBlur stdDeviation="0.45"/></filter>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" width="100%" height="100%"><defs>${defs}</defs>${under}<g filter="url(#${id}plane)">${over}${spec}</g><g filter="url(#${id}vblur)" opacity=".7">${veils}</g><g filter="url(#${id}ridge)">${edges}</g><g filter="url(#${id}fblur)">${fracs}</g><g filter="url(#${id}gblur)">${glints}</g></svg>`;
}

export function wellMarkup(id: string, lit: boolean): string {
  return quartzSVG({ lit, soft: true, seed: 7, gears: false, id });
}
