"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";

import { prefersReducedMotion } from "@/lib/coin-press";

/** One shine across the open coin. Restarted, never stacked. */
export const COIN_GLINT_MS = 300;

/**
 * How many veils are on screen. The PULL lever's window listeners consult this,
 * because a captured pointer still delivers moves after the veil covers the ball.
 */
let depth = 0;

export function blurVeilBlocks(): boolean {
  return depth > 0;
}

function pushVeil(): void {
  depth += 1;
  document.documentElement.dataset.blurVeil = "";
}

function popVeil(): void {
  depth = Math.max(0, depth - 1);
  if (depth === 0) delete document.documentElement.dataset.blurVeil;
}

function isAboveVeil(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("[data-above-veil]") != null;
}

/** Drop the attribute and put it back on the next frame so the 300ms sweep starts over. */
export function armCoinGlint(setOn: (on: boolean) => void, timer: { current: number }): void {
  if (prefersReducedMotion()) return;
  window.clearTimeout(timer.current);
  setOn(false);
  window.requestAnimationFrame(() => {
    setOn(true);
    timer.current = window.setTimeout(() => setOn(false), COIN_GLINT_MS);
  });
}

/**
 * One fixed blur for whatever is behind an open panel. Opacity is the only thing that moves.
 * `lift` roots stay sharp and keep their clicks; a tap anywhere else calls `onBlockedTap`.
 */
export function BlurVeil({
  open,
  onBlockedTap,
  lift = [],
}: {
  open: boolean;
  onBlockedTap?: () => void;
  lift?: ReadonlyArray<RefObject<HTMLElement | null>>;
}) {
  const veilRef = useRef<HTMLDivElement>(null);
  const liftRef = useRef(lift);
  const tapRef = useRef(onBlockedTap);
  liftRef.current = lift;
  tapRef.current = onBlockedTap;
  const [host, setHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setHost(document.body);
    pushVeil();
    for (const ref of liftRef.current) {
      if (ref.current) ref.current.dataset.aboveVeil = "";
    }
    const stop = (event: Event) => {
      if (isAboveVeil(event.target)) return;
      const veil = veilRef.current;
      if (event.type === "click" && veil && event.target instanceof Node && veil.contains(event.target)) {
        tapRef.current?.();
      }
      if ((event.type === "touchmove" || event.type === "wheel") && event.cancelable) event.preventDefault();
      event.stopPropagation();
    };
    const bubble = ["touchstart", "touchend", "pointerdown", "pointermove", "pointerup", "pointercancel", "click"] as const;
    for (const type of bubble) window.addEventListener(type, stop, true);
    window.addEventListener("touchmove", stop, { capture: true, passive: false });
    window.addEventListener("wheel", stop, { capture: true, passive: false });
    return () => {
      for (const type of bubble) window.removeEventListener(type, stop, true);
      window.removeEventListener("touchmove", stop, { capture: true });
      window.removeEventListener("wheel", stop, { capture: true });
      for (const ref of liftRef.current) {
        if (ref.current) delete ref.current.dataset.aboveVeil;
      }
      popVeil();
    };
  }, []);

  if (!host) return null;
  return createPortal(
    <div ref={veilRef} className={`blur-veil${open ? " is-in" : ""}`} aria-hidden="true" />,
    host,
  );
}
