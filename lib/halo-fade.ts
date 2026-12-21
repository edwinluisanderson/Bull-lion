/**
 * Centered halo on the three reel windows.
 * The halo stays on the payline. Stops slide under it.
 * Brightness follows the stop under the line, then fades with speed.
 * Weight and Count use the pale active gold. Metal uses that stop's tint.
 */

export const HALO_GOLD = "#f0d78c";

/** Ease-out power. Brightness drops as soon as speed passes the start, then settles into 0. */
export const HALO_FADE_POWER = 1.4;

export const HALO_FADE_START = 2.5;
export const HALO_FULLY_GONE = 15;
/** Stored as a percent. 35 is a gap brightness of 0.35. */
export const HALO_GAP_DIM_PERCENT = 35;

export type HaloReel = "metal" | "weight" | "count";

export type HaloTune = {
  /** Faces per second at or below which the halo stays fully lit. */
  haloFadeStart: number;
  /** Faces per second at or above which the halo is gone. */
  haloFullyGone: number;
  /** Halfway brightness, in percent. 35 means 0.35. */
  haloGapDim: number;
};

type HaloKey = keyof HaloTune;

type HaloField = {
  key: HaloKey;
  label: string;
  detail: string;
  min: number;
  max: number;
  step: number;
  fallback: number;
};

export const HALO_TUNE_FIELDS: readonly HaloField[] = [
  {
    key: "haloFadeStart",
    label: "Halo fade start (faces/sec)",
    detail: "At or below this speed the centered halo stays fully lit.",
    min: 0.5,
    max: 12,
    step: 0.5,
    fallback: HALO_FADE_START,
  },
  {
    key: "haloFullyGone",
    label: "Halo fully gone (faces/sec)",
    detail: "At or above this speed the centered halo is off.",
    min: 4,
    max: 30,
    step: 0.5,
    fallback: HALO_FULLY_GONE,
  },
  {
    key: "haloGapDim",
    label: "Halo gap dim (%)",
    detail: "Brightness halfway between two lit stops. 0 is off, 100 stays fully lit.",
    min: 0,
    max: 100,
    step: 5,
    fallback: HALO_GAP_DIM_PERCENT,
  },
];

export const HALO_TUNE_DEFAULTS: HaloTune = {
  haloFadeStart: HALO_FADE_START,
  haloFullyGone: HALO_FULLY_GONE,
  haloGapDim: HALO_GAP_DIM_PERCENT,
};

export function haloReel(label: string): HaloReel {
  const name = label.toLowerCase();
  if (name === "weight") return "weight";
  if (name === "count") return "count";
  return "metal";
}

function roundStep(value: number, step: number): number {
  const places = !(step > 0) || step >= 1 ? 0 : Math.min(4, Math.max(0, Math.ceil(-Math.log10(step) - 1e-9)));
  const snapped = Math.round(value / step) * step;
  return Number(snapped.toFixed(places));
}

export function clampHaloValue(key: HaloKey, value: unknown): number {
  const spec = HALO_TUNE_FIELDS.find((field) => field.key === key);
  if (!spec) return HALO_TUNE_DEFAULTS[key];
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return spec.fallback;
  const clamped = Math.min(spec.max, Math.max(spec.min, numeric));
  return roundStep(clamped, spec.step);
}

export function clampHaloTune(input: Partial<HaloTune> | null | undefined): HaloTune {
  const source = input ?? {};
  return {
    haloFadeStart: clampHaloValue("haloFadeStart", source.haloFadeStart ?? HALO_TUNE_DEFAULTS.haloFadeStart),
    haloFullyGone: clampHaloValue("haloFullyGone", source.haloFullyGone ?? HALO_TUNE_DEFAULTS.haloFullyGone),
    haloGapDim: clampHaloValue("haloGapDim", source.haloGapDim ?? HALO_TUNE_DEFAULTS.haloGapDim),
  };
}

export function stepHaloTune(tune: HaloTune, key: HaloKey, direction: -1 | 1): HaloTune {
  const spec = HALO_TUNE_FIELDS.find((field) => field.key === key);
  if (!spec) return tune;
  return clampHaloTune({ ...tune, [key]: tune[key] + direction * spec.step });
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/**
 * Distance through the gap, kept in [0, 1].
 * Exactly 1 stays on the next stop. Values outside that span wrap.
 */
function unitFrac(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value >= 0 && value <= 1) return value;
  return value - Math.floor(value);
}

/** Percent from the tune slider, as a 0–1 brightness. */
export function haloGapUnit(percent: number): number {
  if (!Number.isFinite(percent)) return HALO_GAP_DIM_PERCENT / 100;
  return clamp01(percent / 100);
}

/**
 * How bright the halo is for this gap between two stops.
 * `frac` 0 is the first stop dead center. 0.5 is halfway. 1 is the next stop.
 * A lit center is 1. A disabled center is 0. Halfway between two lit stops is `gapDim`.
 */
export function haloCenterPulse(frac: number, litHere: boolean, litNext: boolean, gapDim = HALO_GAP_DIM_PERCENT / 100): number {
  const t = unitFrac(frac);
  const dim = clamp01(Number.isFinite(gapDim) ? gapDim : HALO_GAP_DIM_PERCENT / 100);
  const here = litHere ? 1 : 0;
  const next = litNext ? 1 : 0;
  const blend = here + (next - here) * ((1 - Math.cos(Math.PI * t)) / 2);
  const dip = dim + (1 - dim) * Math.cos(Math.PI * t) ** 2;
  const level = blend * dip;
  if (!Number.isFinite(level)) return 0;
  const clamped = clamp01(level);
  // cos(π/2) is a hair above 0, which would leave a dead center glowing.
  return clamped < 1e-8 ? 0 : clamped;
}

export type HaloStopSample = { offset: number; lit: boolean };

/**
 * Pulse from stop centers measured in faces from the payline.
 * Negative is above the line. Zero is dead center.
 */
export function haloPulseAtStops(stops: readonly HaloStopSample[], gapDim = HALO_GAP_DIM_PERCENT / 100): number {
  const ordered = stops.filter((stop) => Number.isFinite(stop.offset)).sort((a, b) => a.offset - b.offset);
  if (ordered.length === 0) return 0;
  let lo = 0;
  for (let i = 0; i < ordered.length; i += 1) {
    if (ordered[i].offset <= 0) lo = i;
  }
  const hi = Math.min(ordered.length - 1, lo + (ordered[lo].offset <= 0 ? 1 : 0));
  const below = ordered[lo];
  const above = ordered[hi];
  if (!below || !above) return 0;
  if (below === above || !(above.offset - below.offset > 1e-9) || below.offset > 0 || above.offset < 0) {
    const nearest = !above || Math.abs(below.offset) <= Math.abs(above.offset) ? below : above;
    return haloCenterPulse(Math.min(1, Math.abs(nearest.offset)), nearest.lit, nearest.lit, gapDim);
  }
  const frac = (0 - below.offset) / (above.offset - below.offset);
  return haloCenterPulse(frac, below.lit, above.lit, gapDim);
}

/**
 * Speed fade in faces per second.
 * Full at or below `fadeStart`, gone at or above `fullyGone`.
 * Between them, `(1 - t) ^ 1.4` drops immediately and levels off into 0.
 * An inverted or empty window does not divide by zero.
 */
export function haloSpeedFactor(
  speed: number,
  fadeStart = HALO_FADE_START,
  fullyGone = HALO_FULLY_GONE,
  power = HALO_FADE_POWER,
): number {
  const velocity = Math.abs(speed);
  if (!Number.isFinite(velocity)) return 0;
  const start = Number.isFinite(fadeStart) ? fadeStart : HALO_FADE_START;
  const gone = Number.isFinite(fullyGone) ? fullyGone : HALO_FULLY_GONE;
  const curve = Number.isFinite(power) && power > 0 ? power : HALO_FADE_POWER;
  if (!(gone > start)) return velocity <= start ? 1 : 0;
  if (velocity <= start) return 1;
  if (velocity >= gone) return 0;
  const t = (velocity - start) / (gone - start);
  const faded = (1 - t) ** curve;
  return Number.isFinite(faded) ? clamp01(faded) : 0;
}

/** Weight and Count stay pale gold. Metal uses the centered stop's own tint. */
export function haloColor(reel: HaloReel, centeredTint?: string | null): string {
  if (reel !== "metal") return HALO_GOLD;
  const tint = centeredTint?.trim();
  return tint ? tint : HALO_GOLD;
}

function modIndex(value: number, count: number): number {
  if (!(count > 0)) return 0;
  return ((value % count) + count) % count;
}

export type HaloFace = { disabled?: boolean; tint?: string };

export type HaloPaint = { opacity: number; color: string };

/**
 * Opacity and color for the stationary halo.
 * Stretch rows, when present, replace the cylinder index.
 */
export function reelHaloPaint(input: {
  reel: HaloReel;
  shown: number;
  items: readonly HaloFace[];
  velocity: number;
  fadeStart?: number;
  fullyGone?: number;
  gapDimPercent?: number;
  stretchRows?: readonly { screenTop: number; value: number }[] | null;
  itemHeight?: number;
  stretchLit?: ((value: number) => boolean) | null;
}): HaloPaint {
  const gap = haloGapUnit(input.gapDimPercent ?? HALO_GAP_DIM_PERCENT);
  const speed = haloSpeedFactor(input.velocity, input.fadeStart ?? HALO_FADE_START, input.fullyGone ?? HALO_FULLY_GONE);
  const rows = input.stretchRows;
  if (rows && rows.length > 0) {
    const itemHeight = input.itemHeight != null && input.itemHeight > 0 ? input.itemHeight : 86;
    const payline = itemHeight * 1.5;
    const lit = input.stretchLit ?? (() => true);
    const pulse = haloPulseAtStops(
      rows.map((row) => ({
        offset: (row.screenTop + itemHeight / 2 - payline) / itemHeight,
        lit: lit(row.value),
      })),
      gap,
    );
    return { opacity: clamp01(pulse * speed), color: haloColor(input.reel) };
  }
  const count = input.items.length;
  if (!(count > 0) || !Number.isFinite(input.shown)) {
    return { opacity: 0, color: haloColor(input.reel) };
  }
  const floor = Math.floor(input.shown);
  const frac = input.shown - floor;
  const here = modIndex(floor, count);
  const next = modIndex(floor + 1, count);
  const pulse = haloCenterPulse(frac, !input.items[here]?.disabled, !input.items[next]?.disabled, gap);
  const nearest = modIndex(Math.round(input.shown), count);
  return {
    opacity: clamp01(pulse * speed),
    color: haloColor(input.reel, input.items[nearest]?.tint),
  };
}
