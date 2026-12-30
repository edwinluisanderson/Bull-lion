/**
 * Live Edit Mode speeds for the Tune panel.
 * Defaults keep today's climb, tuck, save, cancel, and pull push-out timings.
 */

export const EDIT_SPEED_STORAGE_KEY = "bull-lion.edit-speeds.v1";

export const EDIT_SPEED_MIN_MS = 100;
export const EDIT_SPEED_MAX_MS = 2500;
export const EDIT_SPEED_STEP_MS = 25;

/** Card-to-card climb. Matches {@link EDIT_CLIMB_PER_CARD_MS} in edit-mode. */
export const EDIT_CLIMB_DEFAULT_MS = 425;
/** Slider readout for machine travel. At this value the current split timings stay in force. */
export const EDIT_MACHINE_DEFAULT_MS = 1500;
export const EDIT_TUCK_DEFAULT_MS = 1200;
export const EDIT_EXIT_DEFAULT_MS = 1500;
/** Pack-Ice glow fade after a save pull. Stays under the last reel stop. */
export const EDIT_GLOW_FADE_DEFAULT_MS = 1200;
export const EDIT_GLOW_FADE_MAX_MS = 2400;
/** Shared Info, Settings, Download, and later Upload tray slide. Matches PLATE_SLIDE_MS. */
export const TRAY_SLIDE_DEFAULT_MS = 350;
export const TRAY_SLIDE_MIN_MS = 150;
export const TRAY_SLIDE_MAX_MS = 2000;
export const TRAY_SLIDE_STEP_MS = 25;

export type EditSpeeds = {
  climbMs: number;
  machineMs: number;
  glowFadeMs: number;
  traySlideMs: number;
};

export const EDIT_SPEED_DEFAULTS: EditSpeeds = {
  climbMs: EDIT_CLIMB_DEFAULT_MS,
  machineMs: EDIT_MACHINE_DEFAULT_MS,
  glowFadeMs: EDIT_GLOW_FADE_DEFAULT_MS,
  traySlideMs: TRAY_SLIDE_DEFAULT_MS,
};

export type EditSpeedStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

function roundStep(value: number): number {
  return Math.round(value / EDIT_SPEED_STEP_MS) * EDIT_SPEED_STEP_MS;
}

export function clampEditSpeedMs(value: unknown, fallback: number): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(EDIT_SPEED_MAX_MS, Math.max(EDIT_SPEED_MIN_MS, roundStep(numeric)));
}

export function clampGlowFadeMs(value: unknown, fallback = EDIT_GLOW_FADE_DEFAULT_MS): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(EDIT_GLOW_FADE_MAX_MS, Math.max(EDIT_SPEED_MIN_MS, roundStep(numeric)));
}

export function clampTraySlideMs(value: unknown, fallback = TRAY_SLIDE_DEFAULT_MS): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  const stepped = Math.round(numeric / TRAY_SLIDE_STEP_MS) * TRAY_SLIDE_STEP_MS;
  return Math.min(TRAY_SLIDE_MAX_MS, Math.max(TRAY_SLIDE_MIN_MS, stepped));
}

export function clampEditSpeeds(input: Partial<EditSpeeds> | null | undefined): EditSpeeds {
  const source = input ?? {};
  return {
    climbMs: clampEditSpeedMs(source.climbMs ?? EDIT_SPEED_DEFAULTS.climbMs, EDIT_SPEED_DEFAULTS.climbMs),
    machineMs: clampEditSpeedMs(source.machineMs ?? EDIT_SPEED_DEFAULTS.machineMs, EDIT_SPEED_DEFAULTS.machineMs),
    glowFadeMs: clampGlowFadeMs(source.glowFadeMs ?? EDIT_SPEED_DEFAULTS.glowFadeMs),
    traySlideMs: clampTraySlideMs(source.traySlideMs ?? EDIT_SPEED_DEFAULTS.traySlideMs),
  };
}

/** Live tray slide duration. Reduced motion snaps to 0. Future trays read this same value. */
export function traySlideMs(reduce = false): number {
  if (reduce) return 0;
  return clientEditSpeeds().traySlideMs;
}

/** Paint the shared slide duration onto a tray. Reduced-motion CSS still wins with transition: none. */
export function applyTraySlideMs(el: HTMLElement | null, ms = traySlideMs()): void {
  if (!el) return;
  el.style.transitionDuration = `${ms}ms`;
}

/** Tuck, save, cancel, and pull push-out. The default slider keeps each current duration. */
export function machineDurations(machineMs: number): {
  tuck: number;
  saving: number;
  canceling: number;
  payout: number;
} {
  const ms = clampEditSpeedMs(machineMs, EDIT_MACHINE_DEFAULT_MS);
  return { tuck: ms, saving: ms, canceling: ms, payout: ms };
}

export function readStoredEditSpeeds(raw: string | null): EditSpeeds {
  if (!raw) return clampEditSpeeds(EDIT_SPEED_DEFAULTS);
  try {
    const parsed = JSON.parse(raw) as { v?: unknown; values?: unknown };
    if (!parsed || parsed.v !== 1 || !parsed.values || typeof parsed.values !== "object") {
      return clampEditSpeeds(EDIT_SPEED_DEFAULTS);
    }
    return clampEditSpeeds(parsed.values as Partial<EditSpeeds>);
  } catch {
    return clampEditSpeeds(EDIT_SPEED_DEFAULTS);
  }
}

export function serializeEditSpeeds(speeds: EditSpeeds): string {
  return JSON.stringify({ v: 1, values: clampEditSpeeds(speeds) });
}

let current: EditSpeeds = clampEditSpeeds(EDIT_SPEED_DEFAULTS);
const listeners = new Set<() => void>();
let hydrated = false;

function emit(): void {
  for (const listener of listeners) listener();
}

export function subscribeEditSpeeds(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function browserStorage(): EditSpeedStorage | null {
  if (typeof localStorage === "undefined") return null;
  return localStorage;
}

export function getEditSpeeds(): EditSpeeds {
  return current;
}

function writeStored(storage: EditSpeedStorage | null): void {
  if (!storage) return;
  try {
    storage.setItem(EDIT_SPEED_STORAGE_KEY, serializeEditSpeeds(current));
  } catch {
    /* Storage can be full or blocked. The live value still applies. */
  }
}

export function setEditSpeeds(next: Partial<EditSpeeds>, storage?: EditSpeedStorage | null): EditSpeeds {
  current = clampEditSpeeds({ ...current, ...next });
  writeStored(storage === undefined ? browserStorage() : storage);
  emit();
  return getEditSpeeds();
}

export function resetEditSpeeds(storage?: EditSpeedStorage | null): EditSpeeds {
  current = clampEditSpeeds(EDIT_SPEED_DEFAULTS);
  const target = storage === undefined ? browserStorage() : storage;
  if (target) {
    try {
      target.removeItem(EDIT_SPEED_STORAGE_KEY);
    } catch {
      /* The live values are already the defaults. */
    }
  }
  emit();
  return getEditSpeeds();
}

export function hydrateEditSpeeds(storage?: EditSpeedStorage | null): EditSpeeds {
  const target = storage === undefined ? browserStorage() : storage;
  let raw: string | null = null;
  if (target) {
    try {
      raw = target.getItem(EDIT_SPEED_STORAGE_KEY);
    } catch {
      raw = null;
    }
  }
  current = readStoredEditSpeeds(raw);
  hydrated = true;
  return getEditSpeeds();
}

export function clientEditSpeeds(): EditSpeeds {
  if (!hydrated) return hydrateEditSpeeds();
  return current;
}

export function editPayoutMs(machineMs = getEditSpeeds().machineMs): number {
  return machineDurations(machineMs).payout;
}
