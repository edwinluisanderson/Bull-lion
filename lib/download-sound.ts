import { decodeSoundClip } from "@/lib/decode-clip";
import { reelAudioContext } from "@/lib/reel-click";
import { mixerBus } from "@/lib/sound-mixer";
import { spinSoundEnabled } from "@/lib/spin-overlay";

/**
 * Download tray cha-ching: pneumatic hiss, metal rollers, then a cash-register ding.
 * Front section synthesized by Muse for Edwin Anderson, Dec 24, 2026.
 * Cha-ching: "Cash Register Fake.wav" by CapsLok, CC0 1.0.
 * See public/sounds/download-credits.txt.
 */
export const DOWNLOAD_SOUND_URL = "/sounds/09-hiss-rollers-real-chaching.mp3";
/** Clip peaks at 0 dBFS. Keep the cabinet mix under the lock click. */
export const DOWNLOAD_SOUND_GAIN = 0.4;
/** Full clip length. The mixer preview waits longer than this so copies do not stack. */
export const DOWNLOAD_SOUND_SECONDS = 3.63;

let buffer: AudioBuffer | null = null;
let loading: Promise<void> | null = null;
let voice: AudioBufferSourceNode | null = null;
let previewVoice: AudioBufferSourceNode | null = null;

function load(ctx: AudioContext): Promise<void> {
  if (buffer) return Promise.resolve();
  if (loading) return loading;
  loading = (async () => {
    buffer = await decodeSoundClip(ctx, DOWNLOAD_SOUND_URL);
    if (!buffer) loading = null;
  })();
  return loading;
}

/** Decode the download clip ahead of the first tray pick. Does not resume the context. */
export function loadDownloadSound(): Promise<void> {
  try {
    const ctx = reelAudioContext();
    if (!ctx) return Promise.resolve();
    return load(ctx);
  } catch {
    return Promise.resolve();
  }
}

/** Resume audio on a user gesture and start decoding the download clip. */
export function unlockDownloadSound(): void {
  try {
    const ctx = reelAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    void loadDownloadSound();
  } catch {
    /* Audio is optional. */
  }
}

function start(ctx: AudioContext, preview: boolean): void {
  if (!buffer) return;
  if (preview && previewVoice) {
    try {
      previewVoice.stop();
    } catch {
      /* The previous preview already ended. */
    }
    previewVoice = null;
  }
  if (!preview && voice) {
    try {
      voice.stop();
    } catch {
      /* The previous download clip already ended. */
    }
    voice = null;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const gain = ctx.createGain();
  gain.gain.value = DOWNLOAD_SOUND_GAIN;
  source.connect(gain);
  gain.connect(mixerBus(ctx, "downloadTick"));
  source.start();
  if (preview) {
    previewVoice = source;
    source.onended = () => {
      if (previewVoice === source) previewVoice = null;
    };
    return;
  }
  voice = source;
  source.onended = () => {
    if (voice === source) voice = null;
  };
}

function play(preview: boolean): void {
  if (!preview && !spinSoundEnabled()) return;
  try {
    const ctx = reelAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    if (!buffer) {
      void load(ctx).then(() => {
        if (!buffer) return;
        if (!preview && !spinSoundEnabled()) return;
        try {
          start(reelAudioContext() ?? ctx, preview);
        } catch {
          /* Audio is optional. */
        }
      });
      return;
    }
    start(ctx, preview);
  } catch {
    /* Audio is optional. */
  }
}

/** Full hiss-rollers-cha-ching for a Download tray pick. Lets the clip finish after the tray closes. */
export function playDownloadSound(): void {
  play(false);
}

/** Full clip for the Download tune-bar preview. A new drag cuts the previous copy. */
export function playDownloadSoundPreview(): void {
  play(true);
}

export function resetDownloadSoundForTests(): void {
  buffer = null;
  loading = null;
  voice = null;
  previewVoice = null;
}
