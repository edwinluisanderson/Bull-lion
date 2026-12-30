"use client";

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

import { SilverNameTag } from "@/components/silver-name-tag";
import { hapticDetent, hapticPressTick } from "@/lib/haptics";
import { lockDialPageScroll, unlockDialPageScroll } from "@/lib/dial-scroll-lock";
import { playKnobPop, playKnobTick } from "@/lib/knob-sound";
import { NIXIE_DIGITS, NIXIE_GLYPH } from "@/lib/nixie";
import {
  GOLD_SETTLE_MS,
  LONG_PRESS_MS,
  PURITY_CROSSFADE_MS,
  PURITY_FACE_HOLD_MS,
  PURITY_RELEASE_BEAT_MS,
  TAP_TRAVEL_PX,
  finePurityStop,
  formatHaggle,
  goldDecimalLabel,
  haggleAngle,
  haggleDialDeadStopPx,
  haggleDialDy,
  haggleLed,
  haggleShuttleMs,
  HAGGLE_DEAD_ZONE_PX,
  purityAngle,
  purityCrossfadeOpacities,
  purityDialSteps,
  purityFaceAlternates,
  purityLed,
  purityPercentLabel,
  purityTurnShowsPercent,
  purityStopAt,
  purityStops,
  stepHaggle,
} from "@/lib/purity-haggle";

const K_GLYPH = "M8.2 23.2V41.4M16.4 29.4 8.2 36.2M11.4 33.6 16.9 41.4";
const PLUS = "M12 27.4v9.6M7.2 32.2h9.6";
const MINUS = "M7.2 32.2h9.6";
const PCT = "M16.4 23.6 7.6 41M9.6 24.6a2.1 2.6 0 1 0 0.01 0zM14.4 34.6a2.1 2.6 0 1 0 0.01 0z";

type Glyph = number | "k" | "+" | "-" | "%" | null;
type KnobKind = "purity" | "haggle";
type CellSpec = { dot: boolean } | { stack: readonly Glyph[]; lit: Glyph; narrow?: boolean };

function glyphPath(g: Exclude<Glyph, null>): string {
  if (typeof g === "number") return NIXIE_GLYPH[g as (typeof NIXIE_DIGITS)[number]];
  return g === "k" ? K_GLYPH : g === "+" ? PLUS : g === "-" ? MINUS : PCT;
}

function Cell({ stack, lit, narrow }: { stack: readonly Glyph[]; lit: Glyph; narrow?: boolean }) {
  const paths = stack
    .filter((g): g is Exclude<Glyph, null> => g !== null)
    .map((g) => ({ key: String(g), d: glyphPath(g), on: g === lit }))
    .sort((a, b) => Number(a.on) - Number(b.on));
  return (
    <span className={narrow ? "mk-cell is-narrow" : "mk-cell"}>
      <svg viewBox="5 21.4 14 21.6" preserveAspectRatio="none" aria-hidden="true">
        {paths.map((p) =>
          p.on ? (
            <g key={p.key}>
              <path className="mk-halo" d={p.d} />
              <path className="mk-wire" d={p.d} />
              <path className="mk-core" d={p.d} />
            </g>
          ) : (
            <path key={p.key} className="mk-ghost" d={p.d} />
          ),
        )}
      </svg>
    </span>
  );
}

function Dot({ lit }: { lit: boolean }) {
  return (
    <span className="mk-dot">
      <svg viewBox="0 0 4 21.6" preserveAspectRatio="none" aria-hidden="true">
        <circle className={lit ? "mk-dot-on" : "mk-dot-off"} cx="2" cy="19.2" r="1.1" />
      </svg>
    </span>
  );
}

function PaneBody({
  cells,
  leds = [],
}: {
  cells: CellSpec[];
  leds?: { pos: "tl"; lit: string; level?: number }[];
}) {
  return (
    <>
      {cells.map((c, i) => ("dot" in c ? <Dot key={i} lit={c.dot} /> : <Cell key={i} stack={c.stack} lit={c.lit} narrow={c.narrow} />))}
      {leds.map((l) => (
        <i
          key={l.pos}
          className="mk-led"
          data-pos={l.pos}
          data-lit={l.lit}
          style={{ "--lvl": l.level ?? 1 } as CSSProperties}
          aria-hidden="true"
        />
      ))}
      <span className="mk-glare" />
    </>
  );
}

export function NixieWindow({
  cells,
  leds = [],
  face,
  settling = false,
  label,
  crossfade,
}: {
  cells: CellSpec[];
  leds?: { pos: "tl"; lit: string; level?: number }[];
  face?: "karat" | "decimal";
  settling?: boolean;
  label: string;
  crossfade?: { cells: CellSpec[]; face?: "karat" | "decimal"; inOpacity: number; outOpacity: number };
}) {
  const faceClass = face === "decimal" ? "mk-pane is-decimal" : face === "karat" ? "mk-pane is-karat" : "mk-pane";
  const incomingClass =
    crossfade?.face === "decimal" ? "mk-pane is-decimal is-crossfade" : crossfade?.face === "karat" ? "mk-pane is-karat is-crossfade" : "mk-pane is-crossfade";
  return (
    <span className="mk-bezel" aria-label={label}>
      <span
        className={settling ? `${faceClass} is-settling` : faceClass}
        data-face={face}
        style={crossfade ? { opacity: crossfade.outOpacity } : undefined}
      >
        <PaneBody cells={cells} />
      </span>
      {crossfade ? (
        <span className={incomingClass} data-face={crossfade.face} style={{ opacity: crossfade.inOpacity }}>
          <PaneBody cells={crossfade.cells} />
        </span>
      ) : null}
      {leds.map((l) => (
        <i
          key={l.pos}
          className="mk-led"
          data-pos={l.pos}
          data-lit={l.lit}
          style={{ "--lvl": l.level ?? 1 } as CSSProperties}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

function cogPath(): string {
  const n = 8;
  const rOuter = 14.6;
  const rInner = 12.4;
  let d = "";
  for (let i = 0; i < n; i += 1) {
    const a0 = ((i - 0.5) / n) * Math.PI * 2;
    const a1 = (i / n) * Math.PI * 2;
    const a2 = ((i + 0.5) / n) * Math.PI * 2;
    const p = (r: number, a: number) => `${(15 + r * Math.sin(a)).toFixed(2)} ${(15 - r * Math.cos(a)).toFixed(2)}`;
    d += `${i === 0 ? "M" : "L"}${p(rInner, a0)} Q${p(rOuter + 1.6, a1 - 0.18)} ${p(rOuter, a1)} Q${p(rOuter + 1.6, a1 + 0.18)} ${p(rInner, a2)} `;
  }
  return `${d}Z`;
}
const COG = cogPath();

export function MeltKnob({
  angle = 0,
  popped = false,
  arc,
  label,
  valueText,
  onPointerDown,
  onKeyDown,
}: {
  angle?: number;
  popped?: boolean;
  arc: KnobKind;
  label: string;
  valueText: string;
  onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
}) {
  const fillId = `mkCogFill-${arc}`;
  return (
    <button
      type="button"
      className="mk-knob-well"
      data-arc={arc}
      aria-label={`${label} ${valueText}`}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
    >
      <span className={popped ? "mk-knob is-popped" : "mk-knob"} style={{ "--mk-angle": `${angle}deg` } as CSSProperties}>
        {popped ? <span className="mk-pop-halo" /> : null}
        <span className="mk-knob-shadow" />
        <svg className="mk-cog" viewBox="0 0 30 30" aria-hidden="true">
          <defs>
            <linearGradient id={fillId} x1="0.2" y1="0" x2="0.8" y2="1">
              <stop offset="0" stopColor="#f6f1e6" />
              <stop offset="0.35" stopColor="#d8d2c6" />
              <stop offset="0.7" stopColor="#8f897e" />
              <stop offset="1" stopColor="#5c564e" />
            </linearGradient>
          </defs>
          <path d={COG} fill={`url(#${fillId})`} stroke="#3e3a34" strokeWidth="0.7" strokeLinejoin="round" />
        </svg>
        <span className="mk-cap" />
        <span className="mk-pointer">
          <i className="mk-dotp" />
        </span>
      </span>
    </button>
  );
}

const DIGITS = NIXIE_DIGITS as readonly Glyph[];
const DIGITS_K = [...NIXIE_DIGITS, "k"] as readonly Glyph[];

export function purityCells(symbol: string, label: string, goldDecimal: boolean, percent = false): CellSpec[] {
  if (symbol === "XAU" && !goldDecimal) {
    const digits = label.replace(/k$/i, "").padStart(2, "0");
    return [
      { dot: false },
      { stack: DIGITS, lit: Number(digits[0]) },
      { stack: DIGITS, lit: Number(digits[1]) },
      { stack: DIGITS_K, lit: "k" },
    ];
  }
  if (percent) {
    const digits = label.replace("%", "").padStart(2, "0");
    return [
      { stack: DIGITS, lit: Number(digits[0]) },
      { stack: DIGITS, lit: Number(digits[1]) },
      { stack: ["%"], lit: "%", narrow: true },
    ];
  }
  const face = symbol === "XAU" && goldDecimal ? goldDecimalLabel(purityStops(symbol).find((s) => s.label === label)?.factor ?? 1) : label;
  const ds = face.replace(".", "").padStart(3, "0").split("").map(Number);
  return [{ dot: true }, { stack: DIGITS, lit: ds[0] ?? 0 }, { stack: DIGITS, lit: ds[1] ?? 0 }, { stack: DIGITS, lit: ds[2] ?? 0 }];
}

function haggleCells(value: number): CellSpec[] {
  const text = formatHaggle(value);
  const sign: Glyph = text.startsWith("-") ? "-" : "+";
  const body = text.slice(1, -1);
  if (body.includes(".")) {
    const [whole, frac] = body.split(".");
    return [
      { stack: ["+", "-"], lit: sign },
      { stack: DIGITS, lit: Number(whole) },
      { dot: true },
      { stack: DIGITS, lit: Number(frac) },
      { stack: ["%"], lit: "%", narrow: true },
    ];
  }
  const padded = body.padStart(2, "0");
  return [
    { stack: ["+", "-"], lit: sign },
    { stack: DIGITS, lit: Number(padded[0]) },
    { stack: DIGITS, lit: Number(padded[1]) },
    { stack: ["%"], lit: "%", narrow: true },
  ];
}

export function MeltControls({
  symbol,
  purity,
  haggle,
  onPurity,
  onHaggle,
}: {
  symbol: string;
  purity: number;
  haggle: number;
  onPurity: (factor: number) => void;
  onHaggle: (value: number) => void;
}) {
  const stops = purityStops(symbol);
  const found = stops.findIndex((entry) => Math.abs(entry.factor - purity) < 1e-9);
  const liveIndex = found < 0 ? stops.length - 1 : found;
  const stop = purityStopAt(symbol, liveIndex);
  const [popped, setPopped] = useState<KnobKind | null>(null);
  const [goldTrack, setGoldTrack] = useState({ symbol, purity, epoch: 0 });
  let goldEpoch = goldTrack.epoch;
  if (goldTrack.symbol !== symbol || goldTrack.purity !== purity) {
    goldEpoch = goldTrack.epoch + 1;
    setGoldTrack({ symbol, purity, epoch: goldEpoch });
  }
  const goldVisit = `${symbol}:${purity}:${goldEpoch}:${popped === "purity" ? "pop" : "idle"}`;
  const alternates = purityFaceAlternates(symbol, stop.factor);
  const turnPercent = purityTurnShowsPercent(symbol, stop.factor);
  void GOLD_SETTLE_MS;
  const [faceVisit, setFaceVisit] = useState(goldVisit);
  const [altFace, setAltFace] = useState(false);
  const [fadeT, setFadeT] = useState<number | null>(null);
  const [fadeToAlt, setFadeToAlt] = useState(false);
  if (faceVisit !== goldVisit) {
    setFaceVisit(goldVisit);
    setAltFace(turnPercent);
    setFadeT(null);
    setFadeToAlt(false);
  }
  const settling = false;
  const hold = useRef<{
    kind: KnobKind;
    pointerId: number;
    startX: number;
    startY: number;
    popY: number;
    originIndex: number;
    originHaggle: number;
    lastStep: number;
    popped: boolean;
    moved: boolean;
    travel: number;
    timer: number;
    shuttle: number;
    dy: number;
    deadZone: number;
    lastY: number;
    node: HTMLButtonElement | null;
  } | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const indexRef = useRef(liveIndex);
  const haggleRef = useRef(haggle);
  const purityRef = useRef(onPurity);
  const haggleSetRef = useRef(onHaggle);
  const symbolRef = useRef(symbol);
  const stopsRef = useRef(stops);
  const purityLiveRef = useRef(purity);
  const purityReleased = useRef(false);
  useEffect(() => {
    indexRef.current = liveIndex;
    haggleRef.current = haggle;
    purityRef.current = onPurity;
    haggleSetRef.current = onHaggle;
    symbolRef.current = symbol;
    stopsRef.current = stops;
    purityLiveRef.current = purity;
  }, [liveIndex, haggle, onPurity, onHaggle, symbol, stops, purity]);

  const tick = () => {
    playKnobTick();
    hapticDetent();
  };

  const stopShuttle = () => {
    const state = hold.current;
    if (!state) return;
    if (state.shuttle) window.clearTimeout(state.shuttle);
    state.shuttle = 0;
  };

  const dialMetrics = (selector: string) => {
    const node = rootRef.current?.querySelector(selector);
    if (!(node instanceof HTMLElement)) return null;
    const box = node.getBoundingClientRect();
    return { top: box.top, height: box.height, deadZone: haggleDialDeadStopPx(box.height) };
  };

  const haggleDialMetrics = () => dialMetrics('[data-arc="haggle"]');
  const purityDialMetrics = () => dialMetrics('[data-arc="purity"]');

  const syncHaggleShuttle = (state: NonNullable<typeof hold.current>, pointerY: number) => {
    const metrics = haggleDialMetrics();
    if (metrics) {
      state.dy = haggleDialDy(pointerY, metrics.top, metrics.height);
      state.deadZone = metrics.deadZone;
    } else {
      state.deadZone = HAGGLE_DEAD_ZONE_PX;
    }
  };

  const runShuttle = () => {
    const state = hold.current;
    if (!state || state.kind !== "haggle" || !state.popped) return;
    const interval = haggleShuttleMs(state.dy, state.deadZone);
    if (interval == null) {
      state.shuttle = 0;
      return;
    }
    const dir: 1 | -1 = state.dy < 0 ? 1 : -1;
    const next = stepHaggle(haggleRef.current, dir);
    if (next !== haggleRef.current) {
      haggleSetRef.current(next);
      tick();
    }
    state.shuttle = window.setTimeout(runShuttle, interval);
  };

  useEffect(() => {
    return () => {
      const state = hold.current;
      if (state) {
        window.clearTimeout(state.timer);
        if (state.shuttle) window.clearTimeout(state.shuttle);
      }
      unlockDialPageScroll();
    };
  }, []);

  useEffect(() => {
    if (popped === "purity") {
      purityReleased.current = true;
      return;
    }
    if (!alternates) return;
    const delay = purityReleased.current ? PURITY_RELEASE_BEAT_MS : 0;
    purityReleased.current = false;
    let holdTimer = 0;
    let frame = 0;
    let fadeStart = 0;
    let cancelled = false;
    const startFade = (toAlt: boolean) => {
      fadeStart = performance.now();
      setFadeToAlt(toAlt);
      setFadeT(0);
      const tick = (now: number) => {
        if (cancelled) return;
        const t = Math.min(1, (now - fadeStart) / PURITY_CROSSFADE_MS);
        setFadeT(t);
        if (t < 1) {
          frame = window.requestAnimationFrame(tick);
          return;
        }
        setAltFace(toAlt);
        setFadeT(null);
        holdTimer = window.setTimeout(() => startFade(!toAlt), PURITY_FACE_HOLD_MS);
      };
      frame = window.requestAnimationFrame(tick);
    };
    const firstToAlt = symbol === "XAU";
    holdTimer = window.setTimeout(() => startFade(firstToAlt), delay);
    return () => {
      cancelled = true;
      window.clearTimeout(holdTimer);
      window.cancelAnimationFrame(frame);
    };
  }, [alternates, popped, goldVisit, symbol]);

  const lift = (kind: KnobKind) => {
    setPopped(kind);
    playKnobPop();
    hapticPressTick();
    lockDialPageScroll();
    if (hold.current) {
      hold.current.popped = true;
      hold.current.popY = hold.current.startY + (hold.current.dy || 0);
      try {
        hold.current.node?.setPointerCapture(hold.current.pointerId);
      } catch {
        /* The pointer may already be gone. */
      }
      if (kind === "haggle") {
        syncHaggleShuttle(hold.current, hold.current.lastY);
        stopShuttle();
        hold.current.shuttle = window.setTimeout(runShuttle, haggleShuttleMs(hold.current.dy, hold.current.deadZone) ?? 0);
      }
    }
  };

  const move = (event: globalThis.PointerEvent) => {
    const state = hold.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const dy = event.clientY - state.startY;
    const dx = event.clientX - state.startX;
    state.lastY = event.clientY;
    state.dy = event.clientY - (state.popped ? state.popY : state.startY);
    if (state.kind === "haggle") syncHaggleShuttle(state, event.clientY);
    if (state.kind === "purity") {
      const metrics = purityDialMetrics();
      if (metrics) {
        state.dy = haggleDialDy(event.clientY, metrics.top, metrics.height);
        state.deadZone = metrics.deadZone;
      }
    }
    state.travel = Math.hypot(dx, dy);
    if (state.travel > TAP_TRAVEL_PX) state.moved = true;
    if (!state.popped) {
      if (event.pointerType === "mouse" && Math.abs(dy) > 4) {
        window.clearTimeout(state.timer);
        lift(state.kind);
      } else if (event.pointerType !== "mouse" && state.travel > TAP_TRAVEL_PX) {
        window.clearTimeout(state.timer);
        finishHold();
        return;
      } else {
        return;
      }
    }
    event.preventDefault();
    if (state.kind === "haggle") {
      const interval = haggleShuttleMs(state.dy, state.deadZone);
      if (interval == null) {
        stopShuttle();
        return;
      }
      if (!state.shuttle) state.shuttle = window.setTimeout(runShuttle, interval);
      return;
    }
    const steps = purityDialSteps(state.dy, state.deadZone);
    if (steps === state.lastStep) return;
    state.lastStep = steps;
    const next = Math.max(0, Math.min(stopsRef.current.length - 1, state.originIndex + steps));
    if (next !== indexRef.current) {
      purityRef.current(purityStopAt(symbolRef.current, next).factor);
      tick();
    }
  };

  const finishHold = () => {
    const state = hold.current;
    if (!state) return;
    window.clearTimeout(state.timer);
    if (state.shuttle) window.clearTimeout(state.shuttle);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", onCancel);
    window.removeEventListener("blur", onBlur);
    unlockDialPageScroll();
    hold.current = null;
    setPopped(null);
  };

  const resetIfIdleTap = (kind: KnobKind) => {
    if (kind === "haggle") {
      if (Math.abs(haggleRef.current) < 1e-9) return;
      haggleSetRef.current(0);
      tick();
      return;
    }
    const fine = finePurityStop(symbolRef.current).factor;
    if (Math.abs(purityLiveRef.current - fine) < 1e-9) return;
    purityRef.current(fine);
    tick();
  };

  const up = (event: globalThis.PointerEvent) => {
    const state = hold.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const tapped = !state.popped && !state.moved && state.travel <= TAP_TRAVEL_PX;
    const kind = state.kind;
    finishHold();
    if (tapped) resetIfIdleTap(kind);
  };

  const onCancel = (event: globalThis.PointerEvent) => {
    const state = hold.current;
    if (!state || state.pointerId !== event.pointerId) return;
    finishHold();
  };

  const onBlur = () => {
    if (!hold.current) return;
    finishHold();
  };

  const beginHold = (kind: KnobKind, event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    const current = hold.current;
    if (current) {
      window.clearTimeout(current.timer);
      if (current.shuttle) window.clearTimeout(current.shuttle);
    }
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("blur", onBlur);
    const timer = window.setTimeout(() => {
      if (!hold.current || hold.current.kind !== kind) return;
      lift(kind);
    }, LONG_PRESS_MS);
    hold.current = {
      kind,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      popY: event.clientY,
      originIndex: liveIndex,
      originHaggle: haggle,
      lastStep: 0,
      popped: false,
      moved: false,
      travel: 0,
      timer,
      shuttle: 0,
      dy: 0,
      deadZone: HAGGLE_DEAD_ZONE_PX,
      lastY: event.clientY,
      node: event.currentTarget,
    };
  };

  const onKeyDown = (kind: KnobKind) => (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowUp" || event.key === "ArrowRight") {
      event.preventDefault();
      if (kind === "purity") onPurity(purityStopAt(symbol, Math.min(stops.length - 1, liveIndex + 1)).factor);
      else onHaggle(stepHaggle(haggle, 1));
      tick();
    } else if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
      event.preventDefault();
      if (kind === "purity") onPurity(purityStopAt(symbol, Math.max(0, liveIndex - 1)).factor);
      else onHaggle(stepHaggle(haggle, -1));
      tick();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      if (kind === "haggle") onHaggle(event.key === "End" ? 30 : 0);
      else onPurity(event.key === "End" ? purityStopAt(symbol, 0).factor : finePurityStop(symbol).factor);
      tick();
    }
  };

  const showingGoldDecimal = symbol === "XAU" && fadeT == null && altFace;
  const percentLabel = purityPercentLabel(symbol, stop.factor);
  const fade = fadeT == null ? null : purityCrossfadeOpacities(fadeT);
  const primaryLabel = stop.label;
  const altLabel = symbol === "XAU" ? goldDecimalLabel(stop.factor) : (percentLabel ?? stop.label);
  const visibleAlt = fadeT == null ? altFace : fadeToAlt;
  const purityLabelText =
    fadeT != null
      ? symbol === "XAU"
        ? primaryLabel
        : altFace
          ? altLabel
          : primaryLabel
      : visibleAlt
        ? altLabel
        : primaryLabel;
  const primaryCells = purityCells(symbol, stop.label, false, false);
  const altCells = purityCells(symbol, percentLabel ?? stop.label, symbol === "XAU", percentLabel != null);
  const baseAlt = fadeT == null ? altFace : !fadeToAlt;
  const haggleLamp = haggleLed(haggle);

  return (
    <div
      ref={rootRef}
      className="melt-controls"
      data-purity={stop.label}
      data-haggle={formatHaggle(haggle)}
      data-purity-face={symbol === "XAU" ? (showingGoldDecimal && fadeT == null ? "decimal" : "karat") : "fineness"}
    >
      <div className="mk-unit" data-unit="purity">
        <NixieWindow
          cells={baseAlt ? altCells : primaryCells}
          leds={[{ pos: "tl", lit: purityLed(symbol, stop.factor) }]}
          face={symbol === "XAU" ? (baseAlt ? "decimal" : "karat") : undefined}
          settling={symbol === "XAU" && settling}
          label={`Purity ${purityLabelText}`}
          crossfade={
            fade
              ? {
                  cells: fadeToAlt ? altCells : primaryCells,
                  face: symbol === "XAU" ? (fadeToAlt ? "decimal" : "karat") : undefined,
                  inOpacity: fade.inOpacity,
                  outOpacity: fade.outOpacity,
                }
              : undefined
          }
        />
        <MeltKnob
          arc="purity"
          angle={purityAngle(symbol, stop.factor)}
          popped={popped === "purity"}
          label="Purity knob"
          valueText={stop.label}
          onPointerDown={(event) => beginHold("purity", event)}
          onKeyDown={onKeyDown("purity")}
        />
        <SilverNameTag className="gauge-nameplate mk-unit-tag" label="Purity" />
      </div>
      <div className="mk-unit" data-unit="haggle">
        <NixieWindow
          cells={haggleCells(haggle)}
          leds={[{ pos: "tl", lit: haggleLamp.lit, level: haggleLamp.level }]}
          label={`Haggle ${formatHaggle(haggle)}`}
        />
        <MeltKnob
          arc="haggle"
          angle={haggleAngle(haggle)}
          popped={popped === "haggle"}
          label="Haggle knob"
          valueText={formatHaggle(haggle)}
          onPointerDown={(event) => beginHold("haggle", event)}
          onKeyDown={onKeyDown("haggle")}
        />
        <SilverNameTag className="gauge-nameplate mk-unit-tag" label="Haggle" />
      </div>
    </div>
  );
}
