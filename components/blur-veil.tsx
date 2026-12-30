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
const watchers = new Set<() => void>();

export function blurVeilBlocks(): boolean {
  return depth > 0;
}

/** Fires when a veil first covers the page, so a drag already in progress can stop. */
export function subscribeBlurVeil(listener: () => void): () => void {
  watchers.add(listener);
  return () => watchers.delete(listener);
}

function pushVeil(): void {
  depth += 1;
  document.documentElement.dataset.blurVeil = "";
  if (depth === 1) {
    for (const listener of watchers) listener();
  }
}

function popVeil(): void {
  depth = Math.max(0, depth - 1);
  if (depth === 0) delete document.documentElement.dataset.blurVeil;
}

function isAboveVeil(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("[data-above-veil]") != null;
}

/**
 * `inert` on every sibling of the path up to each lifted root. Ancestors stay live so the
 * raised plate, its coin and its panel still take keys and clicks. The veil itself is skipped.
 */
export function holdInertBehind(lifted: readonly Element[]): () => void {
  const roots = new Set<Element>(lifted);
  const keep = new Set<Element>();
  for (const el of lifted) {
    let node: Element | null = el;
    while (node) {
      keep.add(node);
      node = node.parentElement;
    }
  }
  const added: Element[] = [];
  const visit = (parent: Element) => {
    for (const child of parent.children) {
      if (child.classList.contains("blur-veil")) continue;
      if (child.classList.contains("reel-tune-dock")) continue;
      if (roots.has(child)) continue;
      if (keep.has(child)) {
        visit(child);
        continue;
      }
      if (!child.hasAttribute("inert")) {
        child.setAttribute("inert", "");
        added.push(child);
      }
    }
  };
  const root = lifted[0]?.ownerDocument?.body;
  if (root) visit(root);
  return () => {
    for (const el of added) el.removeAttribute("inert");
  };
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
    const lifted: Element[] = [];
    for (const ref of liftRef.current) {
      if (!ref.current) continue;
      ref.current.dataset.aboveVeil = "";
      lifted.push(ref.current);
    }
    const releaseInert = holdInertBehind(lifted);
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
      releaseInert();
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
