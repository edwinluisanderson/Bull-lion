"use client";

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

import { SilverNameTag } from "@/components/silver-name-tag";
import { hapticDetent, hapticPressTick } from "@/lib/haptics";
import { lockDialPageScroll, unlockDialPageScroll } from "@/lib/dial-scroll-lock";
import { playKnobPop, playKnobTick } from "@/lib/knob-sound";
import { NIXIE_DIGITS, NIXIE_GLYPH } from "@/lib/nixie";
import {
  DOUBLE_TAP_MS,
  LONG_PRESS_MS,
  SLIDE_PX_PER_STOP,
  finePurityStop,
  formatHaggle,
  haggleAngle,
  haggleGlow,
  purityAngle,
  purityGlow,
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

export function NixieWindow({
  cells,
  glow = "none",
  label,
}: {
  cells: CellSpec[];
  glow?: "green" | "red" | "none";
  label: string;
}) {
  return (
    <span className="mk-bezel" aria-label={label}>
      <span className="mk-pane" data-glow={glow}>
        {cells.map((c, i) => ("dot" in c ? <Dot key={i} lit={c.dot} /> : <Cell key={i} stack={c.stack} lit={c.lit} narrow={c.narrow} />))}
        <span className="mk-edge-glow" />
        <span className="mk-glare" />
      </span>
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
      <span className="mk-arc-glow" />
      <span className="mk-arc-groove" />
      <span className="mk-arc" />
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

function purityCells(symbol: string, label: string): CellSpec[] {
  if (symbol === "XAU") {
    const digits = label.replace(/k$/i, "").padStart(2, "0");
    return [
      { dot: false },
      { stack: DIGITS, lit: Number(digits[0]) },
      { stack: DIGITS, lit: Number(digits[1]) },
      { stack: DIGITS_K, lit: "k" },
    ];
  }
  const ds = label.replace(".", "").padStart(3, "0").split("").map(Number);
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

function walkHaggle(origin: number, steps: number): number {
  let next = origin;
  const dir: 1 | -1 = steps >= 0 ? 1 : -1;
  for (let i = 0; i < Math.abs(steps); i += 1) next = stepHaggle(next, dir);
  return next;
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
  const hold = useRef<{
    kind: KnobKind;
    pointerId: number;
    startY: number;
    originIndex: number;
    originHaggle: number;
    lastStep: number;
    popped: boolean;
    moved: boolean;
    timer: number;
  } | null>(null);
  const tap = useRef<{ kind: KnobKind; at: number } | null>(null);
  const indexRef = useRef(liveIndex);
  const haggleRef = useRef(haggle);
  const purityRef = useRef(onPurity);
  const haggleSetRef = useRef(onHaggle);
  const symbolRef = useRef(symbol);
  const stopsRef = useRef(stops);
  useEffect(() => {
    indexRef.current = liveIndex;
    haggleRef.current = haggle;
    purityRef.current = onPurity;
    haggleSetRef.current = onHaggle;
    symbolRef.current = symbol;
    stopsRef.current = stops;
  }, [liveIndex, haggle, onPurity, onHaggle, symbol, stops]);

  const tick = () => {
    playKnobTick();
    hapticDetent();
  };

  useEffect(() => {
    return () => {
      unlockDialPageScroll();
    };
  }, []);

  const lift = (kind: KnobKind) => {
    setPopped(kind);
    playKnobPop();
    hapticPressTick();
  };

  const move = (event: globalThis.PointerEvent) => {
    const state = hold.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const dy = event.clientY - state.startY;
    if (Math.abs(dy) > 6) state.moved = true;
    if (!state.popped) {
      if (event.pointerType === "mouse" && Math.abs(dy) > 4) {
        window.clearTimeout(state.timer);
        state.popped = true;
        lift(state.kind);
      } else {
        return;
      }
    }
    event.preventDefault();
    const steps = Math.round(-dy / SLIDE_PX_PER_STOP);
    if (steps === state.lastStep) return;
    state.lastStep = steps;
    if (state.kind === "purity") {
      const next = Math.max(0, Math.min(stopsRef.current.length - 1, state.originIndex + steps));
      if (next !== indexRef.current) {
        purityRef.current(purityStopAt(symbolRef.current, next).factor);
        tick();
      }
    } else {
      const next = walkHaggle(state.originHaggle, steps);
      if (next !== haggleRef.current) {
        haggleSetRef.current(next);
        tick();
      }
    }
  };
  const up = (event: globalThis.PointerEvent) => {
    const state = hold.current;
    if (!state || state.pointerId !== event.pointerId) return;
    window.clearTimeout(state.timer);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
    unlockDialPageScroll();
    const tapped = !state.popped && !state.moved;
    hold.current = null;
    setPopped(null);
    if (!tapped) {
      tap.current = null;
      return;
    }
    const now = event.timeStamp;
    if (tap.current && tap.current.kind === state.kind && now - tap.current.at <= DOUBLE_TAP_MS) {
      tap.current = null;
      if (state.kind === "haggle") haggleSetRef.current(0);
      else purityRef.current(finePurityStop(symbolRef.current).factor);
      tick();
      return;
    }
    tap.current = { kind: state.kind, at: now };
  };

  const beginHold = (kind: KnobKind, event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const current = hold.current;
    if (current) window.clearTimeout(current.timer);
    lockDialPageScroll();
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    const timer = window.setTimeout(() => {
      if (!hold.current || hold.current.kind !== kind) return;
      hold.current.popped = true;
      lift(kind);
    }, LONG_PRESS_MS);
    hold.current = {
      kind,
      pointerId: event.pointerId,
      startY: event.clientY,
      originIndex: liveIndex,
      originHaggle: haggle,
      lastStep: 0,
      popped: false,
      moved: false,
      timer,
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
    } else if (event.key === "Home") {
      event.preventDefault();
      if (kind === "haggle") onHaggle(0);
      else onPurity(finePurityStop(symbol).factor);
      tick();
    }
  };

  return (
    <div className="melt-controls" data-purity={stop.label} data-haggle={formatHaggle(haggle)}>
      <div className="mk-unit" data-unit="purity">
        <NixieWindow cells={purityCells(symbol, stop.label)} glow={purityGlow(symbol, stop.factor)} label={`Purity ${stop.label}`} />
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
        <NixieWindow cells={haggleCells(haggle)} glow={haggleGlow(haggle)} label={`Haggle ${formatHaggle(haggle)}`} />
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
