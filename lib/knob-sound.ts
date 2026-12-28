import { reelAudioContext } from "@/lib/reel-click";
import { mixerBus } from "@/lib/sound-mixer";

function tone(frequency: number, duration: number, gain: number): void {
  try {
    const ctx = reelAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(frequency, now);
    amp.gain.setValueAtTime(gain, now);
    amp.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    osc.connect(amp);
    amp.connect(mixerBus(ctx, "landingTick"));
    osc.start(now);
    osc.stop(now + duration + 0.02);
  } catch {
    /* Knob ticks stay optional. */
  }
}

/** Soft pop when a long-press lifts the knob. Master mute silences it through the mixer. */
export function playKnobPop(): void {
  tone(420, 0.07, 0.045);
}

/** Detent tick while a popped knob slides across a stop. */
export function playKnobTick(): void {
  tone(880, 0.035, 0.03);
}

/** Mechanical switch click for the VOLUME OFF detent. */
export function playVolumeLockClick(): void {
  tone(190, 0.045, 0.07);
  tone(920, 0.028, 0.04);
}
