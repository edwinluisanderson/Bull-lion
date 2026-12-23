"use client";

import { useEffect, useState, type ReactNode } from "react";

import { scrollPageTo } from "@/components/page-snap";
import {
  dismissSteamHint,
  hydrateSteamHint,
  resetSteamHint,
  steamHintPhase,
  subscribeSteamHint,
  type SteamHintPhase,
} from "@/lib/steam-hint";

const HINT_FONT = 'var(--font-finger-paint), "Finger Paint", cursive, sans-serif';
const DISMISS_HIT = ".reel-column, .reel-viewport, .pull-ball, .pull-ball-hit, .pull-handle";

const MW = 296;
const MH = 76;
const AX0 = MW * 0.27;
const AY0 = MH * 0.24;
const AX_PEAK = MW * 0.62;
const AY_PEAK = MH * 0.13;
const AX_TURN = MW * 0.87;
const AY_TURN = MH * 0.32;
const AX_TIP = MW * 0.86;
const AY_TIP = MH * 0.88;

const MELT_ARROWS: { d: string; w: number }[] = [
  {
    w: 3.8,
    d: `M ${AX0} ${AY0} C ${MW * 0.38} ${MH * 0.1}, ${AX_PEAK} ${AY_PEAK}, ${MW * 0.79} ${MH * 0.18} C ${MW * 0.89} ${MH * 0.22}, ${AX_TURN + 4} ${AY_TURN + 12}, ${AX_TURN - 2} ${MH * 0.56} C ${AX_TURN - 6} ${MH * 0.68}, ${AX_TIP + 4} ${MH * 0.78}, ${AX_TIP} ${AY_TIP - 2}`,
  },
  {
    w: 2.9,
    d: `M ${AX0 + 2} ${AY0} C ${AX0 - 10} ${AY0 + 4}, ${AX0 - 16} ${AY0 - 8}, ${AX0 - 7} ${AY0 - 11} C ${AX0 - 2} ${AY0 - 13}, ${AX0 + 1} ${AY0 - 7}, ${AX0 - 4} ${AY0 - 5}`,
  },
  {
    w: 2.8,
    d: `M ${MW * 0.78} ${MH * 0.19} C ${MW * 0.84} ${MH * 0.08}, ${MW * 0.93} ${MH * 0.11}, ${MW * 0.91} ${MH * 0.21}`,
  },
  {
    w: 2.8,
    d: `M ${AX_TURN - 3} ${MH * 0.54} C ${AX_TURN - 16} ${MH * 0.52}, ${AX_TURN - 17} ${MH * 0.66}, ${AX_TURN - 8} ${MH * 0.66}`,
  },
  {
    w: 3.6,
    d: `M ${AX_TIP - 10} ${AY_TIP - 14} C ${AX_TIP - 5} ${AY_TIP - 9}, ${AX_TIP - 2} ${AY_TIP - 4}, ${AX_TIP} ${AY_TIP} C ${AX_TIP + 2} ${AY_TIP - 4}, ${AX_TIP + 5} ${AY_TIP - 9}, ${AX_TIP + 10} ${AY_TIP - 14}`,
  },
];

const REEL_ARROWS: { d: string; w: number }[] = [
  { w: 4.0, d: "M 26 29 C 18 50, 33 72, 26 88 C 19 110, 33 134, 26 156 C 19 174, 34 194, 26 215" },
  { w: 3.8, d: "M 15 43 C 20 38, 24 32, 26 26 C 28 32, 32 38, 37 43" },
  { w: 3.8, d: "M 15 201 C 20 206, 24 212, 26 218 C 28 212, 32 206, 37 201" },
  { w: 3.0, d: "M 24 78 C 12 70, 9 84, 17 86" },
  { w: 3.0, d: "M 28 98 C 39 106, 41 92, 34 90" },
  { w: 3.0, d: "M 24 162 C 12 170, 10 156, 18 154" },
  { w: 3.0, d: "M 28 144 C 39 136, 41 150, 34 152" },
  { w: 4.0, d: "M 235 29 C 243 49, 228 63, 235 75 C 242 87, 227 101, 235 121" },
  { w: 3.8, d: "M 224 43 C 229 38, 233 32, 235 26 C 237 32, 241 38, 246 43" },
  { w: 3.8, d: "M 224 107 C 229 112, 233 118, 235 124 C 237 118, 241 112, 246 107" },
  { w: 3.0, d: "M 237 65 C 248 57, 251 71, 243 73" },
  { w: 3.0, d: "M 233 85 C 223 92, 221 79, 228 77" },
  { w: 4.1, d: "M 224 192 C 262 202, 288 168, 280 116 C 272 68, 278 44, 292 28" },
  { w: 3.1, d: "M 246 195 C 258 218, 232 228, 228 214 C 226 207, 234 207, 236 213" },
  { w: 3.0, d: "M 278 118 C 263 122, 261 136, 271 138" },
  { w: 3.9, d: "M 276 33 C 282 31, 287 29, 292 28 C 290 34, 289 40, 291 46" },
];

function useSteamHintPhase(): SteamHintPhase {
  const [phase, setPhase] = useState<SteamHintPhase>("boot");
  useEffect(() => {
    hydrateSteamHint();
    const sync = () => setPhase(steamHintPhase());
    sync();
    return subscribeSteamHint(sync);
  }, []);
  return phase;
}

function HintText({
  x,
  y,
  size,
  children,
}: {
  x: number;
  y: number;
  size: number;
  children: string;
}) {
  const shared = {
    x,
    y,
    textAnchor: "middle" as const,
    letterSpacing: "0.04em",
    strokeLinejoin: "round" as const,
    strokeLinecap: "round" as const,
    paintOrder: "stroke",
    fontSize: size,
    fontFamily: HINT_FONT,
  };
  return (
    <>
      <text {...shared} fill="#ffffff" stroke="#ffffff" strokeWidth="5.1">
        {children}
      </text>
      <text {...shared} fill="#0a2024" stroke="#0a2024" strokeWidth="2.5">
        {children}
      </text>
    </>
  );
}

function HintPath({ d, w }: { d: string; w: number }) {
  return (
    <>
      <path d={d} fill="none" stroke="#ffffff" strokeWidth={w + 2.6} strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} fill="none" stroke="#0a2024" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
    </>
  );
}

function FogShell({
  kind,
  viewBox,
  children,
}: {
  kind: "melt" | "reels";
  viewBox: string;
  children: ReactNode;
}) {
  const phase = useSteamHintPhase();
  if (phase !== "fogged" && phase !== "clearing") return null;
  const filterId = `steam-organic-${kind}`;
  const maskId = `steam-mask-${kind}`;
  return (
    <div
      className={`steam-fog steam-fog-${kind}${phase === "clearing" ? " is-clearing" : ""}`}
      data-steam-fog={kind}
      aria-hidden="true"
    >
      <svg className="steam-fog-art" viewBox={viewBox} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        {children}
      </svg>
      <svg className="steam-fog-wipe" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <filter id={filterId} filterUnits="objectBoundingBox" x="-0.2" y="-0.2" width="1.4" height="1.4" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency={kind === "melt" ? "0.045 0.07" : "0.035 0.055"} numOctaves="3" seed={kind === "melt" ? 4 : 12} result="noise" />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="0.07" xChannelSelector="R" yChannelSelector="G" />
            <feGaussianBlur stdDeviation="0.012" />
          </filter>
          <mask id={maskId} maskUnits="objectBoundingBox" maskContentUnits="objectBoundingBox" x="0" y="0" width="1" height="1">
            <rect width="1" height="1" fill="#fff" />
            {kind === "melt" ? (
              <>
                <ellipse className="steam-wipe-melt-core" cx="0.5" cy="0.48" rx="0" ry="0" fill="#000" filter={`url(#${filterId})`} />
                <path
                  className="steam-wipe-melt-rim"
                  d="M0 0H1V1H0Z M0.08 0.10H0.92V0.90H0.08Z"
                  fill="#fff"
                  fillRule="evenodd"
                />
              </>
            ) : (
              <>
                <ellipse className="steam-wipe-reel" cx="0.1667" cy="0.5" rx="0" ry="0" fill="#000" filter={`url(#${filterId})`} />
                <ellipse className="steam-wipe-reel" cx="0.5" cy="0.5" rx="0" ry="0" fill="#000" filter={`url(#${filterId})`} />
                <ellipse className="steam-wipe-reel" cx="0.8333" cy="0.5" rx="0" ry="0" fill="#000" filter={`url(#${filterId})`} />
              </>
            )}
          </mask>
        </defs>
      </svg>
    </div>
  );
}

/** Frosted first-visit hint on the melt-price glass. Scrolls with the machine. */
export function SteamMeltFog() {
  return (
    <FogShell kind="melt" viewBox="0 0 296 76">
      {MELT_ARROWS.map((arrow) => (
        <HintPath key={arrow.d} d={arrow.d} w={arrow.w} />
      ))}
      <HintText x={MW * 0.42} y={MH * 0.78} size={26}>
        start there
      </HintText>
    </FogShell>
  );
}

/** Frosted first-visit hint on the 3-reel glass. Sits behind the PULL ball. */
export function SteamReelFog() {
  return (
    <FogShell kind="reels" viewBox="0 0 304 240">
      {REEL_ARROWS.map((arrow) => (
        <HintPath key={arrow.d} d={arrow.d} w={arrow.w} />
      ))}
      <HintText x={130} y={84} size={29}>
        spin these
      </HintText>
      <HintText x={142} y={198} size={29}>
        pull that
      </HintText>
    </FogShell>
  );
}

/** Capture the first reel touch or handle pull and start the shared evaporation. */
export function SteamHintBinder() {
  useEffect(() => {
    hydrateSteamHint();
    const onPointerDown = (event: PointerEvent) => {
      if (steamHintPhase() !== "fogged") return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!target.closest(DISMISS_HIT)) return;
      dismissSteamHint();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (steamHintPhase() !== "fogged") return;
      if (event.key !== "Enter" && event.key !== " ") return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!target.closest(".pull-ball, .reel-viewport")) return;
      dismissSteamHint();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);
  return null;
}

/** Scrap-plate control. Restores the fog and scrolls back up to the machine. */
export function SteamHintReset() {
  return (
    <button
      type="button"
      className="scrap-reset"
      onClick={() => {
        resetSteamHint();
        scrollPageTo(0, 480);
      }}
    >
      Reset hint
    </button>
  );
}
