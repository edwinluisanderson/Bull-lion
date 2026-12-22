/**
 * Free-coast reel sound for finger flicks and handle pulls.
 * Touch and drag stay quiet. The loud ratchet returns when braking drops
 * the reel under the min speed, or when a finger catches a spinning reel.
 * Slow nudges that launch under the min speed keep the loud ratchet.
 */

import { playReelCoastFlap } from "@/lib/flap-sound";
import { playFortuneTick, playFreewheelTick } from "@/lib/freewheel-sound";
import { playReelClick } from "@/lib/reel-click";

export const COAST_SOUND_MODES = ["freewheel-ticks", "freewheel", "fortune", "flap", "dull", "silent"] as const;
export type CoastSoundMode = (typeof COAST_SOUND_MODES)[number];

export const COAST_SOUND_MIN_SPEED_DEFAULT = 10;
export const COAST_SOUND_MIN_SPEED_MIN = 0;
export const COAST_SOUND_MIN_SPEED_MAX = 30;
export const COAST_SOUND_MIN_SPEED_STEP = 1;

export const COAST_SOUND_VOLUME_DEFAULT = 10;
export const COAST_SOUND_VOLUME_MIN = 0;
export const COAST_SOUND_VOLUME_MAX = 100;
export const COAST_SOUND_VOLUME_STEP = 5;

/** Quiet time after the last hand-drag move before a held finger counts as still. */
export const HAND_DRAG_IDLE_MS = 110;

export const COAST_SOUND_MIXES = ["layer", "swap"] as const;
export type CoastSoundMix = (typeof COAST_SOUND_MIXES)[number];

export type CoastSoundTune = {
  /** Freewheel ticks, freewheel loop, fortune wheel, split-flap, muffled pawl, or silence during a fast free coast. */
  coastSoundMode: CoastSoundMode;
  /** Faces per second at or above which the free-coast sound replaces the loud ratchet. */
  coastSoundMinSpeed: number;
  /** Percent of the R3 free-coast level. 100 keeps that level. 0 is silent. */
  coastSoundVolume: number;
  /** Layer keeps the soft coast sound under the whole finger flick. Swap is the R3 either-or mix. */
  coastSoundMix: CoastSoundMix;
};

export const COAST_SOUND_DEFAULTS: CoastSoundTune = {
  coastSoundMode: "freewheel-ticks",
  coastSoundMinSpeed: COAST_SOUND_MIN_SPEED_DEFAULT,
  coastSoundVolume: COAST_SOUND_VOLUME_DEFAULT,
  coastSoundMix: "layer",
};

export const COAST_SOUND_MODE_LABELS: Record<CoastSoundMode, string> = {
  "freewheel-ticks": "Freewheel ticks",
  freewheel: "Freewheel loop",
  fortune: "Fortune wheel",
  flap: "Split-flap",
  dull: "Muffled pawl",
  silent: "Silent",
};

export function isCoastSoundMode(value: unknown): value is CoastSoundMode {
  return (
    value === "freewheel-ticks" ||
    value === "freewheel" ||
    value === "fortune" ||
    value === "flap" ||
    value === "dull" ||
    value === "silent"
  );
}

export function clampCoastSoundMode(value: unknown): CoastSoundMode {
  return isCoastSoundMode(value) ? value : COAST_SOUND_DEFAULTS.coastSoundMode;
}

export function clampCoastSoundMinSpeed(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return COAST_SOUND_MIN_SPEED_DEFAULT;
  const clamped = Math.min(COAST_SOUND_MIN_SPEED_MAX, Math.max(COAST_SOUND_MIN_SPEED_MIN, numeric));
  return Math.round(clamped / COAST_SOUND_MIN_SPEED_STEP) * COAST_SOUND_MIN_SPEED_STEP;
}

export function clampCoastSoundVolume(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return COAST_SOUND_VOLUME_DEFAULT;
  const clamped = Math.min(COAST_SOUND_VOLUME_MAX, Math.max(COAST_SOUND_VOLUME_MIN, numeric));
  return Math.round(clamped / COAST_SOUND_VOLUME_STEP) * COAST_SOUND_VOLUME_STEP;
}

export function isCoastSoundMix(value: unknown): value is CoastSoundMix {
  return value === "layer" || value === "swap";
}

export function clampCoastSoundMix(value: unknown): CoastSoundMix {
  return isCoastSoundMix(value) ? value : COAST_SOUND_DEFAULTS.coastSoundMix;
}

/** Scale an R3 free-coast gain by the Tune volume percent. */
export function coastSoundGain(base: number, volume = COAST_SOUND_VOLUME_DEFAULT): number {
  const percent = clampCoastSoundVolume(volume);
  if (!(base > 0) || percent <= 0) return 0;
  return base * (percent / 100);
}

export function clampCoastSoundTune(input: Partial<CoastSoundTune> | null | undefined): CoastSoundTune {
  const source = input ?? {};
  return {
    coastSoundMode: clampCoastSoundMode(source.coastSoundMode ?? COAST_SOUND_DEFAULTS.coastSoundMode),
    coastSoundMinSpeed: clampCoastSoundMinSpeed(
      source.coastSoundMinSpeed ?? COAST_SOUND_DEFAULTS.coastSoundMinSpeed,
    ),
    coastSoundVolume: clampCoastSoundVolume(source.coastSoundVolume ?? COAST_SOUND_DEFAULTS.coastSoundVolume),
    coastSoundMix: clampCoastSoundMix(source.coastSoundMix ?? COAST_SOUND_DEFAULTS.coastSoundMix),
  };
}

export function stepCoastSoundMinSpeed(tune: CoastSoundTune, direction: -1 | 1): CoastSoundTune {
  return clampCoastSoundTune({
    ...tune,
    coastSoundMinSpeed: tune.coastSoundMinSpeed + direction * COAST_SOUND_MIN_SPEED_STEP,
  });
}

export function stepCoastSoundVolume(tune: CoastSoundTune, direction: -1 | 1): CoastSoundTune {
  return clampCoastSoundTune({
    ...tune,
    coastSoundVolume: tune.coastSoundVolume + direction * COAST_SOUND_VOLUME_STEP,
  });
}

/** Coast-sound fields from a v4 payload. Missing or older payloads use the defaults. */
export function readStoredCoastSound(raw: string | null): CoastSoundTune {
  if (!raw) return clampCoastSoundTune(COAST_SOUND_DEFAULTS);
  try {
    const parsed = JSON.parse(raw) as { v?: unknown; values?: unknown };
    if (!parsed || parsed.v !== 4 || !parsed.values || typeof parsed.values !== "object") {
      return clampCoastSoundTune(COAST_SOUND_DEFAULTS);
    }
    return clampCoastSoundTune(parsed.values as Partial<CoastSoundTune>);
  } catch {
    return clampCoastSoundTune(COAST_SOUND_DEFAULTS);
  }
}

export type FreeCoastSoundInput = {
  phase: string;
  pullClock: boolean;
  flickCoastLeft: number;
  fingerBraking: boolean;
  speed: number;
  minSpeed: number;
};

/**
 * True while a flick or handle pull is still coasting fast enough.
 * Finger braking, or a speed under the threshold, brings the loud ratchet back.
 * Auto-brake may already be slowing the reel; the ratchet waits until the
 * speed itself drops under the min speed.
 */
export function freeCoastSoundActive(input: FreeCoastSoundInput): boolean {
  if (input.phase !== "coast") return false;
  if (input.fingerBraking) return false;
  const speed = Math.abs(input.speed);
  const minSpeed = Number.isFinite(input.minSpeed) ? input.minSpeed : COAST_SOUND_MIN_SPEED_DEFAULT;
  return speed >= minSpeed;
}

export type FingerFlickCoastInput = {
  phase: string;
  pullClock: boolean;
  flickReleased: boolean;
  fingerBraking: boolean;
};

/**
 * Layer keeps the soft coast sound under a released flick or a handle pull,
 * including auto-brake, slow-down, and a finger brake, until the reel settles.
 */
export function fingerFlickCoastLive(input: FingerFlickCoastInput): boolean {
  if (!input.flickReleased) return false;
  if (input.phase === "coast") return true;
  return input.phase === "drag" && input.fingerBraking;
}

/**
 * Layer plays the soft coast sound whenever the reel is turning:
 * a hand drag that is moving, a released flick, a handle pull, or a finger brake.
 * A stationary hold stays quiet.
 */
export function layerCoastLive(input: FingerFlickCoastInput & { handTurning: boolean }): boolean {
  if (input.phase === "drag" && !input.fingerBraking) return input.handTurning;
  return fingerFlickCoastLive(input);
}

/** Soft coast sound plays on a fast free coast, and in Layer mode whenever the reel is turning. */
export function softCoastPass(input: {
  mix: CoastSoundMix;
  freeCoastActive: boolean;
  layerLive: boolean;
}): boolean {
  if (input.freeCoastActive) return true;
  return input.mix === "layer" && input.layerLive;
}

/** Touching or dragging a still reel must not fire the loud ratchet. */
export function dragRatchetSilent(phase: string, fingerBraking: boolean): boolean {
  return phase === "drag" && !fingerBraking;
}

/** Loud ratchet plays on a passing stop unless the drag is quiet or the free coast is active. */
export function loudRatchetPass(input: {
  phase: string;
  fingerBraking: boolean;
  freeCoastActive: boolean;
}): boolean {
  if (dragRatchetSilent(input.phase, input.fingerBraking)) return false;
  return !input.freeCoastActive;
}

/** Passing-stop sound while the free-coast condition holds. Freewheel loop uses a continuous voice instead. */
export function playFreeCoastPass(
  mode: CoastSoundMode,
  audioSpin: boolean,
  speed = 0,
  minSpeed = COAST_SOUND_MIN_SPEED_DEFAULT,
  volume = COAST_SOUND_VOLUME_DEFAULT,
): void {
  const scale = coastSoundGain(1, volume);
  if (!(scale > 0) || mode === "silent" || mode === "freewheel") return;
  if (mode === "dull") {
    playReelClick(audioSpin, true, false, false, scale);
    return;
  }
  if (mode === "fortune") {
    playFortuneTick(scale);
    return;
  }
  if (mode === "freewheel-ticks") {
    playFreewheelTick(speed, minSpeed, Math.random, scale);
    return;
  }
  playReelCoastFlap(undefined, scale);
}
