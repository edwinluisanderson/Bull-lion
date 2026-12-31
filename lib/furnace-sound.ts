import { mixerBus } from "@/lib/sound-mixer";
import { reelAudioContext } from "@/lib/reel-click";
import { spinSoundEnabled } from "@/lib/spin-overlay";

let roar: { stop: (fadeMs?: number) => void } | null = null;

function noiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const buffer = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * seconds)), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    last = last * 0.86 + white * 0.14;
    data[i] = last;
  }
  return buffer;
}

/** Gas-torch furnace roar. Master volume and mute both ride the mixer bus. */
export function playFurnaceRoar(durationMs = 900): void {
  if (!spinSoundEnabled()) return;
  const ctx = reelAudioContext();
  if (!ctx) return;
  stopFurnaceRoar(40);
  const dest = mixerBus(ctx, "flaps");
  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(0.22, now + 0.08);
  master.connect(dest);

  const rumble = ctx.createOscillator();
  rumble.type = "sawtooth";
  rumble.frequency.setValueAtTime(68, now);
  rumble.frequency.linearRampToValueAtTime(92, now + 0.18);
  const rumbleGain = ctx.createGain();
  rumbleGain.gain.value = 0.18;
  rumble.connect(rumbleGain);
  rumbleGain.connect(master);

  const hiss = ctx.createBufferSource();
  hiss.buffer = noiseBuffer(ctx, Math.max(0.4, durationMs / 1000 + 0.4));
  hiss.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 1400;
  band.Q.value = 0.7;
  const hissGain = ctx.createGain();
  hissGain.gain.value = 0.55;
  hiss.connect(band);
  band.connect(hissGain);
  hissGain.connect(master);

  rumble.start(now);
  hiss.start(now);

  const stop = (fadeMs = 280) => {
    if (roar?.stop !== stop) return;
    roar = null;
    const t = ctx.currentTime;
    const fade = Math.max(0.04, fadeMs / 1000);
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), t);
    master.gain.exponentialRampToValueAtTime(0.0001, t + fade);
    window.setTimeout(() => {
      try {
        rumble.stop();
        hiss.stop();
      } catch {
        /* already stopped */
      }
      master.disconnect();
    }, fadeMs + 40);
  };
  roar = { stop };
  window.setTimeout(() => stop(320), Math.max(180, durationMs));
}

export function stopFurnaceRoar(fadeMs = 280): void {
  roar?.stop(fadeMs);
}

export function furnaceRoarPlaying(): boolean {
  return roar != null;
}
