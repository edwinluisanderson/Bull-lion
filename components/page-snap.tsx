"use client";

import { useEffect } from "react";

import { hapticPageLand, hapticPageTick } from "@/lib/haptics";
import { pageLandClick, pagePassClick } from "@/lib/lever-sound";
import {
  ALWAYS_SNAP_NAMES,
  advanceOwnedGlide,
  aimedSpeed,
  beginPageGesture,
  gestureLift,
  magnetCaption,
  nearestStop,
  notePageScroll,
  notePageTouchMove,
  pageGestureVelocity,
  documentHasOpenOverlay,
  noteRestStop,
  overlayGesture,
  pageOwnsTouch,
  passStopPositions,
  flingStop,
  softCloseTransform,
  startOwnedGlide,
  stopsPassed,
  type DisabledStop,
  type PageGesture,
  type SnapMark,
} from "@/lib/page-snap";
import { pageScrollPaused, subscribePageScroll } from "@/lib/page-scroll-lock";

const SCROLL_KEYS = new Set(["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "]);

function snapPoints(root: Element): { points: SnapMark[]; maxScroll: number; top: number } {
  const top = root.scrollTop;
  const maxScroll = Math.max(0, root.scrollHeight - root.clientHeight);
  const always = new Set<string>(ALWAYS_SNAP_NAMES);
  const points = [...root.ownerDocument.querySelectorAll<HTMLElement>("[data-snap]")].map((node) => ({
    // Same coordinate as scrollTop. A layout-offset sum does not match it.
    at: node.getBoundingClientRect().top + top,
    always: always.has(node.dataset.snap ?? ""),
    name: node.dataset.snap ?? "",
  }));
  points.push({ at: 0, always: true, name: "top" }, { at: maxScroll, always: true, name: "bottom" });
  return { points, maxScroll, top };
}

function passCue(): void {
  if (!hapticPageTick()) return;
  pagePassClick();
}

/** Once, when the settle finishes. The click is not gated on the haptic gap. */
function landCue(): void {
  hapticPageLand();
  pageLandClick();
}

const HANDLED_DRAG = ".reel-column, .reel-viewport, .pull-ball";

/**
 * The scrolling page content. Not the document scroller, and not a wrapper
 * around portaled dialogs: a transform on `html` or `body` would become the
 * containing block for `position: fixed` overlays.
 */
function pageGlideSheet(): HTMLElement | null {
  const doc = document;
  if (typeof doc.querySelector !== "function") return null;
  const node = doc.querySelector(".workshop");
  if (!(node instanceof HTMLElement)) return null;
  if (node === doc.documentElement || node === doc.body) return null;
  return node;
}

/**
 * Owned fling. The finger already moved the page, so native momentum never
 * starts. The first frame steps from `origin` by the clamped speed times dt.
 *
 * While `.workshop` is on the page, `scrollTop` stays put for the whole glide.
 * Firefox Android rounds `scrollTop` to whole CSS pixels, and its APZ can
 * tear for a frame if that write shares a frame with a fractional translate.
 * The sheet's `translate3d` carries the sub-pixel travel instead. `commit`
 * writes `scrollTop` and clears the transform in one turn on the way out.
 * Without a sheet, the rounded `scrollTop` write is the motion.
 */
function glide(
  root: Element,
  velocity: number,
  target: number,
  origin: number,
  maxScroll: number,
  hold: (y: number | null) => void,
  onDone: (at: number) => void,
  onAbort: () => void,
  commit: (y: number, sheet: HTMLElement | null) => void,
) {
  const sheet = pageGlideSheet();
  let state = startOwnedGlide(origin, velocity, target, maxScroll);
  let frame = 0;
  let last = performance.now();
  let stopped = false;
  let placed = Number.NaN;
  let visual = origin;
  const paint = (y: number) => {
    visual = y;
    hold(y);
    if (sheet) {
      const next = softCloseTransform(root.scrollTop, y);
      // Skip a no-op write so a resting sheet does not grow a layer.
      if (sheet.style.transform !== next) sheet.style.transform = next;
      return;
    }
    // Chrome stores an integer scrollTop. Write the next pixel only when it
    // changes, so a sub-pixel step does not round one way and get written back.
    const next = Math.round(y);
    if (next === placed) return;
    placed = next;
    root.scrollTop = next;
  };
  const finishOnce = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame);
    commit(state.y, sheet);
    onDone(state.y);
  };
  const step = (now: number) => {
    if (stopped) return;
    // A dialog opened between frames. Commit the position already on screen
    // before taking another step, or the land would jump.
    if (documentHasOpenOverlay(document)) {
      onAbort();
      return;
    }
    const dt = Math.max(0, (now - last) / 1000);
    last = now;
    const next = advanceOwnedGlide(state, dt, state.y);
    state = next.state;
    paint(state.y);
    if (stopped) return;
    if (state.done) {
      if (next.landed) landCue();
      finishOnce();
      return;
    }
    frame = requestAnimationFrame(step);
  };
  paint(origin);
  frame = requestAnimationFrame(step);
  return () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame);
    commit(visual, sheet);
  };
}

/**
 * Distance label for a manual check. Off unless the URL has `?magnet=1`.
 * It does not take pointer events, so it cannot block a drag or a swipe.
 */
function mountMagnetCaption(): () => void {
  const params = new URLSearchParams(window.location.search);
  if (params.get("magnet") !== "1") return () => {};
  const root = document.scrollingElement;
  if (!root) return () => {};
  const label = document.createElement("div");
  label.dataset.magnetCaption = "";
  label.style.cssText = [
    "position:fixed",
    "left:50%",
    "bottom:12px",
    "transform:translateX(-50%)",
    "z-index:80",
    "pointer-events:none",
    "box-sizing:border-box",
    "max-width:calc(100vw - 16px)",
    "background:#140e0a",
    "color:#f3e2ad",
    "border:2px solid #c6a15a",
    "border-radius:999px",
    "padding:8px 14px",
    "font:600 16px/1.3 var(--font-readout), ui-monospace, monospace",
    "white-space:nowrap",
    "text-align:center",
    "box-shadow:0 8px 24px rgba(0,0,0,0.45)",
  ].join(";");
  document.body.appendChild(label);

  let heldUntil = 0;
  let heldScroll = -1;
  let heldTarget = -1;
  const reading = () => {
    const measured = snapPoints(root);
    return nearestStop(measured.top, measured.points, measured.maxScroll);
  };
  const easingTowardHold = (y: number) => {
    if (heldScroll < 0) return false;
    const span = heldTarget - heldScroll;
    const progressed = y - heldScroll;
    return span * progressed >= -1 && Math.abs(y - heldTarget) <= Math.abs(span) + 8;
  };
  const onScroll = () => {
    const nearest = reading();
    if (performance.now() < heldUntil && easingTowardHold(root.scrollTop)) return;
    heldUntil = 0;
    label.textContent = `${Math.round(nearest.distance)}px from ${nearest.name}`;
  };
  const onEnd = () => {
    const now = performance.now();
    const nearest = reading();
    // A glide writes scrollTop, and Chrome can emit scrollend for each write.
    // Keep the distance from the rest that started the ease until a new scroll
    // leaves that path.
    if (now < heldUntil && easingTowardHold(root.scrollTop)) return;
    heldScroll = root.scrollTop;
    heldTarget = nearest.at;
    heldUntil = now + 3600;
    label.textContent = magnetCaption(nearest.distance, nearest.name);
  };

  onScroll();
  document.addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("scrollend", onEnd);
  return () => {
    document.removeEventListener("scroll", onScroll);
    document.removeEventListener("scrollend", onEnd);
    label.remove();
  };
}

/**
 * The page follows the finger one pixel per pixel, then flings on its own.
 * Native momentum never starts, so the first frames cannot fight it.
 * A pull down at the top, a sideways swipe, and the reel, handle, and cards
 * keep the browser's touch. An open dialog keeps it too, and the page behind
 * that dialog stays where it is. A new touch, wheel, or scroll key stops the glide.
 */
export function bindPageSnap(): () => void {
  const root = document.scrollingElement;
  if (!root) return () => {};
    let cancelGlide = () => {};
    let gliding = false;
    let held: number | null = null;
    let holdTimer = 0;
    let gesture: PageGesture | null = null;
    let fingers = 0;
    let lastDrag = root.scrollTop;
    let gestureStart = root.scrollTop;
    let originX = 0;
    let originY = 0;
    let lastY = 0;
    let owned: "undecided" | "own" | "native" = "native";
    let frozen: { points: SnapMark[]; maxScroll: number } | null = null;
    // The stop under a finished rest is off until the page lands on another
    // stop, or stops in open space more than a short drag away.
    let disabledStop: DisabledStop | null = null;
    const rememberRest = (y: number) => {
      const measured = snapPoints(root);
      disabledStop = noteRestStop({
        y,
        maxScroll: measured.maxScroll,
        points: measured.points,
        disabledStop,
      });
    };

    // True while scrollTop and the sheet transform are being swapped, so a
    // scroll event from that write cannot land between the two assignments.
    let committing = false;
    let stopping = false;
    const commitGlideFrame = (y: number, sheet: HTMLElement | null) => {
      committing = true;
      try {
        // Clear the sheet first, then write scrollTop. A scroll listener runs
        // on that write and must not see the new position still translated.
        // Both assignments finish before the next paint, so the page does not jump.
        if (sheet) sheet.style.transform = "";
        root.scrollTop = y;
      } finally {
        committing = false;
      }
    };
    const pinScroll = (y: number) => {
      held = y;
      root.scrollTop = y;
    };
    const setOverscroll = (atTop: boolean) => {
      document.documentElement.style.overscrollBehaviorY = atTop ? "auto" : "none";
    };

    const stop = () => {
      if (stopping) return;
      stopping = true;
      try {
        // Commit while `gliding` is still set, so the scroll event this write
        // fires does not pin `held` against the position just released.
        cancelGlide();
        gliding = false;
        held = null;
        window.clearTimeout(holdTimer);
        cancelGlide = () => {};
      } finally {
        stopping = false;
      }
    };
    const claim = (target: EventTarget | null) =>
      overlayGesture({ target, overlayOpen: documentHasOpenOverlay(document) });
    const releaseOverlay = () => {
      stop();
      gesture = null;
      owned = "native";
      frozen = null;
    };

    const noteDrag = (y: number) => {
      if (gliding) return;
      const measured = snapPoints(root);
      const passed = stopsPassed(lastDrag, y, passStopPositions(measured.points, measured.maxScroll));
      lastDrag = y;
      for (const _stop of passed) passCue();
    };

    const freeze = () => {
      // Pause commits the glide first, then pins the position now in scrollTop.
      cancelGlide();
      gliding = false;
      gesture = null;
      owned = "native";
      pinScroll(root.scrollTop);
    };
    const onPause = (next: boolean) => {
      if (next) {
        freeze();
        return;
      }
      window.clearTimeout(holdTimer);
      held = null;
    };
    const unsubscribePause = subscribePageScroll(onPause);
    if (pageScrollPaused()) onPause(true);
    rememberRest(root.scrollTop);

    const onTouchStart = (event: TouchEvent) => {
      if (claim(event.target) !== "page") {
        releaseOverlay();
        return;
      }
      if (pageScrollPaused()) {
        freeze();
        return;
      }
      const touch = event.changedTouches[0] ?? event.touches[0];
      if (!touch) return;
      const pinned = held ?? root.scrollTop;
      const wasPinned = held != null;
      stop();
      if (wasPinned) pinScroll(pinned);
      fingers = event.touches.length;
      originX = touch.clientX;
      originY = touch.clientY;
      lastY = touch.clientY;
      const target = event.target;
      const interactive =
        target instanceof Element && target.closest(HANDLED_DRAG) != null;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      owned = interactive || reduced ? "native" : "undecided";
      if (owned === "native") held = null;
      const measured = snapPoints(root);
      frozen = { points: measured.points, maxScroll: measured.maxScroll };
      gesture = owned === "native" ? null : beginPageGesture(performance.now(), root.scrollTop, touch.clientY);
      lastDrag = root.scrollTop;
      gestureStart = root.scrollTop;
      setOverscroll(root.scrollTop <= 0);
    };
    const onTouchMove = (event: TouchEvent) => {
      const claimed = claim(event.target);
      if (claimed === "native") {
        releaseOverlay();
        return;
      }
      if (claimed === "hold") {
        if (event.cancelable) event.preventDefault();
        releaseOverlay();
        return;
      }
      if (pageScrollPaused()) {
        if (event.cancelable) event.preventDefault();
        if (held != null) root.scrollTop = held;
        return;
      }
      const touch = event.touches[0];
      if (!touch || owned === "native") return;
      const travelX = touch.clientX - originX;
      const travelY = touch.clientY - originY;
      if (gesture) gesture = notePageTouchMove(gesture, performance.now(), touch.clientY);
      const pullRefresh = root.scrollTop <= 0 && travelY > 0;
      setOverscroll(pullRefresh);
      if (!pullRefresh && Math.abs(travelY) > Math.abs(travelX) && event.cancelable) event.preventDefault();
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (owned === "undecided") {
        owned = pageOwnsTouch({
          reduced,
          interactive: false,
          scrollTop: root.scrollTop,
          originX,
          originY,
          x: touch.clientX,
          y: touch.clientY,
        })
          ? "own"
          : Math.hypot(touch.clientX - originX, touch.clientY - originY) >= 8
            ? "native"
            : "undecided";
        if (owned !== "own") return;
      }
      if (event.cancelable) event.preventDefault();
      const limit = Math.max(0, root.scrollHeight - root.clientHeight);
      const next = Math.min(limit, Math.max(0, root.scrollTop - (touch.clientY - lastY)));
      lastY = touch.clientY;
      pinScroll(next);
      const now = performance.now();
      if (gesture) gesture = notePageScroll(gesture, now, next);
      noteDrag(next);
    };
    const onScroll = () => {
      if (committing) return;
      if (documentHasOpenOverlay(document)) {
        releaseOverlay();
        return;
      }
      if (pageScrollPaused()) {
        if (held != null && Math.abs(root.scrollTop - held) > 0.5) root.scrollTop = held;
        return;
      }
      // The glide owns this frame: either the sheet is translating, or a
      // rounded scrollTop write just landed. Pinning `held` would fight it.
      if (gliding) return;
      if (held != null) {
        if (Math.abs(root.scrollTop - held) > 0.5) root.scrollTop = held;
        return;
      }
      if (!gesture) return;
      const y = root.scrollTop;
      gesture = notePageScroll(gesture, performance.now(), y);
      noteDrag(y);
    };
    const onLift = (event: TouchEvent) => {
      if (claim(event.target) !== "page") {
        releaseOverlay();
        return;
      }
      if (pageScrollPaused()) {
        gesture = null;
        owned = "native";
        if (event.cancelable) event.preventDefault();
        return;
      }
      if (!gestureLift(event.type)) return;
      fingers = event.touches.length;
      if (fingers > 0) return;
      const lift = event.changedTouches[0];
      let current = gesture;
      if (lift && current) current = notePageTouchMove(current, performance.now(), lift.clientY);
      gesture = null;
      if (!current) return;
      if (owned !== "own") return;
      if (event.cancelable) event.preventDefault();
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const velocity = pageGestureVelocity(current);
      const origin = root.scrollTop;
      const measured = frozen ?? snapPoints(root);
      const target = flingStop({
        start: gestureStart,
        released: origin,
        velocity,
        maxScroll: measured.maxScroll,
        points: measured.points,
        reduced,
        disabledStop,
      });
      setOverscroll(false);
      if (target == null) {
        pinScroll(origin);
        rememberRest(origin);
        const parked = origin;
        window.clearTimeout(holdTimer);
        holdTimer = window.setTimeout(() => {
          if (held === parked) held = null;
        }, 180);
        return;
      }
      const speed = aimedSpeed(velocity, origin, target);
      gliding = true;
      cancelGlide();
      cancelGlide = glide(root, speed, target, origin, measured.maxScroll, (y) => {
        held = y;
      }, (at) => {
        gliding = false;
        cancelGlide = () => {};
        rememberRest(at);
        const parked = held;
        window.clearTimeout(holdTimer);
        holdTimer = window.setTimeout(() => {
          if (held === parked) held = null;
        }, 180);
      }, () => {
        stop();
      }, commitGlideFrame);
    };
    const onWheel = (event: WheelEvent) => {
      const claimed = claim(event.target);
      if (claimed === "native") {
        releaseOverlay();
        return;
      }
      if (claimed === "hold") {
        event.preventDefault();
        releaseOverlay();
        return;
      }
      if (pageScrollPaused()) {
        event.preventDefault();
        return;
      }
      stop();
    };
    const onKey = (event: KeyboardEvent) => {
      const scrolling = SCROLL_KEYS.has(event.key);
      const claimed = claim(event.target);
      if (scrolling && claimed === "native") {
        releaseOverlay();
        return;
      }
      if (scrolling && claimed === "hold") {
        event.preventDefault();
        releaseOverlay();
        return;
      }
      if (pageScrollPaused() && scrolling) {
        event.preventDefault();
        return;
      }
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable='true']")) return;
      if (SCROLL_KEYS.has(event.key)) stop();
    };
    const onSettled = () => {
      if (gliding || gesture || pageScrollPaused()) return;
      if (documentHasOpenOverlay(document)) return;
      rememberRest(root.scrollTop);
    };
    document.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("scrollend", onSettled);
    window.addEventListener("touchstart", onTouchStart, { passive: false });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onLift, { passive: false });
    window.addEventListener("touchcancel", onLift, { passive: false });
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onSettled);
    window.visualViewport?.addEventListener("resize", onSettled);
    return () => {
      stop();
      const sheet = pageGlideSheet();
      if (sheet && sheet.style.transform) sheet.style.transform = "";
      unsubscribePause();
      document.removeEventListener("scroll", onScroll);
      document.removeEventListener("scrollend", onSettled);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onLift);
      window.removeEventListener("touchcancel", onLift);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onSettled);
      window.visualViewport?.removeEventListener("resize", onSettled);
    };
}

export function PageSnap() {
  useEffect(() => bindPageSnap(), []);

  useEffect(() => mountMagnetCaption(), []);

  return null;
}
