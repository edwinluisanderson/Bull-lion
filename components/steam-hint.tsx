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
import { paintSteamHintArt } from "@/lib/steam-hint-art";
import { buildFogField, fogAlpha, fogThreshold, type FogKind } from "@/lib/steam-fog-field";

const HINT_FONT = 'var(--font-finger-paint), "Finger Paint", cursive, sans-serif';
const HINT_SAMPLE = "start there spin these pull that";
const DISMISS_HIT = ".reel-column, .reel-viewport, .pull-ball, .pull-ball-hit, .pull-handle";
const FEATHER = 0.08;
const fieldCache = new Map<string, ReturnType<typeof buildFogField>>();
const artCache = new Map<string, HTMLCanvasElement>();

function cachedField(kind: FogKind, width: number, height: number) {
  const key = `${kind}:${width}x${height}`;
  const hit = fieldCache.get(key);
  if (hit) return hit;
  const field = buildFogField(width, height, kind);
  fieldCache.set(key, field);
  return field;
}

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

/** First family in --font-finger-paint. fonts.load needs that face, not the fallback stack. */
function fingerPaintPrimary(): string {
  const raw = getComputedStyle(document.documentElement).getPropertyValue("--font-finger-paint").trim();
  return raw.split(",")[0].trim();
}

function fingerPaintReady(): boolean {
  const primary = fingerPaintPrimary();
  if (!primary) return false;
  try {
    return document.fonts.check(`400 29px ${primary}`, HINT_SAMPLE);
  } catch {
    return false;
  }
}

async function bakeArt(kind: FogKind, cssW: number, cssH: number, dpr: number): Promise<HTMLCanvasElement> {
  await document.fonts.ready;
  const family = fingerFamily();
  const primary = fingerPaintPrimary();
  try {
    if (primary) await document.fonts.load(`400 29px ${primary}`, HINT_SAMPLE);
  } catch {
    /* The bake still waits for fonts.ready. */
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(cssW * dpr));
  canvas.height = Math.max(1, Math.round(cssH * dpr));
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  // Natural proportions: reference fog 328.8×108.8 and 310.8×258, xMidYMid meet.
  paintSteamHintArt(ctx, kind, family, canvas.width, canvas.height);
  return canvas;
}

function paintFogMask(
  maskCtx: CanvasRenderingContext2D,
  field: ReturnType<typeof buildFogField>,
  elapsedMs: number,
  image: ImageData,
): void {
  const { cost, maxCost } = field;
  const data = image.data;
  const feather = Math.max(1.5, maxCost * FEATHER);
  const threshold = elapsedMs <= 0 ? -feather * 2 : fogThreshold(field, elapsedMs, STEAM_HINT_CLEAR_MS);
  for (let i = 0; i < cost.length; i += 1) {
    const alpha = fogAlpha(cost[i]!, threshold, feather);
    const o = i * 4;
    data[o] = 255;
    data[o + 1] = 255;
    data[o + 2] = 255;
    data[o + 3] = Math.round(alpha * 255);
  }
  maskCtx.putImageData(image, 0, 0);
}

function paintFrost(
  frostCtx: CanvasRenderingContext2D,
  field: ReturnType<typeof buildFogField>,
  elapsedMs: number,
  image: ImageData,
  frostFill: boolean,
): void {
  const { cost, maxCost } = field;
  const data = image.data;
  const feather = Math.max(1.5, maxCost * FEATHER);
  const threshold = elapsedMs <= 0 ? -feather * 2 : fogThreshold(field, elapsedMs, STEAM_HINT_CLEAR_MS);
  for (let i = 0; i < cost.length; i += 1) {
    const alpha = fogAlpha(cost[i]!, threshold, feather);
    const edge = alpha > 0.08 && alpha < 0.92 ? (1 - Math.abs(alpha - 0.5) * 2) * 0.28 : 0;
    const o = i * 4;
    const frost = 196 + edge * 50;
    data[o] = Math.min(255, frost);
    data[o + 1] = Math.min(255, frost + 8);
    data[o + 2] = Math.min(255, frost + 12);
    data[o + 3] = Math.round(alpha * (frostFill ? 148 : 108));
  }
  frostCtx.putImageData(image, 0, 0);
}

function FogShell({ kind, copy }: { kind: FogKind; copy: string }) {
  const phase = useSteamHintPhase();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const artRef = useRef<HTMLCanvasElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (phase !== "fogged" && phase !== "clearing") return;
    const canvas = canvasRef.current;
    const artCanvas = artRef.current;
    const host = hostRef.current;
    if (!canvas || !artCanvas || !host) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    const artCtx = artCanvas.getContext("2d", { alpha: true });
    if (!ctx || !artCtx) return;
    const mask = document.createElement("canvas");
    const frost = document.createElement("canvas");
    const maskCtx = mask.getContext("2d", { alpha: true });
    const frostCtx = frost.getContext("2d", { alpha: true });
    if (!maskCtx || !frostCtx) return;
    let cancelled = false;
    let frame = 0;
    let field = buildFogField(1, 1, kind);
    let art: HTMLCanvasElement | null = null;
    let image: ImageData | null = null;
    let rebakedForFingerPaint = false;
    let bakeGen = 0;

    const resize = () => {
      const rect = host.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      const maskW = Math.max(1, Math.round(width * 0.5));
      const maskH = Math.max(1, Math.round(height * 0.5));
      if (canvas.width !== maskW || canvas.height !== maskH) {
        canvas.width = maskW;
        canvas.height = maskH;
      }
      if (artCanvas.width !== width || artCanvas.height !== height) {
        artCanvas.width = width;
        artCanvas.height = height;
      }
      if (mask.width !== maskW || mask.height !== maskH) {
        mask.width = maskW;
        mask.height = maskH;
        frost.width = maskW;
        frost.height = maskH;
        field = cachedField(kind, maskW, maskH);
        image = maskCtx.createImageData(maskW, maskH);
      }
      const artKey = `${kind}:${width}x${height}`;
      if (!art || art.width !== width || art.height !== height) art = artCache.get(artKey) ?? null;
      return { width, height, cssW: rect.width, cssH: rect.height };
    };

    const draw = (now: number) => {
      if (cancelled) return;
      const size = resize();
      const elapsed = phase === "clearing" ? steamHintClearElapsed(now) : 0;
      const progress = phase === "clearing" ? Math.min(1, elapsed / STEAM_HINT_CLEAR_MS) : 0;
      host.style.setProperty("--steam-t", progress.toFixed(4));
      host.dataset.steamT = progress.toFixed(3);
      if (image) {
        const elapsedMs = phase === "clearing" ? elapsed : 0;
        paintFrost(ctx, field, elapsedMs, image, phase === "clearing");
        paintFogMask(maskCtx, field, elapsedMs, image);
        artCtx.setTransform(1, 0, 0, 1, 0, 0);
        artCtx.clearRect(0, 0, size.width, size.height);
        if (art) {
          artCtx.drawImage(art, 0, 0, size.width, size.height);
          artCtx.globalCompositeOperation = "destination-in";
          artCtx.imageSmoothingEnabled = true;
          artCtx.drawImage(mask, 0, 0, size.width, size.height);
          artCtx.globalCompositeOperation = "source-over";
        }
      }
      if (phase === "clearing" && elapsed < STEAM_HINT_CLEAR_MS) frame = requestAnimationFrame(draw);
    };

    const boot = async () => {
      const gen = ++bakeGen;
      const size = resize();
      if (image) {
        const elapsedMs = phase === "clearing" ? steamHintClearElapsed() : 0;
        paintFrost(ctx, field, elapsedMs, image, phase === "clearing");
        paintFogMask(maskCtx, field, elapsedMs, image);
        artCtx.setTransform(1, 0, 0, 1, 0, 0);
        artCtx.clearRect(0, 0, size.width, size.height);
        if (art) {
          artCtx.drawImage(art, 0, 0, size.width, size.height);
          artCtx.globalCompositeOperation = "destination-in";
          artCtx.imageSmoothingEnabled = true;
          artCtx.drawImage(mask, 0, 0, size.width, size.height);
          artCtx.globalCompositeOperation = "source-over";
        }
      }
      if (!cancelled) frame = requestAnimationFrame(draw);
      const artKey = `${kind}:${size.width}x${size.height}`;
      const cached = artCache.get(artKey);
      if (cached) {
        art = cached;
        if (!cancelled) frame = requestAnimationFrame(draw);
        return;
      }
      try {
        const baked = await bakeArt(kind, size.cssW, size.cssH, 1);
        if (cancelled || gen !== bakeGen) return;
        artCache.set(artKey, baked);
        art = baked;
        frame = requestAnimationFrame(draw);
      } catch {
        if (gen === bakeGen) art = null;
      }
    };
    void boot();
    const rebakeWhenFingerPaintLoads = () => {
      if (cancelled || rebakedForFingerPaint) return;
      if (!fingerPaintReady()) return;
      rebakedForFingerPaint = true;
      const rect = host.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      artCache.delete(`${kind}:${width}x${height}`);
      art = null;
      void boot();
    };
    document.fonts.addEventListener("loadingdone", rebakeWhenFingerPaintLoads);
    const observer = new ResizeObserver(() => {
      const rect = host.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      const artKey = `${kind}:${width}x${height}`;
      if (artCanvas.width === width && artCanvas.height === height && art?.width === width) return;
      if (!artCache.has(artKey)) art = null;
      void boot();
    });
    observer.observe(host);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", rebakeWhenFingerPaintLoads);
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
      <canvas ref={artRef} className="steam-fog-art" />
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
      Reset fog hint
    </button>
  );
}
