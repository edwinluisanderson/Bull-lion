import { decodeSoundClip } from "@/lib/decode-clip";
import { reelAudioContext } from "@/lib/reel-click";
import { SHUTTER_SOUND_SECONDS, SHUTTER_SOUND_URL } from "@/lib/brass-shutter";
import { mixerControlGain, mixerBus } from "@/lib/sound-mixer";
import { spinSoundEnabled } from "@/lib/spin-overlay";

export { SHUTTER_SOUND_SECONDS, SHUTTER_SOUND_URL };

let buffer: AudioBuffer | null = null;
let loading: Promise<void> | null = null;
let voice: AudioBufferSourceNode | null = null;
let played = false;

function load(ctx: AudioContext): Promise<void> {
  if (buffer) return Promise.resolve();
  if (loading) return loading;
  loading = (async () => {
    buffer = await decodeSoundClip(ctx, SHUTTER_SOUND_URL);
    if (!buffer) loading = null;
  })();
  return loading;
}

/** Decode the rolling-shutter clip ahead of the first wake. Does not resume the context. */
export function loadShutterSound(): Promise<void> {
  try {
    const ctx = reelAudioContext();
    if (!ctx) return Promise.resolve();
    return load(ctx);
  } catch {
    return Promise.resolve();
  }
}

function start(ctx: AudioContext): void {
  if (!buffer) return;
  if (voice) {
    try {
      voice.stop();
    } catch {
      /* The previous wake clip already ended. */
    }
    voice = null;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const gain = ctx.createGain();
  gain.gain.value = 0.72;
  source.connect(gain);
  gain.connect(mixerBus(ctx, "shutter"));
  source.start();
  voice = source;
  source.onended = () => {
    if (voice === source) voice = null;
  };
}

/** Replay the shutter clip for the Tune slider. Does not consume the one wake-up play. */
export function playShutterPreview(): void {
  if (!spinSoundEnabled()) return;
  if (!(mixerControlGain("master") > 0)) return;
  if (!(mixerControlGain("shutter") > 0)) return;
  try {
    const ctx = reelAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    if (!buffer) {
      void load(ctx).then(() => {
        if (!buffer) return;
        if (!spinSoundEnabled()) return;
        if (!(mixerControlGain("master") > 0)) return;
        if (!(mixerControlGain("shutter") > 0)) return;
        try {
          start(reelAudioContext() ?? ctx);
        } catch {
          /* Audio is optional. */
        }
      });
      return;
    }
    start(ctx);
  } catch {
    /* Audio is optional. */
  }
}

/** First wake-up only. Honors master mute, the shutter slider, and the test sound flag. */
export function playShutterOpen(): void {
  if (played) return;
  played = true;
  if (!spinSoundEnabled()) return;
  if (!(mixerControlGain("master") > 0)) return;
  if (!(mixerControlGain("shutter") > 0)) return;
  try {
    const ctx = reelAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    if (!buffer) {
      void load(ctx).then(() => {
        if (!buffer) return;
        if (!spinSoundEnabled()) return;
        if (!(mixerControlGain("master") > 0)) return;
        try {
          start(reelAudioContext() ?? ctx);
        } catch {
          /* Audio is optional. */
        }
      });
      return;
    }
    start(ctx);
  } catch {
    /* Audio is optional. */
  }
}

export function shutterSoundPlayed(): boolean {
  return played;
}

/** Fog Reset closes the shutter again. Keep the decoded clip so the next wake can play at once. */
export function resetShutterSound(): void {
  played = false;
  if (!voice) return;
  try {
    voice.stop();
  } catch {
    /* The wake clip already ended. */
  }
  voice = null;
}

export function resetShutterSoundForTests(): void {
  buffer = null;
  loading = null;
  voice = null;
  played = false;
}
