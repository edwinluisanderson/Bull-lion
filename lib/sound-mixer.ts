/**
 * Absolute 0–100 perceptual mix for every Bull-lion sound.
 * 0 is mute. 1–100 is linear in dB from -60 dB to -6 dB on the w50 scale.
 * Each sound's default slider is calibrated so gainMultiplier is 1 and v8.9
 * matches v8.8 out of the box. Master uses the same scale with default 100.
 * Levels and both low-pass filters live in a versioned localStorage payload.
 * A legacy relative 0–200 mix is ignored so it cannot land on this scale.
 */

import { clampCoastSoundTone, setCoastTonePercent, COAST_SOUND_TONE_DEFAULT } from "@/lib/coast-tone";
import { clampRatchetTone, setRatchetTonePercent, RATCHET_TONE_DEFAULT } from "@/lib/ratchet-tone";

export const MIXER_STORAGE_KEY = "bull-lion-sound-mixer-v89";
export const MIXER_STORAGE_VERSION = 2;
/** Legacy v8.8 relative mix. Read only to ignore it. */
export const MIXER_LEGACY_STORAGE_KEY = "bull-lion-sound-mixer";

export const MIXER_CHANNELS = [
  "ratchet",
  "freewheel",
  "landingTick",
  "grayStopTick",
  "stretchPops",
  "leverTick",
  "leverSnap",
  "shutter",
  "coins",
  "lockStart",
  "lockMiddle",
  "lockEnd",
  "deleteClunk",
  "deleteHorn",
  "boardLiftPop",
  "flaps",
  "downloadTick",
  "pageScrollClicks",
] as const;
export type MixerChannel = (typeof MIXER_CHANNELS)[number];

export const MIXER_SOUND_CONTROLS = ["master", ...MIXER_CHANNELS] as const;
export type MixerSoundControl = (typeof MIXER_SOUND_CONTROLS)[number];

export const MIXER_FILTERS = ["ratchetLowPass", "freewheelLowPass"] as const;
export type MixerFilter = (typeof MIXER_FILTERS)[number];

export const MIXER_CONTROLS = [...MIXER_SOUND_CONTROLS, ...MIXER_FILTERS] as const;
/** v8.8 family names kept so older preview tests still typecheck. */
export const MIXER_LEGACY_CONTROLS = ["reels", "lever", "lock", "pops"] as const;
export type MixerLiveControl = (typeof MIXER_CONTROLS)[number];
export type MixerControl = MixerLiveControl | (typeof MIXER_LEGACY_CONTROLS)[number];

export type MixerPercents = Record<MixerLiveControl, number>;

/** Slider top. 100 is the loudest clean step on the perceptual scale. */
export const MIXER_PERCENT_MAX = 100;
/** Highest linear gain the perceptual scale can ask for, relative to a quiet default. */
export const MIXER_GAIN_MAX = 32;

export const MIXER_DEFAULTS: MixerPercents = Object.freeze({
  master: 100,
  ratchet: 46,
  ratchetLowPass: RATCHET_TONE_DEFAULT,
  freewheel: 13,
  freewheelLowPass: COAST_SOUND_TONE_DEFAULT,
  landingTick: 63,
  grayStopTick: 32,
  stretchPops: 70,
  leverTick: 32,
  leverSnap: 64,
  shutter: 64,
  coins: 59,
  lockStart: 53,
  lockMiddle: 48,
  lockEnd: 55,
  deleteClunk: 94,
  deleteHorn: 70,
  boardLiftPop: 75,
  flaps: 39,
  downloadTick: 55,
  pageScrollClicks: 21,
});

export const MIXER_GROUPS = [
  {
    id: "reels",
    label: "Reels",
    rows: [
      { id: "ratchet", label: "Ratchet" },
      { id: "ratchetLowPass", label: "Ratchet low-pass filter" },
      { id: "freewheel", label: "Freewheel" },
      { id: "freewheelLowPass", label: "Freewheel low-pass filter" },
      { id: "landingTick", label: "Landing tick" },
      { id: "grayStopTick", label: "Gray-stop tick" },
      { id: "stretchPops", label: "Stretch pops" },
    ],
  },
  {
    id: "lever",
    label: "Lever & Spin",
    rows: [
      { id: "leverTick", label: "Lever tick" },
      { id: "leverSnap", label: "Lever snap & thunk" },
      { id: "shutter", label: "Shutter" },
      { id: "coins", label: "Coins" },
    ],
  },
  {
    id: "stack",
    label: "My Stack Cards",
    rows: [
      { id: "lockStart", label: "Lock start" },
      { id: "lockMiddle", label: "Lock middle" },
      { id: "lockEnd", label: "Lock end" },
      { id: "deleteClunk", label: "Delete clunk" },
      { id: "deleteHorn", label: "Delete horn" },
      { id: "boardLiftPop", label: "Board lift pop" },
    ],
  },
  {
    id: "board",
    label: "Board & Navigation",
    rows: [
      { id: "flaps", label: "Flaps" },
      { id: "downloadTick", label: "Download" },
      { id: "pageScrollClicks", label: "Page scroll clicks" },
    ],
  },
] as const;

type MixerGraph = {
  ctx: AudioContext;
  master: GainNode;
  channels: Partial<Record<MixerChannel, GainNode>>;
};

let cached: MixerPercents | null = null;
let graph: MixerGraph | null = null;
const listeners = new Set<() => void>();

export function defaultMixerPercents(): MixerPercents {
  return MIXER_DEFAULTS;
}

export function isMixerFilter(control: MixerControl): control is MixerFilter {
  return control === "ratchetLowPass" || control === "freewheelLowPass";
}

export function isMixerChannel(control: MixerControl): control is MixerChannel {
  return (MIXER_CHANNELS as readonly string[]).includes(control);
}

/** Finite numbers clamp into 0–100. Anything else stays at that control's default. */
export function clampMixerPercent(value: number, fallback = 100): number {
  if (!Number.isFinite(value)) return fallback;
  if (value < 0) return 0;
  if (value > MIXER_PERCENT_MAX) return MIXER_PERCENT_MAX;
  return Math.round(value);
}

export function clampMixerControl(control: MixerControl, value: number): number {
  if (control === "freewheelLowPass") return clampCoastSoundTone(value);
  if (control === "ratchetLowPass") return clampRatchetTone(value);
  const fallback = control in MIXER_DEFAULTS ? MIXER_DEFAULTS[control as keyof typeof MIXER_DEFAULTS] : 100;
  return clampMixerPercent(value, fallback);
}

/** Finite numbers clamp into 0–MIXER_GAIN_MAX. Anything else keeps unity. */
export function clampMixerGain(value: number): number {
  if (!Number.isFinite(value)) return 1;
  if (value < 0) return 0;
  if (value > MIXER_GAIN_MAX) return MIXER_GAIN_MAX;
  return value;
}

/**
 * Perceptual dB for a 1–100 slider. 1 is -60 dB, 100 is -6 dB.
 * Slider 0 is mute and is handled before this curve.
 */
export function mixerSliderDb(slider: number): number {
  const step = Math.min(100, Math.max(1, slider));
  return -60 + ((step - 1) / 99) * 54;
}

/**
 * Linear gain relative to the calibrated default.
 * 0 mutes. The default slider returns 1 so v8.9 matches v8.8.
 */
export function sliderToGainMultiplier(slider: number, defaultSlider: number): number {
  if (!(slider > 0)) return 0;
  const gain = 10 ** ((mixerSliderDb(slider) - mixerSliderDb(defaultSlider)) / 20);
  return clampMixerGain(gain);
}

export function percentToGain(percent: number, defaultSlider = 100): number {
  return sliderToGainMultiplier(clampMixerPercent(percent, defaultSlider), defaultSlider);
}

export function mixerControlGain(control: MixerSoundControl, levels = readMixerPercents()): number {
  return sliderToGainMultiplier(levels[control], MIXER_DEFAULTS[control]);
}

function liveControl(control: MixerControl): MixerLiveControl {
  if (control === "reels") return "ratchet";
  if (control === "lever") return "leverTick";
  if (control === "lock") return "lockEnd";
  if (control === "pops") return "stretchPops";
  return control;
}

function storage(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function percentFromStored(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function applyFilters(levels: MixerPercents): void {
  setRatchetTonePercent(levels.ratchetLowPass);
  setCoastTonePercent(levels.freewheelLowPass);
}

function migrateLegacyTone(): MixerPercents | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem("bull-lion.reel-tune.v4");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { v?: unknown; values?: { coastSoundTone?: unknown } };
    if (!parsed || parsed.v !== 4 || !parsed.values) return null;
    const tone = clampCoastSoundTone(parsed.values.coastSoundTone ?? COAST_SOUND_TONE_DEFAULT);
    if (tone === MIXER_DEFAULTS.freewheelLowPass) return null;
    return { ...MIXER_DEFAULTS, freewheelLowPass: tone };
  } catch {
    return null;
  }
}

function loadFromStorage(): MixerPercents {
  const store = storage();
  if (!store) return MIXER_DEFAULTS;
  let raw: string | null;
  try {
    raw = store.getItem(MIXER_STORAGE_KEY);
  } catch {
    return MIXER_DEFAULTS;
  }
  if (!raw) {
    const migrated = migrateLegacyTone();
    return migrated ?? MIXER_DEFAULTS;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return MIXER_DEFAULTS;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return MIXER_DEFAULTS;
  const record = parsed as Record<string, unknown>;
  if (record.v !== MIXER_STORAGE_VERSION) return MIXER_DEFAULTS;
  const values = record.values;
  if (!values || typeof values !== "object" || Array.isArray(values)) return MIXER_DEFAULTS;
  const source = values as Record<string, unknown>;
  const next: MixerPercents = { ...MIXER_DEFAULTS };
  let changed = false;
  for (const control of MIXER_CONTROLS) {
    if (!Object.prototype.hasOwnProperty.call(source, control)) continue;
    const stored = percentFromStored(source[control]);
    if (stored === null) continue;
    const clamped = clampMixerControl(control, stored);
    if (clamped === next[control]) continue;
    next[control] = clamped;
    changed = true;
  }
  return changed ? next : MIXER_DEFAULTS;
}

function persist(levels: MixerPercents): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(MIXER_STORAGE_KEY, JSON.stringify({ v: MIXER_STORAGE_VERSION, values: levels }));
  } catch {
    /* A blocked or full store keeps the mix for this visit. */
  }
}

export function readMixerPercents(): MixerPercents {
  if (!cached) {
    cached = loadFromStorage();
    applyFilters(cached);
  }
  return cached;
}

function notify(): void {
  for (const listener of listeners) listener();
}

function applyLive(control: MixerControl, levels: MixerPercents): void {
  if (control === "ratchetLowPass") {
    setRatchetTonePercent(levels.ratchetLowPass);
    return;
  }
  if (control === "freewheelLowPass") {
    setCoastTonePercent(levels.freewheelLowPass);
    return;
  }
  if (!graph) return;
  try {
    if (control === "master") {
      graph.master.gain.value = mixerControlGain("master", levels);
      return;
    }
    const channel = liveControl(control);
    if (channel === "master" || channel === "ratchetLowPass" || channel === "freewheelLowPass") return;
    const node = graph.channels[channel];
    if (!node) return;
    node.gain.value = mixerControlGain(channel, levels);
  } catch {
    /* Audio is optional. */
  }
}

/** Store one level, and move the live GainNode when the graph already exists. */
export function setMixerPercent(control: MixerControl, percent: number): MixerPercents {
  const current = readMixerPercents();
  if (!Number.isFinite(percent)) return current;
  const live = liveControl(control);
  const clamped = clampMixerControl(live, percent);
  if (current[live] === clamped) return current;
  const next: MixerPercents = { ...current, [live]: clamped };
  cached = next;
  persist(next);
  applyLive(live, next);
  notify();
  return next;
}

export function resetMixer(): MixerPercents {
  cached = { ...MIXER_DEFAULTS };
  persist(cached);
  applyFilters(cached);
  if (graph) {
    try {
      graph.master.gain.value = mixerControlGain("master", cached);
      for (const channel of MIXER_CHANNELS) {
        const node = graph.channels[channel];
        if (node) node.gain.value = mixerControlGain(channel, cached);
      }
    } catch {
      /* Audio is optional. */
    }
  }
  notify();
  return cached;
}

export function subscribeMixer(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function ensureGraph(ctx: AudioContext): MixerGraph {
  if (graph?.ctx === ctx) return graph;
  const levels = readMixerPercents();
  const master = ctx.createGain();
  master.gain.value = mixerControlGain("master", levels);
  master.connect(ctx.destination);
  graph = { ctx, master, channels: {} };
  return graph;
}

/** The channel a family connects to. It feeds the master, which feeds the speakers. */
export function mixerBus(ctx: AudioContext, channel: MixerChannel): GainNode {
  const current = ensureGraph(ctx);
  const existing = current.channels[channel];
  if (existing) return existing;
  const node = ctx.createGain();
  node.gain.value = mixerControlGain(channel);
  node.connect(current.master);
  current.channels[channel] = node;
  return node;
}

export function mixerChangedFromDefaults(levels = readMixerPercents()): MixerControl[] {
  return MIXER_CONTROLS.filter((control) => levels[control] !== MIXER_DEFAULTS[control]);
}

export function resetMixerForTests(): void {
  cached = null;
  graph = null;
  listeners.clear();
}
