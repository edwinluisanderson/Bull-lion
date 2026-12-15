/**
 * Live reel physics for the tuning panel.
 * Defaults are the round 6 constants. A value equal to its default takes the
 * same path as that constant.
 */

export const REEL_TUNE_STORAGE_KEY = "bull-lion.reel-tune.v1";

export type ReelTune = {
  /** Coast brake after a throw, stops per second squared. Lower travels farther. */
  flickDecel: number;
  /** Share of an extra flick added on release. 1 adds the whole flick. */
  stack: number;
  /** Flick cap, stops per second. The handle pull cap is separate. */
  topSpeed: number;
  /** Finger holding still, stops per second squared. */
  still: number;
  /** Same direction, slower than the reel, stops per second squared. */
  light: number;
  /** Against the spin, before the climb, stops per second squared. */
  against: number;
  /** Extra against-brake per stop/s of opposing finger speed. */
  againstClimb: number;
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
    key: "flickDecel",
    label: "Flick distance",
    detail: "Coast brake after a throw, in stops/s². 8 carries a fast flick about 50 stops. Lower travels farther.",
    min: 1,
    max: 24,
    step: 0.5,
    fallback: 8,
  },
  {
    key: "stack",
    label: "Flick stacking",
    detail: "Share of each extra flick added on release. 1 adds the whole flick, then top speed caps it. The 48 catch-up while the finger is still down stays fixed.",
    min: 0,
    max: 2,
    step: 0.1,
    fallback: 1,
  },
  {
    key: "topSpeed",
    label: "Top speed",
    detail: "Fastest flick, in stops/s. The handle pull stays at 20.",
    min: 1,
    max: 60,
    step: 1,
    fallback: 30,
  },
  {
    key: "still",
    label: "Hold-still brake",
    detail: "Slowdown while the finger is held still, in stops/s². A faster reel takes longer.",
    min: 1,
    max: 40,
    step: 1,
    fallback: 8,
  },
  {
    key: "light",
    label: "Same-way brake",
    detail: "Slowdown when the finger follows the reel but is slower, in stops/s².",
    min: 1,
    max: 40,
    step: 1,
    fallback: 3,
  },
  {
    key: "against",
    label: "Against brake",
    detail: "Base slowdown when the finger drags against the spin, in stops/s².",
    min: 1,
    max: 80,
    step: 1,
    fallback: 11,
  },
  {
    key: "againstClimb",
    label: "Against climb",
    detail: "Extra slowdown for each stop/s the finger drags against the spin.",
    min: 0,
    max: 80,
    step: 1,
    fallback: 22,
  },
];

export const REEL_TUNE_DEFAULTS: ReelTune = {
  flickDecel: 8,
  stack: 1,
  topSpeed: 30,
  still: 8,
  light: 3,
  against: 11,
  againstClimb: 22,
};

export type TuneStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

function roundStep(value: number, step: number): number {
  const places = step >= 1 ? 0 : 1;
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

export function clampTune(input: Partial<ReelTune> | null | undefined): ReelTune {
  const source = input ?? {};
  return {
    flickDecel: clampTuneValue("flickDecel", source.flickDecel ?? REEL_TUNE_DEFAULTS.flickDecel),
    stack: clampTuneValue("stack", source.stack ?? REEL_TUNE_DEFAULTS.stack),
    topSpeed: clampTuneValue("topSpeed", source.topSpeed ?? REEL_TUNE_DEFAULTS.topSpeed),
    still: clampTuneValue("still", source.still ?? REEL_TUNE_DEFAULTS.still),
    light: clampTuneValue("light", source.light ?? REEL_TUNE_DEFAULTS.light),
    against: clampTuneValue("against", source.against ?? REEL_TUNE_DEFAULTS.against),
    againstClimb: clampTuneValue("againstClimb", source.againstClimb ?? REEL_TUNE_DEFAULTS.againstClimb),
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
    if (!parsed || parsed.v !== 1 || !parsed.values || typeof parsed.values !== "object") {
      return clampTune(REEL_TUNE_DEFAULTS);
    }
    return clampTune(parsed.values as Partial<ReelTune>);
  } catch {
    return clampTune(REEL_TUNE_DEFAULTS);
  }
}

export function serializeTune(tune: ReelTune): string {
  return JSON.stringify({ v: 1, values: clampTune(tune) });
}

let current: ReelTune = clampTune(REEL_TUNE_DEFAULTS);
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

export function setReelTune(next: Partial<ReelTune>, storage?: TuneStorage | null): ReelTune {
  current = clampTune({ ...current, ...next });
  const target = storage === undefined ? browserStorage() : storage;
  if (target) {
    try {
      target.setItem(REEL_TUNE_STORAGE_KEY, serializeTune(current));
    } catch {
      /* Storage can be full or blocked. The live value still applies. */
    }
  }
  emit();
  return getReelTune();
}

export function resetReelTune(storage?: TuneStorage | null): ReelTune {
  current = clampTune(REEL_TUNE_DEFAULTS);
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
  hydrated = true;
  return getReelTune();
}

/** Client snapshot. Loads storage once, then returns the same object until a change. */
export function clientReelTune(): ReelTune {
  if (!hydrated) return hydrateReelTune();
  return current;
}

/** Open or close the tuning panel. */
export function toggleReelPanel(open: boolean): boolean {
  return !open;
}
