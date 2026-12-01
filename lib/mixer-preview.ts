import { playDeleteHornPreview } from "@/lib/delete-alarm";
import { playFlapPreview } from "@/lib/flap-sound";
import { playLeverPreview } from "@/lib/lever-sound";
import { playLockPreview } from "@/lib/lock-sound";
import { playReelClick } from "@/lib/reel-click";
import { readMixerPercents, type MixerControl } from "@/lib/sound-mixer";
import { playCoinsPreview } from "@/lib/spin-overlay";
import { playStretchPop } from "@/lib/stretch-pop";

/**
 * Gap between preview hits. Each one is longer than that channel's sample,
 * so a drag repeats without stacking copies.
 * Coins use a short burst, not the full pour. Pops finish inside their echo tail.
 */
export const PREVIEW_INTERVAL_MS: Record<MixerControl, number> = {
  master: 240,
  deleteHorn: 2100,
  coins: 720,
  flaps: 240,
  reels: 240,
  lever: 300,
  lock: 480,
  pops: 360,
};

/** One sample at the current mix. Master borrows a reel click. */
export function playMixerSample(control: MixerControl): void {
  switch (control) {
    case "master":
    case "reels":
      playReelClick(false, false, true);
      return;
    case "deleteHorn":
      playDeleteHornPreview();
      return;
    case "coins":
      playCoinsPreview();
      return;
    case "flaps":
      playFlapPreview();
      return;
    case "lever":
      playLeverPreview();
      return;
    case "lock":
      playLockPreview();
      return;
    case "pops":
      playStretchPop();
      return;
    default: {
      const never: never = control;
      return never;
    }
  }
}

type IntervalId = ReturnType<typeof setInterval>;

export type MixerPreviewClock = {
  setInterval: (fn: () => void, ms: number) => IntervalId;
  clearInterval: (id: IntervalId) => void;
};

type Session = {
  control: MixerControl;
  held: boolean;
  /** Value changes while the pointer is down. One is a tap. More is a drag. */
  inputs: number;
  timer: IntervalId | null;
  /** pointerup already settled this drag, so the following change must not. */
  releaseHandled: boolean;
};

export type MixerPreview = {
  pointerDown: (control: MixerControl) => void;
  input: (control: MixerControl) => void;
  pointerUp: (control: MixerControl) => void;
  change: (control: MixerControl) => void;
  /** Stop the loop. A control name leaves a different slider's drag alone. */
  cancel: (control?: MixerControl) => void;
};

const defaultClock: MixerPreviewClock = {
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (id) => clearInterval(id),
};

export function createMixerPreview(deps: {
  play: (control: MixerControl) => void;
  percent: (control: MixerControl) => number;
  clock?: MixerPreviewClock;
}): MixerPreview {
  const clock = deps.clock ?? defaultClock;
  let session: Session | null = null;
  let unbindRelease: (() => void) | null = null;
  let lastPlayed: { control: MixerControl; percent: number } | null = null;

  function stopTimer(): void {
    if (session?.timer == null) return;
    clock.clearInterval(session.timer);
    session.timer = null;
  }

  function dropReleaseListener(): void {
    unbindRelease?.();
    unbindRelease = null;
  }

  function playIf(control: MixerControl, dedupe: boolean): void {
    const level = deps.percent(control);
    if (!(level > 0)) return;
    if (dedupe && lastPlayed?.control === control && lastPlayed.percent === level) return;
    lastPlayed = { control, percent: level };
    deps.play(control);
  }

  function listenForRelease(control: MixerControl): void {
    dropReleaseListener();
    if (typeof window === "undefined" || typeof window.addEventListener !== "function") return;
    const end = () => {
      dropReleaseListener();
      pointerUp(control);
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    unbindRelease = () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }

  function pointerDown(control: MixerControl): void {
    stopTimer();
    dropReleaseListener();
    session = {
      control,
      held: true,
      inputs: 0,
      timer: null,
      releaseHandled: false,
    };
    listenForRelease(control);
  }

  function input(control: MixerControl): void {
    if (!session?.held || session.control !== control) {
      stopTimer();
      dropReleaseListener();
      session = {
        control,
        held: false,
        inputs: 0,
        timer: null,
        releaseHandled: false,
      };
      playIf(control, true);
      return;
    }
    session.inputs += 1;
    if (session.timer != null) return;
    playIf(control, false);
    session.timer = clock.setInterval(() => {
      if (session?.held && session.control === control) playIf(control, false);
    }, PREVIEW_INTERVAL_MS[control]);
  }

  function pointerUp(control: MixerControl): void {
    if (!session?.held || session.control !== control) return;
    const inputs = session.inputs;
    session.held = false;
    stopTimer();
    dropReleaseListener();
    session.releaseHandled = true;
    if (inputs === 1) return;
    playIf(control, false);
  }

  function change(control: MixerControl): void {
    if (session?.control === control && session.releaseHandled) {
      session.releaseHandled = false;
      return;
    }
    stopTimer();
    playIf(control, true);
  }

  function cancel(control?: MixerControl): void {
    if (control && session && session.control !== control) return;
    stopTimer();
    dropReleaseListener();
    session = null;
  }

  return { pointerDown, input, pointerUp, change, cancel };
}

let shared: MixerPreview | null = null;

export function mixerPreview(): MixerPreview {
  if (!shared) {
    shared = createMixerPreview({
      play: playMixerSample,
      percent: (control) => readMixerPercents()[control],
    });
  }
  return shared;
}

export function resetMixerPreviewForTests(): void {
  shared?.cancel();
  shared = null;
}
