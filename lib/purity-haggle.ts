import { meltValue } from "@/lib/value";

/** Fine bullion factor used by 24k gold and .999 white metals. Display stays 24k / .999; math is 1.0 × spot. */
export const FINE_PURITY = 1;

export const HAGGLE_MIN = -30;
export const HAGGLE_MAX = 30;
export const HAGGLE_FINE_LIMIT = 9.5;
export const HAGGLE_FINE_STEP = 0.5;
export const HAGGLE_COARSE_STEP = 1;
export const KNOB_SWEEP_DEG = 135;
export const LONG_PRESS_MS = 250;
export const DOUBLE_TAP_MS = 320;
export const SLIDE_PX_PER_STOP = 34;
export const TAP_TRAVEL_PX = 8;
export const HAGGLE_DEAD_ZONE_PX = 20;
export const HAGGLE_SHUTTLE_NEAR_MS = 550;
export const HAGGLE_SHUTTLE_FAR_MS = 52;
export const HAGGLE_SHUTTLE_FAR_PX = 130;
export const GOLD_SETTLE_MS = 1300;
export const PURITY_CROSSFADE_MS = 1000;
export const PURITY_FACE_HOLD_MS = 6000;
/** Hold the turning nickname steady after release before the first crossfade. */
export const PURITY_RELEASE_BEAT_MS = 750;

export type PurityStop = {
  label: string;
  factor: number;
};

const GOLD_STOPS: readonly PurityStop[] = [
  { label: "10k", factor: 0.417 },
  { label: "14k", factor: 0.583 },
  { label: "18k", factor: 0.75 },
  { label: "22k", factor: 0.917 },
  { label: "24k", factor: 1 },
];

const SILVER_STOPS: readonly PurityStop[] = [
  { label: ".400", factor: 0.4 },
  { label: ".800", factor: 0.8 },
  { label: ".900", factor: 0.9 },
  { label: ".925", factor: 0.925 },
  { label: ".999", factor: 1 },
];

const PLATINUM_STOPS: readonly PurityStop[] = [
  { label: ".850", factor: 0.85 },
  { label: ".900", factor: 0.9 },
  { label: ".950", factor: 0.95 },
  { label: ".999", factor: 1 },
];

const PALLADIUM_STOPS: readonly PurityStop[] = [
  { label: ".500", factor: 0.5 },
  { label: ".950", factor: 0.95 },
  { label: ".999", factor: 1 },
];

const COPPER_STOPS: readonly PurityStop[] = [
  { label: ".950", factor: 0.95 },
  { label: ".999", factor: 1 },
];

const STOPS_BY_SYMBOL: Record<string, readonly PurityStop[]> = {
  XAU: GOLD_STOPS,
  XAG: SILVER_STOPS,
  XPT: PLATINUM_STOPS,
  XPD: PALLADIUM_STOPS,
  HG: COPPER_STOPS,
};

export function purityStops(symbol: string): readonly PurityStop[] {
  return STOPS_BY_SYMBOL[symbol] ?? SILVER_STOPS;
}

export function finePurityStop(symbol: string): PurityStop {
  const stops = purityStops(symbol);
  return stops[stops.length - 1] ?? { label: ".999", factor: FINE_PURITY };
}

export function purityStopAt(symbol: string, index: number): PurityStop {
  const stops = purityStops(symbol);
  const clamped = Math.max(0, Math.min(stops.length - 1, Math.round(index)));
  return stops[clamped] ?? finePurityStop(symbol);
}

export function purityIndexForFactor(symbol: string, factor: number): number {
  const stops = purityStops(symbol);
  let best = stops.length - 1;
  let bestDelta = Number.POSITIVE_INFINITY;
  for (let i = 0; i < stops.length; i += 1) {
    const delta = Math.abs((stops[i]?.factor ?? FINE_PURITY) - factor);
    if (delta < bestDelta) {
      best = i;
      bestDelta = delta;
    }
  }
  return best;
}

export function isFinePurity(symbol: string, factor: number): boolean {
  return Math.abs(factor - finePurityStop(symbol).factor) < 1e-9;
}

export function purityLabel(symbol: string, factor: number): string {
  return purityStopAt(symbol, purityIndexForFactor(symbol, factor)).label;
}

/** Pointer sweep: lowest stop at −135°, fine at +135°. */
export function purityAngle(symbol: string, factor: number): number {
  const stops = purityStops(symbol);
  if (stops.length <= 1) return KNOB_SWEEP_DEG;
  const index = purityIndexForFactor(symbol, factor);
  return -KNOB_SWEEP_DEG + (2 * KNOB_SWEEP_DEG * index) / (stops.length - 1);
}

export function clampHaggle(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(HAGGLE_MAX, Math.max(HAGGLE_MIN, value));
}

function roundHaggle(value: number): number {
  return Math.round(value * 10) / 10;
}

export function haggleStepSize(value: number): number {
  return Math.abs(value) < 10 - 1e-9 ? HAGGLE_FINE_STEP : HAGGLE_COARSE_STEP;
}

/** Next haggle stop. Fine 0.5% steps inside ±9.5%, then 1% steps both ways out to ±30%. */
export function stepHaggle(value: number, direction: 1 | -1): number {
  const current = clampHaggle(roundHaggle(value));
  if (direction > 0) {
    if (current >= HAGGLE_MAX - 1e-9) return HAGGLE_MAX;
    if (current < -10 - 1e-9) return roundHaggle(Math.min(-10, Math.ceil(current) + HAGGLE_COARSE_STEP));
    if (current < -HAGGLE_FINE_LIMIT - 1e-9) return -HAGGLE_FINE_LIMIT;
    if (current < HAGGLE_FINE_LIMIT - 1e-9) return roundHaggle(Math.min(HAGGLE_FINE_LIMIT, current + HAGGLE_FINE_STEP));
    if (current < 10 - 1e-9) return 10;
    return clampHaggle(Math.min(HAGGLE_MAX, Math.floor(current) + HAGGLE_COARSE_STEP));
  }
  if (current <= HAGGLE_MIN + 1e-9) return HAGGLE_MIN;
  if (current > 10 + 1e-9) return roundHaggle(Math.max(10, Math.floor(current) - HAGGLE_COARSE_STEP));
  if (current > HAGGLE_FINE_LIMIT + 1e-9) return HAGGLE_FINE_LIMIT;
  if (current > -HAGGLE_FINE_LIMIT + 1e-9) return roundHaggle(Math.max(-HAGGLE_FINE_LIMIT, current - HAGGLE_FINE_STEP));
  if (current > -10 + 1e-9) return -10;
  return clampHaggle(Math.max(HAGGLE_MIN, Math.ceil(current) - HAGGLE_COARSE_STEP));
}

/** Reset purity only when the landed metal actually changes. Mid-spin faces do not count. */
export function purityAfterMetalLand(
  previousLandedSymbol: string | null,
  landedSymbol: string,
  currentPurity: number,
): number {
  if (!previousLandedSymbol || previousLandedSymbol === landedSymbol) return currentPurity;
  return finePurityStop(landedSymbol).factor;
}

export function haggleStops(): number[] {
  const stops: number[] = [];
  let value = HAGGLE_MIN;
  stops.push(value);
  while (value < HAGGLE_MAX - 1e-9) {
    value = stepHaggle(value, 1);
    stops.push(value);
  }
  return stops;
}

export function formatHaggle(value: number): string {
  const current = clampHaggle(roundHaggle(value));
  const sign = current > 0 ? "+" : current < 0 ? "-" : "+";
  const abs = Math.abs(current);
  if (abs >= 10 - 1e-9) return `${sign}${Math.round(abs)}%`;
  return `${sign}${abs.toFixed(1)}%`;
}

export function haggleAngle(value: number): number {
  return (clampHaggle(value) / HAGGLE_MAX) * KNOB_SWEEP_DEG;
}

export function haggleGlow(value: number): "green" | "red" | "none" {
  if (value > 0) return "green";
  if (value < 0) return "red";
  return "none";
}

export function purityGlow(symbol: string, factor: number): "green" | "none" {
  return isFinePurity(symbol, factor) ? "green" : "none";
}

/** Melt = spot × weight × count × purity × (1 + haggle / 100). */
export function meltWithPurityHaggle(
  usdPerTroyOz: number,
  grams: number,
  pieces: number,
  purity: number,
  haggle = 0,
): number {
  return meltValue(usdPerTroyOz, grams, pieces) * purity * (1 + haggle / 100);
}

export function linePurityFactor(line: { symbol: string; purity?: number }): number {
  if (typeof line.purity === "number" && Number.isFinite(line.purity) && line.purity > 0) {
    // Older cards may still store 0.999 for the fine stop. Price that stop at 1.0 × spot.
    if (Math.abs(line.purity - 0.999) < 1e-9) return FINE_PURITY;
    return line.purity;
  }
  return finePurityStop(line.symbol).factor;
}

export function linePurityLabel(line: { symbol: string; purity?: number }): string {
  return purityLabel(line.symbol, linePurityFactor(line));
}

/** Gold settle face: 24k stays 1.0 × spot while the Nixie shows .999. */
export function goldDecimalLabel(factor: number): string {
  if (Math.abs(factor - FINE_PURITY) < 1e-9) return ".999";
  return factor.toFixed(3).replace(/^0/, "");
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function easeOutCubic(x: number): number {
  return 1 - (1 - clamp01(x)) ** 3;
}

export function easeInCubic(x: number): number {
  const t = clamp01(x);
  return t * t * t;
}

/** Warm-overlap opacities for a 1s purity crossfade. `t` is 0..1 across the fade. */
export function purityCrossfadeOpacities(t: number): { inOpacity: number; outOpacity: number } {
  const u = clamp01(t);
  return {
    inOpacity: Math.min(1, easeOutCubic(u * 1.18)),
    outOpacity: 1 - easeInCubic(Math.max(0, (u - 0.12) / 0.88)),
  };
}

/** Silver and copper stops that alternate with a percent face. Fine stops stay steady. */
export function purityPercentLabel(symbol: string, factor: number): string | null {
  if (symbol === "XAG") {
    if (Math.abs(factor - 0.9) < 1e-9) return "90%";
    if (Math.abs(factor - 0.8) < 1e-9) return "80%";
    if (Math.abs(factor - 0.4) < 1e-9) return "40%";
    return null;
  }
  if (symbol === "HG" && Math.abs(factor - 0.95) < 1e-9) return "95%";
  return null;
}

export function purityFaceAlternates(symbol: string, factor: number): boolean {
  if (symbol === "XAU") return true;
  return purityPercentLabel(symbol, factor) != null;
}

/** While the Purity dial is popped, silver and copper show the percent nickname. Gold stays on karat. */
export function purityTurnShowsPercent(symbol: string, factor: number): boolean {
  return symbol !== "XAU" && purityPercentLabel(symbol, factor) != null;
}

export function purityLed(symbol: string, factor: number): "emerald" | "amber" | "ember" {
  if (isFinePurity(symbol, factor)) return "emerald";
  return factor >= 0.75 - 1e-9 ? "amber" : "ember";
}

export function haggleLed(value: number): { lit: "zero" | "plus" | "plus-hi" | "minus"; level: number } {
  const current = clampHaggle(roundHaggle(value));
  if (Math.abs(current) < 1e-9) return { lit: "zero", level: 0.12 };
  const level = Math.min(1, Math.abs(current) / 12);
  if (current < 0) return { lit: "minus", level };
  return { lit: Math.abs(current) >= 10 - 1e-9 ? "plus-hi" : "plus", level };
}

/** Geometric vertical center of the Haggle dial control. */
export function haggleDialCenterY(top: number, height: number): number {
  return top + height / 2;
}

/** Half the dial control's height: the whole face is the dead stop. */
export function haggleDialDeadStopPx(height: number): number {
  if (!Number.isFinite(height) || height <= 0) return HAGGLE_DEAD_ZONE_PX;
  return height / 2;
}

/** Pointer offset from the dial's vertical center. `dy = 0` is that center, not the landing point. */
export function haggleDialDy(pointerY: number, top: number, height: number): number {
  return pointerY - haggleDialCenterY(top, height);
}

/**
 * Purity stays on the current stop while the finger is on the dial face.
 * Past the edge, the first stop lands immediately and each further
 * {@link SLIDE_PX_PER_STOP} adds one more stop. Sliding back onto the face returns 0.
 */
export function purityDialSteps(dy: number, dialRadius: number, slidePx = SLIDE_PX_PER_STOP): number {
  if (!Number.isFinite(dy) || !Number.isFinite(dialRadius) || !Number.isFinite(slidePx) || slidePx <= 0) return 0;
  const radius = Math.max(0, dialRadius);
  const distance = Math.abs(dy);
  if (distance <= radius) return 0;
  return Math.sign(-dy) * (Math.floor((distance - radius) / slidePx) + 1);
}

/** null inside the dead zone; otherwise ms per shuttle tick, slower near the edge. */
export function haggleShuttleMs(dy: number, deadZonePx = HAGGLE_DEAD_ZONE_PX): number | null {
  const distance = Math.abs(dy);
  const dead = Number.isFinite(deadZonePx) && deadZonePx > 0 ? deadZonePx : HAGGLE_DEAD_ZONE_PX;
  if (distance <= dead) return null;
  const far = Math.max(dead + 1, HAGGLE_SHUTTLE_FAR_PX);
  const span = Math.max(1, far - dead);
  const t = Math.min(1, (distance - dead) / span);
  return Math.round(HAGGLE_SHUTTLE_NEAR_MS + (HAGGLE_SHUTTLE_FAR_MS - HAGGLE_SHUTTLE_NEAR_MS) * t);
}
