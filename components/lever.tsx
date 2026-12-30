"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { blurVeilBlocks, subscribeBlurVeil } from "@/components/blur-veil";
import { pullStage, stageBendDegrees, type PullStage } from "@/lib/drum";
import {
  LEVER_PULL_MS,
  LEVER_RETURN_MS,
  armPose,
  legendRoll,
  leverReturnCurve,
  pullArmHidden,
  pullBallScale,
  pullBallShadow,
  ratchetTooth,
} from "@/lib/lever-motion";
import { leverRelease, leverTick } from "@/lib/lever-sound";
import { onPinchRelease } from "@/lib/pinch-zoom";
import { PULL_RING_PAD_PX, pullBallReelClip, pullReelCutPx } from "@/lib/pull-cut";
import { PULL_OPTICAL_NUDGE, PULL_WORD_PATH, PULL_WORD_SCALE } from "@/lib/pull-word";
import { BALL_LEGEND_PX, BALL_SAVE_SPIN_MS, BALL_SPIN_MS, ballSpinToPull, ballSpinToSave, drawBallLegend, type BallSpinState } from "@/lib/ball-spin";
import { unlockReelClick, reelSnap } from "@/lib/reel-click";
import { armSpinOverlay } from "@/lib/spin-overlay";

export function PullBall({
  onCommit,
  onBend,
  saveMode = false,
  legendSave = false,
}: {
  onCommit: () => void;
  onBend: (degrees: number) => void;
  saveMode?: boolean;
  legendSave?: boolean;
}) {
  /** Ball progress, 0 at rest to 1 at the bottom. Dips below 0 during the return bounce. */
  const [progress, setProgress] = useState(0);
  const [throwPx, setThrowPx] = useState(1);
  const [midlineGap, setMidlineGap] = useState(0);
  const [motion, setMotion] = useState<"rest" | "drag" | "return">("rest");
  const [stageAttr, setStageAttr] = useState<PullStage>("a");
  const [reelCut, setReelCut] = useState(0);
  const ballRef = useRef<HTMLButtonElement>(null);
  const throwRef = useRef(1);
  const originY = useRef<number | null>(null);
  const travelRef = useRef(0);
  const stageRef = useRef<PullStage>("a");
  const committed = useRef(false);
  const dragged = useRef(false);
  const frame = useRef(0);
  const toothRef = useRef(0);

  function reduced() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function measureThrow() {
    const ball = ballRef.current;
    const playfield = ball?.closest(".playfield");
    const frame = playfield?.querySelector(".window-frame");
    const wheel = playfield?.querySelector(".reel-viewport");
    if (!ball || !frame || !wheel) return throwRef.current;
    const ballBox = ball.getBoundingClientRect();
    const frameBox = frame.getBoundingClientRect();
    const wheelBox = wheel.getBoundingClientRect();
    const shift = travelRef.current * throwRef.current;
    const restTop = ballBox.top - shift;
    const distance = frameBox.bottom - (restTop + ballBox.height);
    const gapNow = wheelBox.top + wheelBox.height / 2 - (restTop + ballBox.height / 2);
    // MOCKUP (compact): cap the throw at ratio x arm length so a shorter arm keeps the same swing shape.
    const ratio = parseFloat(getComputedStyle(ball).getPropertyValue("--pull-throw-ratio"));
    const next = Math.max(1, Number.isFinite(ratio) && ratio > 0 ? Math.min(distance, ratio * gapNow) : distance);
    throwRef.current = next;
    setThrowPx(next);
    setMidlineGap(gapNow);
    return next;
  }

  function measureReelCut() {
    const ball = ballRef.current;
    const playfield = ball?.closest(".playfield");
    const views = playfield?.querySelectorAll(".reel-viewport");
    const stack = views && views.length > 0 ? views[views.length - 1] : null;
    if (!ball || !stack) return;
    const ballBox = ball.getBoundingClientRect();
    const reelRight = stack.getBoundingClientRect().right;
    const cut = pullReelCutPx(ballBox.left - PULL_RING_PAD_PX, reelRight);
    setReelCut((current) => (current === cut ? current : cut));
  }

  function setTravelValue(next: number) {
    const clamped = Math.min(1, Math.max(0, next));
    travelRef.current = clamped;
    setProgress(clamped);
    return clamped;
  }

  function dragTo(next: number) {
    const reached = pullStage(setTravelValue(next));
    noteRatchet(travelRef.current);
    onBend(reached === "c" ? 0 : stageBendDegrees(travelRef.current));
    noteStage(reached);
  }

  function noteRatchet(travel: number) {
    const tooth = ratchetTooth(travel);
    if (tooth > toothRef.current) leverTick();
    toothRef.current = Math.max(toothRef.current, tooth);
  }

  function noteStage(stage: PullStage) {
    const previous = stageRef.current;
    if (stage === previous) return;
    if (previous === "a" && (stage === "b" || stage === "c")) reelSnap();
    stageRef.current = stage;
    setStageAttr(stage);
    if (stage === "c" && dragged.current) commitSpin();
  }

  function commitSpin() {
    if (committed.current) return;
    committed.current = true;
    onBend(0);
    leverRelease();
    onCommit();
    if (saveModeRef.current) beginSaveSpin();
  }

  function stopFrame() {
    if (frame.current) cancelAnimationFrame(frame.current);
    frame.current = 0;
  }

  function settleAtRest() {
    stageRef.current = "a";
    setStageAttr("a");
    committed.current = false;
    toothRef.current = 0;
    setMotion("rest");
  }

  function glideHome(afterCommit: boolean) {
    if (saveSpinHold.current) {
      pendingHome.current = afterCommit;
      return;
    }
    stopFrame();
    const from = travelRef.current;
    const fromBend = afterCommit ? 0 : stageBendDegrees(from);
    const duration = reduced() ? 0 : LEVER_RETURN_MS;
    setMotion("return");
    let start = 0;
    const step = (now: number) => {
      if (start === 0) start = now;
      const t = duration === 0 ? 1 : Math.min(1, (now - start) / duration);
      const left = leverReturnCurve(t);
      setTravelValue(from * left);
      setProgress(from * left);
      onBend(fromBend * Math.max(0, left));
      if (t < 1) {
        frame.current = requestAnimationFrame(step);
        return;
      }
      setProgress(0);
      settleAtRest();
    };
    frame.current = requestAnimationFrame(step);
  }

  useLayoutEffect(() => {
    const measure = () => {
      measureThrow();
      measureReelCut();
    };
    measure();
    const playfield = ballRef.current?.closest(".playfield");
    const observer = new ResizeObserver(measure);
    if (playfield) observer.observe(playfield);
    const stage = playfield?.querySelector(".reel-stage");
    if (stage) observer.observe(stage);
    if (ballRef.current) observer.observe(ballRef.current);
    window.addEventListener("resize", measure);
    const fonts = document.fonts;
    void fonts?.ready.then(measure);
    const frame = requestAnimationFrame(measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      cancelAnimationFrame(frame);
    };
  }, []);

  function fullPull() {
    unlockReelClick();
    armSpinOverlay();
    if (committed.current) return;
    dragged.current = false;
    measureThrow();
    if (reduced()) {
      commitSpin();
      committed.current = false;
      stageRef.current = "a";
      setTravelValue(0);
      setMotion("rest");
      return;
    }
    stopFrame();
    setMotion("drag");
    let start = 0;
    const step = (now: number) => {
      if (start === 0) start = now;
      const t = Math.min(1, (now - start) / LEVER_PULL_MS);
      dragTo(t);
      if (t >= 1) {
        commitSpin();
        glideHome(true);
        return;
      }
      frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }

  const reelClip = pullBallReelClip(reelCut);
  const drop = progress * throwPx;
  const gap = Math.max(1, midlineGap);
  const arm = armPose(gap, drop);
  const legendRef = useRef<HTMLCanvasElement>(null);
  const blueRef = useRef<HTMLSpanElement>(null);
  const spinRef = useRef<BallSpinState>(ballSpinToSave(0));
  const saveModeRef = useRef(saveMode);
  const legendSaveRef = useRef(legendSave);
  const spinFrame = useRef(0);
  const saveSpinHold = useRef(false);
  const pendingHome = useRef<boolean | null>(null);
  const spinningRef = useRef(false);

  function paintLegend(state: BallSpinState, rollProgress: number) {
    const canvas = legendRef.current;
    if (!canvas) return;
    drawBallLegend(canvas, {
      spin: state.spin,
      blur: state.blur,
      roll: rollProgress,
      pullAlpha: state.pullAlpha,
      saveAlpha: state.saveAlpha,
      pullLon: state.pullLon,
      saveLon: state.saveLon,
    });
    if (blueRef.current) blueRef.current.style.opacity = String(state.blue);
    const ball = ballRef.current;
    if (ball) {
      const rolled = legendRoll(rollProgress);
      ball.setAttribute("data-ball-word", state.word);
      ball.setAttribute("data-ball-spin", spinningRef.current ? "true" : "false");
      ball.setAttribute("data-ball-roll", rollProgress.toFixed(4));
      ball.setAttribute("data-ball-shift", rolled.shift.toFixed(2));
      ball.setAttribute("data-ball-scale-y", rolled.scaleY.toFixed(4));
    }
  }

  function runSpin(toSave: boolean, duration = BALL_SPIN_MS, done?: () => void) {
    window.cancelAnimationFrame(spinFrame.current);
    if (reduced()) {
      const state = toSave ? ballSpinToSave(1) : ballSpinToPull(1);
      spinRef.current = state;
      spinningRef.current = false;
      paintLegend(state, travelRef.current);
      done?.();
      return;
    }
    spinningRef.current = true;
    const startState = toSave ? ballSpinToSave(0) : ballSpinToPull(0);
    spinRef.current = startState;
    paintLegend(startState, travelRef.current);
    let started = 0;
    let sawBlank = false;
    const tick = (now: number) => {
      if (started === 0) started = now;
      const t = Math.min(1, (now - started) / duration);
      const state = toSave ? ballSpinToSave(t) : ballSpinToPull(t);
      if (state.word === "") sawBlank = true;
      if (!sawBlank && state.word !== "" && state.word !== startState.word) {
        const blankAt = 0.45;
        const blank = toSave ? ballSpinToSave(blankAt) : ballSpinToPull(blankAt);
        sawBlank = true;
        spinRef.current = blank;
        paintLegend(blank, travelRef.current);
        spinFrame.current = window.requestAnimationFrame(tick);
        return;
      }
      spinRef.current = state;
      if (t >= 1) spinningRef.current = false;
      paintLegend(state, travelRef.current);
      if (t < 1) spinFrame.current = window.requestAnimationFrame(tick);
      else done?.();
    };
    spinFrame.current = window.requestAnimationFrame(tick);
  }

  function beginSaveSpin() {
    if (saveSpinHold.current || spinRef.current.word === "PULL") return;
    saveSpinHold.current = true;
    runSpin(false, BALL_SAVE_SPIN_MS, () => {
      saveSpinHold.current = false;
      const home = pendingHome.current;
      pendingHome.current = null;
      if (home !== null) glideHome(home);
    });
  }

  useEffect(() => {
    const canvas = legendRef.current;
    if (canvas) {
      canvas.width = BALL_LEGEND_PX;
      canvas.height = BALL_LEGEND_PX;
    }
    ballRef.current?.setAttribute("data-ball-word", "PULL");
    ballRef.current?.setAttribute("data-ball-spin", "false");
    if (blueRef.current) blueRef.current.style.opacity = "0";
    paintLegend(spinRef.current, progress);
    return () => window.cancelAnimationFrame(spinFrame.current);
    // Rest pose only. Later frames are painted by the spin and the lever roll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (spinningRef.current) return;
    paintLegend(spinRef.current, progress);
  }, [progress]);

  useEffect(() => {
    saveModeRef.current = saveMode;
  }, [saveMode]);

  useEffect(() => {
    const wasLegend = legendSaveRef.current;
    legendSaveRef.current = legendSave;
    if (!wasLegend && legendSave) runSpin(true);
    else if (wasLegend && !legendSave && !saveModeRef.current && spinRef.current.word !== "PULL") runSpin(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legendSave]);

  const collarSide = arm.scaleY >= 0 ? 1 : -1;
  const collarReach = Math.abs(arm.scaleY);

  return (
    <>
      <div className="pull-rig" aria-hidden="true" style={{ ["--pull-gap" as string]: `${gap}px` }}>
        <span className="pull-mount">
          <i data-rivet="t" />
          <i data-rivet="b" />
        </span>
        <span className="pull-drum" style={{ ["--rib-shift" as string]: `${arm.ribShift.toFixed(2)}px` }} />
        <span
          className="pull-arm"
          style={{
            transform: `translateX(-50%) scaleY(${arm.scaleY.toFixed(4)})`,
            opacity: pullArmHidden(arm.scaleY, gap) ? 0 : 1,
          }}
        >
          <span className="pull-arm-glint" style={{ opacity: 0.55 + 0.45 * arm.toward }} />
        </span>
        <span className="pull-cap" />
      </div>
      <div className="pull-handle" style={{ transform: `translate3d(0, ${drop}px, 0)` }}>
        <span
          className="pull-collar"
          aria-hidden="true"
          style={{
            transform: `translate(-50%, -50%) translateY(${(collarSide * 25 * collarReach).toFixed(2)}px) scaleY(${Math.max(0.3, collarReach).toFixed(3)})`,
            opacity: collarReach < 0.12 ? 0 : 1,
          }}
        />
        <button
          ref={ballRef}
          type="button"
          className={`pull-ball is-${motion}${saveMode ? " is-save" : ""}`}
          aria-label={saveMode ? "Pull SAVE to update this card" : "Pull the ball to spin all three reels"}
          data-save={saveMode ? "true" : "false"}
          data-stage={stageAttr}
          data-throw={Math.round(throwPx)}
          data-reel-cut={reelCut}
          style={{
            transform: `scale(${pullBallScale(progress).toFixed(4)})`,
            ...(motion === "rest" ? {} : { boxShadow: pullBallShadow(progress) }),
          }}
          onPointerDown={(event) => {
            if (blurVeilBlocks()) return;
            if (event.button !== 0) return;
            if (event.cancelable) event.preventDefault();
            unlockReelClick();
            armSpinOverlay();
            stopFrame();
            measureThrow();
            measureReelCut();
            originY.current = event.clientY;
            dragged.current = false;
            setMotion("drag");
            const pointerId = event.pointerId;
            const ball = event.currentTarget;
            try {
              ball.setPointerCapture(pointerId);
            } catch {
              /* Capture is optional. The window listeners still follow the finger. */
            }
            let stopPinch = () => {};
            let stopVeilWatch = () => {};
            let closed = false;
            const endPull = (pinch: boolean) => {
              if (closed) return;
              closed = true;
              stopVeilWatch();
              stopPinch();
              window.removeEventListener("pointermove", onMove);
              window.removeEventListener("pointerup", onUp);
              window.removeEventListener("pointercancel", onUp);
              try {
                ball.releasePointerCapture(pointerId);
              } catch {
                /* The pointer is already gone. */
              }
              originY.current = null;
              if (pinch) dragged.current = false;
              if (travelRef.current > 0) glideHome(committed.current);
              else setMotion("rest");
            };
            // The veil swallows pointerup. Snap to rest here, instead of waiting for that event.
            const restFromVeil = () => {
              stopFrame();
              setTravelValue(0);
              onBend(0);
              settleAtRest();
              endPull(false);
            };
            stopVeilWatch = subscribeBlurVeil(() => {
              if (blurVeilBlocks()) restFromVeil();
            });
            const onMove = (move: PointerEvent) => {
              if (blurVeilBlocks()) {
                restFromVeil();
                return;
              }
              if (move.pointerId !== pointerId || originY.current === null) return;
              if (move.cancelable) move.preventDefault();
              const dy = move.clientY - originY.current;
              if (dy > 6) dragged.current = true;
              dragTo(dy / throwRef.current);
            };
            const onUp = (up: PointerEvent) => {
              if (up.pointerId !== pointerId) return;
              endPull(false);
            };
            stopPinch = onPinchRelease(() => endPull(true));
            window.addEventListener("pointermove", onMove);
            window.addEventListener("pointerup", onUp);
            window.addEventListener("pointercancel", onUp);
          }}
          onKeyDown={(event) => {
            if (blurVeilBlocks()) return;
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            fullPull();
          }}
        >
          <span className="pull-ball-hit" aria-hidden="true" style={reelClip ? { clipPath: reelClip } : undefined} />
          <span ref={blueRef} className="pull-ball-blue" aria-hidden="true" />
          <canvas ref={legendRef} className="pull-ball-legend" width={BALL_LEGEND_PX} height={BALL_LEGEND_PX} aria-hidden="true" />
          <svg className="pull-word" viewBox="0 0 100 100" aria-hidden="true" style={{ display: "none" }}>
            <clipPath id="pull-legend-clip">
              <circle cx="50" cy="50" r="48" />
            </clipPath>
            <g clipPath="url(#pull-legend-clip)">
              <path id="save-word-arc" d="M 7 64 Q 50 30 93 64" fill="none" />
              <text
                className="save-word"
                fill="url(#pull-legend-ink)"
                stroke="#021a1c"
                strokeWidth="6"
                strokeLinejoin="round"
                paintOrder="stroke fill"
                fontFamily="Cinzel, Palatino, serif"
                fontWeight="700"
                fontSize="29"
                letterSpacing="0.4"
              >
                <textPath href="#save-word-arc" startOffset="50%" textAnchor="middle">
                  SAVE
                </textPath>
              </text>
              <g transform={`translate(${50 + PULL_OPTICAL_NUDGE} 51) scale(${PULL_WORD_SCALE}) translate(-50 -50)`}>
                <path d={PULL_WORD_PATH} fill="none" fillRule="nonzero" />
              </g>
            </g>
          </svg>
          <span className="pull-gloss" aria-hidden="true" />
        </button>
      </div>
    </>
  );
}
