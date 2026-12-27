/**
 * User-facing machine settings. Each value lives in localStorage and is applied
 * live: master volume, display currency, haptics, pinch-zoom, left-handed
 * Purity/Haggle mirroring, and Pull Lever Keep Same vs Random.
 */

import { setHapticsEnabled } from "@/lib/haptics";
import { setMixerPercent } from "@/lib/sound-mixer";

export const SETTINGS_STORAGE_KEY = "bull-lion:settings-v818";

export const DISPLAY_CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "JPY", "CHF", "MXN", "COP"] as const;
export type DisplayCurrency = (typeof DISPLAY_CURRENCIES)[number];

export type AppSettings = {
  volume: number;
  currency: DisplayCurrency;
  haptics: boolean;
  zoom: boolean;
  lefty: boolean;
  random: boolean;
};

export const SETTINGS_DEFAULTS: AppSettings = Object.freeze({
  volume: 100,
  currency: "USD",
  haptics: true,
  zoom: false,
  lefty: false,
  random: false,
});

const listeners = new Set<() => void>();
let cached: AppSettings | null = null;

function storage(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return SETTINGS_DEFAULTS.volume;
  if (value <= 0) return 0;
  if (value >= 100) return 100;
  return Math.round(value);
}

export function isDisplayCurrency(value: unknown): value is DisplayCurrency {
  return typeof value === "string" && (DISPLAY_CURRENCIES as readonly string[]).includes(value);
}

function asBool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function loadFromStorage(): AppSettings {
  const store = storage();
  if (!store) return { ...SETTINGS_DEFAULTS };
  try {
    const raw = store.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...SETTINGS_DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    if (!parsed || typeof parsed !== "object") return { ...SETTINGS_DEFAULTS };
    return {
      volume: clampVolume(typeof parsed.volume === "number" ? parsed.volume : SETTINGS_DEFAULTS.volume),
      currency: isDisplayCurrency(parsed.currency) ? parsed.currency : SETTINGS_DEFAULTS.currency,
      haptics: asBool(parsed.haptics, SETTINGS_DEFAULTS.haptics),
      zoom: asBool(parsed.zoom, SETTINGS_DEFAULTS.zoom),
      lefty: asBool(parsed.lefty, SETTINGS_DEFAULTS.lefty),
      random: asBool(parsed.random, SETTINGS_DEFAULTS.random),
    };
  } catch {
    return { ...SETTINGS_DEFAULTS };
  }
}

function persist(next: AppSettings): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* A blocked store keeps the visit's settings. */
  }
}

function applyLive(settings: AppSettings): void {
  setHapticsEnabled(settings.haptics);
  setMixerPercent("master", settings.volume);
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.lefty = settings.lefty ? "1" : "0";
  root.dataset.zoom = settings.zoom ? "1" : "0";
  root.dataset.currency = settings.currency;
  applyViewportZoom(settings.zoom);
}

/** ZOOM off keeps the locked no-pinch viewport. ZOOM on lets the page scale. */
export function applyViewportZoom(zoom: boolean): void {
  if (typeof document === "undefined") return;
  const meta = document.querySelector('meta[name="viewport"]');
  if (!(meta instanceof HTMLMetaElement)) return;
  meta.setAttribute(
    "content",
    zoom
      ? "width=device-width, initial-scale=1, maximum-scale=5, user-scalable=yes"
      : "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no",
  );
}

function emit(): void {
  for (const listener of listeners) listener();
}

export function readAppSettings(): AppSettings {
  if (!cached) {
    cached = loadFromStorage();
    applyLive(cached);
  }
  return cached;
}

export function subscribeAppSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function writeAppSettings(patch: Partial<AppSettings>): AppSettings {
  const current = readAppSettings();
  const next: AppSettings = {
    volume: patch.volume == null ? current.volume : clampVolume(patch.volume),
    currency: patch.currency && isDisplayCurrency(patch.currency) ? patch.currency : current.currency,
    haptics: patch.haptics == null ? current.haptics : patch.haptics,
    zoom: patch.zoom == null ? current.zoom : patch.zoom,
    lefty: patch.lefty == null ? current.lefty : patch.lefty,
    random: patch.random == null ? current.random : patch.random,
  };
  cached = next;
  persist(next);
  applyLive(next);
  emit();
  return next;
}

/** Pull Lever Keep Same when RANDOM is off. */
export function pullKeepsSame(settings = readAppSettings()): boolean {
  return !settings.random;
}

export function pageZoomEnabled(settings = typeof window === "undefined" ? SETTINGS_DEFAULTS : readAppSettings()): boolean {
  return settings.zoom;
}

/** Hydrate after mount so the first paint can stay on defaults. */
export function hydrateAppSettings(): AppSettings {
  cached = loadFromStorage();
  applyLive(cached);
  emit();
  return cached;
}

export function resetAppSettingsRuntime(): void {
  cached = null;
}
