import { svgRadius } from "@/lib/svg-radius";
// Option D recessed cut crystal, with the outer beaded rim retinted to the locked 24k bullion coin.
// The blackened-bronze face, sharp cutout, and recessed crystal stay free of face haze.

const TAU = Math.PI * 2;
const f = (n: number) => +n.toFixed(2);
const pol = (cx: number, cy: number, r: number, a: number): [number, number] => [
  cx + r * Math.cos(a),
  cy + r * Math.sin(a),
];

export const COIN_COLORS = {
  /** Deep emerald crystal. Info, Settings, and Download rest on this one key. */
  emerald: { hi: "#3f9f7a", mid: "#2a8f68", deep: "#1f7a56", dark: "#0c3a28", hot: "#a9dcc6" },
  yellow: { hi: "#ffe066", mid: "#ffd43b", deep: "#b08400", dark: "#5e4600", hot: "#fffef2" },
  /**
   * Pack-ice ramp for callers that still read the shared `--pack-ice` tokens.
   * The resting coins do not use it. An open Download coin paints its own ink dish and ice arrow.
   */
  packIce: {
    hi: "var(--pack-ice, #6ebbe8)",
    mid: "var(--pack-ice-soft, #489fd4)",
    deep: "var(--pack-ice-deep, #2283bf)",
    dark: "var(--pack-ice-dark, #154566)",
    hot: "var(--pack-ice-pale, #d1ecfa)",
  },
} as const;

/** The resting Info, gear, and Download glyphs share this emerald as the crystal face (C.hi). */
export const CRYSTAL_TEAL = COIN_COLORS.emerald.hi;

/** The dish's own smoky brown, lifted in lightness only (the dark cast stops are hue 26 to 28), so a lit dish never shifts hue. */
export const DISH_GLOW = "#a06c3c";

export type CoinColor = keyof typeof COIN_COLORS;
export type CoinGlyph = "info" | "gear" | "down" | "up";
export type CoinVariant = "A" | "B" | "C" | "D";

type Glyph = {
  d: (round: boolean) => string;
  skel: string;
  spark: [number, number];
  facets: () => string;
};

/** Bigger crystals: the gear grows from about 22px to 27px (outer radius 25.5 to 31 in the 100 viewBox). */
const GEAR_RO = 31;
const GEAR_K = GEAR_RO / 25.5;

function gearPath() {
  const T = 8;
  const Ro = GEAR_RO;
  const Rr = +(19.8 * GEAR_K).toFixed(2);
  const Rh = +(7.6 * GEAR_K).toFixed(2);
  const p = TAU / T;
  let d = "";
  for (let k = 0; k < T; k++) {
    const a = k * p - Math.PI / 2;
    const pts = (
      [
        [Rr, a - p * 0.27],
        [Ro, a - p * 0.15],
        [Ro, a + p * 0.15],
        [Rr, a + p * 0.27],
      ] as const
    ).map(([r, t]) => pol(50, 50, r, t));
    d += (k ? "L" : "M") + pts.map((q) => f(q[0]) + " " + f(q[1])).join("L");
    const [nx, ny] = pol(50, 50, Rr, (k + 1) * p - Math.PI / 2 - p * 0.27);
    d += `A${Rr} ${Rr} 0 0 1 ${f(nx)} ${f(ny)}`;
  }
  d += "Z";
  d += `M${50 + Rh} 50A${Rh} ${Rh} 0 1 0 ${50 - Rh} 50A${Rh} ${Rh} 0 1 0 ${50 + Rh} 50Z`;
  return d;
}

const octagon = (cx: number, cy: number, r: number) =>
  Array.from({ length: 8 }, (_, i) => pol(cx, cy, r, ((i + 0.5) * TAU) / 8)).map((q) => f(q[0]) + " " + f(q[1]));

const wedges = (cx: number, cy: number, n: number, R: number, light: string, dark: string, a0 = 0) =>
  Array.from({ length: n }, (_, i) => {
    const [x1, y1] = pol(cx, cy, R, a0 + (i * TAU) / n);
    const [x2, y2] = pol(cx, cy, R, a0 + ((i + 1) * TAU) / n);
    return `<path d="M${cx} ${cy}L${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}Z" fill="${i % 2 ? dark : light}"/>`;
  }).join("");

/** Info "i": about 20px tall grows to about 25px (45 to 56.8 units) and is centered like the Download arrow. */
const INFO_K = 1.262;
const INFO_CY = 47.45;
/** Same vertical center as the Download arrow (22.5 to 76 units). */
const INFO_MID = 49.25;
const IX = (x: number) => f(50 + (x - 50) * INFO_K);
const IY = (y: number) => f(INFO_MID + (y - INFO_CY) * INFO_K);
const INFO_FACET_XF = `matrix(${INFO_K} 0 0 ${INFO_K} ${f(50 - 50 * INFO_K)} ${f(INFO_MID - INFO_CY * INFO_K)})`;

const GLYPH: Record<CoinGlyph, Glyph> = {
  info: {
    d: (round) =>
      `M${IX(45.4)} ${IY(42.2)}H${IX(54.6)}L${IX(57.2)} ${IY(44.8)}V${IY(67.4)}L${IX(54.6)} ${IY(70)}H${IX(45.4)}L${IX(42.8)} ${IY(67.4)}V${IY(44.8)}Z` +
      (round
        ? `M50 ${IY(24.6)}A${f(6.1 * INFO_K)} ${f(6.1 * INFO_K)} 0 1 1 49.99 ${IY(24.6)}Z`
        : "M" + octagon(50, +IY(31), 6.6 * INFO_K).join("L") + "Z"),
    skel: `M50 ${IY(46.5)}V${IY(65.5)}`,
    spark: [+IX(45.6), +IY(43.2)],
    facets: () =>
      `<g transform="${INFO_FACET_XF}"><path d="M42 41H50V71H42Z" fill="#fff" opacity=".32"/><path d="M50 41H58V71H50Z" fill="#000" opacity=".26"/>
      <path d="M42 41H58V45.6H42Z" fill="#fff" opacity=".28"/><path d="M42 66.6H58V71H42Z" fill="#000" opacity=".3"/>` +
      `<g opacity="1" transform="translate(0 0)">${wedges(50, 31, 8, 9, "rgba(255,255,255,.34)", "rgba(0,0,0,.28)", 0.39)}</g></g>`,
  },
  gear: {
    d: () => gearPath(),
    skel: `M50 ${f(50 - 14.4 * GEAR_K)}A${f(14.4 * GEAR_K)} ${f(14.4 * GEAR_K)} 0 1 1 49.99 ${f(50 - 14.4 * GEAR_K)}Z`,
    spark: [+f(50 - 12.8 * GEAR_K), +f(50 - 12.6 * GEAR_K)],
    facets: () =>
      `<g>${wedges(50, 50, 16, 40, "rgba(255,255,255,.30)", "rgba(0,0,0,.26)", -Math.PI / 2 + 0.2)}</g>` +
      `<circle cx="50" cy="50" r="${svgRadius(f(10.5 * GEAR_K))}" fill="none" stroke="rgba(255,255,255,.4)" stroke-width="1.4"/>`,
  },
  down: {
    d: () =>
      "M43.6 22.5H56.4V41.2H66.8L50 60.4L33.2 41.2H43.6Z" + "M31.6 66.4H68.4L71 69V73.4L68.4 76H31.6L29 73.4V69Z",
    skel: "M50 25V52M33 71.2H67",
    spark: [44.6, 24.8],
    facets: () =>
      `<path d="M42 21H50V41H30V62H50V21Z" fill="#fff" opacity=".0"/>
      <path d="M43 21H50V41H33L50 61Z" fill="#fff" opacity=".30"/><path d="M50 21H57V41H67L50 61Z" fill="#000" opacity=".26"/>
      <path d="M33 41L50 61L35 41Z" fill="#000" opacity=".16"/>
      <path d="M28 66H72V70.2H28Z" fill="#fff" opacity=".32"/><path d="M28 70.2H72V77H28Z" fill="#000" opacity=".3"/>`,
  },
  up: {
    d: () =>
      "M43.6 77.5H56.4V58.8H66.8L50 39.6L33.2 58.8H43.6Z" + "M31.6 24H68.4L71 26.6V31L68.4 33.6H31.6L29 31V26.6Z",
    skel: "M50 75V48M33 28.8H67",
    spark: [44.6, 75.2],
    facets: () =>
      `<path d="M42 79H50V59H30V38H50V79Z" fill="#fff" opacity=".0"/>
      <path d="M43 79H50V59H33L50 39Z" fill="#fff" opacity=".30"/><path d="M50 79H57V59H67L50 39Z" fill="#000" opacity=".26"/>
      <path d="M33 59L50 39L35 59Z" fill="#000" opacity=".16"/>
      <path d="M28 23H72V27.2H28Z" fill="#fff" opacity=".32"/><path d="M28 27.2H72V34H28Z" fill="#000" opacity=".3"/>`,
  },
};

const RIM_STOPS = (
  id: string,
) => `<linearGradient id="${id}rim" x1="14" y1="8" x2="86" y2="92" gradientUnits="userSpaceOnUse">
  <stop offset="0" stop-color="#fbe7a0"/><stop offset=".2" stop-color="#cf9f3e"/><stop offset=".5" stop-color="#7a5320"/>
  <stop offset=".74" stop-color="#dcb257"/><stop offset="1" stop-color="#4f350f"/></linearGradient>`;

function beads(id: string, n: number, r: number, rb: number, rot = 0) {
  let s = "";
  for (let i = 0; i < n; i++) {
    const [x, y] = pol(50, 50, r, rot + (i * TAU) / n);
    s += `<circle cx="${f(x + 0.45)}" cy="${f(y + 0.7)}" r="${svgRadius(rb)}" fill="#2a1a06" opacity=".5"/><circle cx="${f(x)}" cy="${f(y)}" r="${svgRadius(rb)}" fill="url(#${id}bead)"/>`;
  }
  return s;
}

function ticks(n: number, r0: number, r1: number, op = 0.55) {
  let s = "";
  for (let i = 0; i < n; i++) {
    const [x0, y0] = pol(50, 50, r0, (i * TAU) / n);
    const [x1, y1] = pol(50, 50, r1, (i * TAU) / n);
    s += `M${f(x0)} ${f(y0)}L${f(x1)} ${f(y1)}`;
  }
  return `<path d="${s}" stroke="#3b270b" stroke-width=".55" opacity="${op}" fill="none"/>`;
}

export type CoinOptions = {
  v?: CoinVariant;
  g?: CoinGlyph;
  color: CoinColor;
  lit?: boolean;
  id?: string;
  px?: number;
  /** "pale" keeps the original brass rim. The default rim is the locked 24k bullion gold. */
  rim?: "pale" | "24k";
  /**
   * Open-panel dish and glyph. The beaded gold rim is unchanged.
   * cobalt: Info. iron: Settings. ink: Download.
   */
  enamel?: CoinEnamel;
};

/** Inner dish and glyph while that coin's panel is open. The rim is not part of this. */
export type CoinEnamel = "cobalt" | "iron" | "ink";

type EnamelLook = {
  cast: readonly [string, string, string];
  castMid: string;
  bodyStops: string;
  rimStroke: string;
  coreFlood: string;
  coreOpacity: number;
  skelStroke: string;
  skelOpacity: string;
  facets: string;
  facetGroupOpacity: number;
  hammer: string;
  wallHi: string;
  wallHot: string;
  spark: "none" | "keep";
  /** Drawn inside the glyph clip, after the skeleton. */
  insideClip: string;
  /** Drawn after the dish fill. Download's ice halo lives here. */
  mid: string;
  /** Drawn last, on top of the lip. Info's quartz star lives here. */
  end: string;
  extraDefs: string;
};

function enamelLook(enamel: CoinEnamel, _g: CoinGlyph, id: string, gd: string): EnamelLook {
  const P = (s: string) => `${id}${s}`;
  if (enamel === "cobalt") {
    return {
      cast: ["#3f70d8", "#1e4fb8", "#0d2a6a"],
      castMid: ".5",
      bodyStops: `<stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#f8f8f7"/><stop offset="1" stop-color="#efefec"/>`,
      rimStroke: "#d2d2cd",
      coreFlood: "#ffffff",
      coreOpacity: 0.85,
      skelStroke: "#ffffff",
      skelOpacity: ".85",
      facets:
        `<g transform="${INFO_FACET_XF}"><path d="M42 41H50V71H42Z" fill="#fff" opacity=".45"/><path d="M50 41H58V71H50Z" fill="#1a1d22" opacity=".17"/>` +
        `<path d="M42 41H58V45.6H42Z" fill="#fff" opacity=".4"/><path d="M42 66.6H58V71H42Z" fill="#1a1d22" opacity=".2"/>` +
        `<g opacity="1">${wedges(50, 31, 8, 9, "rgba(255,255,255,.45)", "rgba(20,22,26,.24)", 0.39)}</g></g>`,
      facetGroupOpacity: 0.66,
      hammer: ".07",
      wallHi: "#f8f8f7",
      wallHot: "#ffffff",
      spark: "none",
      insideClip: `<line x1="47.2" y1="42" x2="47.2" y2="81" stroke="url(#${P("qxsh")})" stroke-width="3"/>`,
      mid: "",
      end:
        `<g transform="translate(44.6 45.6)"><circle r="4" fill="url(#${P("qxhalo")})"/>` +
        `<path d="M0 -3.25Q0.4375 -0.4375 3.25 0Q0.4375 0.4375 0 3.25Q-0.4375 0.4375 -3.25 0Q-0.4375 -0.4375 0 -3.25Z" fill="#fff"/></g>`,
      extraDefs:
        `<linearGradient id="${P("qxsh")}" gradientUnits="userSpaceOnUse" x1="45.4" y1="0" x2="49.2" y2="0">` +
        `<stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".42" stop-color="#fff" stop-opacity="0.6"/>` +
        `<stop offset=".58" stop-color="#fff" stop-opacity="0.6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
        `<radialGradient id="${P("qxhalo")}"><stop offset="0" stop-color="#fff" stop-opacity=".75"/>` +
        `<stop offset=".45" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`,
    };
  }
  if (enamel === "iron") {
    const star = quartzStar(P, 34.44, 36.08);
    return {
      cast: ["#ffb366", "#ff8e25", "#b85406"],
      castMid: ".5",
      bodyStops: QUARTZ_BODY,
      rimStroke: "#d2d2cd",
      coreFlood: "#ffffff",
      coreOpacity: 0.85,
      skelStroke: "#ffffff",
      skelOpacity: ".85",
      facets:
        `<g>${wedges(50, 50, 16, 40, "rgba(255,255,255,.45)", "rgba(20,22,26,.24)", -Math.PI / 2 + 0.2)}</g>` +
        `<circle cx="50" cy="50" r="${svgRadius(f(10.5 * GEAR_K))}" fill="none" stroke="#1a1d22" stroke-opacity=".35" stroke-width="1.4"/>`,
      facetGroupOpacity: 1,
      hammer: ".16",
      wallHi: "#f8f8f7",
      wallHot: "#ffffff",
      spark: "none",
      insideClip: "",
      mid: "",
      end:
        `<g transform="translate(0 1.4)"><path class="hq-gear-outline" d="${gd}" fill="none" fill-rule="evenodd" stroke="#2a1a10" stroke-width="2.18" stroke-linejoin="round"/></g>` +
        star,
      extraDefs: quartzHalo(P),
    };
  }
  const star = quartzStar(P, 44.6, 26.2);
  return {
    cast: ["#4a7a50", "#355e3b", "#1f3d24"],
    castMid: ".5",
    bodyStops: QUARTZ_BODY,
    rimStroke: "#d2d2cd",
    coreFlood: "#ffffff",
    coreOpacity: 0.85,
    skelStroke: "#ffffff",
    skelOpacity: ".85",
    facets:
      `<path d="M42 21H50V41H30V62H50V21Z" fill="#fff" opacity=".0"/>` +
      `<path d="M43 21H50V41H33L50 61Z" fill="#fff" opacity=".45"/><path d="M50 21H57V41H67L50 61Z" fill="#1a1d22" opacity=".17"/>` +
      `<path d="M33 41L50 61L35 41Z" fill="#000" opacity=".16"/>` +
      `<path d="M28 66H72V70.2H28Z" fill="#fff" opacity=".4"/><path d="M28 70.2H72V77H28Z" fill="#1a1d22" opacity=".2"/>`,
    facetGroupOpacity: 0.66,
    hammer: ".07",
    wallHi: "#f8f8f7",
    wallHot: "#ffffff",
    spark: "none",
    insideClip: `<line x1="47.2" y1="22" x2="47.2" y2="62" stroke="url(#${P("qxsh")})" stroke-width="3"/>`,
    mid: "",
    end: star,
    extraDefs:
      `<linearGradient id="${P("qxsh")}" gradientUnits="userSpaceOnUse" x1="45.4" y1="0" x2="49.2" y2="0">` +
      `<stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".42" stop-color="#fff" stop-opacity="0.6"/>` +
      `<stop offset=".58" stop-color="#fff" stop-opacity="0.6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
      quartzHalo(P),
  };
}

const QUARTZ_BODY = `<stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#f8f8f7"/><stop offset="1" stop-color="#efefec"/>`;

function quartzHalo(P: (suffix: string) => string) {
  return (
    `<radialGradient id="${P("qxhalo")}"><stop offset="0" stop-color="#fff" stop-opacity=".75"/>` +
    `<stop offset=".45" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`
  );
}

function quartzStar(P: (suffix: string) => string, x: number, y: number) {
  return (
    `<g transform="translate(${x} ${y})"><circle r="4" fill="url(#${P("qxhalo")})"/>` +
    `<path d="M0 -3.25Q0.4375 -0.4375 3.25 0Q0.4375 0.4375 0 3.25Q-0.4375 0.4375 -3.25 0Q-0.4375 -0.4375 0 -3.25Z" fill="#fff"/></g>`
  );
}

function coinPale({ v = "A", g = "info", color, lit = true, id = "c", px, enamel }: CoinOptions) {
  const C = COIN_COLORS[color];
  const G = GLYPH[g];
  const A = v === "A";
  const B = v === "B";
  const Cc = v === "C";
  const D = v === "D";
  const round = !(A || D);
  const gd = G.d(round);
  const P = (s: string) => `${id}${s}`;
  const look = enamel ? enamelLook(enamel, g, id, gd) : null;
  const rimOuter = B ? 47.2 : 46.6;
  const stepR = B ? 37.2 : 36.4;
  const dishR = A ? 34.6 : B ? 33.6 : 35.6;

  const bEl = A || D ? 42 : B ? 50 : 50;
  const bExp = A || D ? 20 : 14;
  const bKs = A || D ? 1.25 : 1.1;
  const bRad = (bEl * Math.PI) / 180;
  const bHz = (Math.sin(bRad) + 1) / Math.hypot(Math.cos(bRad), Math.sin(bRad) + 1);
  const bInt = (-(bKs * Math.pow(bHz, bExp)) * 1.5 + 0.015).toFixed(3);
  const defs = `
  ${RIM_STOPS(id)}
  <radialGradient id="${P("bead")}" cx=".34" cy=".3" r=".8"><stop offset="0" stop-color="#fffbe0"/><stop offset=".4" stop-color="#e2b84e"/><stop offset="1" stop-color="#6b4a14"/></radialGradient>
  <linearGradient id="${P("sock")}" x1="20" y1="10" x2="80" y2="92" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#050302"/><stop offset=".55" stop-color="#1b1008"/><stop offset="1" stop-color="#9a7436"/></linearGradient>
  <linearGradient id="${P("lip")}" x1="20" y1="10" x2="80" y2="92" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#050201"/><stop offset=".5" stop-color="#3a260f"/><stop offset="1" stop-color="#e6c06a"/></linearGradient>
  <linearGradient id="${P("rimhi")}" x1="16" y1="10" x2="84" y2="90" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff8d6" stop-opacity=".95"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#2a1804" stop-opacity=".8"/></linearGradient>
  <radialGradient id="${P("dish")}" cx=".5" cy=".46" r=".62"><stop offset="0" stop-color="${Cc ? "#3f2c1a" : "#34231a"}"/><stop offset=".62" stop-color="#1c110a"/><stop offset="1" stop-color="#090503"/></radialGradient>
  <linearGradient id="${P("dishshade")}" x1="0" y1="14" x2="0" y2="62" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#000" stop-opacity=".62"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
  <radialGradient id="${P("vig")}" cx=".5" cy=".5" r=".5"><stop offset=".62" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".6"/></radialGradient>
  <filter id="${P("brush")}" x="0" y="0" width="100" height="100" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency=".012 .9" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 .95  0 0 0 0 .8  0 0 0 1.4 -.55"/><feComposite in2="SourceAlpha" operator="in"/></filter>
  <filter id="${P("blur1")}" x="-20" y="-20" width="140" height="140" filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation="1"/></filter>
  <filter id="${P("blur3")}" x="-20" y="-20" width="140" height="140" filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation="3.2"/></filter>
  <filter id="${P("blur6")}" x="-20" y="-20" width="140" height="140" filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation="${B ? 6.5 : 5.2}"/></filter>
  <filter id="${P("core")}" x="0" y="0" width="100" height="100" filterUnits="userSpaceOnUse"><feMorphology in="SourceAlpha" operator="erode" radius="${B ? 2.3 : 2.7}" result="e"/><feGaussianBlur in="e" stdDeviation="${B ? 2.0 : 1.2}" result="b"/><feFlood flood-color="${look?.coreFlood ?? C.hot}"/><feComposite in2="b" operator="in"/></filter>
  <filter id="${P("bev")}" x="0" y="0" width="100" height="100" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
    <feGaussianBlur in="SourceAlpha" stdDeviation="${A || D ? 0.7 : B ? 1.5 : 0.85}" result="bl"/>
    <feSpecularLighting in="bl" surfaceScale="${A || D ? 3.6 : B ? 4.2 : 3.2}" specularConstant="${A || D ? 1.25 : 1.1}" specularExponent="${A || D ? 20 : 14}" lighting-color="#ffffff" result="sp"><feDistantLight azimuth="225" elevation="${A || D ? 42 : 50}"/></feSpecularLighting>
    <feComponentTransfer in="sp" result="sp2"><feFuncR type="linear" slope="1.5" intercept="${bInt}"/><feFuncG type="linear" slope="1.5" intercept="${bInt}"/><feFuncB type="linear" slope="1.5" intercept="${bInt}"/><feFuncA type="linear" slope="1.5" intercept="${bInt}"/></feComponentTransfer>
    <feComposite in="sp2" in2="SourceAlpha" operator="in" result="spin"/>
    <feOffset in="SourceAlpha" dx="-.9" dy="-.9" result="off"/><feComposite in="SourceAlpha" in2="off" operator="out" result="edge"/>
    <feFlood flood-color="#000" flood-opacity="${lit ? 0.55 : 0.7}"/><feComposite in2="edge" operator="in" result="dk"/>
    <feMerge>${Cc ? '<feMergeNode in="SourceGraphic"/>' : ""}<feMergeNode in="spin"/><feMergeNode in="dk"/></feMerge>
  </filter>
  <filter id="${P("frost")}" x="0" y="0" width="100" height="100" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="9"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.6 -.62"/></filter>
  <clipPath id="${P("clipG")}"><path d="${gd}" clip-rule="evenodd"/></clipPath>
  <clipPath id="${P("clipD")}"><circle cx="50" cy="50" r="${svgRadius(dishR)}"/></clipPath>
  <linearGradient id="${P("body")}" x1="28" y1="24" x2="72" y2="76" gradientUnits="userSpaceOnUse">
    ${
      look
        ? look.bodyStops
        : lit
          ? `<stop offset="0" stop-color="${C.hi}"/><stop offset=".5" stop-color="${C.mid}"/><stop offset="1" stop-color="${C.deep}"/>`
          : `<stop offset="0" stop-color="#8f877a"/><stop offset=".45" stop-color="#4a443c"/><stop offset="1" stop-color="#241f1a"/>`
    }
  </linearGradient>
  ${look?.extraDefs ?? ""}
  <radialGradient id="${P("halo")}" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${C.mid}" stop-opacity="${B ? 0.8 : 0.62}"/><stop offset=".55" stop-color="${C.deep}" stop-opacity=".4"/><stop offset="1" stop-color="${C.deep}" stop-opacity=".16"/></radialGradient>
  <linearGradient id="${P("sheen")}" x1="26" y1="22" x2="74" y2="78" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#e9efff" stop-opacity=".0"/><stop offset=".28" stop-color="#dfe8ff" stop-opacity=".42"/><stop offset=".42" stop-color="#dfe8ff" stop-opacity=".0"/><stop offset=".66" stop-color="#ffe9c0" stop-opacity=".26"/><stop offset=".8" stop-color="#ffe9c0" stop-opacity="0"/></linearGradient>
  <linearGradient id="${P("edgeS")}" x1="26" y1="22" x2="74" y2="78" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".5" stop-color="#fff" stop-opacity=".25"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></linearGradient>
  `;

  let rim = `<circle cx="50" cy="50" r="${svgRadius(rimOuter)}" fill="url(#${P("rim")})"/>
    <circle cx="50" cy="50" r="${svgRadius(rimOuter)}" fill="#fff" filter="url(#${P("brush")})" opacity=".2"/>
    ${ticks(B ? 64 : 80, rimOuter - 1.7, rimOuter - 0.15, B ? 0.7 : 0.5)}
    <circle cx="50" cy="50" r="${svgRadius(rimOuter - 0.35)}" fill="none" stroke="url(#${P("rimhi")})" stroke-width=".8"/>
    ${beads(id, A ? 36 : B ? 28 : 32, B ? 42.2 : 41.4, A ? 2.05 : B ? 2.85 : 2.4, A ? 0 : 0.05)}
    <circle cx="50" cy="50" r="${svgRadius(stepR)}" fill="none" stroke="#2e1c06" stroke-width="${B ? 2.3 : 1.2}" opacity=".85"/>
    <circle cx="50" cy="50" r="${svgRadius(stepR + (B ? 0.3 : 0.2))}" fill="none" stroke="url(#${P("rimhi")})" stroke-width="${B ? 1.1 : 0.6}"/>`;
  if (B) {
    rim += `<circle cx="50" cy="50" r="${svgRadius(stepR - 1.6)}" fill="url(#${P("rim")})"/><circle cx="50" cy="50" r="${svgRadius(stepR - 1.6)}" fill="#fff" filter="url(#${P("brush")})" opacity=".18"/>
    <circle cx="50" cy="50" r="${svgRadius(stepR - 1.6)}" fill="none" stroke="url(#${P("rimhi")})" stroke-width=".7"/><circle cx="50" cy="50" r="${svgRadius(dishR + 0.9)}" fill="none" stroke="#1d1004" stroke-width="1.2"/>`;
  } else {
    rim += `<circle cx="50" cy="50" r="${svgRadius(dishR + 1)}" fill="none" stroke="url(#${P("lip")})" stroke-width="1.4"/>`;
  }

  let inner = "";
  const spark = ([x, y]: [number, number], col: string, op: number) =>
    `<path d="M${x} ${y - 2.6}Q${x + 0.35} ${y - 0.35} ${x + 2.6} ${y}Q${x + 0.35} ${y + 0.35} ${x} ${y + 2.6}Q${x - 0.35} ${y + 0.35} ${x - 2.6} ${y}Q${x - 0.35} ${y - 0.35} ${x} ${y - 2.6}Z" fill="${col}" opacity="${op}"/>`;
  const glyphLit = () => `
    <g clip-path="url(#${P("clipG")})">
      <rect width="100" height="100" fill="url(#${P("body")})"/>
      <path d="${gd}" fill="${C.mid}" fill-rule="evenodd" opacity=".0"/>
      <path d="${gd}" fill-rule="evenodd" filter="url(#${P("core")})" opacity="${look?.coreOpacity ?? (A ? 0.95 : 0.85)}"/>
      ${A || D ? `<g opacity="${look?.facetGroupOpacity ?? (g === "gear" ? 0.48 : 0.66)}">${look?.facets ?? G.facets()}</g>` : ""}
      ${A || B || D ? `<path d="${gd}" fill="none" fill-rule="evenodd" stroke="${look?.rimStroke ?? C.deep}" stroke-width="${A || D ? 3.2 : 4}" stroke-linejoin="round" opacity="${A || D ? 0.5 : 0.4}"/>` : ""}
      ${A || D ? `<path d="${G.skel}" stroke="${look?.skelStroke ?? C.hot}" stroke-width=".9" fill="none" opacity="${look?.skelOpacity ?? ".85"}" filter="url(#${P("blur1")})"/>` : ""}
      ${look?.insideClip ?? ""}
    </g>
    <path d="${gd}" fill-rule="evenodd" fill="#000" filter="url(#${P("bev")})"/>
    <path d="${gd}" fill-rule="evenodd" fill="none" stroke="url(#${P("edgeS")})" stroke-width=".5"/>
    ${A || D ? (look?.spark === "none" ? "" : spark(G.spark, "#fff", 0.95)) : ""}`;
  const glyphOff = () => `
    <g clip-path="url(#${P("clipG")})">
      <rect width="100" height="100" fill="url(#${P("body")})"/>
      <rect width="100" height="100" fill="#fff" filter="url(#${P("frost")})" opacity=".34"/>
      ${
        A || D
          ? G.facets()
              .replace(/opacity="\.(\d+)"/g, (_m, d: string) => `opacity=".${Math.max(1, Math.round(+d * 0.55))}"`)
              .replace(/rgba\(255,255,255,\.(\d+)\)/g, "rgba(255,255,255,.2)")
              .replace(/rgba\(0,0,0,\.(\d+)\)/g, "rgba(0,0,0,.22)")
          : ""
      }
      <rect width="100" height="100" fill="url(#${P("sheen")})"/>
    </g>
    <path d="${gd}" fill-rule="evenodd" fill="#000" filter="url(#${P("bev")})" opacity=".95"/>
    <path d="${gd}" fill-rule="evenodd" fill="none" stroke="url(#${P("edgeS")})" stroke-width=".55" opacity=".9"/>`;

  if (A || B) {
    inner += `<circle cx="50" cy="50" r="${svgRadius(dishR)}" fill="url(#${P("dish")})"/>`;
    if (lit) {
      inner += `<g clip-path="url(#${P("clipD")})"><circle cx="50" cy="50" r="${svgRadius(dishR)}" fill="url(#${P("halo")})" opacity=".9"/>
        <path d="${gd}" fill="${C.mid}" fill-rule="evenodd" filter="url(#${P("blur6")})" opacity="${B ? 0.95 : 0.8}"/>
        <path d="${gd}" fill="${C.hi}" fill-rule="evenodd" filter="url(#${P("blur3")})" opacity=".7"/>
        <circle cx="50" cy="50" r="${svgRadius(dishR - 0.6)}" fill="none" stroke="${C.mid}" stroke-width="2.4" opacity=".28" filter="url(#${P("blur1")})"/></g>`;
    }
    inner += `<g clip-path="url(#${P("clipD")})"><rect width="100" height="100" fill="url(#${P("dishshade")})" opacity="${lit ? 0.7 : 1}"/><circle cx="50" cy="50" r="${svgRadius(dishR)}" fill="url(#${P("vig")})"/></g>`;
    inner += `<circle cx="50" cy="50" r="${svgRadius(dishR - 0.4)}" fill="none" stroke="url(#${P("sock")})" stroke-width="1" opacity=".9"/>`;
    if (!lit)
      inner += `<g clip-path="url(#${P("clipD")})"><rect width="100" height="100" fill="url(#${P("sheen")})" opacity=".35"/></g>`;
    inner += lit ? glyphLit() : glyphOff();
    if (B) {
      const R = dishR - 0.4;
      inner += `<g clip-path="url(#${P("clipD")})">
        <defs>
          <radialGradient id="${P("dome")}" cx=".4" cy=".34" r=".78"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".45" stop-color="#fff" stop-opacity=".03"/><stop offset=".86" stop-color="#000" stop-opacity=".18"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></radialGradient>
          <linearGradient id="${P("cres")}" x1="26" y1="24" x2="52" y2="50" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
          <mask id="${P("cm")}" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><circle cx="50" cy="50" r="27.6" fill="#fff"/><circle cx="53.2" cy="53.4" r="26.4" fill="#000"/></mask>
          <linearGradient id="${P("rimlens")}" x1="22" y1="16" x2="80" y2="86" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".7"/><stop offset=".45" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="${lit ? C.hi : "#d9c9a8"}" stop-opacity="${lit ? 0.75 : 0.35}"/></linearGradient>
        </defs>
        <circle cx="50" cy="50" r="${svgRadius(R)}" fill="url(#${P("dome")})"/>
        <circle cx="50" cy="50" r="${svgRadius(R - 0.9)}" fill="none" stroke="url(#${P("rimlens")})" stroke-width="1.5"/>
        <rect width="100" height="100" fill="url(#${P("cres")})" mask="url(#${P("cm")})"/>
        <path d="M66 70.5A24.5 24.5 0 0 1 56 76.2" stroke="#fff" stroke-opacity="${lit ? 0.5 : 0.28}" stroke-width="1.6" stroke-linecap="round" fill="none" filter="url(#${P("blur1")})"/>
        <ellipse cx="37" cy="30.5" rx="2.2" ry="1.2" transform="rotate(-38 37 30.5)" fill="#fff" opacity=".85"/></g>`;
    }
  } else if (D) {
    const R = dishR;
    const drop = 1.4;
    const lip = drop + 0.95;
    inner += `<circle cx="50" cy="50" r="${svgRadius(R + 1.2)}" fill="#050302"/>
      <defs>
        <mask id="${P("hole")}" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><circle cx="50" cy="50" r="${svgRadius(R)}" fill="#fff"/><path d="${gd}" fill="#000" fill-rule="evenodd"/></mask>
        <clipPath id="${P("slit")}"><path d="${gd}" clip-rule="evenodd"/></clipPath>
        <mask id="${P("lipSh")}" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><path d="${gd}" fill="#fff" fill-rule="evenodd"/><path d="${gd}" fill="#000" fill-rule="evenodd" transform="translate(0.22 ${lip})"/></mask>
        <radialGradient id="${P("cast")}" cx=".38" cy=".3" r=".9"><stop offset="0" stop-color="${look?.cast[0] ?? "#5a402a"}"/><stop offset="${look?.castMid ?? ".45"}" stop-color="${look?.cast[1] ?? "#2d1d11"}"/><stop offset="1" stop-color="${look?.cast[2] ?? "#150b05"}"/></radialGradient>
        <filter id="${P("hammer")}" x="0" y="0" width="100" height="100" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency=".32" numOctaves="3" seed="3"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 .8  0 0 0 0 .5  0 0 0 .9 -.38"/><feComposite in2="SourceAlpha" operator="in"/></filter>
        <radialGradient id="${P("dishglow")}" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${DISH_GLOW}" stop-opacity=".5"/><stop offset=".7" stop-color="${DISH_GLOW}" stop-opacity=".34"/><stop offset="1" stop-color="${DISH_GLOW}" stop-opacity=".46"/></radialGradient>
        <linearGradient id="${P("wall")}" x1="30" y1="18" x2="78" y2="86" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#0a0604"/><stop offset=".55" stop-color="#1a1008"/><stop offset="1" stop-color="#2a1c10"/></linearGradient>
        <linearGradient id="${P("wallL")}" x1="24" y1="16" x2="82" y2="88" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#000" stop-opacity=".8"/><stop offset=".45" stop-color="#000" stop-opacity=".05"/><stop offset=".74" stop-color="${look?.wallHi ?? (lit ? C.hi : "#d9c9a8")}" stop-opacity="${lit ? 0.85 : 0.4}"/><stop offset="1" stop-color="${look?.wallHot ?? (lit ? C.hot : "#efe6d4")}" stop-opacity="${lit ? 1 : 0.6}"/></linearGradient>
      </defs>
      <g clip-path="url(#${P("slit")})"><rect width="100" height="100" fill="url(#${P("wall")})"/></g>
      <g clip-path="url(#${P("slit")})">
        <g transform="translate(0 ${drop})">${lit ? glyphLit() : glyphOff()}</g>
      </g>
      <g mask="url(#${P("lipSh")})"><rect width="100" height="100" fill="#000" opacity=".58"/></g>
      <g mask="url(#${P("hole")})">
        <circle cx="50" cy="50" r="${svgRadius(R)}" fill="url(#${P("cast")})"/>
        <circle cx="50" cy="50" r="${svgRadius(R)}" fill="#fff" filter="url(#${P("hammer")})" opacity="${look?.hammer ?? ".16"}"/>
      </g>
      ${look?.mid ?? ""}
      ${
        look
          ? ""
          : `<g class="dish-lit" mask="url(#${P("hole")})" opacity="0">
        <circle cx="50" cy="50" r="${svgRadius(R)}" fill="url(#${P("dishglow")})"/>
        <path d="${gd}" fill="none" fill-rule="evenodd" stroke="${DISH_GLOW}" stroke-width="7" stroke-linejoin="round" filter="url(#${P("blur3")})" opacity=".8"/>
        <circle cx="50" cy="50" r="${svgRadius(R - 1.4)}" fill="none" stroke="${DISH_GLOW}" stroke-width="3" filter="url(#${P("blur1")})" opacity=".55"/>
      </g>`
      }
      <path d="${gd}" fill="none" fill-rule="evenodd" stroke="#0a0603" stroke-width=".45" stroke-linejoin="round"/>
      <g clip-path="url(#${P("slit")})">
        <path d="${gd}" fill="none" fill-rule="evenodd" stroke="url(#${P("wallL")})" stroke-width="0.95" stroke-linejoin="round"/>
      </g>
      <circle cx="50" cy="50" r="${svgRadius(R + 0.5)}" fill="none" stroke="url(#${P("lip")})" stroke-width="1.2"/>
      ${look?.end ?? ""}`;
  } else {
    const R = dishR;
    const plate = lit
      ? `<radialGradient id="${P("pl")}" cx=".5" cy=".5" r=".55"><stop offset="0" stop-color="${C.hot}"/><stop offset=".3" stop-color="${C.hi}"/><stop offset=".72" stop-color="${C.mid}"/><stop offset="1" stop-color="${C.deep}"/></radialGradient>`
      : `<radialGradient id="${P("pl")}" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#8e867a"/><stop offset=".55" stop-color="#4b453d"/><stop offset="1" stop-color="#26211c"/></radialGradient>`;
    inner += `<circle cx="50" cy="50" r="${svgRadius(R + 1.2)}" fill="#050302"/>
      <defs>${plate}
        <mask id="${P("hole")}" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><circle cx="50" cy="50" r="${svgRadius(R)}" fill="#fff"/><path d="${gd}" fill="#000" stroke="#000" stroke-width="1.3" stroke-linejoin="round" fill-rule="evenodd"/></mask>
        <mask id="${P("hole2")}" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><circle cx="50" cy="50" r="${svgRadius(R)}" fill="#fff"/><path d="${gd}" fill="#000" stroke="#000" stroke-width="1.3" stroke-linejoin="round" fill-rule="evenodd"/></mask>
        <clipPath id="${P("slit")}"><path d="${gd}" clip-rule="evenodd"/></clipPath>
        <radialGradient id="${P("cast")}" cx=".38" cy=".3" r=".9"><stop offset="0" stop-color="#5a402a"/><stop offset=".45" stop-color="#2d1d11"/><stop offset="1" stop-color="#150b05"/></radialGradient>
        <filter id="${P("hammer")}" x="0" y="0" width="100" height="100" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency=".32" numOctaves="3" seed="3"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 .8  0 0 0 0 .5  0 0 0 .9 -.38"/><feComposite in2="SourceAlpha" operator="in"/></filter>
      </defs>
      <g clip-path="url(#${P("slit")})">
        <circle cx="50" cy="50" r="${svgRadius(R)}" fill="url(#${P("pl")})"/>
        <rect width="100" height="100" fill="#fff" filter="url(#${P("frost")})" opacity="${lit ? 0.26 : 0.34}"/>
        ${lit ? `<path d="${gd}" fill-rule="evenodd" filter="url(#${P("core")})" opacity=".9"/>` : `<rect width="100" height="100" fill="url(#${P("sheen")})"/>`}
      </g>
      <g filter="url(#${P("bev")})"><g mask="url(#${P("hole2")})">
        <circle cx="50" cy="50" r="${svgRadius(R)}" fill="url(#${P("cast")})"/>
        <circle cx="50" cy="50" r="${svgRadius(R)}" fill="#fff" filter="url(#${P("hammer")})" opacity=".16"/>
      </g></g>
      ${
        lit
          ? `<g mask="url(#${P("hole")})" style="mix-blend-mode:screen"><path d="${gd}" fill="none" stroke="${C.mid}" stroke-width="9" stroke-linejoin="round" filter="url(#${P("blur3")})" opacity=".85"/>
        <path d="${gd}" fill="none" stroke="${C.hi}" stroke-width="2.4" stroke-linejoin="round" filter="url(#${P("blur1")})" opacity=".95"/></g>`
          : ""
      }
      <g mask="url(#${P("hole")})"><circle cx="50" cy="50" r="${svgRadius(R)}" fill="none" stroke="#000" stroke-width="2.2" opacity=".55"/></g>
      <g clip-path="url(#${P("clipD")})"><circle cx="50" cy="50" r="${svgRadius(R)}" fill="none" stroke="#ffe3a8" stroke-width=".6" opacity=".35" transform="translate(-.4 -.4)"/></g>
      <circle cx="50" cy="50" r="${svgRadius(R + 0.5)}" fill="none" stroke="url(#${P("lip")})" stroke-width="1.2"/>
      <path d="${gd}" fill-rule="evenodd" fill="none" stroke="${lit ? C.hot : "#b9ad98"}" stroke-width=".5" opacity="${lit ? 0.45 : 0.35}"/>`;
  }
  const size = px ? `width="${px}" height="${px}"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" ${size} aria-hidden="true" focusable="false" style="display:block;overflow:visible"><defs>${defs}</defs>${rim}${inner}</svg>`;
}

const PALE_TO_24K: ReadonlyArray<readonly [string, string]> = [
  ["#fbe7a0", "#f7dc82"],
  ["#cf9f3e", "#e3b447"],
  ["#7a5320", "#9a6414"],
  ["#dcb257", "#e9bd50"],
  ["#4f350f", "#5a3708"],
  ["#fffbe0", "#fbe9a4"],
  ["#e2b84e", "#e3b447"],
  ["#6b4a14", "#6e4410"],
  ["#9a7436", "#c8982f"],
  ["#e6c06a", "#efc765"],
  ["#fff8d6", "#fbe9a4"],
];

/** Option D (or any variant) with the locked 24k bullion-gold beaded rim. */
const EDGE_STOPS = `<stop offset="0" stop-color="#4a2e08"/><stop offset=".93" stop-color="#9a6414"/><stop offset=".952" stop-color="#ecc14f"/><stop offset=".975" stop-color="#d39a2c"/><stop offset=".99" stop-color="#8a5a14"/><stop offset="1" stop-color="#3f2606"/>`;

/** Gold side wall at the r6 outer radius, with the face grouped so CSS can sit it proud. */
function withSideWall(svg: string, id: string) {
  const open = svg.indexOf(">") + 1;
  const close = svg.lastIndexOf("</svg>");
  return `${svg.slice(0, open)}<defs><linearGradient id="${id}r8edge" x1="0" y1="${50 - 49.6}" x2="0" y2="${50 + 49.6}" gradientUnits="userSpaceOnUse">${EDGE_STOPS}</linearGradient></defs><circle class="r8-edge" cx="50" cy="50" r="49.6" fill="url(#${id}r8edge)" stroke="#2a1a06" stroke-opacity=".55" stroke-width=".5"/><g class="r8-face">${svg.slice(open, close)}</g></svg>`;
}

export function coinButtonSvg(opts: CoinOptions) {
  let svg = coinPale(opts);
  if (opts.rim === "pale") return svg;
  for (const [from, to] of PALE_TO_24K) svg = svg.split(from).join(to);
  svg = svg
    .split("0 0 0 0 1  0 0 0 0 .95  0 0 0 0 .8  0 0 0 1.4 -.55")
    .join("0 0 0 0 1  0 0 0 0 .72  0 0 0 0 .36  0 0 0 1.4 -.55");
  return withSideWall(svg, opts.id ?? "coin");
}

export function svgElementIds(markup: string) {
  return [...markup.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
}
