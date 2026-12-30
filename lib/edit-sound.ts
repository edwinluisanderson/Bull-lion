import { reelAudioContext } from "@/lib/reel-click";
import { mixerBus } from "@/lib/sound-mixer";
import { spinSoundEnabled } from "@/lib/spin-overlay";

let peace: { stop: () => void } | null = null;

function markEditSound(on: boolean) {
  if (typeof document === "undefined") return;
  if (on) document.documentElement.dataset.editSound = "1";
  else delete document.documentElement.dataset.editSound;
}

function bus(): AudioNode | null {
  const ctx = reelAudioContext();
  if (!ctx) return null;
  return mixerBus(ctx, "flaps");
}

/** Soft held chord while the Edit Quill is showing. */
export function startPeacefulMusic(): void {
  if (!spinSoundEnabled()) return;
  if (peace) return;
  const ctx = reelAudioContext();
  const dest = bus();
  if (!ctx || !dest) return;
  markEditSound(true);
  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(0.045, now + 0.4);
  master.connect(dest);
  const tones = [196, 246.94, 293.66, 392];
  const oscs = tones.map((freq, index) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = index === 0 ? "sine" : "triangle";
    osc.frequency.value = freq;
    gain.gain.value = index === 0 ? 0.7 : 0.22;
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    return osc;
  });
  peace = {
    stop: () => {
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), t);
      master.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      window.setTimeout(() => {
        for (const osc of oscs) {
          try {
            osc.stop();
          } catch {
            /* already stopped */
          }
        }
        master.disconnect();
      }, 320);
    },
  };
}

export function stopPeacefulMusic(): void {
  peace?.stop();
  peace = null;
  markEditSound(false);
}

/** True while the Edit Quill chord is held. */
export function peacefulMusicPlaying(): boolean {
  return peace != null;
}

/** Reverse/rewind cue when the Edit Quill is tapped. */
export function playRewindSound(): void {
  stopPeacefulMusic();
  if (!spinSoundEnabled()) return;
  const ctx = reelAudioContext();
  const dest = bus();
  if (!ctx || !dest) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(420, now);
  osc.frequency.exponentialRampToValueAtTime(90, now + 0.38);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.07, now + 0.04);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(now);
  osc.stop(now + 0.44);
}

export function playSeatClick(): void {
  if (!spinSoundEnabled()) return;
  const ctx = reelAudioContext();
  const dest = bus();
  if (!ctx || !dest) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "square";
  osc.frequency.setValueAtTime(180, now);
  osc.frequency.exponentialRampToValueAtTime(70, now + 0.08);
  gain.gain.setValueAtTime(0.05, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(now);
  osc.stop(now + 0.12);
}
