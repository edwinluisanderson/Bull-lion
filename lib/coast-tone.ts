/**
 * Low-pass tone for free-coast reel sounds.
 * 0% stays open, 40% is a warm medium muffle, and 100% is deeply muffled.
 */

export const COAST_SOUND_TONE_DEFAULT = 40;
export const COAST_SOUND_TONE_MIN = 0;
export const COAST_SOUND_TONE_MAX = 100;
export const COAST_SOUND_TONE_STEP = 5;
/** Open cutoff at 0% muffle. */
export const COAST_TONE_OPEN_HZ = 19000;
/** Warm medium cutoff at the 40% default. */
export const COAST_TONE_DEFAULT_HZ = 3000;
/** Deep muffle cutoff at 100%. */
export const COAST_TONE_MUFFLED_HZ = 850;

type ToneFilter = {
  frequency: { value: number };
};

const filters = new Set<ToneFilter>();
let tonePercent = COAST_SOUND_TONE_DEFAULT;

export function clampCoastSoundTone(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return COAST_SOUND_TONE_DEFAULT;
  const clamped = Math.min(COAST_SOUND_TONE_MAX, Math.max(COAST_SOUND_TONE_MIN, numeric));
  return Math.round(clamped / COAST_SOUND_TONE_STEP) * COAST_SOUND_TONE_STEP;
}

/**
 * Logarithmic low-pass cutoff for the Tone / Muffle slider.
 * The curve passes through 19 kHz at 0%, 3 kHz at 40%, and 850 Hz at 100%.
 */
export function coastToneFrequency(tone: number): number {
  const percent = clampCoastSoundTone(tone);
  if (percent <= COAST_SOUND_TONE_DEFAULT) {
    const unit = percent / COAST_SOUND_TONE_DEFAULT;
    return COAST_TONE_OPEN_HZ * (COAST_TONE_DEFAULT_HZ / COAST_TONE_OPEN_HZ) ** unit;
  }
  const unit = (percent - COAST_SOUND_TONE_DEFAULT) / (COAST_SOUND_TONE_MAX - COAST_SOUND_TONE_DEFAULT);
  return COAST_TONE_DEFAULT_HZ * (COAST_TONE_MUFFLED_HZ / COAST_TONE_DEFAULT_HZ) ** unit;
}

function currentFrequency(): number {
  return coastToneFrequency(tonePercent);
}

/** Keep live free-coast filters on the Tune slider. */
export function setCoastTonePercent(tone: number): void {
  tonePercent = clampCoastSoundTone(tone);
  const frequency = currentFrequency();
  for (const filter of filters) filter.frequency.value = frequency;
}

/** Low-pass that free-coast voices enter before their normal output. */
export function coastMuffleFilter(ctx: BaseAudioContext, destination: AudioNode): AudioNode {
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = currentFrequency();
  filter.Q.value = 0.7;
  filter.connect(destination);
  filters.add(filter);
  return filter;
}

export function resetCoastToneForTests(): void {
  filters.clear();
  tonePercent = COAST_SOUND_TONE_DEFAULT;
}
