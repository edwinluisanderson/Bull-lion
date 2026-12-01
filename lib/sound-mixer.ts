/**
 * One master GainNode in front of the shared reel context's destination.
 * Each family keeps the gain it was tuned at, then multiplies by its channel
 * and the master. 100% is that tuned level (unity). 200% is twice as loud.
 * 0% is silent.
 * The eight levels live in localStorage so a reload keeps the mix.
 * An older save with the combined lever/lock and pops/alarm keys keeps the
 * names that still match, and any new channel starts at 100%.
 */

export const MIXER_STORAGE_KEY = "bull-lion-sound-mixer";

/** Loudest family first, after Master. */
export const MIXER_CHANNELS = ["deleteHorn", "coins", "flaps", "reels", "lever", "lock", "pops"] as const;
export type MixerChannel = (typeof MIXER_CHANNELS)[number];

export const MIXER_CONTROLS = ["master", ...MIXER_CHANNELS] as const;
export type MixerControl = (typeof MIXER_CONTROLS)[number];

export type MixerPercents = Record<MixerControl, number>;

/** Slider top. 100 is the tuned mix, 200 is twice that gain. */
export const MIXER_PERCENT_MAX = 200;
/** Gain top. Matches {@link MIXER_PERCENT_MAX} percent. */
export const MIXER_GAIN_MAX = 2;

const DEFAULT_PERCENTS: MixerPercents = Object.freeze({
  master: 100,
  deleteHorn: 100,
  coins: 100,
  flaps: 100,
  reels: 100,
  lever: 100,
  lock: 100,
  pops: 100,
});

type MixerGraph = {
  ctx: AudioContext;
  master: GainNode;
  channels: Partial<Record<MixerChannel, GainNode>>;
};

let cached: MixerPercents | null = null;
let graph: MixerGraph | null = null;
const listeners = new Set<() => void>();

export function defaultMixerPercents(): MixerPercents {
  return DEFAULT_PERCENTS;
}

/** Finite numbers clamp into 0–200. Anything else is not a level, so it stays at the default. */
export function clampMixerPercent(value: number): number {
  if (!Number.isFinite(value)) return 100;
  if (value < 0) return 0;
  if (value > MIXER_PERCENT_MAX) return MIXER_PERCENT_MAX;
  return value;
}

/** Finite numbers clamp into 0–2. Anything else keeps the unity multiplier. */
export function clampMixerGain(value: number): number {
  if (!Number.isFinite(value)) return 1;
  if (value < 0) return 0;
  if (value > MIXER_GAIN_MAX) return MIXER_GAIN_MAX;
  return value;
}

export function percentToGain(percent: number): number {
  return clampMixerGain(clampMixerPercent(percent) / 100);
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
  if (typeof value === "number" && Number.isFinite(value)) return clampMixerPercent(value);
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return clampMixerPercent(parsed);
  }
  return null;
}

function loadFromStorage(): MixerPercents {
  const store = storage();
  if (!store) return DEFAULT_PERCENTS;
  let raw: string | null;
  try {
    raw = store.getItem(MIXER_STORAGE_KEY);
  } catch {
    return DEFAULT_PERCENTS;
  }
  if (!raw) return DEFAULT_PERCENTS;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return DEFAULT_PERCENTS;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return DEFAULT_PERCENTS;
  const record = parsed as Record<string, unknown>;
  const next: MixerPercents = { ...DEFAULT_PERCENTS };
  let changed = false;
  for (const control of MIXER_CONTROLS) {
    if (!Object.prototype.hasOwnProperty.call(record, control)) continue;
    const percent = percentFromStored(record[control]);
    if (percent === null || percent === next[control]) continue;
    next[control] = percent;
    changed = true;
  }
  return changed ? next : DEFAULT_PERCENTS;
}

function persist(levels: MixerPercents): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(MIXER_STORAGE_KEY, JSON.stringify(levels));
  } catch {
    /* A blocked or full store keeps the mix for this visit. */
  }
}

export function readMixerPercents(): MixerPercents {
  if (!cached) cached = loadFromStorage();
  return cached;
}

function notify(): void {
  for (const listener of listeners) listener();
}

function applyLive(control: MixerControl, percent: number): void {
  if (!graph) return;
  const node = control === "master" ? graph.master : graph.channels[control];
  if (!node) return;
  try {
    node.gain.value = percentToGain(percent);
  } catch {
    /* Audio is optional. */
  }
}

/** Store one level, and move the live GainNode when the graph already exists. */
export function setMixerPercent(control: MixerControl, percent: number): MixerPercents {
  const current = readMixerPercents();
  if (!Number.isFinite(percent)) return current;
  const clamped = clampMixerPercent(percent);
  if (current[control] === clamped) return current;
  const next: MixerPercents = { ...current, [control]: clamped };
  cached = next;
  persist(next);
  applyLive(control, clamped);
  notify();
  return next;
}

export function subscribeMixer(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function ensureGraph(ctx: AudioContext): MixerGraph {
  if (graph?.ctx === ctx) return graph;
  const master = ctx.createGain();
  master.gain.value = percentToGain(readMixerPercents().master);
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
  node.gain.value = percentToGain(readMixerPercents()[channel]);
  node.connect(current.master);
  current.channels[channel] = node;
  return node;
}

export function resetMixerForTests(): void {
  cached = null;
  graph = null;
  listeners.clear();
}
