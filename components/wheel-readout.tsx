"use client";

import { useLayoutEffect, useRef, useState } from "react";

import { SteamMeltFog } from "@/components/steam-hint";
import {
  WHEEL_COUNT,
  WHEEL_STEP_DEG,
  advanceFreeSpin,
  advanceMeltWheels,
  createMeltWheelRun,
  dominoLock,
  wheelCell,
  wheelStrip,
  wrapFreeSpin,
  type MeltWheelPhase,
} from "@/lib/melt-wheels";

const RADIUS_EM = 0.935;
const PERSPECTIVE_EM = 5.5;
const MIN_LIGHT = 0.31;

function bezier(x1: number, y1: number, x2: number, y2: number) {
  const sample = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x: number) => {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 24; i += 1) {
      const mid = (lo + hi) / 2;
      if (sample(x1, x2, mid) < x) lo = mid;
      else hi = mid;
    }
    return sample(y1, y2, (lo + hi) / 2);
  };
}

const EASE_IN = bezier(0.32, 0.02, 0.24, 1);
const EASE_SETTLE = bezier(0.4, 0, 0.3, 1);

function CurvedWheel({ char, slot, spinning }: { char: string; slot: number; spinning: boolean }) {
  const strip = wheelStrip(slot);
  const customMark = char !== "" && !strip.includes(char);
  const cell = wheelCell(char, slot);
  const faces = useRef<(HTMLSpanElement | null)[]>([]);
  const ridges = useRef<(HTMLSpanElement | null)[]>([]);
  const wheel = useRef<HTMLSpanElement>(null);
  const cyl = useRef<HTMLSpanElement>(null);
  const nxGlow = useRef<HTMLSpanElement>(null);
  const nxFil = useRef<HTMLSpanElement>(null);
  const at = useRef(cell);
  const cellRef = useRef(cell);
  cellRef.current = cell;
  const raf = useRef(0);
  const spun = useRef(false);

  const place = (el: HTMLSpanElement | null, angle: number) => {
    if (!el) return;
    if (Math.abs(angle) >= 89) {
      el.style.visibility = "hidden";
      return;
    }
    const cosine = Math.cos((angle * Math.PI) / 180);
    el.style.visibility = "visible";
    el.style.transform = `rotateX(${-angle}deg) translateZ(${RADIUS_EM}em)`;
    el.style.opacity = String(MIN_LIGHT + (1 - MIN_LIGHT) * cosine ** 1.6);
  };

  const apply = (position: number) => {
    at.current = position;
    const nearest = Math.round(position);
    const angle = ((nearest - position) * WHEEL_STEP_DEG * Math.PI) / 180;
    const cosine = Math.cos(angle);
    const text = customMark ? char : (strip[nearest] ?? "");
    const markScale = customMark ? ([...char].length >= 4 ? 0.4 : [...char].length === 3 ? 0.5 : 0.62) : 1;
    const transform = `translateY(${(RADIUS_EM * Math.sin(angle)).toFixed(4)}em) scaleY(${cosine.toFixed(4)}) scale(${markScale})`;
    [nxGlow.current, nxFil.current].forEach((el, index) => {
      if (!el) return;
      if (el.textContent !== text) el.textContent = text;
      el.style.transform = transform;
      el.style.opacity = (cosine ** 8 * (index === 1 ? 0.72 : 1)).toFixed(3);
    });
    faces.current.forEach((el, index) => place(el, (index - position) * WHEEL_STEP_DEG));
    ridges.current.forEach((el, index) => place(el, (index - 0.5 - position) * WHEEL_STEP_DEG));
  };

  useLayoutEffect(() => {
    if (!spinning) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      apply(cellRef.current);
      return;
    }
    spun.current = true;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      apply(advanceFreeSpin(at.current, slot, dt));
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [spinning, slot]);

  useLayoutEffect(() => {
    if (spinning) return;
    const from = at.current;
    const was = spun.current;
    spun.current = false;
    cancelAnimationFrame(raf.current);
    const lock = dominoLock(from, cell, slot, was);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || Math.abs(lock.dest - lock.start) < 0.001) {
      apply(cell);
      return;
    }
    const duration = lock.durationMs;
    const delay = lock.delayMs;
    const blankDelay = char === "" ? `${Math.round(delay + duration * 0.8)}ms` : "0ms";
    if (cyl.current) cyl.current.style.transitionDelay = blankDelay;
    if (wheel.current) wheel.current.style.setProperty("--blank-delay", blankDelay);
    const start = performance.now() + delay;
    const tick = () => {
      const progress = Math.min(1, Math.max(0, (performance.now() - start) / duration));
      const raw = progress < 0.78
        ? lock.start + (lock.overshoot - lock.start) * EASE_IN(progress / 0.78)
        : lock.overshoot + (lock.dest - lock.overshoot) * EASE_SETTLE((progress - 0.78) / 0.22);
      apply(progress >= 1 ? cell : lock.forward ? wrapFreeSpin(raw) : raw);
      if (progress < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [cell, slot, char, spinning]);

  return (
    <span
      ref={wheel}
      className="melt-wheel"
      data-blank={char === "" ? "true" : "false"}
      data-char={char}
      data-mark={customMark ? "true" : "false"}
      data-mark-len={customMark ? String([...char].length) : undefined}
      data-spinning={spinning ? "true" : "false"}
      style={{ perspective: `${PERSPECTIVE_EM}em` }}
    >
      <span ref={nxGlow} className="melt-nx melt-nx-glow" aria-hidden="true" />
      <span ref={cyl} className="melt-cyl" style={{ transform: `translateZ(-${RADIUS_EM}em)` }}>
        {[...strip, ""].map((_, index) => (
          <span key={`r${index}`} ref={(el) => { ridges.current[index] = el; }} className="melt-ridge" style={{ visibility: "hidden" }} />
        ))}
        {strip.map((glyph, index) => (
          <span key={index} ref={(el) => { faces.current[index] = el; }} className="melt-face" style={{ visibility: "hidden" }}>
            <span className="melt-glyph">{customMark && index === cell ? char : glyph === "" ? "\u00a0" : glyph}</span>
          </span>
        ))}
      </span>
      <span ref={nxFil} className="melt-nx melt-nx-fil" aria-hidden="true" />
      <span className="melt-spec" aria-hidden="true" />
    </span>
  );
}

export function WheelReadout({ value, motion = "idle" }: { value: string; motion?: MeltWheelPhase }) {
  const run = useRef(createMeltWheelRun(value));
  const [view, setView] = useState(run.current);
  useLayoutEffect(() => {
    const next = advanceMeltWheels(run.current, motion, value);
    const same =
      next.phase === run.current.phase &&
      next.glyphs.every((glyph, index) => glyph === run.current.glyphs[index]) &&
      next.spinning.every((flag, index) => flag === run.current.spinning[index]);
    run.current = next;
    if (!same) setView(next);
  }, [motion, value]);
  const chars = view.glyphs.length === WHEEL_COUNT ? view.glyphs : createMeltWheelRun(value).glyphs;
  return (
    <div className="gear-panel-nixie-live">
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <filter id="melt-fil-core" x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
          <feMorphology operator="erode" radius="0.9" />
          <feGaussianBlur stdDeviation="0.22" />
        </filter>
      </svg>
      <div className="nixie-bezel melt-wheels-bezel" aria-label={value}>
        <div className="melt-wheels" data-value={chars.join("")} data-motion={view.phase} data-testid="melt-wheels">
          {chars.map((char, index) => (
            <CurvedWheel key={index} char={char} slot={index} spinning={view.spinning[index] ?? false} />
          ))}
        </div>
      </div>
      <div className="nixie-glass" aria-hidden="true">
        <SteamMeltFog />
        <span className="rivet" data-corner="tl" />
        <span className="rivet" data-corner="tr" />
        <span className="rivet" data-corner="bl" />
        <span className="rivet" data-corner="br" />
      </div>
    </div>
  );
}
