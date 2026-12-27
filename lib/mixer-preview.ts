import { playDeleteHornPreview } from "@/lib/delete-alarm";
import { playDownloadSoundPreview } from "@/lib/download-sound";
import { playDeleteClunkPreview, playFlapPreview } from "@/lib/flap-sound";
import { playFreewheelPreview } from "@/lib/freewheel-sound";
import { playLeverPreview, playLeverSnapPreview, playPageScrollPreview } from "@/lib/lever-sound";
import { playLockPreview } from "@/lib/lock-sound";
import { playGrayStopPreview, playLandingPreview, playRatchetPreview } from "@/lib/reel-click";
import { readMixerPercents, type MixerControl } from "@/lib/sound-mixer";
import { playShutterPreview } from "@/lib/shutter-sound";
import { playCoinsPreview } from "@/lib/spin-overlay";
import { playBoardLiftPop, playStretchPop } from "@/lib/stretch-pop";

/**
 * Gap between preview hits. Each one is longer than that channel's sample,
 * so a drag repeats without stacking copies.
 * Coins use a short burst, not the full pour. Pops finish inside their echo tail.
 */
export const PREVIEW_INTERVAL_MS: Record<MixerControl, number> = {
  master: 240,
  ratchet: 240,
  ratchetLowPass: 240,
  freewheel: 240,
  freewheelLowPass: 240,
  landingTick: 280,
  grayStopTick: 240,
  stretchPops: 360,
  leverTick: 300,
  leverSnap: 300,
  shutter: 2700,
  coins: 720,
  lockStart: 280,
  lockMiddle: 280,
  lockEnd: 480,
  deleteClunk: 500,
  deleteHorn: 2100,
  boardLiftPop: 280,
  flaps: 240,
  downloadTick: 4000,
  pageScrollClicks: 240,
  reels: 240,
  lever: 300,
  lock: 480,
  pops: 360,
};

/** One sample at the current mix. Master borrows a ratchet click. */
export function playMixerSample(control: MixerControl): void {
  switch (control) {
    case "master":
    case "ratchet":
    case "ratchetLowPass":
      playRatchetPreview();
      return;
    case "freewheel":
    case "freewheelLowPass":
      playFreewheelPreview();
      return;
    case "landingTick":
      playLandingPreview();
      return;
    case "grayStopTick":
      playGrayStopPreview();
      return;
    case "stretchPops":
      playStretchPop();
      return;
    case "leverTick":
      playLeverPreview();
      return;
    case "leverSnap":
      playLeverSnapPreview();
      return;
    case "shutter":
      playShutterPreview();
      return;
    case "coins":
      playCoinsPreview();
      return;
    case "lockStart":
      playLockPreview("start");
      return;
    case "lockMiddle":
      playLockPreview("middle");
      return;
    case "lockEnd":
      playLockPreview("end");
      return;
    case "deleteClunk":
      playDeleteClunkPreview();
      return;
    case "deleteHorn":
      playDeleteHornPreview();
      return;
    case "boardLiftPop":
      playBoardLiftPop();
      return;
    case "flaps":
      playFlapPreview();
      return;
    case "downloadTick":
      playDownloadSoundPreview();
      return;
    case "pageScrollClicks":
      playPageScrollPreview();
      return;
    case "reels":
      playRatchetPreview();
      return;
    case "lever":
      playLeverPreview();
      return;
    case "lock":
      playLockPreview("end");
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
    if (control !== "ratchetLowPass" && control !== "freewheelLowPass" && !(level > 0)) return;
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
      percent: (control) => {
        const levels = readMixerPercents();
        if (control === "reels") return levels.ratchet;
        if (control === "lever") return levels.leverTick;
        if (control === "lock") return levels.lockEnd;
        if (control === "pops") return levels.stretchPops;
        return levels[control];
      },
    });
  }
  return shared;
}

export function resetMixerPreviewForTests(): void {
  shared?.cancel();
  shared = null;
}
