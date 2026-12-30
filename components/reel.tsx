"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";

import {
  camPastNotch,
  brakeDecel,
  coastAdvance,
  COAST_SETTLE_SPEED,
  flingVelocity,
  flywheelAdvance,
  REEL_MAX_FRAME_DT,
  REEL_SPEED_CAPS,
  stopsCrossed,
  commitIndex,
  glideSettleNotch,
  grayGlidePlan,
  nearestEnabledNotch,
  shouldApplyGuard,
  STOP_DEGREES,
} from "@/lib/drum";
import { hapticClick, hapticDetent } from "@/lib/haptics";
import { noteReelSpinning, playReelClick, reelSnap, unlockReelClick } from "@/lib/reel-click";
import {
  armLandingWatch,
  clearLandingWatch,
  commitReelStop,
  flickOwesLanding,
  playSettledLanding,
  settleReelLanding,
  type LandingWatch,
} from "@/lib/reel-landing";
import { detentForStop } from "@/lib/spin-gate";
import {
  advanceFlickLanding,
  FINGER_GRAB_SPEED,
  DIAL_IN_REST_MS,
  FINGER_REST_DRIFT_PX,
  FINGER_REST_EMPTY_MS,
  FINGER_REST_MS,
  FINGER_REST_SPREAD_PX,
  FLICK_MOVE_PX,
  FLICK_REFERENCE_FACE_PX,
  fingerBrakeKind,
  fingerStopsPerSecond,
  coastReleaseMotion,
  flickReleaseVelocity,
  flickSettleLine,
  slowDragThumbRoll,
  nextLitStop,
  planFingerRelease,
  releaseFlickSamples,
  FLICK_BOOST_MIN_SPEED,
  planFlickLanding,
  stepFingerBrake,
} from "@/lib/flick-physics";
import { HALO_TUNE_DEFAULTS, haloReel, reelHaloPaint, type HaloPaint, type HaloReel } from "@/lib/halo-fade";
import {
  COAST_SOUND_PITCH_FLOOR,
  HAND_DRAG_IDLE_MS,
  coastSoundGain,
  freeCoastSoundActive,
  layerCoastLive,
  loudRatchetPass,
  playFreeCoastPass,
  softCoastPass,
} from "@/lib/coast-sound";
import { FREEWHEEL_GAIN } from "@/lib/freewheel-sound";
import { createFreewheelVoice, loadCoastWheelSounds } from "@/lib/freewheel-sound";
import { clientHaloTune, getCoastSoundTune, getHaloTune, getReelTune, subscribeReelTune } from "@/lib/reel-tune";
import { pullDecelForSpeed, pullFrame, pullFreeSpinning, pullJitteredSpeed, pullStopSeconds, randomLitFace } from "@/lib/pull-spin";
import { beginReelPointer } from "@/lib/reel-pointer";
import { paintReelWindow, reelWindowRows } from "@/lib/reel-window";
import { createReelMotion } from "@/lib/reel-motion";
import { METAL_ROLL_GRAY_MS, metalRollDurationMs } from "@/lib/count-roll";
import { meltCruise } from "@/lib/melt-wheels";
import { isOunceGrams, ounceContinued, sameGrams, stretchBounds, stretchFace, stretchPassStep } from "@/lib/weight-stretch";
import { setWheelLampSpeed } from "@/lib/wheel-lamp";
import { playStretchPop, unlockStretchPops } from "@/lib/stretch-pop";
import { stretchPopCount } from "@/lib/stretch-pops";
import { DRUM_WINDOW, REST_DRUM } from "@/lib/drum-housing";
import { noteNameDrumMotion, publishNameDrum } from "@/lib/name-drum";
import { reelNeedleFreeSpin, type ReelSpinFrame } from "@/lib/gauge-spin";
import { REEL_ITEM_HEIGHT } from "@/lib/metals";
import {
  STRETCH_HOLD_MS,
  collapseGuestPosition,
  countRows,
  guestRunVisible,
  guestStillVisible,
  handoffPlacement,
  nextGestureMode,
  originFor,
  pressHitsCenter,
  projectGuest,
  guestWindow,
  originFromWindow,
  canonicalNotch,
  countPassFace,
  gapStep,
  passRun,
  passThroughValues,
  releaseNotch,
  releasePlacement,
  releaseWindowPlacement,
  rollGuestWindow,
  sequenceFrom,
  stretchPassLayout,
  stretchWindow,
  STRETCH_SNAP_MS,
  stretchLandingGate,
  stretchSnap,
  settledPlateStyle,
  clearStretchGlowMemory,
  closeStretchGlow,
  createStretchGlowMemory,
  noteStretchGlow,
  stopsAlreadyShowing,
  stretchLayout,
  stretchRowClip,
  type StretchGlowMemory,
  valueAfterRelease,
  visibleTriple,
  type GuestCount,
  type GestureMode,
  type StretchDirection,
  type StretchLayout,
  type StretchOrigin,
  type StretchRim,
} from "@/lib/stretch";

export type ReelSymbol = {
  key: string;
  mark: string;
  detail: string;
  tint?: string;
  disabled?: boolean;
};

type Phase = "idle" | "drag" | "coast" | "snap" | "script" | "ice";

export type StretchFrame = {
  direction: StretchDirection;
  rows: StretchLayout["rows"];
  centered: number;
  rim: StretchRim;
};

export type StretchFace = { mark: string; detail: string };

export type StretchConfig = {
  stops: readonly number[];
  isValueEnabled: (value: number) => boolean;
  /** When omitted, the gap is the whole numbers between the stops. */
  between?: (anchor: number, toward: number, direction: StretchDirection) => number[];
  /** When omitted, a value that is not a stop is placed by numeric order. */
  origin?: (stops: readonly number[], value: number) => StretchOrigin;
  /** When omitted, faces stay on the count reel's ×N / pieces. */
  label?: (value: number) => StretchFace;
};

function countFace(value: number): StretchFace {
  return { mark: `×${value}`, detail: value === 1 ? "piece" : "pieces" };
}

function guestSymbol(
  items: ReelSymbol[],
  value: number,
  near: number,
  label?: (value: number) => StretchFace,
): ReelSymbol {
  const face = label?.(value) ?? countFace(value);
  return {
    key: `guest-${value}`,
    mark: face.mark,
    detail: face.detail,
    tint: items[near]?.tint ?? items[0]?.tint,
  };
}

function insertGuest(
  items: ReelSymbol[],
  guest: GuestCount,
  label?: (value: number) => StretchFace,
): ReelSymbol[] {
  const lower = guest.insertAfter ?? Math.floor(guest.slot);
  const values = guest.run?.length ? guest.run : [guest.value];
  const symbols = values.map((value) => guestSymbol(items, value, lower, label));
  return [...items.slice(0, lower + 1), ...symbols, ...items.slice(lower + 1)];
}

type Engine = {
  pointerDown: (y: number, time: number, localY?: number, height?: number) => void;
  pointerMove: (y: number, time: number) => void;
  pointerUp: (y?: number, time?: number) => void;
  /** A second finger took the screen. Restore the face. Do not fling or click. */
  pointerCancel: () => void;
  step: (direction: number) => void;
  jump: (index: number) => void;
  /** Put the reel on `index` with no animation and no velocity. A pull already at rest stays still. */
  settleGuard: (index: number) => void;
  /** Park a temporary stretched stop on the strip and land on it. Null removes that stop. */
  holdGuest: (value: number | null) => void;
  /**
   * Roll through the cards to `index`. The current face stays put briefly so a
   * newly gray count can be read, then the cylinder eases to the stop.
   */
  rollTo: (index: number) => void;
  /** Spin backward to `index`, even when the forward hop is shorter. */
  rollReverse: (index: number) => void;
  /** Drop a metal-switch roll. A finger already on the reel is left where it is. */
  cancelRoll: () => void;
  lever: (order: number) => void;
  /** Pull ownership, for the ?debug=1 readout. */
  debugState: () => { pullClock: boolean; pullSettled: boolean; owner: "pull" | "finger" | "idle" };
  destroy: () => void;
};

const NOTCH_OVERSHOOT = 0.07;

function mod(value: number, count: number): number {
  if (count <= 0) return 0;
  return ((value % count) + count) % count;
}

export function createReelEngine(options: {
  initialIndex: number;
  setKinetics: (position: number, velocity: number) => void;
  getCount: () => number;
  onIndex: (index: number) => void;
  onMotion: (moving: boolean) => void;
  /** Motion from a finger, fling, or pull. A guard jump does not count. */
  onGestureMotion?: (moving: boolean) => void;
  /** True while a fast flick or lever pull owns the reel. A drag never does. */
  onCruise?: (cruising: boolean) => void;
  isReduced: () => boolean;
  isEnabled: (index: number) => boolean;
  getStretch: () => StretchConfig | null;
  onPieces: (pieces: number) => void;
  onStretchFrame: (frame: StretchFrame | null) => void;
  onGuest: (guest: GuestCount | null) => void;
  alternatePullStops: () => boolean;
  speedCap: number;
  /** 0 keeps the cap. 1 applies the full launch jitter. Defaults to Math.random. */
  pullRandom?: () => number;
  /** Lever pull returns to the face it left. Off keeps today's landing. */
  pullSame?: () => boolean;
  /**
   * Finger flick on Metal, Weight, and Count. Off keeps the capped coast.
   * The handle pull never reads this.
   */
  flickLookahead?: boolean;
  /**
   * Drag paints here instead of {@link setKinetics}, at most once a frame.
   * A heavier reel must not stall the next pointer sample. Tests omit this.
   */
  deferKinetics?: (position: number, velocity: number) => void;
  /** Paint the deferred drag position before a flick starts. */
  flushKinetics?: () => void;
  /** Fractional position while a flick, finger brake, or handle pull owns the reel. */
  onFreeSpin?: (frame: ReelSpinFrame) => void;
}): Engine {
  let position = options.initialIndex;
  let phase: Phase = "idle";
  let velocity = 0;
  let committed = options.initialIndex;
  let raf = 0;
  let last = 0;
  let animFrom = position;
  let animTo = position;
  let animStart = 0;
  let animDur = 1;
  let camNotch: number | null = null;
  let drag: {
    originY: number;
    originPos: number;
    /** Selected stop when the finger went down, before this drag publishes a new one. */
    originIndex: number;
    originTime: number;
    samples: { t: number; y: number }[];
  } | null = null;
  let gesture: GestureMode = "drag";
  /** A one-way move, even under 2px, locks stretch out for this touch. */
  let stretchMoving = false;
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  let anchorIndex = options.initialIndex;
  let stretchOrigin: StretchOrigin | null = null;
  let slideDirection: StretchDirection | null = null;
  let stretchTravel = 0;
  /** This drag began as a stretch that ran out of in-between faces. */
  let handedOff = false;
  let guest: GuestCount | null = null;
  /** Scripted turn onto a newly inserted stretch stop. The stop stays on the strip while it is out of view. */
  let guestRoll = false;
  let popDirection: StretchDirection | null = null;
  let popsPlayed = 0;
  let audioSpin = false;
  let pullSpin = false;
  let pullOrder = 0;
  let pullOrigin = 0;
  /** Timestamp of the first paint that moves the reel. That paint is elapsed 0. */
  let pullStarted = 0;
  /** Elapsed pull time from the same clock as the pull frame. */
  let pullElapsedS = 0;
  let pullClock = false;
  let pullSettled = false;
  let pullRestNotified = false;
  let pullFace = 0;
  let pullEcho = 0;
  let pullSpeed = options.speedCap;
  /** Face a lever pull eases onto. Same captures the showing face. Random picks a lit one. */
  let pullTargetFace: number | null = null;
  /** Same keeps a stretched guest on the strip. Random lets it leave with the window. */
  let pullHoldGuest = false;
  const publishKinetics = options.setKinetics;
  options.setKinetics = (next, speed) => {
    if (pullSettled) {
      const exact = Math.abs(next - Math.round(next)) < 1e-6 ? Math.round(next) : pullFace;
      pullFace = exact;
      position = exact;
      publishKinetics(exact, 0);
      return;
    }
    publishKinetics(next, speed);
  };
  let alternated = 0;
  let landingWatch: LandingWatch = clearLandingWatch();
  let cruiseArmed = false;
  let cruiseOn = false;
  let glideTarget: number | null = null;
  /** Locked at flick release. The handle pull does not write this. */
  let flickStop: number | null = null;
  let flickDecel = 0;
  /** Sign of the lift. Later coast steps may not move against it. */
  let flickTravelDir = 0;
  /** Gentle-nudge cruise, faces per second. 0 is the plain ease. */
  let flickHoldSpeed = 0;
  /** Seconds of unchanged speed left before the auto brake. 0 is today's release. */
  let flickCoastLeft = 0;
  /**
   * Finger is down on a reel that was already spinning. Position follows the
   * brake until the reel grabs. A still press and a metal-switch roll leave
   * this false and grab immediately.
   */
  let fingerBraking = false;
  /** Face a still finger is easing onto. Cleared when the finger moves or lifts. */
  let holdAim: number | null = null;
  /** Recent finger samples, stamped on the frame clock. The rest looks at the last 60ms. */
  let fingerTrace: { y: number; t: number }[] = [];
  /** Frame-clock time of this press. A rest needs a full 60ms of contact. */
  let fingerDownAt = 0;
  /** Frame-clock time of the last real finger movement. A still hold is measured from here. */
  let lastFingerMoveAt = 0;
  /** Last finger y, kept after the trace window drops it, so a later jump is still a move. */
  let fingerLastY: number | null = null;
  let fingerJumpAt = 0;
  /** Finger y where the current rest began. A move past 4px from here is a drag. */
  let restAnchor: number | null = null;
  /** Y of the touch-down. A nudge is net travel from here, not from a later anchor. */
  let fingerDownY = 0;
  /** Direction the reel was traveling before a same-way grab stopped it. */
  let lastTravelDir = 0;
  /** Finger direction this drag, in screen y. Steps of 2px or less are jitter. */
  let dragFingerDir = 0;
  /** The finger rocked back the other way during this drag. */
  let dragReversed = false;
  /** The reel's nearest stop left the face under the finger at touch-down. */
  let scrolledPastStart = false;
  /** Same-way, against, or boost, from the last sample that was not a hold. */
  let rideKind: "light" | "oppose" | "boost" | null = null;
  /** The landing click already played when the reel rested under this finger. */
  let fingerLanded = false;
  /**
   * Pull the finger landed on. Its deceleration keeps running and the finger
   * brake is added on top, so the touched reel stops before the others.
   */
  let pullAssist: { order: number; speed: number; started: number } | null = null;
  /** Reel speed at pointer down. Zero when the press began on a still reel. */
  let spinAtContact = 0;
  /** A coast frame has painted. A release that has not painted yet is still a grab. */
  let coastStepped = false;
  let iceFrom = 0;
  let iceVelocity = 0;
  let iceHandoff = 0;
  let iceSeconds = 0;
  let brakeNotch = 0;
  let brakeMs = 0;
  const freewheelVoice = createFreewheelVoice();
  /** True from a finger-flick release or a handle pull until that reel settles. */
  let flickReleased = false;
  /** True while a hand drag is moving the reel. A stationary hold stays false. */
  let handTurning = false;
  let handIdleTimer: ReturnType<typeof setTimeout> | undefined;

  function clearHandIdle() {
    if (handIdleTimer === undefined) return;
    clearTimeout(handIdleTimer);
    handIdleTimer = undefined;
  }

  function armHandIdle() {
    clearHandIdle();
    handIdleTimer = setTimeout(() => {
      handIdleTimer = undefined;
      if (!handTurning) return;
      handTurning = false;
      syncFreewheelLoop();
    }, HAND_DRAG_IDLE_MS);
  }

  /** Handle-pull free spin lasts until this reel's own auto-brake starts. */
  function pullIsFreeSpinning(): boolean {
    if (!pullClock || pullSettled) return false;
    if (!(pullStarted > 0)) return true;
    return pullFreeSpinning(pullElapsedS);
  }

  function coastSoundGate() {
    const coastTune = getCoastSoundTune();
    return {
      coastTune,
      active: freeCoastSoundActive({
        phase,
        pullClock,
        pullFreeSpin: pullIsFreeSpinning(),
        flickCoastLeft,
        fingerBraking,
      }),
      layerLive: layerCoastLive({
        phase,
        pullClock,
        flickReleased,
        fingerBraking,
        handTurning,
      }),
    };
  }

  function syncFreewheelLoop() {
    const { coastTune, active, layerLive } = coastSoundGate();
    const live = coastTune.coastSoundMix === "layer" ? layerLive : active;
    const gain = coastSoundGain(FREEWHEEL_GAIN, coastTune.coastSoundVolume);
    freewheelVoice.update({
      active: coastTune.coastSoundMode === "freewheel" && live && gain > 0,
      speed: velocity,
      minSpeed: COAST_SOUND_PITCH_FLOOR,
      maxSpeed: getReelTune().maxSpeed,
      gain,
    });
  }

  function setAudioSpin(next: boolean) {
    if (audioSpin === next) return;
    audioSpin = next;
    noteReelSpinning(next);
  }

  function syncStretchPops(direction: StretchDirection, travel: number) {
    if (popDirection !== direction) {
      popDirection = direction;
      popsPlayed = 0;
    }
    const length = stretchOrigin ? sequenceNow(stretchOrigin, direction).length : 0;
    const due = stretchPopCount(travel, REEL_ITEM_HEIGHT, length);
    while (popsPlayed < due) {
      playStretchPop();
      popsPlayed += 1;
    }
  }

  const motion = createReelMotion((moving) => options.onMotion(moving));
  let jumping = false;
  let gestureAnnounced = false;
  /** Metal-switch roll. Cleared when the finger, a pull, or a guard takes the reel. */
  let autoRolling = false;
  /** Custom counts already pulled out. A spin that drops them clears this too. */
  let glowMemory: StretchGlowMemory = createStretchGlowMemory();
  let rollTimer: ReturnType<typeof setTimeout> | undefined;

  function emitGesture(moving: boolean) {
    if (gestureAnnounced === moving) return;
    gestureAnnounced = moving;
    options.onGestureMotion?.(moving);
  }

  function emitCruise(next: boolean) {
    if (cruiseOn === next) return;
    cruiseOn = next;
    options.onCruise?.(next);
  }

  function syncCruise() {
    emitCruise(meltCruise({ phase, armed: cruiseArmed }));
  }

  function setPhase(next: Phase) {
    if (next !== "coast") coastStepped = false;
    if (next === "idle") jumping = false;
    if (next === "idle" || next === "drag") cruiseArmed = false;
    emitGesture(next !== "idle" && !jumping);
    const changed = motion.set(phase, next);
    if (!changed) {
      syncCruise();
      return;
    }
    phase = next;
    syncCruise();
    if (next === "idle") {
      setAudioSpin(false);
      pullSpin = false;
      flickReleased = false;
      handTurning = false;
      clearHandIdle();
    }
    syncFreewheelLoop();
    publishFreeSpin();
  }

  let freeSpinOn = false;
  function publishFreeSpin() {
    const active = reelNeedleFreeSpin({ phase, braking: fingerBraking });
    if (!active && !freeSpinOn) return;
    freeSpinOn = active;
    options.onFreeSpin?.({ position, velocity, count: reelCount(), active });
  }

  function reelCount(): number {
    if (guest?.run?.length) return options.getCount() + guest.run.length;
    return options.getCount();
  }

  /** A stretch-made face is a real stop. Permanent faces keep their enabled flag. */
  function enabledExpanded(index: number): boolean {
    const count = reelCount();
    const at = mod(index, count);
    if (guest?.run?.length && guest.insertAfter != null) {
      const first = guest.insertAfter + 1;
      const last = first + guest.run.length - 1;
      if (at >= first && at <= last) return true;
      const permanent = at > last ? at - guest.run.length : at;
      return options.isEnabled(mod(permanent, options.getCount()));
    }
    return options.isEnabled(mod(at, options.getCount()));
  }

  function enabledIndex(index: number): boolean {
    return enabledExpanded(index);
  }

  function nearestEnabledSlot(from: number): number {
    return nearestEnabledNotch(from, reelCount(), enabledExpanded);
  }

  function publishCommitted(index: number) {
    if (guest?.run?.length && guest.insertAfter != null) {
      const count = reelCount();
      const at = mod(index, count);
      const first = guest.insertAfter + 1;
      const last = first + guest.run.length - 1;
      if (at >= first && at <= last) {
        const value = guest.run[at - first];
        if (value !== undefined) options.onPieces(value);
        return;
      }
      const permanent = at > last ? at - guest.run.length : at;
      options.onIndex(mod(permanent, options.getCount()));
      return;
    }
    options.onIndex(index);
  }

  /**
   * The run has rolled out of the three-row window. Drop it and fold the
   * expanded indexes back onto the core stops. The shift is applied to every
   * in-flight coordinate so the next frame keeps painting the same faces.
   * A committed index that still points at the run cannot use that fold: it
   * would alias the next core stop and swallow the update that clears the guest count.
   */
  function retireExpandedGuest() {
    const current = guest;
    if (!current?.run?.length || current.insertAfter == null) return;
    const expanded = reelCount();
    const runLength = current.run.length;
    const first = current.insertAfter + 1;
    const last = first + runLength - 1;
    const core = options.getCount();
    const mapped = collapseGuestPosition(position, current, expanded);
    const shift = mapped - position;
    position = mapped;
    if (drag) drag.originPos += shift;
    animFrom += shift;
    animTo += shift;
    if (camNotch !== null) camNotch += shift;
    if (glideTarget !== null) glideTarget += shift;
    if (flickStop !== null) flickStop += shift;
    if (pullClock && !pullSettled) pullOrigin += shift;
    const at = mod(committed, expanded);
    if (at >= first && at <= last) committed = -1;
    else committed = mod(collapseGuestPosition(at, current, expanded), core);
    guest = null;
    options.onGuest(null);
    glowMemory = clearStretchGlowMemory();
    options.setKinetics(position, velocity);
  }

  function forgetPulledCounts() {
    glowMemory = clearStretchGlowMemory();
  }

  function setPos(next: number) {
    const previous = position;
    position = next;
    syncFreewheelLoop();
    if (phase === "drag" && options.deferKinetics) options.deferKinetics(next, velocity);
    else options.setKinetics(next, velocity);
    const stops = options.getStretch()?.stops;
    const runGuest = guest?.run?.length && guest.insertAfter != null ? guest : null;
    const runLeft = runGuest !== null && !guestRunVisible(position, reelCount(), runGuest);
    if (!runLeft && phase === "snap" && guest?.run?.length && guest.insertAfter != null) {
      const first = guest.insertAfter + 1;
      const centered = Math.round(next);
      if (centered >= first && centered < first + guest.run.length) {
        const value = guest.run[centered - first];
        if (value !== undefined) options.onPieces(value);
      }
      return;
    }
    const holdGuest = pullHoldGuest && pullClock && !pullSettled;
    if (guest && stops && !guest.run?.length && !holdGuest) {
      if (!guestStillVisible(position, stops, guest)) {
        guest = null;
        options.onGuest(null);
        forgetPulledCounts();
        const landed = commitIndex(position, options.getCount(), options.isEnabled);
        if (landed !== null) {
          const value = stops[mod(landed, stops.length)];
          if (value !== undefined) options.onPieces(value);
        }
      } else {
        const center = visibleTriple(position, countRows(stops, guest))[1];
        if (center === guest.value) {
          options.onPieces(guest.value);
          return;
        }
      }
    }
    for (const stop of stopsCrossed(previous, next)) {
      if (!enabledIndex(stop)) playReelClick(audioSpin, true);
    }
    if (runLeft && !guestRoll && !(pullHoldGuest && pullClock && !pullSettled)) retireExpandedGuest();
    const count = reelCount();
    const index = commitIndex(position, count, enabledExpanded);
    const landingNotch =
      camNotch !== null &&
      index !== null &&
      Math.abs(position - camNotch) < 0.5 &&
      index === mod(Math.round(camNotch), count);
    if (index === null || index === committed) {
      if (landingNotch && landingWatch.owed && !landingWatch.played) {
        const noted = commitReelStop(landingWatch, true);
        landingWatch = noted.watch;
        setAudioSpin(false);
        pullSpin = false;
        if (noted.playLanding) playSettledLanding();
      }
      return;
    }
    const noted = commitReelStop(landingWatch, landingNotch);
    landingWatch = noted.watch;
    const detent = detentForStop({
      pullSpin,
      alternate: options.alternatePullStops(),
      elapsedMs: performance.now() - pullStarted,
      landing: landingNotch,
      alternated,
    });
    alternated = detent.alternated;
    if (landingNotch && !(pullClock && !pullSettled)) {
      setAudioSpin(false);
      pullSpin = false;
    committed = index;
    if (phase === "drag") options.flushKinetics?.();
    publishCommitted(index);
    if (noted.playLanding) playSettledLanding();
      return;
    }
    committed = index;
    if (phase === "drag") options.flushKinetics?.();
    publishCommitted(index);
    // Per-stop ticks only while a finger is on the reel (drag, brake, grab).
    // A flick coast, wind-up, or handle pull is phase "coast" and stays quiet.
    // The metal-switch roll is phase "script" and keeps the ticks it has now.
    // hapticDetent still drops anything closer than HAPTIC_MIN_GAP_MS.
    if (detent.haptic && phase !== "coast" && phase !== "ice") hapticDetent();
    if (detent.sound) {
      const { coastTune, active, layerLive } = coastSoundGate();
      // Layer plays the soft coast sound on every turn, including a hand drag.
      // Swap keeps the soft sound for free spin and hands off to the loud ratchet when braking engages.
      if (
        softCoastPass({
          mix: coastTune.coastSoundMix,
          freeCoastActive: active,
          layerLive,
        })
      ) {
        playFreeCoastPass(
          coastTune.coastSoundMode,
          audioSpin,
          velocity,
          COAST_SOUND_PITCH_FLOOR,
          coastTune.coastSoundVolume,
        );
      }
      // Loud ratchet follows the brake, not reel speed. Free spin and hand drag stay quiet.
      if (loudRatchetPass({ phase, fingerBraking, freeCoastActive: active })) {
        playReelClick(audioSpin, false, false, false);
      }
    }
  }

  function settleLanding() {
    const noted = settleReelLanding(landingWatch);
    landingWatch = noted.watch;
    if (!noted.playLanding) return;
    setAudioSpin(false);
    pullSpin = false;
    playSettledLanding();
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function schedule() {
    if (raf || typeof requestAnimationFrame !== "function") return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  function finishScript() {
    autoRolling = false;
    if (camNotch !== null) {
      const notch = camNotch;
      camNotch = null;
      animateTo(notch, options.isReduced() ? 0 : 160);
      return;
    }
    velocity = 0;
    parkSettledPosition();
    options.setKinetics(position, 0);
    setAudioSpin(false);
    setPhase("idle");
    settleLanding();
    guestRoll = false;
  }

  /**
   * A wrap leaves the index outside the main list (10 is the same face as 2).
   * Park on that main index once the snap has arrived, without scrolling the
   * extra revolutions that separate the two numbers.
   */
  function parkSettledPosition() {
    const count = reelCount();
    if (!(count > 0)) return;
    const rounded = Math.round(position);
    if (Math.abs(position - rounded) > 1e-4) return;
    const parked = canonicalNotch(rounded, count);
    if (parked === position) return;
    position = parked;
    options.setKinetics(parked, 0);
  }

  function animateTo(target: number, duration: number) {
    stop();
    if (options.isReduced() || duration <= 0 || Math.abs(target - position) < 0.0001) {
      autoRolling = false;
      velocity = 0;
      setPos(target);
      if (camNotch !== null) {
        const notch = camNotch;
        camNotch = null;
        setPos(notch);
      }
      parkSettledPosition();
      setPhase("idle");
      settleLanding();
      guestRoll = false;
      return;
    }
    animFrom = position;
    animTo = target;
    animStart = performance.now();
    animDur = duration;
    setPhase("script");
    schedule();
  }

  function camToNotch(notch: number, duration: number) {
    const past = camPastNotch(position, notch, NOTCH_OVERSHOOT);
    if (options.isReduced() || Math.abs(past - notch) < 0.0001) {
      camNotch = notch;
      velocity = 0;
      setPos(notch);
      camNotch = null;
      parkSettledPosition();
      setPhase("idle");
      settleLanding();
      return;
    }
    camNotch = notch;
    animateTo(past, duration);
  }

  function animateSnap(target: number) {
    stop();
    if (options.isReduced() || Math.abs(target - position) < 0.0001) {
      velocity = 0;
      position = target;
      options.setKinetics(target, 0);
      parkSettledPosition();
      setPhase("idle");
      return;
    }
    animFrom = position;
    animTo = target;
    animStart = performance.now();
    animDur = STRETCH_SNAP_MS;
    setPhase("snap");
    schedule();
  }

  /**
   * The landed pull may force the face and speed 0 only until the confirmation
   * frames finish, or until a finger, step, or new pull takes the reel.
   */
  function releasePullLatch() {
    pullSettled = false;
    pullEcho = 0;
  }

  /** True only while a pull is still running and has not reached its stop. */
  function pullBlocksFinger(now: number): boolean {
    if (!pullClock || pullSettled) return false;
    if (raf === 0) return false;
    if (pullStarted > 0 && now >= pullStarted + pullStopSeconds(pullOrder) * 1000) return false;
    return true;
  }

  /** The flick ease has reached its predicted stop. Velocity is 0. No cam overshoot. */
  function finishFlickLanding(stop: number) {
    flickStop = null;
    flickCoastLeft = 0;
    flickHoldSpeed = 0;
    velocity = 0;
    camNotch = stop;
    setPos(stop);
    camNotch = null;
    parkSettledPosition();
    setPhase("idle");
    settleLanding();
  }

  /**
   * Aim a momentum release. The coast window runs first, then the auto brake
   * eases from whatever speed is left. Coast brake 0 keeps the release speed.
   * A nearest ease does not coast.
   */
  function aimFlickRelease(releaseVelocity: number, nearest: boolean) {
    const tune = getReelTune();
    const floor = Math.max(0, tune.nudgeSpeed);
    const thrownDir = Math.sign(releaseVelocity);
    let launch = releaseVelocity;
    if (!nearest && floor > 0 && thrownDir && Math.abs(launch) + 1e-9 < floor) launch = thrownDir * floor;
    const coast = nearest ? 0 : Math.max(0, tune.coastTime);
    const coastBrake = nearest ? 0 : Math.max(0, tune.coastBrake);
    const shift = coastReleaseMotion(launch, coast, coastBrake);
    const stoppedInCoast =
      !(floor > 0) && coast > 0 && coastBrake > 0 && shift.velocity === 0 && launch !== 0;
    const plan = planFlickLanding({
      position: position + shift.distance,
      velocity: coast > 0 ? shift.velocity : launch,
      decel: brakeDecel(),
      count: reelCount(),
      isEnabled: enabledExpanded,
      nearest: nearest || stoppedInCoast,
    });
    flickStop = plan.stop;
    flickDecel = plan.decel;
    flickCoastLeft = coast;
    flickReleased = true;
    flickTravelDir = Math.sign(launch) || Math.sign(plan.velocity);
    flickHoldSpeed = !nearest && floor > 0 ? floor : 0;
    velocity = coast > 0 ? launch : plan.velocity;
    glideTarget = null;
    return plan;
  }

  function beginLookahead(releaseVelocity: number, nearest: boolean) {
    return aimFlickRelease(releaseVelocity, nearest);
  }

  function stepFlickLanding(frameSeconds: number) {
    if (flickStop === null) aimFlickRelease(velocity, false);
    let left = frameSeconds;
    let eased = 0;
    for (let guard = 0; guard < 64 && left > 1e-8; guard += 1) {
      const target = flickStop;
      if (target === null) return;
      if (flickCoastLeft > 0) {
        const dt = Math.min(left, flickCoastLeft);
        const coastBrake = Math.max(0, getReelTune().coastBrake);
        const coastDir = Math.sign(velocity) || flickTravelDir || 1;
        const step = coastAdvance(position, velocity, dt, () => true, 1, coastBrake);
        flickCoastLeft -= dt;
        left -= dt;
        const floor = flickHoldSpeed;
        const dir = flickTravelDir || coastDir;
        const remain = (target - position) * dir;
        const brake = Math.max(flickDecel, brakeDecel(), 1e-6);
        const stopDist = floor > 0 ? (floor * floor) / (2 * brake) : 0;
        if (floor > 0 && remain > 1e-4 && remain <= stopDist + 1e-4) {
          flickCoastLeft = 0;
          const ease = Math.max(Math.abs(step.velocity), floor);
          flickDecel = (ease * ease) / (2 * remain);
          velocity = dir * ease;
          flickHoldSpeed = 0;
          continue;
        }
        if (floor > 0 && remain > stopDist && Math.abs(step.velocity) < floor) {
          // A long frame at the floor would step past the ease window and the
          // stop. Park on the window edge and let the ease run in the leftover
          // time, so the reel never dies short of the face and kicks back up.
          const cruiseRoom = Math.max(0, remain - stopDist);
          const cruiseDt = cruiseRoom / floor;
          if (cruiseDt + 1e-6 < dt) {
            const unused = dt - cruiseDt;
            left += unused;
            flickCoastLeft += unused;
            velocity = dir * floor;
            setPos(position + dir * cruiseRoom);
            continue;
          }
          velocity = dir * floor;
          setPos(position + dir * floor * dt);
          continue;
        }
        velocity = step.velocity;
        if (flickTravelDir && (step.position - position) * flickTravelDir < -1e-4) {
          flickCoastLeft = 0;
          flickHoldSpeed = 0;
          const plan = planFlickLanding({
            position,
            velocity: flickTravelDir * 1e-4,
            decel: brakeDecel(),
            count: reelCount(),
            isEnabled: enabledExpanded,
            nearest: true,
          });
          flickStop = plan.stop;
          flickDecel = plan.decel;
          velocity = plan.velocity;
          if (!(Math.abs(plan.stop - position) > 1e-4) || !(Math.abs(plan.velocity) > 1e-6)) {
            finishFlickLanding(plan.stop);
            return;
          }
          continue;
        }
        if (coastBrake > 0 && step.velocity === 0 && !(flickHoldSpeed > 0)) {
          flickCoastLeft = 0;
          flickHoldSpeed = 0;
          const plan = planFlickLanding({
            position: step.position,
            velocity: coastDir * 1e-4,
            decel: brakeDecel(),
            count: reelCount(),
            isEnabled: enabledExpanded,
            nearest: true,
          });
          flickStop = plan.stop;
          flickDecel = plan.decel;
          velocity = plan.velocity;
          setPos(step.position);
          if (!(Math.abs(plan.stop - step.position) > 1e-4) || !(Math.abs(plan.velocity) > 1e-6)) {
            finishFlickLanding(plan.stop);
            return;
          }
          continue;
        }
        setPos(step.position);
        continue;
      }
      if (eased >= REEL_MAX_FRAME_DT - 1e-9) return;
      const speed = Math.max(Math.abs(velocity), 1e-6);
      const dt = Math.min(left, 8 / speed, REEL_MAX_FRAME_DT - eased);
      eased += dt;
      if (!(dt > 0)) return;
      const step = advanceFlickLanding({
        position,
        velocity,
        dt,
        stop: target,
        decel: flickDecel,
      });
      left -= dt;
      if (flickTravelDir && (step.position - position) * flickTravelDir < -1e-4) {
        const plan = planFlickLanding({
          position,
          velocity: flickTravelDir * 1e-4,
          decel: brakeDecel(),
          count: reelCount(),
          isEnabled: enabledExpanded,
          nearest: true,
        });
        flickStop = plan.stop;
        flickDecel = plan.decel;
        velocity = plan.velocity;
        if (!(Math.abs(plan.stop - position) > 1e-4)) {
          finishFlickLanding(plan.stop);
          return;
        }
        continue;
      }
      velocity = step.velocity;
      if (flickHoldSpeed > 0 && !step.done) {
        const dir = flickTravelDir || Math.sign(step.velocity) || 1;
        const remain = (target - position) * dir;
        const brake = Math.max(flickDecel, brakeDecel(), 1e-6);
        const stopDist = (flickHoldSpeed * flickHoldSpeed) / (2 * brake);
        if (remain > stopDist + 1e-4 && Math.abs(step.velocity) + 1e-9 < flickHoldSpeed) {
          const next = position + dir * flickHoldSpeed * dt;
          if ((target - next) * dir > 0) {
            velocity = dir * flickHoldSpeed;
            setPos(next);
            continue;
          }
        }
      }
      if (step.done) {
        finishFlickLanding(target);
        return;
      }
      setPos(step.position);
    }
  }

  /** The pull has reached its scheduled stop. Velocity is 0 and the landing fires once. */
  function finishPull(notch: number, _now = 0) {
    const face = Math.round(notch);
    pullFace = face;
    pullSettled = true;
    pullSpin = false;
    stop();
    velocity = 0;
    position = face;
    glideTarget = null;
    camNotch = face;
    setPos(face);
    camNotch = null;
    velocity = 0;
    position = face;
    options.setKinetics(face, 0);
    setAudioSpin(false);
    pullClock = false;
    setPhase("idle");
    if (!pullRestNotified) {
      pullRestNotified = true;
      settleLanding();
    }
    // The latch must be gone before the next frame. A long paint must not
    // leave the reel owned by the pull until those frames arrive.
    releasePullLatch();
    pullEcho = 3;
    raf = requestAnimationFrame(tick);
  }

  /** Deceleration the interrupted pull would still be applying. */
  function pullAssistDecel(now: number): number {
    if (!pullAssist) return 0;
    const elapsed = (now - pullAssist.started) / 1000;
    if (pullFreeSpinning(elapsed)) return 0;
    return pullDecelForSpeed(pullAssist.speed, pullAssist.order);
  }

  /**
   * Samples in the last {@link FINGER_REST_MS}. `steady` is one-way travel:
   * no reversal, and either the net is at least {@link FINGER_REST_DRIFT_PX}
   * or the newest step is still going that way. A 30 px/s drag nets under
   * 2px in 60ms, and that continuing step is what keeps it a drag.
   */
  function judgeFingerSamples(samples: { y: number; t: number }[]): {
    spread: number;
    steady: boolean;
    y: number | null;
    reelDir: number;
  } {
    if (samples.length === 0) return { spread: 0, steady: false, y: fingerLastY, reelDir: 0 };
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    let sign = 0;
    let reversal = false;
    let moving = false;
    let lastStep = 0;
    for (let index = 0; index < samples.length; index += 1) {
      const y = samples[index].y;
      if (y < min) min = y;
      if (y > max) max = y;
      if (index === 0) continue;
      const dy = y - samples[index - 1].y;
      if (Math.abs(dy) <= 1e-3) continue;
      moving = true;
      lastStep = dy;
      const next = Math.sign(dy);
      if (sign !== 0 && next !== sign) reversal = true;
      sign = next;
    }
    const net = samples[samples.length - 1].y - samples[0].y;
    const continuing = moving && !reversal && Math.abs(lastStep) > 1e-3 && Math.sign(lastStep) === Math.sign(net);
    const steady = moving && !reversal && (Math.abs(net) >= FINGER_REST_DRIFT_PX - 1e-6 || continuing);
    return {
      spread: max - min,
      steady,
      y: samples[samples.length - 1].y,
      reelDir: Math.abs(net) > 1e-3 ? -Math.sign(net) : 0,
    };
  }

  function fingerRestWindow(now: number): {
    empty: boolean;
    spread: number;
    steady: boolean;
    y: number | null;
    lastEventAt: number;
    reelDir: number;
  } {
    const cutoff = now - FINGER_REST_MS;
    const recent = fingerTrace.filter((sample) => sample.t >= cutoff);
    const lastEventAt = fingerTrace.length > 0 ? fingerTrace[fingerTrace.length - 1].t : fingerDownAt;
    if (recent.length === 0) {
      return { empty: true, spread: 0, steady: false, y: fingerLastY, lastEventAt, reelDir: 0 };
    }
    // Sparse browser events: one or two samples in 60ms. Read the last three
    // in the trace, even when the older ones have aged out of the window.
    const judged = recent.length >= 3 ? recent : fingerTrace.slice(-3);
    const stats = judgeFingerSamples(judged);
    return { empty: false, ...stats, lastEventAt };
  }

  /**
   * Resting when the 60ms window is quiet and the finger is not walking one way.
   * Quiet means the spread is within 4px, or no sample arrived. Not walking
   * means a reversal, or a net under 2px with no continuing step. No samples
   * is a rest. Once resting, the y at the start is the anchor: more than 4px
   * from it, or one step bigger than 4px, hands the reel back.
   */
  function fingerSpreadResting(now: number): boolean {
    if (fingerDownAt <= 0) return false;
    if (fingerJumpAt > 0 && now - fingerJumpAt < FINGER_REST_MS) {
      restAnchor = null;
      return false;
    }
    if (restAnchor == null && now - fingerDownAt < FINGER_REST_MS) return false;
    const window = fingerRestWindow(now);
    if (window.steady && window.reelDir) lastTravelDir = window.reelDir;
    if (window.empty && now - window.lastEventAt < FINGER_REST_EMPTY_MS) {
      if (restAnchor != null) return true;
      return false;
    }
    if (!window.empty && window.spread > FINGER_REST_SPREAD_PX + 1e-6) {
      restAnchor = null;
      return false;
    }
    const y = window.y;
    // A rest that has begun holds until the finger leaves the 4px anchor.
    // A one-way step inside that anchor is wobble, not a new drag.
    if (restAnchor != null && y != null && Math.abs(y - restAnchor) <= FINGER_REST_SPREAD_PX + 1e-6) {
      return true;
    }
    if (window.steady) {
      restAnchor = null;
      return false;
    }
    if (y == null) return true;
    if (restAnchor == null) restAnchor = y;
    if (Math.abs(y - restAnchor) > FINGER_REST_SPREAD_PX + 1e-6) {
      restAnchor = null;
      return false;
    }
    return true;
  }

  /**
   * A new sample on the frame clock. Wobble inside the spread keeps a rest.
   * Travel beyond it ends the rest and lets the finger take the reel again.
   */
  function noteFingerMotion(y: number) {
    const t = performance.now();
    const prev = fingerLastY;
    if (prev != null && Math.abs(y - prev) > FINGER_REST_SPREAD_PX) fingerJumpAt = t;
    fingerLastY = y;
    fingerTrace.push({ y, t });
    const cutoff = t - FINGER_REST_MS;
    while (fingerTrace.length > 3 && fingerTrace[0].t < cutoff) fingerTrace.shift();
    const dy = prev == null ? 0 : y - prev;
    const moved = Math.abs(dy) > 1e-3;
    const window = fingerRestWindow(t);
    const resting = fingerSpreadResting(t);
    // Still samples and ±2px wobble do not extend the hold clock.
    // A one-way crawl, or a step that has left the rest, does.
    if (prev == null || (window.steady && moved) || (!resting && Math.abs(dy) > FINGER_REST_SPREAD_PX)) {
      lastFingerMoveAt = t;
    }
    if (!resting) {
      fingerLanded = false;
      holdAim = null;
    }
  }

  /**
   * Resting on the frame clock. A hold with no pointer events counts.
   * A steady one-way drag, however slow, does not.
   */
  function fingerIsResting(now: number): boolean {
    return fingerSpreadResting(now);
  }

  /** One landing click when the reel rests under the finger. Lift does not play it again. */
  function landUnderFinger() {
    if (!fingerLanded && drag) {
      const y = restAnchor ?? fingerLastY;
      if (y != null) {
        drag.originY = y;
        drag.originPos = position;
      }
    }
    if (fingerLanded) return;
    fingerLanded = true;
    if (!landingWatch.played) {
      landingWatch = armLandingWatch();
      settleLanding();
    }
  }

  /** Leave the face under the finger for the next lit stop. Does not ease backward. */
  function leaveStartFace(dir: number) {
    const stop = nextLitStop(position, dir, reelCount(), enabledExpanded);
    if (stop == null || !(Math.abs(stop - position) > 1e-4)) {
      velocity = 0;
      setPos(nearestEnabledSlot(position));
      setPhase("idle");
      return;
    }
    const distance = Math.abs(stop - position);
    const rate = Math.max(1, getReelTune().still);
    const floor = Math.max(0, getReelTune().nudgeSpeed);
    flickTravelDir = dir;
    flickStop = stop;
    flickCoastLeft = 0;
    if (!(floor > 0)) {
      flickHoldSpeed = 0;
      flickDecel = rate;
      velocity = dir * Math.sqrt(2 * rate * distance);
    } else {
      const stopDist = (floor * floor) / (2 * rate);
      if (distance <= stopDist + 1e-6) {
        flickHoldSpeed = 0;
        flickDecel = (floor * floor) / (2 * distance);
        velocity = dir * floor;
      } else {
        flickHoldSpeed = floor;
        flickDecel = rate;
        velocity = dir * floor;
      }
    }
    if (!landingWatch.played) landingWatch = armLandingWatch();
    options.setKinetics(position, velocity);
    setPhase("coast");
    schedule();
  }

  /**
   * Ease onto the nearest lit stop after the finger has lifted.
   * A zero throw lets the stop sit behind the drag. The ease is the same
   * brake a slow release already uses, so a gap of a fraction of a face
   * takes several frames and never jumps there in one assignment.
   * A finger that is still down does not call this.
   */
  function glideToNearest() {
    const notch = nearestEnabledSlot(position);
    const count = reelCount();
    if (
      !landingWatch.played &&
      !landingWatch.owed &&
      flickOwesLanding({ speed: 0, position, notch, committed, count })
    ) {
      landingWatch = armLandingWatch();
    }
    stop();
    if (options.isReduced()) {
      velocity = 0;
      setPos(notch);
      parkSettledPosition();
      setPhase("idle");
      settleLanding();
      return;
    }
    const plan = beginLookahead(0, true);
    if (!(Math.abs(plan.stop - position) > 1e-4) || !(Math.abs(velocity) > 1e-6)) {
      finishFlickLanding(plan.stop);
      return;
    }
    setPhase("coast");
    schedule();
  }

  /**
   * The brake has caught the finger. Later moves follow 1:1 from here.
   * A finger that was held still has settled the reel, so the spin from
   * contact is spent and a later flick on this press is a first flick.
   * A same-way swipe that grabbed because it caught the reel keeps that spin.
   */
  function grabFinger() {
    if (Math.abs(velocity) > 1e-4) lastTravelDir = Math.sign(velocity);
    const finger = drag ? fingerStopsPerSecond(drag.samples) : 0;
    if (Math.abs(finger) < FLICK_BOOST_MIN_SPEED) spinAtContact = 0;
    fingerBraking = false;
    holdAim = null;
    pullAssist = null;
    publishFreeSpin();
    if (!drag) {
      velocity = 0;
      options.setKinetics(position, 0);
      return;
    }
    const last = drag.samples[drag.samples.length - 1];
    if (last) {
      drag.originY = last.y;
      drag.originPos = position;
    }
    velocity = 0;
    setPos(position);
    // Drag paints through deferKinetics, which leaves the last spin speed on
    // screen. The reel has stopped, so the published velocity is 0.
    options.setKinetics(position, 0);
  }

  /** Brake toward the finger. Split a long frame so each stop can tick. */
  function stepBrake(frameSeconds: number, now: number) {
    if (!drag || !fingerBraking) return;
    let left = frameSeconds;
    for (let guard = 0; guard < 64 && left > 1e-6 && fingerBraking; guard += 1) {
      const speed = Math.max(Math.abs(velocity), 1e-3);
      const dt = Math.min(left, REEL_MAX_FRAME_DT, 0.45 / speed);
      if (!(dt > 0)) return;
      // The flick slope keeps a same-way drag after the finger has stopped.
      // A hold is either the 2px sample tail or 60ms on the frame clock with
      // no sample more than 2px from the hold point. Against does not hand
      // over. From a rest, the look-ahead stop takes over.
      const slope = fingerStopsPerSecond(drag.samples);
      // Wobble inside the spread has almost no net travel, so it must not
      // replace a same-way ride with an against brake.
      const cutoff = now - FINGER_REST_MS;
      let net = 0;
      let previousY: number | null = null;
      for (const sample of fingerTrace) {
        if (sample.t < cutoff) continue;
        if (previousY != null) net = sample.y - previousY;
        else previousY = sample.y;
      }
      if (previousY != null && Math.abs(net) > FINGER_REST_SPREAD_PX) {
        const movingKind = fingerBrakeKind(velocity, slope);
        if (movingKind !== "still") rideKind = movingKind;
      }
      const resting = fingerIsResting(now) && rideKind !== "oppose";
      const fingerVelocity = resting ? 0 : slope;
      if (Math.abs(velocity) > 1e-4) lastTravelDir = Math.sign(velocity);
      const step = stepFingerBrake({
        position,
        reelVelocity: velocity,
        fingerVelocity,
        dt,
        extraDecel: pullAssistDecel(now),
        count: reelCount(),
        isEnabled: enabledExpanded,
        holdStop: holdAim,
      });
      left -= dt;
      holdAim = step.stop;
      velocity = step.velocity;
      setPos(step.position);
      if (Math.abs(velocity) > 1e-4) lastTravelDir = Math.sign(velocity);
      if (step.grab) {
        if (resting) landUnderFinger();
        grabFinger();
        return;
      }
    }
  }

  function tick(now: number) {
    raf = 0;
    try {
    if (pullSettled) releasePullLatch();
    if (!pullClock && pullEcho > 0 && phase === "idle") {
      if (position === pullFace) {
        velocity = 0;
        options.setKinetics(pullFace, 0);
      }
      pullEcho -= 1;
      if (pullEcho > 0 && position === pullFace) raf = requestAnimationFrame(tick);
      return;
    }
    if (pullClock && !pullSettled && pullStarted > 0 && now >= pullStarted + pullStopSeconds(pullOrder) * 1000) {
        pullElapsedS = (now - pullStarted) / 1000;
        const frame = pullFrame({
          origin: pullOrigin,
          order: pullOrder,
          elapsedS: pullElapsedS,
          count: reelCount(),
          isEnabled: enabledExpanded,
          locked: glideTarget,
          launchSpeed: pullSpeed,
          targetFace: pullTargetFace,
        });
      finishPull(frame.position, now);
      return;
    }
    if (pullClock && !pullSettled && phase !== "coast") phase = "coast";
    if (phase === "idle") return;
    if (phase === "drag") {
      const brakeSeconds = Math.max(0, (now - last) / 1000);
      last = now;
      // Keep every millisecond. Capping the whole frame at 1/60 threw away
      // the tail of a 18–20ms paint and the realised brake ran 10–20% light.
      // stepBrake still splits that time into 1/60 substeps.
      // A hold with no pointer events still has to be noticed, so the 4px
      // rest anchor exists before the next sample. Noticing it does not
      // ease or snap the reel onto a stop. Only a spinning brake moves it.
      if (!fingerBraking && drag && !fingerLanded) fingerIsResting(now);
      if (fingerBraking) stepBrake(brakeSeconds, now);
      if (drag && !fingerLanded && raf === 0) raf = requestAnimationFrame(tick);
      return;
    }
    const frameSeconds = Math.max(0, (now - last) / 1000);
    const dt = Math.min(REEL_MAX_FRAME_DT, frameSeconds);
    last = now;

    if (phase === "ice") {
      const elapsed = (now - animStart) / 1000;
      if (elapsed >= iceSeconds) {
        velocity = iceVelocity;
        setPos(iceHandoff);
        camToNotch(brakeNotch, brakeMs);
        return;
      }
      velocity = iceVelocity;
      setPos(iceFrom + iceVelocity * elapsed);
      raf = requestAnimationFrame(tick);
      return;
    }

    if (phase === "coast") {
      coastStepped = true;
      const count = reelCount();
      if (pullClock && !pullSettled) {
        if (pullStarted === 0) pullStarted = now;
        const elapsed = Math.max(0, (now - pullStarted) / 1000);
        pullElapsedS = elapsed;
        const frame = pullFrame({
          origin: pullOrigin,
          order: pullOrder,
          elapsedS: elapsed,
          count,
          isEnabled: enabledExpanded,
          locked: glideTarget,
          launchSpeed: pullSpeed,
          targetFace: pullTargetFace,
        });
        glideTarget = frame.locked;
        if (frame.resting) {
          finishPull(frame.position, now);
          return;
        }
        velocity = frame.velocity;
        pullSpin = true;
        setPos(frame.position);
      } else if (options.flickLookahead) {
        stepFlickLanding(frameSeconds);
      } else {
        const decel = brakeDecel();
        const glide = grayGlidePlan({
          position,
          velocity,
          decel,
          count,
          isEnabled: enabledExpanded,
          locked: glideTarget,
        });
        glideTarget = glide.fallback ? null : glide.target;
        const step = flywheelAdvance(position, velocity, dt, glide.fallback ? decel : glide.decel, options.speedCap);
        velocity = step.velocity;
        setPos(step.position);
        if (Math.abs(velocity) < COAST_SETTLE_SPEED) {
          camToNotch(nearestEnabledSlot(position), 180);
          return;
        }
      }
    }

    if (phase === "snap" || phase === "script") {
      const progress = Math.min(1, (now - animStart) / animDur);
      const power = phase === "script" ? 4 : 3;
      const next =
        progress >= 1
          ? animTo
          : phase === "snap"
            ? stretchSnap(animFrom, animTo, progress)
            : animFrom + (animTo - animFrom) * (1 - (1 - progress) ** power);
      const frameDt = dt > 0 ? dt : REEL_MAX_FRAME_DT;
      const stepSpeed = (next - position) / frameDt;
      const cap = options.speedCap;
      velocity = Math.max(-cap, Math.min(cap, stepSpeed));
      setPos(next);
      if (progress >= 1) {
        finishScript();
        return;
      }
    }

    if (phase === "coast" || phase === "snap" || phase === "script") {
      raf = requestAnimationFrame(tick);
    }
    } finally {
      publishFreeSpin();
      if (pullClock && !pullSettled && raf === 0) raf = requestAnimationFrame(tick);
    }
  }

  function velocityFrom(samples: { t: number; y: number }[]) {
    // Drag-follow below still divides by REEL_ITEM_HEIGHT. The flick uses the shared pitch.
    if (options.flickLookahead) return flickReleaseVelocity(samples);
    return flingVelocity(samples, REEL_ITEM_HEIGHT, options.speedCap);
  }

  function clearHold() {
    if (holdTimer !== undefined) clearTimeout(holdTimer);
    holdTimer = undefined;
  }

  /** Stop the scheduled metal roll. Does not move the cylinder. */
  function takeOverRoll() {
    autoRolling = false;
    if (rollTimer !== undefined) {
      clearTimeout(rollTimer);
      rollTimer = undefined;
    }
  }

  /** Stretch is over. The next drag or fling is an ordinary reel gesture. */
  function handBack() {
    handedOff = false;
    gesture = "drag";
    slideDirection = null;
    stretchTravel = 0;
    stretchOrigin = null;
    drag = null;
    camNotch = null;
    glideTarget = null;
    flickStop = null;
    clearHold();
    publishStretch(null);
  }

  function publishStretch(frame: StretchFrame | null) {
    if (frame == null) glowMemory = closeStretchGlow(glowMemory, options.getStretch()?.stops ?? []);
    options.onStretchFrame(frame);
  }

  function sequenceNow(origin: StretchOrigin, direction: StretchDirection) {
    return sequenceFrom(origin, direction, options.getStretch()?.between);
  }

  function originNow(stops: readonly number[], value: number) {
    return options.getStretch()?.origin?.(stops, value) ?? originFor(stops, value);
  }

  function passState(direction: StretchDirection) {
    const origin = stretchOrigin;
    const stops = options.getStretch()?.stops ?? [];
    const sequence = origin ? sequenceNow(origin, direction) : [];
    const pin = origin ? (direction === "down" ? origin.lower : origin.upper) : 0;
    const cap = stops.some((stop) => Math.abs(stop - 1000) <= 1e-4) ? 10000 : 1000;
    const weight = Boolean(options.getStretch()?.between);
    const bounds = origin && weight ? stretchBounds(stops, origin.anchor) : stops;
    const terminal = origin
      ? weight
        ? stretchFace(stops, origin.anchor, direction)
        : countPassFace(stops, origin.anchor, direction)
      : pin;
    const step = origin ? (weight ? stretchPassStep(origin.anchor, pin, sequence) : gapStep(pin - origin.anchor)) : 1;
    const ounce = origin != null && weight && isOunceGrams(origin.anchor);
    const continued = !origin
      ? []
      : ounce
        ? ounceContinued(origin.anchor, pin, direction, stops)
        : passThroughValues({
            anchor: origin.anchor,
            pin,
            sequence,
            direction,
            stops,
            bounds,
            cap,
            step,
          });
    // The deduped run is only needed when the stretch hands off. Building it
    // here ran on every pointermove, and a nested 1 g stretch is ~790 stops.
    return { sequence, pin, continued, terminal };
  }

  function layoutNow(direction: StretchDirection, travel: number): StretchLayout | null {
    const origin = stretchOrigin;
    if (!origin) return null;
    const plan = passState(direction);
    const pushed = direction === "down" ? origin.upper : origin.lower;
    if (plan.continued.length === 0) {
      return stretchLayout({
        direction,
        anchor: origin.anchor,
        pin: plan.pin,
        pushed,
        sequence: plan.sequence,
        travel,
        itemHeight: REEL_ITEM_HEIGHT,
      });
    }
    return stretchPassLayout({
      direction,
      anchor: origin.anchor,
      pin: plan.pin,
      pushed,
      sequence: plan.sequence,
      continued: plan.continued,
      terminal: plan.terminal,
      travel,
      itemHeight: REEL_ITEM_HEIGHT,
    });
  }

  function showLayout(layout: StretchLayout, direction: StretchDirection, travel: number) {
    const stops = options.getStretch()?.stops ?? [];
    const sequence = stretchOrigin ? sequenceNow(stretchOrigin, direction) : [];
    const noted = noteStretchGlow(glowMemory, {
      direction,
      travel,
      itemHeight: REEL_ITEM_HEIGHT,
      centered: layout.centered,
      stops,
      sequence,
      present: stopsAlreadyShowing({
        run: guest?.run?.length ? guest.run : guest ? [guest.value] : null,
        anchor: stretchOrigin?.anchor,
        lower: stretchOrigin?.lower,
        upper: stretchOrigin?.upper,
      }),
    });
    glowMemory = noted.memory;
    publishStretch({
      direction,
      rows: layout.rows,
      centered: layout.centered,
      rim: layout.passing ? { ...noted.rim, opacity: 0 } : noted.rim,
    });
    options.onPieces(layout.centered);
  }

  function engageStretch() {
    const config = options.getStretch();
    if (!drag || !config) return;
    gesture = "stretch";
    const stops = config.stops;
    // A pull rests on an unwrapped copy of this face. The cylinder mods it,
    // so the window looks right, but the stretch index does not.
    const here = canonicalNotch(position, reelCount());
    const fromRun =
      guest?.run?.length && guest.insertAfter != null
        ? guest.run[here - (guest.insertAfter + 1)]
        : undefined;
    const centeredGuest =
      fromRun ??
      (guest && visibleTriple(here, countRows(stops, guest))[1] === guest.value ? guest.value : null);
    if (centeredGuest == null) {
      const showing = guest?.run?.length && guest.insertAfter != null ? guestWindow(stops, here, guest) : null;
      const center = showing?.[1];
      // Keep the faces already showing. A printed weight's own neighbors are used
      // only as the slot where a new custom lands, so a saved notch elsewhere
      // cannot pull the release onto the wrong side. Counts keep their run slot.
      const printedWeight =
        showing != null &&
        center != null &&
        Boolean(config.between) &&
        stops.some((stop) => sameGrams(stop, center));
      if (printedWeight && center != null) {
        // Keep the faces on screen. Printed indices are only where a new custom lands.
        const printed = originNow(stops, center);
        const [above, , below] = showing;
        stretchOrigin = {
          anchor: center,
          anchorIndex: printed.anchorIndex,
          lower: above,
          upper: below,
          lowerIndex: printed.lowerIndex,
          upperIndex: printed.upperIndex,
          slot: null,
        };
        anchorIndex = printed.anchorIndex ?? printed.lowerIndex;
      } else if (showing && guest?.insertAfter != null) {
        const [above, shown, below] = showing;
        stretchOrigin = originFromWindow({
          above,
          center: shown,
          below,
          insertAfter: guest.insertAfter,
          upperIndex: guest.insertAfter + 1,
        });
        anchorIndex = guest.insertAfter;
      } else {
        anchorIndex = mod(here, stops.length);
        stretchOrigin = originNow(stops, stops[anchorIndex] ?? anchorIndex);
        setPos(anchorIndex);
      }
    } else if (guest) {
      const [above, center, below] = guestWindow(stops, here, guest);
      const insertAfter = guest.insertAfter ?? Math.floor(guest.slot);
      stretchOrigin =
        center === centeredGuest
          ? originFromWindow({
              above,
              center,
              below,
              insertAfter,
              upperIndex: insertAfter + 1,
            })
          : originNow(stops, centeredGuest);
      anchorIndex = stretchOrigin.lowerIndex;
    } else {
      stretchOrigin = originNow(stops, centeredGuest);
      anchorIndex = stretchOrigin.lowerIndex;
    }
    slideDirection = null;
    stretchTravel = 0;
    velocity = 0;
    popDirection = null;
    popsPlayed = 0;
    playStretchPop();
    const layout = layoutNow("down", 0);
    if (layout) showLayout(layout, "down", 0);
  }

  function moveStretch(y: number, time: number) {
    const current = drag;
    if (!current || !options.getStretch()) return;
    const dy = y - current.originY;
    if (slideDirection === null) {
      if (Math.abs(dy) < 2) return;
      slideDirection = dy > 0 ? "down" : "up";
    }
    let along = slideDirection === "down" ? dy : -dy;
    if (along < 0) {
      slideDirection = slideDirection === "down" ? "up" : "down";
      along = -along;
    }
    stretchTravel = along;
    const layout = layoutNow(slideDirection, along);
    if (!layout) return;
    syncStretchPops(slideDirection, along);
    if (!layout.handoff || !stretchOrigin) {
      showLayout(layout, slideDirection, along);
      return;
    }
    const plan = passState(slideDirection);
    // A pass-through keeps every custom it crossed, in order, and lands on the last one.
    // The short gap back to the pin would replay those customs before the real stop.
    const run =
      stretchOrigin && plan.continued.length > 0
        ? passRun({
            anchor: stretchOrigin.anchor,
            pin: plan.pin,
            sequence: plan.sequence,
            continued: plan.continued,
            stops: options.getStretch()?.stops ?? [],
          })
        : [];
    const sequence = plan.continued.length > 0 ? run : plan.sequence;
    if (sequence.length === 0 && guest?.run?.length) {
      const rolled = rollGuestWindow({
        position,
        guest,
        direction: slideDirection,
        travel: layout.remainderPx,
        itemHeight: REEL_ITEM_HEIGHT,
      });
      guest = rolled.guest;
      const nextPos = rolled.position;
      handedOff = true;
      gesture = "drag";
      slideDirection = null;
      stretchTravel = 0;
      publishStretch(null);
      current.originY = y;
      current.originPos = nextPos;
      current.samples = [{ t: time, y }];
      setPos(nextPos);
      return;
    }
    const placed = handoffPlacement({
      direction: slideDirection,
      anchorIndex,
      origin: stretchOrigin,
      sequence,
      stops: options.getStretch()?.stops ?? [],
      remainderPx: layout.remainderPx,
      itemHeight: REEL_ITEM_HEIGHT,
    });
    if (placed.guest) {
      guest = placed.guest;
      options.onGuest(placed.guest);
    }
    const nextPos = placed.position;
    // The finger is still in the stretch gesture, including a wrap whose
    // sequence is empty (100 → 1, or 1 → 100). Release snaps to the face
    // on screen instead of coasting on the stretch speed.
    handedOff = true;
    gesture = "drag";
    slideDirection = null;
    stretchTravel = 0;
    publishStretch(null);
    current.originY = y;
    current.originPos = nextPos;
    current.samples = [{ t: time, y }];
    committed = anchorIndex;
    setPos(nextPos);
  }

  function releaseStretch() {
    if (slideDirection === null || stretchTravel === 0) {
      velocity = 0;
      const kept = stretchOrigin?.anchor;
      if (kept !== undefined) options.onPieces(kept);
      options.setKinetics(position, 0);
      handBack();
      setPhase("idle");
      return;
    }
    const config = options.getStretch();
    const stops = config?.stops ?? [];
    const origin = stretchOrigin;
    const anchor = origin?.anchor ?? stops[anchorIndex] ?? anchorIndex;
    const direction = slideDirection ?? "down";
    const travel = stretchTravel;
    const layout = layoutNow(direction, travel);
    const centered = layout?.centered ?? anchor;
    const enabled = config?.isValueEnabled ?? (() => true);
    if (!enabled(centered)) {
      const fallback = valueAfterRelease(anchor, centered, stops, enabled);
      const index = stops.indexOf(fallback);
      guest = null;
      options.onGuest(null);
      forgetPulledCounts();
      if (index >= 0) {
        committed = index;
        position = index;
        velocity = 0;
        options.setKinetics(index, 0);
        options.onPieces(fallback);
        options.onIndex(index);
      }
      handBack();
      setPhase("idle");
      return;
    }
    const plan = passState(direction);
    const sequence = plan.sequence;
    const pinValue = origin ? plan.pin : null;
    const continued = plan.continued;
    const passing = continued.length > 0 && travel >= sequence.length * REEL_ITEM_HEIGHT;
    const seen = passing && layout ? stretchWindow(layout, REEL_ITEM_HEIGHT) : null;
    const centerRow = layout?.rows.find((row) => row.centered);
    const fromWindow =
      seen && origin && centerRow
        ? releaseWindowPlacement({
            window: seen,
            stops,
            origin,
            centerTop: centerRow.screenTop,
            itemHeight: REEL_ITEM_HEIGHT,
          })
        : null;
    const basePlacement =
      origin && layout
        ? releasePlacement({
            direction,
            origin,
            sequence,
            stops,
            travel,
            itemHeight: REEL_ITEM_HEIGHT,
            centered,
          })
        : null;
    const pin = pinValue;
    const pinIsCustom =
      pin != null && !stops.some((stop) => Math.abs(stop - pin) <= 1e-6 * Math.max(1, Math.abs(stop), Math.abs(pin)));
    let placed = fromWindow ?? basePlacement;
    const keptRun = placed?.guest?.run;
    if (
      !fromWindow &&
      placed?.guest &&
      keptRun &&
      pinIsCustom &&
      pin != null &&
      placed.guest.insertAfter != null &&
      !keptRun.some((value) => Math.abs(value - pin) <= 1e-6 * Math.max(1, Math.abs(value), Math.abs(pin)))
    ) {
      const run = direction === "down" ? [pin, ...keptRun] : [...keptRun, pin];
      const at = run.findIndex((value) => Math.abs(value - centered) <= 1e-6 * Math.max(1, Math.abs(value), Math.abs(centered)));
      if (at >= 0) {
        const centerIndex = placed.guest.insertAfter + 1 + at;
        const delta = placed.center - placed.position;
        placed = {
          position: centerIndex - delta,
          center: centerIndex,
          guest: { ...placed.guest, run, value: centered },
        };
      }
    }
    if (!placed && !sequence.includes(centered)) {
      velocity = 0;
      if (typeof anchor === "number" && stops.includes(anchor)) {
        guest = null;
        options.onGuest(null);
        forgetPulledCounts();
      }
      options.onPieces(anchor);
      handBack();
      setPhase("idle");
      return;
    }
    if (placed) {
      guest = placed.guest;
      position = placed.position;
    } else {
      const slot =
        origin?.slot ??
        (direction === "down" ? (origin?.lowerIndex ?? anchorIndex) + 0.5 : anchorIndex + 0.5);
      guest = { value: centered, slot };
      position = slot;
    }
    velocity = 0;
    options.setKinetics(position, 0);
    options.onPieces(centered);
    options.onGuest(guest);
    const snapTo = placed ? placed.center : null;
    handBack();
    const cue = stretchLandingGate({ played: false });
    if (cue.play) playSettledLanding();
    if (snapTo != null) {
      animateSnap(snapTo);
      return;
    }
    setPhase("idle");
  }

  return {
    pointerDown(y, time, localY = 0, height = 0) {
      // A second finger lands as another pointerdown before the pinch starts.
      // Starting over here would record the stop already crossed as the origin.
      if (phase === "drag" && drag) return;
      dragFingerDir = 0;
      dragReversed = false;
      scrolledPastStart = false;
      // A metal-switch roll ends where the finger landed. It does not finish
      // and it does not spring back to the count it left. The finger brake
      // does not apply to that short roll.
      const scriptedRoll = autoRolling || rollTimer !== undefined || phase === "script";
      const livePull = pullBlocksFinger(time);
      const spun = coastStepped && Math.abs(velocity) > FINGER_GRAB_SPEED;
      const coasting =
        !scriptedRoll &&
        !options.isReduced() &&
        phase !== "snap" &&
        (livePull || spun);
      spinAtContact = coasting ? velocity : 0;
      fingerBraking = coasting;
      holdAim = null;
      fingerTrace = [];
      fingerLastY = null;
      fingerJumpAt = 0;
      restAnchor = null;
      fingerDownAt = performance.now();
      lastFingerMoveAt = 0;
      fingerDownY = y;
      lastTravelDir = Math.abs(velocity) > 1e-4 ? Math.sign(velocity) : 0;
      rideKind = null;
      fingerLanded = false;
      noteFingerMotion(y);
      pullAssist = livePull
        ? { order: pullOrder, speed: pullSpeed, started: pullStarted > 0 ? pullStarted : time }
        : null;
      takeOverRoll();
      releasePullLatch();
      pullClock = false;
      // A catch on a flicked reel or a handle pull keeps the Layer coast sound under the finger brake.
      // A press that is not braking a spin ends that layer.
      if (!coasting) flickReleased = false;
      pullSpin = false;
      landingWatch = clearLandingWatch();
      camNotch = null;
      glideTarget = null;
      flickStop = null;
      flickCoastLeft = 0;
      flickHoldSpeed = 0;
      stop();
      handedOff = false;
      clearHold();
      if (!coasting) velocity = 0;
      handTurning = false;
      clearHandIdle();
      setPhase("drag");
      syncFreewheelLoop();
      publishStretch(null);
      drag = {
        originY: y,
        originPos: position,
        originIndex: committed,
        originTime: time,
        samples: [{ t: time, y }],
      };
      gesture = "drag";
      stretchMoving = false;
      if (coasting) {
        schedule();
        return;
      }
      // Stretch only from a fresh press on a reel that was already still.
      if (scriptedRoll) return;
      const stretch = options.getStretch();
      if (stretch && pressHitsCenter(localY, height)) {
        gesture = "pending";
        holdTimer = setTimeout(() => {
          if (!drag || gesture !== "pending") return;
          if (stretchMoving || Math.abs((fingerLastY ?? drag.originY) - drag.originY) > FLICK_MOVE_PX) {
            gesture = "drag";
            return;
          }
          engageStretch();
        }, STRETCH_HOLD_MS);
      }
      schedule();
    },
    pointerMove(y, time, recordSample = true) {
      if (phase !== "drag" || !drag) return;
      if (gesture === "stretch") {
        moveStretch(y, time);
        return;
      }
      if (gesture === "pending") {
        const travel = Math.abs(y - drag.originY);
        const step = y - (fingerLastY ?? drag.originY);
        const net = y - drag.originY;
        const oneWay = Math.abs(net) > 0.25 && (Math.abs(step) <= 1e-6 || Math.sign(step) === Math.sign(net));
        // Any steady move, even under 2px, locks stretch out for this touch.
        if (oneWay || travel > FLICK_MOVE_PX) {
          stretchMoving = true;
          gesture = "drag";
          clearHold();
        } else {
          const elapsed = time - drag.originTime;
          const next = nextGestureMode(gesture, elapsed, travel);
          if (next === "stretch") {
            clearHold();
            engageStretch();
            moveStretch(y, time);
            return;
          }
        }
      }
      if (recordSample) {
        const prev = drag.samples[drag.samples.length - 1];
        drag.samples.push({ t: time, y });
        while (drag.samples.length > 16) drag.samples.shift();
        if (prev) {
          const dy = y - prev.y;
          if (Math.abs(dy) > FLICK_MOVE_PX) {
            const next = Math.sign(dy);
            if (dragFingerDir !== 0 && next !== dragFingerDir) dragReversed = true;
            dragFingerDir = next;
          }
        }
        noteFingerMotion(y);
      }
      if (!fingerLanded) schedule();
      // Still braking: the frame loop moves the reel. A grab follows 1:1.
      // Samples are updated first, so the next frame sees a faster finger.
      // A rest, including ±2px wobble, does not drag the reel off the landing.
      if (fingerBraking || fingerIsResting(performance.now())) {
        clearHandIdle();
        if (handTurning) {
          handTurning = false;
          syncFreewheelLoop();
        }
        if (!fingerBraking && !fingerLanded) schedule();
        return;
      }
      if (Math.abs(y - drag.originY) > FLICK_MOVE_PX) lastTravelDir = -Math.sign(y - drag.originY);
      const before = position;
      setPos(drag.originPos - (y - drag.originY) / REEL_ITEM_HEIGHT);
      const moving = Math.abs(position - before) > 1e-4;
      if (handTurning !== moving) {
        handTurning = moving;
        syncFreewheelLoop();
      }
      if (moving) armHandIdle();
      else clearHandIdle();
      const countNow = reelCount();
      if (countNow > 0 && drag) {
        const here = nearestEnabledSlot(position);
        if (mod(Math.round(here), countNow) !== mod(Math.round(drag.originIndex), countNow)) {
          scrolledPastStart = true;
        }
      }
    },
    pointerCancel() {
      clearHold();
      pullAssist = null;
      const originIndex = drag?.originIndex;
      drag = null;
      handedOff = false;
      gesture = "drag";
      slideDirection = null;
      stretchTravel = 0;
      stretchOrigin = null;
      camNotch = null;
      glideTarget = null;
      flickStop = null;
      flickCoastLeft = 0;
      flickHoldSpeed = 0;
      fingerBraking = false;
      handTurning = false;
      clearHandIdle();
      holdAim = null;
      fingerTrace = [];
      fingerLastY = null;
      fingerJumpAt = 0;
      restAnchor = null;
      fingerDownAt = 0;
      lastFingerMoveAt = 0;
      fingerDownY = 0;
      lastTravelDir = 0;
      dragFingerDir = 0;
      dragReversed = false;
      scrolledPastStart = false;
      rideKind = null;
      fingerLanded = false;
      spinAtContact = 0;
      stop();
      syncFreewheelLoop();
      publishStretch(null);
      if (guest) {
        guest = null;
        options.onGuest(null);
        forgetPulledCounts();
      }
      velocity = 0;
      const count = reelCount();
      const core = options.getCount();
      const back = originIndex != null && count > 0
        ? mod(Math.round(originIndex), count)
        : count > 0
          ? mod(Math.round(position), count)
          : position;
      const drifted = originIndex == null || committed !== originIndex;
      position = back;
      committed = back;
      options.setKinetics(back, 0);
      if (drifted && core > 0) options.onIndex(mod(back, core));
      setPhase("idle");
    },
    pointerUp(y?: number, time?: number) {
      clearHold();
      if (gesture === "stretch") {
        releaseStretch();
        return;
      }
      if (handedOff && phase === "drag" && drag) {
        const notch = releaseNotch(position);
        handBack();
        const cue = stretchLandingGate({ played: false });
        if (cue.play) playSettledLanding();
        animateSnap(notch);
        return;
      }
      handedOff = false;
      clearHandIdle();
      if (handTurning) {
        handTurning = false;
        syncFreewheelLoop();
      }
      if (phase !== "drag" || !drag) return;
      const alreadyLanded = fingerLanded;
      const stillSince = lastFingerMoveAt;
      const braking = fingerBraking;
      const aimed = holdAim;
      pullAssist = null;
      let releaseStamp: { t: number; y: number } | undefined;
      if (!alreadyLanded && Number.isFinite(y) && Number.isFinite(time)) {
        const last = drag.samples[drag.samples.length - 1];
        const prev = drag.samples[drag.samples.length - 2] ?? last;
        const lift = last ? (y as number) - last.y : 0;
        const gestureDir = last && prev && last !== prev ? Math.sign(last.y - prev.y) : 0;
        const reverses = gestureDir !== 0 && Math.sign(lift) === -gestureDir && Math.abs(lift) > 1;
        const moved = Math.abs(lift) >= 2;
        if (!braking && !reverses && last && moved) {
          setPos(drag.originPos - ((y as number) - drag.originY) / REEL_ITEM_HEIGHT);
        }
        // A reversing lift does not become the flick. The time still ends the window.
        releaseStamp = { t: time as number, y: reverses && last ? last.y : (y as number) };
      }
      const samples = alreadyLanded || !drag ? [] : releaseFlickSamples(drag.samples, releaseStamp);
      const lastDragSample = drag?.samples[drag.samples.length - 1];
      const reversedDrag = dragReversed;
      const passedStart = scrolledPastStart;
      dragFingerDir = 0;
      dragReversed = false;
      scrolledPastStart = false;
      const contact = spinAtContact;
      const downY = fingerDownY;
      const startIndex = drag?.originIndex ?? committed;
      drag = null;
      fingerBraking = false;
      holdAim = null;
      fingerTrace = [];
      fingerLastY = null;
      fingerJumpAt = 0;
      restAnchor = null;
      fingerDownAt = 0;
      lastFingerMoveAt = 0;
      fingerDownY = 0;
      rideKind = null;
      spinAtContact = 0;
      const liftedNowEarly = Number.isFinite(y) ? (y as number) : lastDragSample?.y;
      const fingerHeld =
        lastDragSample != null &&
        liftedNowEarly != null &&
        Math.abs(liftedNowEarly - lastDragSample.y) <= FLICK_MOVE_PX;
      const dialHold =
        !options.isReduced() &&
        fingerHeld &&
        stillSince > 0 &&
        performance.now() - stillSince >= DIAL_IN_REST_MS;
      hapticClick();
      options.flushKinetics?.();
      if (alreadyLanded) {
        const liftedNow = Number.isFinite(y) ? (y as number) : null;
        const net = liftedNow == null ? 0 : liftedNow - downY;
        const stillOnStart =
          reelCount() > 0 &&
          mod(Math.round(nearestEnabledSlot(position)), reelCount()) === mod(Math.round(startIndex), reelCount());
        if (!(liftedNow != null && Math.abs(net) > FLICK_MOVE_PX && stillOnStart) || dialHold) {
          glideToNearest();
          return;
        }
        stop();
        leaveStartFace(-Math.sign(net));
        return;
      }
      const speed = options.isReduced() ? 0 : velocityFrom(samples);
      if (braking && contact === 0 && aimed != null) {
        stop();
        const nudge = Math.sign(aimed - position) || lastTravelDir || -1;
        landingWatch = armLandingWatch();
        const plan = beginLookahead(nudge * 1e-4, true);
        if (!(Math.abs(plan.stop - position) > 1e-4) || !(Math.abs(plan.velocity) > 1e-6)) {
          finishFlickLanding(plan.stop);
          return;
        }
        setPhase("coast");
        schedule();
        return;
      }
      if (braking) {
        stop();
        const plan = planFingerRelease({
          spinAtContact: contact,
          braking: true,
          reelVelocity: velocity,
          fingerVelocity: speed,
        });
        landingWatch = armLandingWatch();
        if (options.flickLookahead && !options.isReduced()) {
          const planned = beginLookahead(plan.velocity, false);
          if (!(Math.abs(velocity) > 1e-8) || !(Math.abs(planned.stop - position) > 1e-4)) {
            finishFlickLanding(planned.stop);
            return;
          }
        } else {
          flickStop = null;
          velocity = plan.velocity;
        }
        setAudioSpin(true);
        cruiseArmed = true;
        setPhase("coast");
        schedule();
        return;
      }
      const count = reelCount();
      const recent = samples.slice(-4);
      const lifted = Number.isFinite(y) ? (y as number) : recent[recent.length - 1]?.y;
      const travel = lifted == null ? 0 : lifted - downY;
      const lastSample = samples[samples.length - 1];
      const heldStill =
        Math.abs(travel) > FLICK_MOVE_PX &&
        lastSample != null &&
        Number.isFinite(time) &&
        (time as number) - lastSample.t >= 80 &&
        lifted != null &&
        Math.abs(lifted - lastSample.y) <= FLICK_MOVE_PX;
      const nearestNow = nearestEnabledSlot(position);
      const onStart = count > 0 && mod(Math.round(nearestNow), count) === mod(Math.round(startIndex), count);
      const movingDir =
        Math.abs(speed) > 1e-6 && recent.length >= 2
          ? Math.sign(recent[recent.length - 1].y - recent[0].y)
          : 0;
      const netDir = Number.isFinite(y) && onStart && Math.abs(travel) > FLICK_MOVE_PX ? Math.sign(travel) : 0;
      const finger = netDir || movingDir || (heldStill && onStart ? Math.sign(travel) : 0);
      const shortNudge = Math.abs(travel) > FLICK_MOVE_PX && Math.abs(travel) <= FLICK_REFERENCE_FACE_PX * 0.55;
      const along = finger ? -finger : Math.sign(speed);
      const directed =
        Math.abs(travel) <= FLICK_MOVE_PX
          ? 0
          : along && Math.sign(speed) === -along
            ? along * Math.max(Math.abs(speed), 1e-4)
            : Math.abs(speed) > 1e-6
              ? speed
              : along * 1e-4;
      if (Math.abs(travel) <= FLICK_MOVE_PX && !options.isReduced()) {
        glideToNearest();
        return;
      }
      // A drag that stops and stays still until the lift is a settle, not a coast.
      // The clock is the last drag sample, so a 55ms late pointer-up still flicks.
      const heldFor =
        lastDragSample != null && Number.isFinite(time) ? (time as number) - lastDragSample.t : 0;
      const fingerStill =
        lastDragSample != null && lifted != null && Math.abs(lifted - lastDragSample.y) <= FLICK_MOVE_PX;
      if (
        !options.isReduced() &&
        !shortNudge &&
        fingerStill &&
        heldFor >= 80 &&
        Math.abs(speed) >= flickSettleLine()
      ) {
        glideToNearest();
        return;
      }
      if (options.isReduced() || (options.flickLookahead && shortNudge) || Math.abs(speed) < flickSettleLine()) {
        const notch = nearestEnabledSlot(position);
        if (flickOwesLanding({ speed, position, notch, committed, count })) {
          landingWatch = armLandingWatch();
        }
        // A slow lineup that has left the start face, or rocked back and forth,
        // sits on the nearest lit stop. A one-way push from the start still nudges.
        const placing =
          Math.abs(speed) < flickSettleLine() && (passedStart || !onStart || reversedDrag);
        if (options.flickLookahead && !options.isReduced() && placing) {
          glideToNearest();
          return;
        }
        if (options.flickLookahead && !options.isReduced() && onStart && netDir && !reversedDrag) {
          // A still hold after a small drag is a dial-in. The lift eases
          // back to the nearest stop. A quick nudge, with no such hold, advances.
          if (dialHold) {
            glideToNearest();
            return;
          }
          leaveStartFace(-netDir);
          return;
        }
        if (options.flickLookahead && !options.isReduced()) {
          const plan = beginLookahead(directed, true);
          if (!(Math.abs(plan.stop - position) > 1e-4) || !(Math.abs(plan.velocity) > 1e-6)) {
            finishFlickLanding(plan.stop);
            return;
          }
          if (Math.abs(speed) > flickSettleLine()) {
            setAudioSpin(true);
            cruiseArmed = true;
          }
          setPhase("coast");
          schedule();
          return;
        }
        camToNotch(notch, 180);
        return;
      }
      if (slowDragThumbRoll(samples)) {
        glideToNearest();
        return;
      }
      landingWatch = armLandingWatch();
      glideTarget = null;
      const thrown = planFingerRelease({
        spinAtContact: contact,
        braking: false,
        reelVelocity: 0,
        fingerVelocity: speed,
      }).velocity;
      if (options.flickLookahead) {
        const plan = beginLookahead(thrown, false);
        if (!(Math.abs(velocity) > 1e-8)) {
          finishFlickLanding(plan.stop);
          return;
        }
      } else {
        flickStop = null;
        velocity = thrown;
      }
      setAudioSpin(true);
      cruiseArmed = true;
      setPhase("coast");
      schedule();
    },
    step(direction) {
      takeOverRoll();
      releasePullLatch();
      pullSpin = false;
      landingWatch = clearLandingWatch();
      hapticClick();
      const count = reelCount();
      const start = Math.round(position);
      for (let delta = 1; delta <= count; delta += 1) {
        const candidate = start + direction * delta;
        if (enabledIndex(candidate)) {
          animateTo(candidate, options.isReduced() ? 0 : 180);
          return;
        }
      }
    },
    settleGuard(index) {
      takeOverRoll();
      if (pullSpin) return;
      releasePullLatch();
      const count = options.getCount();
      if (!(count > 0)) return;
      const picked = enabledIndex(index) ? index : nearestEnabledSlot(index);
      const target = mod(picked, count);
      stop();
      velocity = 0;
      position = target;
      committed = target;
      camNotch = null;
      glideTarget = null;
      pullSpin = false;
      pullClock = false;
      options.setKinetics(target, 0);
      if (options.onIndex) options.onIndex(target);
      setPhase("idle");
    },
    holdGuest(value) {
      takeOverRoll();
      const stops = options.getStretch()?.stops ?? [];
      if (value == null || stops.some((stop) => Math.abs(stop - value) < 1e-6)) {
        if (!guest) return;
        const insertAfter = guest.insertAfter ?? Math.floor(guest.slot);
        guest = null;
        options.onGuest(null);
        const target = Math.max(0, Math.min(Math.max(0, stops.length - 1), insertAfter + 1));
        position = target;
        committed = target;
        velocity = 0;
        options.setKinetics(target, 0);
        options.onIndex(target);
        return;
      }
      let insertAfter = -1;
      for (let index = 0; index < stops.length; index += 1) {
        if ((stops[index] ?? 0) < value) insertAfter = index;
      }
      const shown = position;
      guest = { value, slot: insertAfter + 0.5, run: [value], insertAfter };
      // Keep the face already in the window. The new stop is inserted on the strip,
      // then the reel turns until that stop comes around from the back.
      position = Math.round(shown) > insertAfter ? shown + 1 : shown;
      committed = Math.round(position);
      velocity = 0;
      options.onGuest(guest);
      options.setKinetics(position, 0);
      const count = reelCount();
      const guestIndex = insertAfter + 1;
      const from = mod(Math.round(position), count);
      let delta = guestIndex - from;
      if (delta <= 0) delta += count;
      const inWindow = Math.abs(mod(Math.round(position), count) - guestIndex) <= 1;
      if (inWindow) delta += count;
      const dest = Math.round(position) + delta;
      autoRolling = true;
      guestRoll = true;
      animateTo(dest, options.isReduced() ? 0 : metalRollDurationMs(delta));
    },
    jump(index) {
      takeOverRoll();
      if (pullSpin) return;
      releasePullLatch();
      jumping = true;
      pullSpin = false;
      landingWatch = clearLandingWatch();
      guest = null;
      options.onGuest(null);
      forgetPulledCounts();
      hapticClick();
      const count = options.getCount();
      const target = enabledIndex(index) ? index : nearestEnabledSlot(index);
      const targetMod = mod(target, count);
      const currentMod = mod(position, count);
      let delta = targetMod - currentMod;
      if (delta > count / 2) delta -= count;
      if (delta < -count / 2) delta += count;
      animateTo(position + delta, options.isReduced() ? 0 : 320);
    },
    lever(order) {
      hapticClick();
      takeOverRoll();
      landingWatch = armLandingWatch();
      glideTarget = null;
      flickStop = null;
      pullSpin = true;
      pullClock = true;
      flickReleased = true;
      pullSettled = false;
      pullRestNotified = false;
      pullEcho = 0;
      pullStarted = 0;
      pullElapsedS = 0;
      const roll = options.pullRandom ?? Math.random;
      pullSpeed = pullJitteredSpeed(roll(), options.speedCap);
      alternated = 0;
      setAudioSpin(true);
      const core = options.getCount();
      pullHoldGuest = Boolean(options.pullSame?.() && guest);
      pullTargetFace = (pullHoldGuest || options.pullSame?.())
        ? mod(Math.round(position), reelCount())
        : randomLitFace(core, options.isEnabled, roll());
      if (options.isReduced()) {
        if (!pullHoldGuest && guest?.run?.length) retireExpandedGuest();
        else if (!pullHoldGuest && guest) {
          guest = null;
          options.onGuest(null);
          forgetPulledCounts();
        }
        const target = pullHoldGuest ? Math.round(position) : (pullTargetFace ?? 0);
        camToNotch(target, 0);
        return;
      }
      stop();
      pullOrder = order;
      pullOrigin = position;
      velocity = -pullSpeed;
      cruiseArmed = true;
      setPhase("coast");
      schedule();
    },
    debugState() {
      const owner = pullClock && !pullSettled ? "pull" : phase === "idle" ? "idle" : "finger";
      return { pullClock, pullSettled, owner };
    },
    rollTo(index) {
      if (pullSpin || pullClock) return;
      releasePullLatch();
      takeOverRoll();
      const count = options.getCount();
      if (!(count > 0)) return;
      const picked = enabledIndex(index) ? index : nearestEnabledSlot(index);
      const target = mod(Math.round(picked), count);
      const from = mod(Math.round(position), count);
      const delta = target - from;
      const dest = Math.round(position) + delta;
      if (delta === 0 && Math.abs(position - dest) < 0.0001) return;
      autoRolling = true;
      const begin = () => {
        rollTimer = undefined;
        if (!autoRolling || phase === "drag" || pullClock) return;
        animateTo(dest, options.isReduced() ? 0 : metalRollDurationMs(delta));
      };
      if (options.isReduced()) {
        begin();
        return;
      }
      rollTimer = setTimeout(begin, METAL_ROLL_GRAY_MS);
    },
    rollReverse(index) {
      if (pullSpin || pullClock) return;
      releasePullLatch();
      takeOverRoll();
      const count = options.getCount();
      if (!(count > 0)) return;
      const picked = enabledIndex(index) ? index : nearestEnabledSlot(index);
      const target = mod(Math.round(picked), count);
      const from = mod(Math.round(position), count);
      let delta = target - from;
      if (delta > 0) delta -= count;
      const dest = Math.round(position) + delta;
      if (delta === 0 && Math.abs(position - dest) < 0.0001) return;
      autoRolling = true;
      const begin = () => {
        rollTimer = undefined;
        if (!autoRolling || phase === "drag" || pullClock) return;
        animateTo(dest, options.isReduced() ? 0 : metalRollDurationMs(delta));
      };
      if (options.isReduced()) {
        begin();
        return;
      }
      rollTimer = setTimeout(begin, METAL_ROLL_GRAY_MS);
    },
    cancelRoll() {
      const rolling = autoRolling || rollTimer !== undefined;
      const scripted = phase === "script" && autoRolling;
      takeOverRoll();
      if (!rolling || phase === "drag" || !scripted) return;
      stop();
      velocity = 0;
      const home = committed;
      if (Math.abs(position - home) < 0.001) {
        setPhase("idle");
        options.setKinetics(position, 0);
        return;
      }
      animateTo(home, options.isReduced() ? 0 : metalRollDurationMs(position - home));
    },
    destroy() {
      freewheelVoice.dispose();
      clearHandIdle();
      takeOverRoll();
      pullSpin = false;
      landingWatch = clearLandingWatch();
      setAudioSpin(false);
      clearHold();
      stop();
      drag = null;
      fingerBraking = false;
      holdAim = null;
      fingerTrace = [];
      fingerLastY = null;
      fingerJumpAt = 0;
      restAnchor = null;
      fingerDownAt = 0;
      lastFingerMoveAt = 0;
      fingerDownY = 0;
      lastTravelDir = 0;
      rideKind = null;
      fingerLanded = false;
      spinAtContact = 0;
      setPhase("idle");
    },
  };
}

type DragView = {
  items: { mark: string; detail: string; disabled?: boolean; tint?: string }[];
  bend: number;
  stretching: boolean;
  guest: GuestCount | null;
  centerOverride: { mark: string; detail: string } | null;
  /** Which window this drag belongs to. Omitted views keep the metal tint path. */
  reel?: HaloReel;
};

/** Live face the metal name roller should show while a drag paints between stops. */
export function dragFollowShown(position: number, view: DragView): number {
  const guest = view.guest;
  const projected = guest == null ? position : guest.run?.length ? position : projectGuest(position, guest);
  return projected - view.bend / STOP_DEGREES;
}

function centeredHaloStyle(paint: HaloPaint): CSSProperties {
  return {
    opacity: paint.opacity,
    pointerEvents: "none",
    "--halo": paint.color,
  } as CSSProperties;
}

function applyCenteredHalo(viewport: HTMLElement, paint: HaloPaint) {
  const halo = viewport.querySelector(".reel-halo");
  if (!(halo instanceof HTMLElement)) return;
  halo.style.opacity = String(paint.opacity);
  halo.style.setProperty("--halo", paint.color);
}

/** Move the faces with the finger without waiting on a React render. */
function paintDragFollow(viewport: HTMLElement, position: number, view: DragView, velocity = 0) {
  if (view.stretching || view.items.length === 0) return;
  const shown = dragFollowShown(position, view);
  paintReelWindow(viewport, {
    shown,
    items: view.items,
    devicePixelRatio: window.devicePixelRatio || 1,
    centerOverride: view.centerOverride,
  });
  const tune = getHaloTune();
  applyCenteredHalo(
    viewport,
    reelHaloPaint({
      reel: view.reel ?? "metal",
      shown,
      items: view.items,
      velocity,
      fadeStart: tune.haloFadeStart,
      fullyGone: tune.haloFullyGone,
      gapDimPercent: tune.haloGapDim,
    }),
  );
}

type ReelDebugReel = { position: number; velocity: number; index: number };

type ReelDebugApi = {
  reels: Record<string, ReelDebugReel>;
  setDisabled: (label: string, indices: number[]) => void;
};

declare global {
  interface Window {
    __reelDebug?: ReelDebugApi;
  }
}

function reelDebugOn(): boolean {
  if (typeof window === "undefined") return false;
  if (process.env.NODE_ENV !== "production") return true;
  return new URLSearchParams(window.location.search).get("debug") === "1";
}

export function Reel({
  label,
  items,
  initialIndex,
  spinToken,
  spinOrder,
  guardToken = 0,
  guardIndex = 0,
  rollToken = 0,
  rollIndex = -1,
  reverseToken = 0,
  reverseIndex = -1,
  bendDegrees = 0,
  onIndex,
  onMotion,
  onGestureMotion,
  onCruise,
  onFreeSpin,
  onPieces,
  stretch = null,
  centerPieces = null,
  holdStop = null,
  alternatePullStops = false,
  pullSame = false,
  driveNameDrum = false,
  lampIndex,
  debug = false,
}: {
  label: string;
  items: ReelSymbol[];
  initialIndex: number;
  spinToken: number;
  spinOrder: number;
  guardToken?: number;
  guardIndex?: number;
  /** Bumps when a metal change should roll the count reel. 0 never applies. */
  rollToken?: number;
  /** Count to roll to. Negative cancels a roll that is still running. */
  rollIndex?: number;
  /** Bumps when Edit Mode should rewind this reel to a card face. */
  reverseToken?: number;
  reverseIndex?: number;
  bendDegrees?: number;
  onIndex: (index: number) => void;
  onMotion: (moving: boolean) => void;
  onGestureMotion?: (moving: boolean) => void;
  /** Fast flick or lever pull. A slow drag stays false. */
  onCruise?: (cruising: boolean) => void;
  /** Position while a flick, finger brake, or handle pull is moving this reel. */
  onFreeSpin?: (frame: ReelSpinFrame) => void;
  onPieces?: (pieces: number) => void;
  stretch?: StretchConfig | null;
  centerPieces?: number | null;
  /** Temporary stretched stop shown while Edit Mode holds a saved custom value. */
  holdStop?: number | null;
  /** Weight, during a handle pull, sounds every other stop after the ice. */
  alternatePullStops?: boolean;
  /** Lever pull returns to the face showing when the lever was pulled. */
  pullSame?: boolean;
  /** This is the METAL reel: its scroll turns the name drum. */
  driveNameDrum?: boolean;
  /** Which wheel lamp follows this reel's speed. */
  lampIndex?: number;
  /** ?debug=1 readout. Hidden otherwise. */
  debug?: boolean;
}) {
  const [kinetics, setKinetics] = useState({ position: initialIndex, velocity: 0 });
  const haloTune = useSyncExternalStore(subscribeReelTune, clientHaloTune, () => HALO_TUNE_DEFAULTS);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragView = useRef<DragView>({
    items: [],
    bend: 0,
    stretching: false,
    guest: null,
    centerOverride: null,
    reel: haloReel(label),
  });
  const position = kinetics.position;
  const velocity = kinetics.velocity;
  const engineRef = useRef<Engine | null>(null);
  const debugRef = useRef(debug);
  debugRef.current = debug;
  const [pointerType, setPointerType] = useState("none");
  const [pullState, setPullState] = useState<{
    pullClock: boolean;
    pullSettled: boolean;
    owner: "pull" | "finger" | "idle";
  }>({ pullClock: false, pullSettled: false, owner: "idle" });
  const appliedGuard = useRef(0);
  const appliedRoll = useRef(0);
  const appliedReverse = useRef(0);
  const countRef = useRef(items.length);
  const itemsRef = useRef(items);
  const disabledRef = useRef<Set<number>>(new Set());
  const labelRef = useRef(label);
  const listenerRef = useRef({
    onIndex,
    onMotion,
    onGestureMotion,
    onCruise,
    onFreeSpin,
    onPieces,
    onStretchFrame: (_frame: StretchFrame | null) => {},
    onGuest: (_guest: GuestCount | null) => {},
  });
  const stretchRef = useRef<StretchConfig | null>(stretch);
  const alternateRef = useRef(alternatePullStops);
  alternateRef.current = alternatePullStops;
  const pullSameRef = useRef(pullSame);
  pullSameRef.current = pullSame;
  const lampIndexRef = useRef(lampIndex);
  lampIndexRef.current = lampIndex;
  const kineticsGate = useRef({ raf: 0, pending: null as { position: number; velocity: number } | null });
  const [stretchFrame, setStretchFrame] = useState<StretchFrame | null>(null);
  const [reelMoving, setReelMoving] = useState(false);
  // Live target only. Carrying the previous face through the 200ms fade painted
  // that glow on the next centered stop for ~216ms, including an existing 76.
  const rimOpacity = stretchFrame?.rim.opacity ?? 0;
  const [guestDraw, setGuestDraw] = useState<GuestCount | null>(null);
  itemsRef.current = items;
  stretchRef.current = stretch;
  listenerRef.current.onStretchFrame = setStretchFrame;
  listenerRef.current.onGuest = setGuestDraw;

  useEffect(() => {
    labelRef.current = label;
  }, [label]);

  useEffect(() => {
    countRef.current = items.length;
  }, [items.length]);

  useEffect(() => {
    if (!reelDebugOn()) return;
    const api: ReelDebugApi = (window.__reelDebug ??= {
      reels: {},
      setDisabled(name, indices) {
        window.dispatchEvent(new CustomEvent("reel-debug-disabled", { detail: { name, indices } }));
      },
    });
    const onDisabled = (event: Event) => {
      const detail = (event as CustomEvent<{ name: string; indices: number[] }>).detail;
      if (!detail || detail.name !== labelRef.current) return;
      disabledRef.current = new Set(detail.indices);
    };
    window.addEventListener("reel-debug-disabled", onDisabled);
    return () => {
      window.removeEventListener("reel-debug-disabled", onDisabled);
      delete api.reels[labelRef.current];
    };
  }, []);

  useEffect(() => {
    listenerRef.current.onIndex = onIndex;
    listenerRef.current.onMotion = (moving) => {
      setReelMoving(moving);
      onMotion(moving);
    };
    listenerRef.current.onGestureMotion = onGestureMotion;
    listenerRef.current.onCruise = onCruise;
    listenerRef.current.onFreeSpin = onFreeSpin;
    listenerRef.current.onPieces = onPieces;
  }, [onIndex, onMotion, onGestureMotion, onCruise, onFreeSpin, onPieces]);

  useEffect(() => {
    const gate = kineticsGate.current;
    const publishDebug = (next: number, speed: number) => {
      if (!reelDebugOn()) return;
      const api: ReelDebugApi = (window.__reelDebug ??= {
        reels: {},
        setDisabled(name, indices) {
          window.dispatchEvent(new CustomEvent("reel-debug-disabled", { detail: { name, indices } }));
        },
      });
      const count = itemsRef.current.length;
      const index = count > 0 ? mod(Math.round(next), count) : 0;
      api.reels[labelRef.current] = { position: next, velocity: speed, index };
    };
    const publish = (next: number, speed: number) => {
      setKinetics({ position: next, velocity: speed });
      publishDebug(next, speed);
      const index = lampIndexRef.current;
      if (index !== undefined) setWheelLampSpeed(index, speed);
    };
    const engine = createReelEngine({
      initialIndex,
      setKinetics: publish,
      deferKinetics: (next, speed) => {
        gate.pending = { position: next, velocity: speed };
        publishDebug(next, speed);
        const viewport = viewportRef.current;
        if (viewport) paintDragFollow(viewport, next, dragView.current, speed);
        if (driveNameDrum) {
          const shownNow = dragFollowShown(next, dragView.current);
          publishNameDrum(shownNow, speed);
          noteNameDrumMotion(shownNow);
        }
      },
      flushKinetics: () => {
        if (gate.raf) cancelAnimationFrame(gate.raf);
        gate.raf = 0;
        const pending = gate.pending;
        gate.pending = null;
        if (pending) publish(pending.position, pending.velocity);
      },
      getCount: () => countRef.current,
      onIndex: (index) => listenerRef.current.onIndex(index),
      onMotion: (moving) => listenerRef.current.onMotion(moving),
      onGestureMotion: (moving) => listenerRef.current.onGestureMotion?.(moving),
      onCruise: (cruising) => listenerRef.current.onCruise?.(cruising),
      onFreeSpin: (frame) => listenerRef.current.onFreeSpin?.(frame),
      isReduced: () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      isEnabled: (index) => {
        const list = itemsRef.current;
        const at = mod(index, list.length);
        if (disabledRef.current.has(at)) return false;
        return !list[at]?.disabled;
      },
      getStretch: () => stretchRef.current,
      onPieces: (pieces) => listenerRef.current.onPieces?.(pieces),
      onStretchFrame: (frame) => listenerRef.current.onStretchFrame?.(frame),
      onGuest: (next) => listenerRef.current.onGuest?.(next),
      alternatePullStops: () => alternateRef.current,
      pullSame: () => pullSameRef.current,
      speedCap: REEL_SPEED_CAPS[spinOrder] ?? REEL_SPEED_CAPS[0],
      flickLookahead: true,
    });
    engineRef.current = engine;
    publishDebug(initialIndex, 0);
    return () => {
      if (gate.raf) cancelAnimationFrame(gate.raf);
      gate.raf = 0;
      gate.pending = null;
      engine.destroy();
      const index = lampIndexRef.current;
      if (index !== undefined) setWheelLampSpeed(index, 0);
      if (engineRef.current === engine) engineRef.current = null;
    };
  }, [initialIndex]);

  useEffect(() => {
    if (!debug) return;
    let frame = 0;
    const tick = () => {
      const next = engineRef.current?.debugState();
      if (next) {
        setPullState((current) =>
          current.pullClock === next.pullClock &&
          current.pullSettled === next.pullSettled &&
          current.owner === next.owner
            ? current
            : next,
        );
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [debug]);

  useEffect(() => {
    if (spinToken === 0) return;
    engineRef.current?.lever(spinOrder);
  }, [spinToken, spinOrder]);

  useEffect(() => {
    if (!shouldApplyGuard(guardToken, appliedGuard.current)) return;
    appliedGuard.current = guardToken;
    engineRef.current?.settleGuard(guardIndex);
  }, [guardToken, guardIndex]);

  useEffect(() => {
    if (!shouldApplyGuard(rollToken, appliedRoll.current)) return;
    appliedRoll.current = rollToken;
    if (rollIndex < 0) {
      engineRef.current?.cancelRoll();
      return;
    }
    engineRef.current?.rollTo(rollIndex);
  }, [rollToken, rollIndex]);

  useEffect(() => {
    if (!shouldApplyGuard(reverseToken, appliedReverse.current)) return;
    appliedReverse.current = reverseToken;
    if (reverseIndex < 0) {
      engineRef.current?.cancelRoll();
      return;
    }
    engineRef.current?.rollReverse(reverseIndex);
  }, [reverseToken, reverseIndex]);

  useEffect(() => {
    engineRef.current?.holdGuest(holdStop);
  }, [holdStop]);

  const drawingGuest = Boolean(guestDraw) && !stretchFrame && stretch;
  const viewItems = drawingGuest && guestDraw ? insertGuest(items, guestDraw, stretch?.label) : items;
  const viewPosition =
    drawingGuest && guestDraw
      ? guestDraw.run?.length
        ? position
        : projectGuest(position, guestDraw)
      : position;
  const count = viewItems.length;
  const shown = viewPosition - bendDegrees / STOP_DEGREES;
  const centerOverride =
    !drawingGuest && centerPieces != null ? (stretch?.label?.(centerPieces) ?? countFace(centerPieces)) : null;
  useEffect(() => {
    dragView.current = {
      items: viewItems,
      bend: bendDegrees,
      stretching: stretchFrame != null,
      guest: drawingGuest && guestDraw ? guestDraw : null,
      centerOverride,
      reel: haloReel(label),
    };
  }, [viewItems, bendDegrees, stretchFrame, drawingGuest, guestDraw, centerOverride, label]);
  useLayoutEffect(() => {
    if (!driveNameDrum) return;
    publishNameDrum(shown, velocity);
    noteNameDrumMotion(shown);
  }, [driveNameDrum, shown, velocity]);
  const active = mod(Math.round(viewPosition), count);
  const facing = mod(Math.round(shown), count);
  const activeSymbol = viewItems[active];
  const rolling = Math.abs(velocity) > 1.2;
  const smear = rolling ? Math.min(8, Math.abs(velocity) * 0.16) : 0;
  const halo = reelHaloPaint({
    reel: haloReel(label),
    shown,
    items: viewItems,
    velocity,
    fadeStart: haloTune.haloFadeStart,
    fullyGone: haloTune.haloFullyGone,
    gapDimPercent: haloTune.haloGapDim,
    stretchRows: stretchFrame?.rows ?? null,
    itemHeight: REEL_ITEM_HEIGHT,
    stretchLit: stretch?.isValueEnabled ?? null,
  });
  const runIndex =
    guestDraw?.run?.length && guestDraw.insertAfter != null
      ? Math.round(position) - (guestDraw.insertAfter + 1)
      : -1;
  const runValue = runIndex >= 0 ? guestDraw?.run?.[runIndex] : undefined;
  const guestCenter = guestDraw?.run?.length
    ? (runValue ?? null)
    : guestDraw && stretch
      ? visibleTriple(position, countRows(stretch.stops, guestDraw))[1]
      : null;
  const spoken = stretchFrame ? stretchFrame.centered : guestCenter != null ? guestCenter : centerPieces;
  const spokenFace = spoken != null ? (stretch?.label?.(spoken) ?? countFace(spoken)) : null;
  const valueText = spokenFace
    ? `${spokenFace.mark} ${spokenFace.detail}`
    : activeSymbol
      ? `${activeSymbol.mark} ${activeSymbol.detail}`
      : label;

  return (
    <div className="reel-column" data-testid={`reel-${label.toLowerCase()}`} data-moving={reelMoving ? "true" : "false"}>
      <div className="reel-name">{label}</div>
      {debug ? (
        <p className="reel-debug">
          {`clock ${pullState.pullClock ? "1" : "0"} settled ${pullState.pullSettled ? "1" : "0"} owner ${pullState.owner} ptr ${pointerType}`}
        </p>
      ) : null}
      <div
        role="slider"
        tabIndex={0}
        aria-label={`${label} reel`}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={Math.max(0, count - 1)}
        aria-valuenow={spoken ?? active}
        aria-valuetext={valueText}
        data-count={spoken ?? activeSymbol?.mark ?? ""}
        data-stretching={stretchFrame ? "true" : "false"}
        ref={viewportRef}
        className={
          stretchFrame
            ? "reel-viewport is-stretching"
            : rolling
              ? "reel-viewport is-rolling"
              : "reel-viewport"
        }
        style={{ height: REEL_ITEM_HEIGHT * 3, touchAction: "none" }}
        onPointerDown={(event) => {
          unlockReelClick();
          unlockStretchPops();
          void loadCoastWheelSounds();
          beginReelPointer({
            event,
            host: event.currentTarget,
            engine: engineRef.current,
            add: (type, listener) => window.addEventListener(type, listener as unknown as EventListener),
            remove: (type, listener) => window.removeEventListener(type, listener as unknown as EventListener),
            onType: (type) => {
              if (debugRef.current) setPointerType(type);
            },
          });
        }}
        onKeyDown={(event) => {
          unlockReelClick();
          unlockStretchPops();
          void loadCoastWheelSounds();
          if (event.key === "ArrowDown" || event.key === "ArrowRight") {
            event.preventDefault();
            engineRef.current?.step(1);
          } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
            event.preventDefault();
            engineRef.current?.step(-1);
          } else if (event.key === "Home") {
            event.preventDefault();
            engineRef.current?.jump(0);
          } else if (event.key === "End") {
            event.preventDefault();
            engineRef.current?.jump(count - 1);
          }
        }}
      >
        <div className="reel-drum" style={{ top: REST_DRUM.top, height: REST_DRUM.height }} />
        <div className="reel-drum-band" style={{ top: REST_DRUM.top, height: REST_DRUM.height }}>
        <div className="reel-cylinder" style={{ top: -REST_DRUM.top, height: DRUM_WINDOW, bottom: "auto" }}>
        {stretchFrame
          ? stretchFrame.rows.map((row) => {
              const clip = stretchRowClip(row.screenTop, REEL_ITEM_HEIGHT, stretchFrame.direction, row.role);
              const clipPath =
                clip.clipTop > 0 || clip.clipBottom > 0
                  ? `inset(${clip.clipTop}px 0px ${clip.clipBottom}px 0px)`
                  : undefined;
              return (
              <div
                key={`${row.role}-${row.value}`}
                className="symbol"
                data-stretch-role={row.role}
                style={{
                  height: REEL_ITEM_HEIGHT,
                  zIndex: row.role === "pin" ? 8 : 3,
                  opacity: clip.opacity,
                  background: "#120e0a",
                  clipPath,
                  transform: `translate3d(0, ${row.screenTop}px, 0)`,
                }}
              >
                <div
                  className={row.centered ? "symbol-plate is-active" : "symbol-plate"}
                  style={{
                    opacity: 1,
                    background: "#1a130e",
                  }}
                >
                  <span className="symbol-mark" style={{ color: row.centered ? "var(--melt-digit)" : "#f0e2c4" }}>
                    {(stretch?.label?.(row.value) ?? countFace(row.value)).mark}
                  </span>
                  <span className="symbol-detail">
                    {(stretch?.label?.(row.value) ?? countFace(row.value)).detail}
                  </span>
                  {row.role === "pin" && rimOpacity > 0 ? (
                    <span
                      className="stretch-rim"
                      data-edge={stretchFrame.rim.edge}
                      style={{ opacity: rimOpacity }}
                    />
                  ) : null}
                </div>
              </div>
              );
            })
          : reelWindowRows({
              shown,
              items: viewItems,
              devicePixelRatio: typeof window === "undefined" ? 1 : window.devicePixelRatio || 1,
              centerOverride,
            }).map((row) => {
          const isActive = row.index === facing;
          const override = centerOverride != null && row.offset === 0;
          const mark = row.mark;
          const detail = row.detail;
          const smearY = -Math.sign(velocity) * smear;
          return (
            <div
              key={row.offset}
              className="symbol"
              data-offset={row.offset}
              style={{
                height: REEL_ITEM_HEIGHT,
                transform: `translate3d(0, ${row.y}px, 0) scaleY(${row.scaleY})`,
                filter: smear > 0.4 ? `blur(${smear * 0.22}px)` : undefined,
              }}
            >
              <div
                className={
                  !override && row.disabled
                    ? "symbol-plate is-disabled"
                    : isActive || override
                      ? "symbol-plate is-active"
                      : "symbol-plate"
                }
                style={{
                  filter: `brightness(${row.brightness})`,
                  ...(settledPlateStyle() ?? {}),
                  boxShadow: smear > 0.4 ? `0 ${smearY}px ${smear}px rgba(0, 0, 0, 0.35)` : undefined,
                }}
              >
                <span
                  className="symbol-mark"
                  style={row.disabled && !override ? undefined : { color: row.tint ?? "#f0e2c4" }}
                >
                  {mark}
                </span>
                <span className="symbol-detail">{detail}</span>
              </div>
            </div>
          );
        })}
        </div>
        </div>
        <div
          className="reel-halo"
          aria-hidden="true"
          style={centeredHaloStyle(halo)}
        />
        <div className="reel-drum-shade" style={{ top: REST_DRUM.top, height: REST_DRUM.height }} />
      </div>
    </div>
  );
}
