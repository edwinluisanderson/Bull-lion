/**
 * Freewheel loop and Fortune wheel ticks for a finger-flick free coast.
 * Each reel owns its own loop voice so three spinning reels stay independent.
 */

import { coastMuffleFilter } from "@/lib/coast-tone";
import { decodeSoundClip } from "@/lib/decode-clip";
import { reelAudioContext, reelSpinBus } from "@/lib/reel-click";
import { spinSoundEnabled } from "@/lib/spin-overlay";

export const FREEWHEEL_LOOP_URL = "/sounds/freewheel-loop.mp3";
export const FORTUNE_CLIP_URLS = [
  "/sounds/fortune-1.mp3",
  "/sounds/fortune-2.mp3",
  "/sounds/fortune-3.mp3",
  "/sounds/fortune-4.mp3",
  "/sounds/fortune-5.mp3",
  "/sounds/fortune-6.mp3",
] as const;
export const FREEWHEEL_TICK_URLS = [
  "/sounds/freewheel-tick-01.wav",
  "/sounds/freewheel-tick-02.wav",
  "/sounds/freewheel-tick-03.wav",
  "/sounds/freewheel-tick-04.wav",
  "/sounds/freewheel-tick-05.wav",
  "/sounds/freewheel-tick-06.wav",
  "/sounds/freewheel-tick-07.wav",
  "/sounds/freewheel-tick-08.wav",
  "/sounds/freewheel-tick-09.wav",
] as const;

export const COAST_SOUND_URLS = [FREEWHEEL_LOOP_URL, ...FORTUNE_CLIP_URLS, ...FREEWHEEL_TICK_URLS] as const;

/** Fade used on the freewheel loop so a start or stop does not click. */
export const FREEWHEEL_FADE_S = 0.025;
/** Loop level while a reel is free-coasting. */
export const FREEWHEEL_GAIN = 0.22;
/** Fortune tick level, under the loud ratchet and above the split-flap. */
export const FORTUNE_GAIN = 0.34;
export const FREEWHEEL_RATE_MIN = 0.78;
export const FREEWHEEL_RATE_MAX = 1.22;
export const FREEWHEEL_RATE_MAX_SPEED = 42;
export const FORTUNE_RATE_MIN = 0.95;
export const FORTUNE_RATE_MAX = 1.05;
/** Freewheel-tick coast level before the 0.85–1.00 per-tick volume swing. */
export const FREEWHEEL_TICK_GAIN = 0.34;
export const FREEWHEEL_TICK_VOL_MIN = 0.85;
export const FREEWHEEL_TICK_VOL_MAX = 1;
export const FREEWHEEL_TICK_RATE_MIN = 0.95;
export const FREEWHEEL_TICK_RATE_MAX = 1.12;
export const FREEWHEEL_TICK_RATE_MAX_SPEED = 42;
export const FREEWHEEL_TICK_HIGHPASS_HZ = 650;
export const FREEWHEEL_TICK_HIGHPASS_Q = 0.7;

export type FreewheelUpdate = {
  active: boolean;
  speed: number;
  minSpeed: number;
  maxSpeed?: number;
  gain?: number;
};

export type FreewheelVoice = {
  update(input: FreewheelUpdate): void;
  stop(): void;
  dispose(): void;
  playing(): boolean;
};

let loopBuffer: AudioBuffer | null = null;
let fortuneBuffers: Array<AudioBuffer | null> = FORTUNE_CLIP_URLS.map(() => null);
let tickBuffers: Array<AudioBuffer | null> = FREEWHEEL_TICK_URLS.map(() => null);
let loading: Promise<void> | null = null;
let lastFortune = -1;
let lastTick = -1;
const voices = new Set<LiveVoice>();
let visibilityBound = false;

function pageVisible(): boolean {
  if (typeof document === "undefined") return false;
  return document.visibilityState === "visible";
}

function coastAudible(): boolean {
  return spinSoundEnabled() && pageVisible();
}

/** Pitch follows reel speed: about 0.78 at the min speed, about 1.22 at 42 faces/sec. */
export function freewheelPlaybackRate(
  speed: number,
  minSpeed: number,
  maxSpeed = FREEWHEEL_RATE_MAX_SPEED,
): number {
  const velocity = Math.abs(speed);
  const low = Number.isFinite(minSpeed) ? Math.max(0, minSpeed) : 10;
  const high = Number.isFinite(maxSpeed) && maxSpeed > low ? maxSpeed : Math.max(low + 1, FREEWHEEL_RATE_MAX_SPEED);
  if (!Number.isFinite(velocity) || velocity <= low) return FREEWHEEL_RATE_MIN;
  if (velocity >= high) return FREEWHEEL_RATE_MAX;
  const t = (velocity - low) / (high - low);
  return FREEWHEEL_RATE_MIN + t * (FREEWHEEL_RATE_MAX - FREEWHEEL_RATE_MIN);
}

export function fortunePlaybackRate(random: () => number = Math.random): number {
  return FORTUNE_RATE_MIN + random() * (FORTUNE_RATE_MAX - FORTUNE_RATE_MIN);
}

/** Pitch follows reel speed: about 0.95 at the min speed, about 1.12 at 42 faces/sec. */
export function freewheelTickPlaybackRate(
  speed: number,
  minSpeed: number,
  maxSpeed = FREEWHEEL_TICK_RATE_MAX_SPEED,
): number {
  const velocity = Math.abs(speed);
  const low = Number.isFinite(minSpeed) ? Math.max(0, minSpeed) : 10;
  const high =
    Number.isFinite(maxSpeed) && maxSpeed > low ? maxSpeed : Math.max(low + 1, FREEWHEEL_TICK_RATE_MAX_SPEED);
  if (!Number.isFinite(velocity) || velocity <= low) return FREEWHEEL_TICK_RATE_MIN;
  if (velocity >= high) return FREEWHEEL_TICK_RATE_MAX;
  const t = (velocity - low) / (high - low);
  return FREEWHEEL_TICK_RATE_MIN + t * (FREEWHEEL_TICK_RATE_MAX - FREEWHEEL_TICK_RATE_MIN);
}

export function freewheelTickGain(random: () => number = Math.random, base = FREEWHEEL_TICK_GAIN): number {
  const swing = FREEWHEEL_TICK_VOL_MIN + random() * (FREEWHEEL_TICK_VOL_MAX - FREEWHEEL_TICK_VOL_MIN);
  return base * swing;
}

export function pickFortuneIndex(count: number, previous: number, random: () => number = Math.random): number {
  if (count <= 1) return 0;
  const avoid = previous >= 0 && previous < count;
  const span = avoid ? count - 1 : count;
  const roll = Math.min(span - 1, Math.max(0, Math.floor(random() * span)));
  if (!avoid) return roll;
  return roll >= previous ? roll + 1 : roll;
}

function loadClips(ctx: AudioContext): Promise<void> {
  if (loopBuffer && fortuneBuffers.every(Boolean) && tickBuffers.every(Boolean)) return Promise.resolve();
  if (loading) return loading;
  loading = (async () => {
    loopBuffer = (await decodeSoundClip(ctx, FREEWHEEL_LOOP_URL)) ?? loopBuffer;
    await Promise.all(
      FORTUNE_CLIP_URLS.map(async (url, index) => {
        fortuneBuffers[index] = (await decodeSoundClip(ctx, url)) ?? fortuneBuffers[index];
      }),
    );
    await Promise.all(
      FREEWHEEL_TICK_URLS.map(async (url, index) => {
        tickBuffers[index] = (await decodeSoundClip(ctx, url)) ?? tickBuffers[index];
      }),
    );
    if (!loopBuffer || fortuneBuffers.every((clip) => clip === null) || tickBuffers.every((clip) => clip === null)) {
      loading = null;
    }
  })();
  return loading;
}

export function loadCoastWheelSounds(): Promise<void> {
  try {
    const ctx = reelAudioContext();
    if (!ctx) return Promise.resolve();
    return loadClips(ctx);
  } catch {
    return Promise.resolve();
  }
}

function fadeGain(gain: GainNode, target: number, now: number): void {
  const param = gain.gain;
  try {
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(target, now + FREEWHEEL_FADE_S);
  } catch {
    param.value = target;
  }
}

type LiveVoice = FreewheelVoice & { haltForHide(): void };

function bindVisibility(): void {
  if (visibilityBound || typeof document === "undefined") return;
  visibilityBound = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") return;
    for (const voice of voices) voice.haltForHide();
  });
}

class ReelFreewheelVoice implements LiveVoice {
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private stopTimer: ReturnType<typeof setTimeout> | null = null;
  private wanted = false;

  playing(): boolean {
    return this.source !== null;
  }

  update(input: FreewheelUpdate): void {
    const active = input.active && coastAudible();
    this.wanted = active;
    if (!active) {
      this.fadeOut();
      return;
    }
    this.ensurePlaying(input);
  }

  stop(): void {
    this.wanted = false;
    this.fadeOut();
  }

  dispose(): void {
    this.wanted = false;
    this.cutNow();
    voices.delete(this);
  }

  haltForHide(): void {
    this.wanted = false;
    this.fadeOut();
  }

  private ensurePlaying(input: FreewheelUpdate): void {
    try {
      const ctx = reelAudioContext();
      if (!ctx) return;
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      if (!loopBuffer) {
        void loadClips(ctx).then(() => {
          if (this.wanted) this.ensurePlaying(input);
        });
        return;
      }
      const rate = freewheelPlaybackRate(input.speed, input.minSpeed, input.maxSpeed);
      const level = Number.isFinite(input.gain) ? Math.max(0, input.gain as number) : FREEWHEEL_GAIN;
      if (!(level > 0)) {
        this.fadeOut();
        return;
      }
      if (this.source && this.gain) {
        this.clearStopTimer();
        try {
          this.source.playbackRate.setTargetAtTime(rate, ctx.currentTime, 0.03);
        } catch {
          this.source.playbackRate.value = rate;
        }
        fadeGain(this.gain, level, ctx.currentTime);
        return;
      }
      const source = ctx.createBufferSource();
      source.buffer = loopBuffer;
      source.loop = true;
      source.playbackRate.value = rate;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(gain);
      gain.connect(coastMuffleFilter(ctx, reelSpinBus(ctx)));
      source.start();
      fadeGain(gain, level, ctx.currentTime);
      this.source = source;
      this.gain = gain;
    } catch {
      this.cutNow();
    }
  }

  private fadeOut(): void {
    if (!this.source || !this.gain) return;
    try {
      const ctx = reelAudioContext();
      const now = ctx?.currentTime ?? 0;
      fadeGain(this.gain, 0, now);
      this.clearStopTimer();
      const source = this.source;
      this.stopTimer = setTimeout(() => {
        if (this.source === source) this.cutNow();
      }, Math.ceil(FREEWHEEL_FADE_S * 1000) + 8);
    } catch {
      this.cutNow();
    }
  }

  private cutNow(): void {
    this.clearStopTimer();
    if (this.source) {
      try {
        this.source.stop();
      } catch {
        /* already stopped */
      }
    }
    this.source = null;
    this.gain = null;
  }

  private clearStopTimer(): void {
    if (this.stopTimer == null) return;
    clearTimeout(this.stopTimer);
    this.stopTimer = null;
  }
}

export function createFreewheelVoice(): FreewheelVoice {
  bindVisibility();
  const voice = new ReelFreewheelVoice();
  voices.add(voice);
  return voice;
}

/**
 * One freewheel tick on the spin bus. Each call starts its own source so a
 * fast coast can overlap the 160 ms tails. Silent when sound is off or the tab is hidden.
 */
export function playFreewheelTick(
  speed: number,
  minSpeed: number,
  random: () => number = Math.random,
  gainScale = 1,
): boolean {
  if (!coastAudible()) return false;
  try {
    const ctx = reelAudioContext();
    if (!ctx) return false;
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    const ready = tickBuffers
      .map((buffer, index) => (buffer ? { buffer, index } : null))
      .filter((entry): entry is { buffer: AudioBuffer; index: number } => entry !== null);
    if (ready.length === 0) {
      void loadClips(ctx);
      return false;
    }
    const pick = pickFortuneIndex(ready.length, lastTick, random);
    lastTick = pick;
    const clip = ready[pick]?.buffer;
    if (!clip) return false;
    if (!(gainScale > 0)) return false;
    const source = ctx.createBufferSource();
    source.buffer = clip;
    source.playbackRate.value = freewheelTickPlaybackRate(speed, minSpeed);
    const gain = ctx.createGain();
    gain.gain.value = freewheelTickGain(random) * gainScale;
    const highpass = ctx.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = FREEWHEEL_TICK_HIGHPASS_HZ;
    highpass.Q.value = FREEWHEEL_TICK_HIGHPASS_Q;
    source.connect(gain);
    gain.connect(highpass);
    highpass.connect(coastMuffleFilter(ctx, reelSpinBus(ctx)));
    source.start();
    return true;
  } catch {
    return false;
  }
}

/** One fortune-wheel tick on the spin bus. Silent when sound is off or the tab is hidden. */
export function playFortuneTick(gainScale = 1): boolean {
  if (!coastAudible()) return false;
  try {
    const ctx = reelAudioContext();
    if (!ctx) return false;
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    const ready = fortuneBuffers
      .map((buffer, index) => (buffer ? { buffer, index } : null))
      .filter((entry): entry is { buffer: AudioBuffer; index: number } => entry !== null);
    if (ready.length === 0) {
      void loadClips(ctx);
      return false;
    }
    const pick = pickFortuneIndex(ready.length, lastFortune);
    lastFortune = pick;
    const clip = ready[pick]?.buffer;
    if (!clip) return false;
    if (!(gainScale > 0)) return false;
    const source = ctx.createBufferSource();
    source.buffer = clip;
    source.playbackRate.value = fortunePlaybackRate();
    const gain = ctx.createGain();
    gain.gain.value = FORTUNE_GAIN * gainScale;
    source.connect(gain);
    gain.connect(coastMuffleFilter(ctx, reelSpinBus(ctx)));
    source.start();
    return true;
  } catch {
    return false;
  }
}

export function resetCoastWheelSoundsForTests(): void {
  for (const voice of [...voices]) voice.dispose();
  voices.clear();
  loopBuffer = null;
  fortuneBuffers = FORTUNE_CLIP_URLS.map(() => null);
  tickBuffers = FREEWHEEL_TICK_URLS.map(() => null);
  loading = null;
  lastFortune = -1;
  lastTick = -1;
}

/** Test hook: install decoded buffers without fetching. */
export function setCoastWheelBuffersForTests(
  loop: AudioBuffer | null,
  fortune: Array<AudioBuffer | null>,
  ticks: Array<AudioBuffer | null> = [],
): void {
  loopBuffer = loop;
  fortuneBuffers = FORTUNE_CLIP_URLS.map((_, index) => fortune[index] ?? null);
  tickBuffers = FREEWHEEL_TICK_URLS.map((_, index) => ticks[index] ?? null);
}
