/**
 * Low-pass tone for the brake ratchet.
 * 0% stays open so the voice matches v8.8. The curve is the Freewheel low-pass:
 * 0% = 19 kHz, 40% = 3 kHz, 100% = 850 Hz.
 */

import { coastToneFrequency } from "@/lib/coast-tone";

export const RATCHET_TONE_DEFAULT = 0;
export const RATCHET_TONE_MIN = 0;
export const RATCHET_TONE_MAX = 100;
export const RATCHET_TONE_STEP = 5;

type ToneFilter = {
  frequency: { value: number };
};

const filters = new Set<ToneFilter>();
let tonePercent = RATCHET_TONE_DEFAULT;

export function clampRatchetTone(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return RATCHET_TONE_DEFAULT;
  const clamped = Math.min(RATCHET_TONE_MAX, Math.max(RATCHET_TONE_MIN, numeric));
  return Math.round(clamped / RATCHET_TONE_STEP) * RATCHET_TONE_STEP;
}

function currentFrequency(): number {
  return coastToneFrequency(tonePercent);
}

/** Keep live ratchet filters on the Tune slider. */
export function setRatchetTonePercent(tone: number): void {
  tonePercent = clampRatchetTone(tone);
  const frequency = currentFrequency();
  for (const filter of filters) filter.frequency.value = frequency;
}

export function ratchetTonePercent(): number {
  return tonePercent;
}

/** True when the ratchet low-pass should sit in the voice. 0% bypasses it. */
export function ratchetToneActive(tone = tonePercent): boolean {
  return clampRatchetTone(tone) > 0;
}

/** Low-pass that brake-ratchet voices enter before their mixer channel. */
export function ratchetMuffleFilter(ctx: BaseAudioContext, destination: AudioNode): AudioNode {
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = currentFrequency();
  filter.Q.value = 0.7;
  filter.connect(destination);
  filters.add(filter);
  return filter;
}

export function resetRatchetToneForTests(): void {
  filters.clear();
  tonePercent = RATCHET_TONE_DEFAULT;
}
