/**
 * Live reel physics for the tuning panel.
 * A value equal to its default takes the same path as that constant.
 * v1, v2, and v3 payloads are ignored. The handle pull does not read these.
 * Halo sliders share this v4 payload and are not part of {@link ReelTune}.
 * A saved tune that omits them keeps these physics values and uses the halo defaults.
 */

import {
  clampCoastSoundTune,
  COAST_SOUND_DEFAULTS,
  readStoredCoastSound,
  type CoastSoundTune,
} from "@/lib/coast-sound";
import { setCoastTonePercent } from "@/lib/coast-tone";
import { clampHaloTune, HALO_TUNE_DEFAULTS, type HaloTune } from "@/lib/halo-fade";

export const REEL_TUNE_STORAGE_KEY = "bull-lion.reel-tune.v4";

/**
 * A medium flick in the physics suite is 700 px/s.
 * 700 / 86 ≈ 8.14 faces per second, rounded to 8.
 * Today's stack share of 1 added that whole flick.
 */
export const MEDIUM_FLICK_PX_PER_SEC = 700;
export const MEDIUM_FLICK_FACES_PER_SEC = 8;

/**
 * A medium backward drag is 1 face per second: above the 0.2 still
 * threshold, and a steady drag rather than a flick.
 * The old against brake was 11 + 22×v, which is 33 at this speed.
 * The live default is a flat 42.
 */
export const MEDIUM_AGAINST_FACES_PER_SEC = 1;

export type ReelTune = {
  /** Only cap on finger motion, faces per second. The handle pull cap is separate. */
  maxSpeed: number;
  /** Seconds of coast after a momentum release, before the auto brake. */
  coastTime: number;
  /** Slowdown during the coast, faces per second squared. 0 keeps the release speed. */
  coastBrake: number;
  /** Constant deceleration once the coast ends, faces per second squared. */
  autoBrake: number;
  /** Multiplier on the shaped flick speed. 1 leaves the curve unscaled. */
  flickStrength: number;
  /** Ramp from a slow flick to max speed. 1 is a straight line. */
  flickCurve: number;
  /** Cap on the thrown speed of the first flick from a still reel. */
  firstFlick: number;
  /** Cap on the thrown speed added by each extra same-direction flick. */
  flickBoost: number;
  /** Finger holding still, faces per second squared. */
  still: number;
  /** Same direction, slower than the reel, faces per second squared. */
  light: number;
  /** Against the spin. One flat rate, faces per second squared. */
  against: number;
  /** Average speed below which the last stroke settles instead of throwing. */
  flickLine: number;
  /** Stroke length, in metal faces, at or below which the throw stays a nudge. */
  shortStroke: number;
  /** Stroke length, in metal faces, at or above which the throw can reach First flick. */
  longStroke: number;
  /** Slowest speed of a gentle nudge on the way to the next face. 0 leaves the plain ease. */
  nudgeSpeed: number;
};

type FieldKey = keyof ReelTune;

type FieldSpec = {
  key: FieldKey;
  label: string;
  detail: string;
  min: number;
  max: number;
  step: number;
  fallback: number;
};

export const REEL_TUNE_FIELDS: readonly FieldSpec[] = [
  {
    key: "maxSpeed",
    label: "Max speed (faces/sec)",
    detail: "The only cap on a flick, a stacked flick, a held throw, and the wind-up while the finger is down.",
    min: 1,
    max: 60,
    step: 1,
    fallback: 42,
  },
  {
    key: "coastTime",
    label: "Coast time (sec)",
    detail: "After a momentum release the reel keeps its speed, then the auto brake starts.",
    min: 0,
    max: 5,
    step: 0.1,
    fallback: 3,
  },
  {
    key: "coastBrake",
    label: "Coast brake (faces/sec lost per sec)",
    detail: "Slowdown during the coast. 0 keeps the release speed until the auto brake.",
    min: 0,
    max: 40,
    step: 0.5,
    fallback: 3,
  },
  {
    key: "autoBrake",
    label: "Auto brake (faces/sec lost per sec)",
    detail: "Constant slowdown after the coast. 8 is today's flick coast.",
    min: 1,
    max: 40,
    step: 0.5,
    fallback: 22,
  },
  {
    key: "flickStrength",
    label: "Flick strength",
    detail: "Multiplier on the shaped flick. 1 leaves the curve unscaled.",
    min: 0.25,
    max: 3,
    step: 0.05,
    fallback: 1,
  },
  {
    key: "flickCurve",
    label: "Flick curve",
    detail: "Shape of the ramp up to max speed. 1 is a straight line. 2 softens a slow flick.",
    min: 0.5,
    max: 4,
    step: 0.1,
    fallback: 1,
  },
  {
    key: "firstFlick",
    label: "First flick (faces/sec)",
    detail: "Cap on the thrown speed of a flick from a still reel. Never above max speed.",
    min: 1,
    max: 60,
    step: 1,
    fallback: 16,
  },
  {
    key: "flickBoost",
    label: "Flick boost (faces/sec)",
    detail: "Cap on the thrown speed added by each extra same-direction flick. The total still stops at max speed.",
    min: 0,
    max: 60,
    step: 1,
    fallback: 10,
  },
  {
    key: "still",
    label: "Hold-still brake (faces/sec²)",
    detail: "Slowdown while the finger is held still.",
    min: 1,
    max: 40,
    step: 1,
    fallback: 20,
  },
  {
    key: "light",
    label: "Same-way brake (faces/sec²)",
    detail: "Slowdown when the finger follows the reel but is slower.",
    min: 1,
    max: 40,
    step: 1,
    fallback: 20,
  },
  {
    key: "against",
    label: "Against brake (faces/sec²)",
    detail: "One flat slowdown when the finger drags against the spin.",
    min: 1,
    max: 80,
    step: 1,
    fallback: 42,
  },
  {
    key: "flickLine",
    label: "Flick line (faces/sec)",
    detail: "Average speed below which the last stroke settles on the nearest face. The ramp up to a full throw follows this line.",
    min: 0,
    max: 3,
    step: 0.1,
    fallback: 2.2,
  },
  {
    key: "shortStroke",
    label: "Short stroke (faces)",
    detail: "At or below this length the throw stays a gentle nudge. Measured in metal faces.",
    min: 0.1,
    max: 2,
    step: 0.1,
    fallback: 0.5,
  },
  {
    key: "longStroke",
    label: "Long stroke (faces)",
    detail: "At or above this length a fast stroke can reach First flick. Kept above Short stroke. Measured in metal faces.",
    min: 0.5,
    max: 5,
    step: 0.1,
    fallback: 2,
  },
  {
    key: "nudgeSpeed",
    label: "Min spin speed (faces/sec)",
    detail: "Slowest speed of a gentle nudge on its way to the next face. 0 leaves the plain ease.",
    min: 0,
    max: 20,
    step: 1,
    fallback: 4,
  },
];

export const REEL_TUNE_DEFAULTS: ReelTune = {
  maxSpeed: 42,
  coastTime: 3,
  coastBrake: 3,
  autoBrake: 22,
  flickStrength: 1,
  flickCurve: 1,
  firstFlick: 16,
  flickBoost: 10,
  still: 20,
  light: 20,
  against: 42,
  flickLine: 2.2,
  shortStroke: 0.5,
  longStroke: 2,
  nudgeSpeed: 4,
};

export type ScreenBox = { left: number; top: number; right: number; bottom: number };

/** True when two screen rectangles share any area. A shared edge does not count. */
export function rectsOverlap(a: ScreenBox, b: ScreenBox): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

export type TuneStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

function roundStep(value: number, step: number): number {
  const places = !(step > 0) || step >= 1 ? 0 : Math.min(4, Math.max(0, Math.ceil(-Math.log10(step) - 1e-9)));
  const snapped = Math.round(value / step) * step;
  return Number(snapped.toFixed(places));
}

export function clampTuneValue(key: FieldKey, value: unknown): number {
  const spec = REEL_TUNE_FIELDS.find((field) => field.key === key);
  if (!spec) return REEL_TUNE_DEFAULTS[key];
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return spec.fallback;
  const clamped = Math.min(spec.max, Math.max(spec.min, numeric));
  return roundStep(clamped, spec.step);
}

/** Long stroke stays at least one Short stroke step above Short stroke. */
function separateStrokes(shortStroke: number, longStroke: number): { shortStroke: number; longStroke: number } {
  const gap = REEL_TUNE_FIELDS.find((field) => field.key === "shortStroke")?.step ?? 0.1;
  if (longStroke >= shortStroke + gap - 1e-9) return { shortStroke, longStroke };
  const raised = clampTuneValue("longStroke", shortStroke + gap);
  if (raised >= shortStroke + gap - 1e-9) return { shortStroke, longStroke: raised };
  return { shortStroke: clampTuneValue("shortStroke", longStroke - gap), longStroke };
}

export function clampTune(input: Partial<ReelTune> | null | undefined): ReelTune {
  const source = input ?? {};
  const strokes = separateStrokes(
    clampTuneValue("shortStroke", source.shortStroke ?? REEL_TUNE_DEFAULTS.shortStroke),
    clampTuneValue("longStroke", source.longStroke ?? REEL_TUNE_DEFAULTS.longStroke),
  );
  return {
    maxSpeed: clampTuneValue("maxSpeed", source.maxSpeed ?? REEL_TUNE_DEFAULTS.maxSpeed),
    coastTime: clampTuneValue("coastTime", source.coastTime ?? REEL_TUNE_DEFAULTS.coastTime),
    coastBrake: clampTuneValue("coastBrake", source.coastBrake ?? REEL_TUNE_DEFAULTS.coastBrake),
    autoBrake: clampTuneValue("autoBrake", source.autoBrake ?? REEL_TUNE_DEFAULTS.autoBrake),
    flickStrength: clampTuneValue("flickStrength", source.flickStrength ?? REEL_TUNE_DEFAULTS.flickStrength),
    flickCurve: clampTuneValue("flickCurve", source.flickCurve ?? REEL_TUNE_DEFAULTS.flickCurve),
    firstFlick: clampTuneValue("firstFlick", source.firstFlick ?? REEL_TUNE_DEFAULTS.firstFlick),
    flickBoost: clampTuneValue("flickBoost", source.flickBoost ?? REEL_TUNE_DEFAULTS.flickBoost),
    still: clampTuneValue("still", source.still ?? REEL_TUNE_DEFAULTS.still),
    light: clampTuneValue("light", source.light ?? REEL_TUNE_DEFAULTS.light),
    against: clampTuneValue("against", source.against ?? REEL_TUNE_DEFAULTS.against),
    flickLine: clampTuneValue("flickLine", source.flickLine ?? REEL_TUNE_DEFAULTS.flickLine),
    shortStroke: strokes.shortStroke,
    longStroke: strokes.longStroke,
    nudgeSpeed: clampTuneValue("nudgeSpeed", source.nudgeSpeed ?? REEL_TUNE_DEFAULTS.nudgeSpeed),
  };
}

export function stepReelTune(tune: ReelTune, key: FieldKey, direction: -1 | 1): ReelTune {
  const spec = REEL_TUNE_FIELDS.find((field) => field.key === key);
  if (!spec) return tune;
  return clampTune({ ...tune, [key]: tune[key] + direction * spec.step });
}

/** Parse a stored payload. A bad version, bad JSON, or a bad field falls back. */
export function readStoredTune(raw: string | null): ReelTune {
  if (!raw) return clampTune(REEL_TUNE_DEFAULTS);
  try {
    const parsed = JSON.parse(raw) as { v?: unknown; values?: unknown };
    if (!parsed || parsed.v !== 4 || !parsed.values || typeof parsed.values !== "object") {
      return clampTune(REEL_TUNE_DEFAULTS);
    }
    return clampTune(parsed.values as Partial<ReelTune>);
  } catch {
    return clampTune(REEL_TUNE_DEFAULTS);
  }
}

export function serializeTune(tune: ReelTune): string {
  return JSON.stringify({ v: 4, values: clampTune(tune) });
}

/** Physics plus halo sliders and free-coast sound. The physics-only serializer stays {@link serializeTune}. */
function serializeStored(tune: ReelTune, halo: HaloTune, coast: CoastSoundTune): string {
  return JSON.stringify({
    v: 4,
    values: { ...clampTune(tune), ...clampHaloTune(halo), ...clampCoastSoundTune(coast) },
  });
}

/** Halo sliders from a v4 payload. Missing or older payloads use the halo defaults. */
export function readStoredHalo(raw: string | null): HaloTune {
  if (!raw) return clampHaloTune(HALO_TUNE_DEFAULTS);
  try {
    const parsed = JSON.parse(raw) as { v?: unknown; values?: unknown };
    if (!parsed || parsed.v !== 4 || !parsed.values || typeof parsed.values !== "object") {
      return clampHaloTune(HALO_TUNE_DEFAULTS);
    }
    return clampHaloTune(parsed.values as Partial<HaloTune>);
  } catch {
    return clampHaloTune(HALO_TUNE_DEFAULTS);
  }
}

let current: ReelTune = clampTune(REEL_TUNE_DEFAULTS);
let haloCurrent: HaloTune = clampHaloTune(HALO_TUNE_DEFAULTS);
let coastCurrent: CoastSoundTune = clampCoastSoundTune(COAST_SOUND_DEFAULTS);
const listeners = new Set<() => void>();
let hydrated = false;

function emit(): void {
  for (const listener of listeners) listener();
}

export function subscribeReelTune(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function browserStorage(): TuneStorage | null {
  if (typeof localStorage === "undefined") return null;
  return localStorage;
}

export function getReelTune(): ReelTune {
  return current;
}

export function getHaloTune(): HaloTune {
  return haloCurrent;
}

export function getCoastSoundTune(): CoastSoundTune {
  return coastCurrent;
}

function writeStored(storage: TuneStorage | null): void {
  if (!storage) return;
  try {
    storage.setItem(REEL_TUNE_STORAGE_KEY, serializeStored(current, haloCurrent, coastCurrent));
  } catch {
    /* Storage can be full or blocked. The live value still applies. */
  }
}

export function setReelTune(next: Partial<ReelTune>, storage?: TuneStorage | null): ReelTune {
  current = clampTune({ ...current, ...next });
  writeStored(storage === undefined ? browserStorage() : storage);
  emit();
  return getReelTune();
}

export function setHaloTune(next: Partial<HaloTune>, storage?: TuneStorage | null): HaloTune {
  haloCurrent = clampHaloTune({ ...haloCurrent, ...next });
  writeStored(storage === undefined ? browserStorage() : storage);
  emit();
  return getHaloTune();
}

export function setCoastSoundTune(next: Partial<CoastSoundTune>, storage?: TuneStorage | null): CoastSoundTune {
  coastCurrent = clampCoastSoundTune({ ...coastCurrent, ...next });
  setCoastTonePercent(coastCurrent.coastSoundTone);
  writeStored(storage === undefined ? browserStorage() : storage);
  emit();
  return getCoastSoundTune();
}

export function resetReelTune(storage?: TuneStorage | null): ReelTune {
  current = clampTune(REEL_TUNE_DEFAULTS);
  haloCurrent = clampHaloTune(HALO_TUNE_DEFAULTS);
  coastCurrent = clampCoastSoundTune(COAST_SOUND_DEFAULTS);
  setCoastTonePercent(coastCurrent.coastSoundTone);
  const target = storage === undefined ? browserStorage() : storage;
  if (target) {
    try {
      target.removeItem(REEL_TUNE_STORAGE_KEY);
    } catch {
      /* The live values are already the defaults. */
    }
  }
  emit();
  return getReelTune();
}

export function hydrateReelTune(storage?: TuneStorage | null): ReelTune {
  const target = storage === undefined ? browserStorage() : storage;
  let raw: string | null = null;
  if (target) {
    try {
      raw = target.getItem(REEL_TUNE_STORAGE_KEY);
    } catch {
      raw = null;
    }
  }
  current = readStoredTune(raw);
  haloCurrent = readStoredHalo(raw);
  coastCurrent = readStoredCoastSound(raw);
  setCoastTonePercent(coastCurrent.coastSoundTone);
  hydrated = true;
  return getReelTune();
}

/** Client snapshot. Loads storage once, then returns the same object until a change. */
export function clientReelTune(): ReelTune {
  if (!hydrated) return hydrateReelTune();
  return current;
}

/** Halo snapshot. Shares the physics hydrate so one stored payload fills both. */
export function clientHaloTune(): HaloTune {
  if (!hydrated) hydrateReelTune();
  return haloCurrent;
}

/** Free-coast sound snapshot. Shares the physics hydrate so one stored payload fills all three. */
export function clientCoastSoundTune(): CoastSoundTune {
  if (!hydrated) hydrateReelTune();
  return coastCurrent;
}

/** Open or close the tuning panel. */
export function toggleReelPanel(open: boolean): boolean {
  return !open;
}
