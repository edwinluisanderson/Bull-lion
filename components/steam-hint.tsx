"use client";

import { useEffect, useRef, useState } from "react";

import { scrollPageTo } from "@/components/page-snap";
import {
  dismissSteamHint,
  hydrateSteamHint,
  resetSteamHint,
  STEAM_HINT_CLEAR_MS,
  steamHintClearElapsed,
  steamHintPhase,
  subscribeSteamHint,
  type SteamHintPhase,
} from "@/lib/steam-hint";
import { buildFogField, fogAlpha, fogThreshold, type FogKind } from "@/lib/steam-fog-field";

const HINT_FONT = 'var(--font-finger-paint), "Finger Paint", cursive, sans-serif';
const DISMISS_HIT = ".reel-column, .reel-viewport, .pull-ball, .pull-ball-hit, .pull-handle";
const FEATHER = 0.08;
const fieldCache = new Map<string, ReturnType<typeof buildFogField>>();
const artCache = new Map<string, Uint8ClampedArray>();

function cachedField(kind: FogKind, width: number, height: number) {
  const key = `${kind}:${width}x${height}`;
  const hit = fieldCache.get(key);
  if (hit) return hit;
  const field = buildFogField(width, height, kind);
  fieldCache.set(key, field);
  return field;
}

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
  const [phase, setPhase] = useState<SteamHintPhase>(() => steamHintPhase());
  useEffect(() => {
    hydrateSteamHint();
    const sync = () => setPhase(steamHintPhase());
    sync();
    return subscribeSteamHint(sync);
  }, []);
  return phase;
}

function fingerFamily(): string {
  const raw = getComputedStyle(document.documentElement).getPropertyValue("--font-finger-paint").trim();
  return raw ? `${raw}, "Finger Paint", cursive, sans-serif` : HINT_FONT;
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

async function bakeArt(kind: FogKind, cssW: number, cssH: number, dpr: number): Promise<HTMLCanvasElement> {
  await document.fonts.ready;
  const family = fingerFamily();
  try {
    await document.fonts.load(`400 29px ${family}`);
  } catch {
    /* The bake still waits for fonts.ready. */
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(cssW * dpr));
  canvas.height = Math.max(1, Math.round(cssH * dpr));
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  // Natural proportions: viewBox 0 0 296 76 / 0 0 304 240, preserveAspectRatio xMidYMid meet.
  const vbW = kind === "melt" ? 296 : 304;
  const vbH = kind === "melt" ? 76 : 240;
  const scale = Math.min(canvas.width / vbW, canvas.height / vbH);
  ctx.setTransform(scale, 0, 0, scale, (canvas.width - vbW * scale) / 2, (canvas.height - vbH * scale) / 2);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const arrow of kind === "melt" ? MELT_ARROWS : REEL_ARROWS) {
    const path = new Path2D(arrow.d);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = arrow.w + 2.6;
    ctx.stroke(path);
    ctx.strokeStyle = "#0a2024";
    ctx.lineWidth = arrow.w;
    ctx.stroke(path);
  }
  if (kind === "melt") paintHintText(ctx, family, MW * 0.42, MH * 0.78, 26, "start there");
  else {
    paintHintText(ctx, family, 130, 84, 29, "spin these");
    paintHintText(ctx, family, 142, 198, 29, "pull that");
  }
  return canvas;
}

function paintFog(
  ctx: CanvasRenderingContext2D,
  field: ReturnType<typeof buildFogField>,
  art: Uint8ClampedArray | null,
  elapsedMs: number,
  image: ImageData,
): void {
  const { cost, maxCost } = field;
  const data = image.data;
  const feather = Math.max(1.5, maxCost * FEATHER);
  // Stay fully frosted at t = 0. The threshold starts below every cost.
  const threshold = elapsedMs <= 0 ? -feather * 2 : fogThreshold(field, elapsedMs, STEAM_HINT_CLEAR_MS);
  const artData = art;
  for (let i = 0; i < cost.length; i += 1) {
    const alpha = fogAlpha(cost[i]!, threshold, feather);
    const edge = alpha > 0.08 && alpha < 0.92 ? (1 - Math.abs(alpha - 0.5) * 2) * 0.28 : 0;
    const o = i * 4;
    const frost = 196 + edge * 50;
    data[o] = Math.min(255, frost);
    data[o + 1] = Math.min(255, frost + 8);
    data[o + 2] = Math.min(255, frost + 12);
    data[o + 3] = Math.round(alpha * 214);
    if (artData && artData[o + 3]! > 0 && alpha > 0) {
      const ink = (artData[o + 3]! / 255) * alpha;
      data[o] = Math.round(data[o]! * (1 - ink) + artData[o]! * ink);
      data[o + 1] = Math.round(data[o + 1]! * (1 - ink) + artData[o + 1]! * ink);
      data[o + 2] = Math.round(data[o + 2]! * (1 - ink) + artData[o + 2]! * ink);
      data[o + 3] = Math.max(data[o + 3]!, Math.round(ink * 255));
    }
  }
  ctx.putImageData(image, 0, 0);
}

function FogShell({ kind, copy }: { kind: FogKind; copy: string }) {
  const phase = useSteamHintPhase();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (phase !== "fogged" && phase !== "clearing") return;
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;
    let cancelled = false;
    let frame = 0;
    let field = buildFogField(1, 1, kind);
    let art: Uint8ClampedArray | null = null;
    let image: ImageData | null = null;

    const resize = () => {
      const rect = host.getBoundingClientRect();
      const dpr = 1;
      const width = Math.max(1, Math.round(rect.width * dpr));
      const height = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      if (field.width !== width || field.height !== height) {
        field = cachedField(kind, width, height);
      }
      const artKey = `${kind}:${width}x${height}`;
      if (!art) art = artCache.get(artKey) ?? null;
      if (!image || image.width !== width || image.height !== height) {
        image = ctx.createImageData(width, height);
      }
      return { width, height, dpr, cssW: rect.width, cssH: rect.height };
    };

    const draw = (now: number) => {
      if (cancelled) return;
      const size = resize();
      const elapsed = phase === "clearing" ? steamHintClearElapsed(now) : 0;
      const progress = phase === "clearing" ? Math.min(1, elapsed / STEAM_HINT_CLEAR_MS) : 0;
      host.style.setProperty("--steam-t", progress.toFixed(4));
      host.dataset.steamT = progress.toFixed(3);
      if (image) paintFog(ctx, field, art && art.length === size.width * size.height * 4 ? art : null, phase === "clearing" ? elapsed : 0, image);
      if (phase === "clearing" && elapsed < STEAM_HINT_CLEAR_MS) frame = requestAnimationFrame(draw);
    };

    const boot = async () => {
      const size = resize();
      if (image) {
        paintFog(ctx, field, null, phase === "clearing" ? steamHintClearElapsed() : 0, image);
      }
      if (!cancelled) frame = requestAnimationFrame(draw);
      const artKey = `${kind}:${size.width}x${size.height}`;
      const cached = artCache.get(artKey);
      if (cached) {
        art = cached;
        return;
      }
      try {
        const baked = await bakeArt(kind, size.cssW, size.cssH, size.dpr);
        const pixels = baked.getContext("2d")?.getImageData(0, 0, baked.width, baked.height).data ?? null;
        if (pixels) artCache.set(artKey, pixels);
        if (!cancelled) art = pixels;
      } catch {
        art = null;
      }
    };
    void boot();
    const observer = new ResizeObserver(() => {
      const rect = host.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      if (field.width === width && field.height === height) return;
      art = null;
      void boot();
    });
    observer.observe(host);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [kind, phase]);

  if (phase !== "fogged" && phase !== "clearing") return null;
  return (
    <div
      ref={hostRef}
      className={`steam-fog steam-fog-${kind}${phase === "clearing" ? " is-clearing" : ""}`}
      data-steam-fog={kind}
      data-fog-state={phase}
      data-hint-copy={copy}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="steam-fog-canvas" />
    </div>
  );
}

/** Frosted first-visit hint on the melt-price glass. Scrolls with the machine. */
export function SteamMeltFog() {
  return <FogShell kind="melt" copy="start there" />;
}

/** Frosted first-visit hint on the 3-reel glass. Sits behind the PULL ball. */
export function SteamReelFog() {
  return <FogShell kind="reels" copy="spin these pull that" />;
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
