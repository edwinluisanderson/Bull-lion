"use client";

import { useEffect } from "react";

import { hapticPageTick, hapticSoftStop } from "@/lib/haptics";
import { pageZoomEnabled } from "@/lib/app-settings";
import { preventGestureZoom, preventMultiTouchZoom, releaseForPinch, secondFinger } from "@/lib/pinch-zoom";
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
  REST_STOP_PX,
  flingStop,
  startOwnedGlide,
  stopsPassedLeaving,
  type DisabledStop,
  type PageGesture,
  type SnapMark,
} from "@/lib/page-snap";
import { pageScrollPaused, subscribePageScroll, touchTargetCanScroll } from "@/lib/page-scroll-lock";
import { atPageFloor, floorGive, FLOOR_SPRING_MS } from "@/lib/floor-spring";

const SCROLL_KEYS = new Set(["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "]);

function workshopNode(): HTMLElement | null {
  if (typeof document === "undefined" || typeof document.querySelector !== "function") return null;
  const node = document.querySelector(".workshop");
  return node instanceof HTMLElement ? node : null;
}

function reorderScrollOpen(): boolean {
  return document.documentElement?.dataset?.reorderScroll === "1";
}

let scrollPageDriver: ((to: number, ms: number) => void) | null = null;
let releaseScrollPin: (() => void) | null = null;

/** Move the page by driving the snap pin, so a pause cannot pull the scroll back. */
export function scrollPageTo(to: number, ms: number): void {
  scrollPageDriver?.(to, ms);
}

/** Drop the rest pin so a later programmatic scroll is not yanked back. */
export function releasePageScrollPin(): void {
  releaseScrollPin?.();
}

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

function markScrollCue(kind: "pass" | "land"): void {
  const host = window as Window & { __pageScrollCues?: { pass: number; land: number } };
  if (!host.__pageScrollCues) return;
  host.__pageScrollCues[kind] += 1;
}

function passCue(): void {
  if (!hapticPageTick()) return;
  pagePassClick();
}

/**
 * Once, when the settle finishes. The buzz is the same 6ms minimum as a drag
 * across the stop. The click is not gated on the haptic gap.
 */
function landCue(): void {
  hapticSoftStop();
  pageLandClick();
}

const HANDLED_DRAG = ".reel-column, .reel-viewport, .pull-ball, .sound-mixer-slider, input[type='range'], .reel-tune-sounds, .reel-tune-panel";

/**
 * Owned fling. The finger already moved the page, so native momentum never
 * starts. The first frame steps from `origin` by the clamped speed times dt.
 */
function glide(
  root: Element,
  velocity: number,
  target: number,
  origin: number,
  maxScroll: number,
  hold: (y: number | null) => void,
  onDone: (at: number) => void,
) {
  let state = startOwnedGlide(origin, velocity, target, maxScroll);
  let frame = 0;
  let last = performance.now();
  let stopped = false;
  let placed = Number.NaN;
  const place = (y: number) => {
    if (documentHasOpenOverlay(document)) {
      stopped = true;
      return;
    }
    // Chrome stores an integer scrollTop. Write the next pixel only when it
    // changes, so a sub-pixel step does not round one way and get written back.
    // Hold the pixel the engine actually stored, not the fractional glide y:
    // pinning a fraction after rest is what made Chrome and Firefox jump.
    const next = Math.round(y);
    if (next === placed) {
      hold(root.scrollTop);
      return;
    }
    placed = next;
    root.scrollTop = next;
    hold(root.scrollTop);
  };
  const finishOnce = () => {
    if (stopped) return;
    stopped = true;
    onDone(state.y);
  };
  place(origin);
  const step = (now: number) => {
    if (stopped) return;
    const dt = Math.max(0, (now - last) / 1000);
    last = now;
    const next = advanceOwnedGlide(state, dt, state.y);
    state = next.state;
    place(state.y);
    if (stopped) return;
    if (state.done) {
      place(state.y);
      if (next.landed) {
        markScrollCue("land");
        landCue();
      }
      finishOnce();
      return;
    }
    frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return () => {
    stopped = true;
    cancelAnimationFrame(frame);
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
 * A pull down at the top, a sideways swipe, and the reel, handle, cards,
 * and volume sliders keep the browser's touch. An open dialog keeps it too, and the page behind
 * that dialog stays where it is. A new touch, wheel, or scroll key stops the glide.
 */
export function bindPageSnap(): () => void {
  const root = document.scrollingElement;
  if (!root) return () => {};
    let cancelGlide = () => {};
    let gliding = false;
    let held: number | null = null;
    let buttonTouchScroll: number | null = null;
    let gesture: PageGesture | null = null;
    let fingers = 0;
    let chainY = 0;
    let lastDrag = root.scrollTop;
    let gestureStart = root.scrollTop;
    // Stop the page was resting on when this drag began. Leaving it is not a pass.
    let departingStop: number | null = null;
    const restStopAt = (y: number, stops: readonly number[]) => {
      let best: number | null = null;
      let gap = REST_STOP_PX;
      for (const stop of stops) {
        const distance = Math.abs(y - stop);
        if (distance <= gap) {
          gap = distance;
          best = stop;
        }
      }
      return best;
    };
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

    const pinScroll = (y: number) => {
      root.scrollTop = y;
      // Keep the stored pixel. Chrome rounds, Firefox may keep a fraction, and
      // the rest pin has to match whichever value the engine kept.
      held = root.scrollTop;
    };
    let scrollFrame = 0;
    releaseScrollPin = () => {
      stop();
    };
    scrollPageDriver = (to, ms) => {
      if (typeof window.cancelAnimationFrame === "function") window.cancelAnimationFrame(scrollFrame);
      const from = root.scrollTop;
      const dest = () => {
        const limit = Math.max(0, root.scrollHeight - root.clientHeight);
        return Math.min(limit, Math.max(0, to));
      };
      if (ms <= 0) {
        pinScroll(dest());
        return;
      }
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / ms);
        const k = 1 - (1 - t) ** 3;
        pinScroll(from + (dest() - from) * k);
        if (t < 1) scrollFrame = window.requestAnimationFrame(step);
      };
      scrollFrame = window.requestAnimationFrame(step);
    };
    const setOverscroll = () => {
      const atTop = root.scrollTop === 0;
      document.documentElement.style.overscrollBehaviorY = atTop ? "auto" : "none";
    };
    const releasePinch = (event: TouchEvent) => {
      if (!secondFinger(event.touches.length)) return;
      releaseForPinch();
      gesture = null;
      owned = "native";
      held = null;
      frozen = null;
    };

    const stop = () => {
      gliding = false;
      held = null;
      cancelGlide();
      cancelGlide = () => {};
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
      const stops = passStopPositions(measured.points, measured.maxScroll);
      const passed = stopsPassedLeaving(lastDrag, y, stops, departingStop);
      lastDrag = y;
      if (departingStop != null && Math.abs(y - departingStop) > REST_STOP_PX) departingStop = null;
      for (const _stop of passed) {
        markScrollCue("pass");
        passCue();
      }
    };

    const freeze = () => {
      gliding = false;
      cancelGlide();
      gesture = null;
      owned = "native";
      pinScroll(root.scrollTop);
    };
    const onPause = (next: boolean) => {
      if (next) {
        document.documentElement.style.overscrollBehaviorY = "none";
        freeze();
        return;
      }
      held = null;
      setOverscroll();
    };
    const unsubscribePause = subscribePageScroll(onPause);
    if (pageScrollPaused()) onPause(true);
    rememberRest(root.scrollTop);

    const onGestureStart = (event: Event) => {
      if (pageZoomEnabled()) return;
      preventGestureZoom(event);
    };
    const onTouchStart = (event: TouchEvent) => {
      const began = event.changedTouches[0] ?? event.touches[0];
      if (began) chainY = began.clientY;
      if (secondFinger(event.touches.length)) {
        if (!pageZoomEnabled()) preventMultiTouchZoom(event);
        releasePinch(event);
        return;
      }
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
      const target = event.target;
      const interactive =
        target instanceof Element && target.closest(HANDLED_DRAG) != null;
      // A finger inside Tune must not rewrite the page scroll position.
      if (interactive) {
        stop();
        fingers = event.touches.length;
        owned = "native";
        held = null;
        gesture = null;
        return;
      }
      const pinned = held ?? root.scrollTop;
      const wasPinned = held != null;
      const fromButton = target instanceof Element && target.closest("button") != null;
      stop();
      // A touch that starts on a button must drop the rest pin without rewriting
      // scrollTop. Firefox focuses the button on that touch and a pin rewrite
      // fights the focus scroll, which jumps the page.
      if (wasPinned && !fromButton) pinScroll(pinned);
      if (fromButton) buttonTouchScroll = pinned;
      fingers = event.touches.length;
      originX = touch.clientX;
      originY = touch.clientY;
      lastY = touch.clientY;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      owned = reduced ? "native" : "undecided";
      if (owned === "native") held = null;
      const measured = snapPoints(root);
      frozen = { points: measured.points, maxScroll: measured.maxScroll };
      gesture = owned === "native" ? null : beginPageGesture(performance.now(), root.scrollTop, touch.clientY);
      lastDrag = root.scrollTop;
      gestureStart = root.scrollTop;
      departingStop = restStopAt(root.scrollTop, passStopPositions(measured.points, measured.maxScroll));
      setOverscroll();
    };
    const onTouchMove = (event: TouchEvent) => {
      if (secondFinger(event.touches.length)) {
        if (!pageZoomEnabled()) preventMultiTouchZoom(event);
        releasePinch(event);
        return;
      }
      if (pageScrollPaused()) {
        const touch = event.touches[0];
        const dy = touch ? touch.clientY - chainY : 0;
        if (touch) chainY = touch.clientY;
        document.documentElement.style.overscrollBehaviorY = "none";
        if (dy !== 0 && !touchTargetCanScroll(event.target, dy)) {
          if (event.cancelable) event.preventDefault();
          if (held != null && !reorderScrollOpen()) root.scrollTop = held;
        }
        return;
      }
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
      const touch = event.touches[0];
      if (!touch || owned === "native") return;
      const travelX = touch.clientX - originX;
      const travelY = touch.clientY - originY;
      if (gesture) gesture = notePageTouchMove(gesture, performance.now(), touch.clientY);
      const pullRefresh = root.scrollTop === 0 && travelY > 0;
      setOverscroll();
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
      const finger = touch.clientY - lastY;
      const raw = root.scrollTop - finger;
      lastY = touch.clientY;
      const workshop = workshopNode();
      if (atPageFloor(root.scrollTop, limit) && raw > limit) {
        const give = floorGive(raw - limit);
        if (workshop) {
          workshop.classList.add("is-floor-give");
          workshop.classList.remove("is-floor-spring");
          workshop.style.setProperty("--floor-give", `${give}px`);
        }
        pinScroll(limit);
      } else {
        if (workshop?.classList.contains("is-floor-give")) {
          workshop.classList.remove("is-floor-give");
          workshop.style.setProperty("--floor-give", "0px");
        }
        const next = Math.min(limit, Math.max(0, raw));
        pinScroll(next);
        const now = performance.now();
        if (gesture) gesture = notePageScroll(gesture, now, next);
        noteDrag(next);
        return;
      }
      const now = performance.now();
      if (gesture) gesture = notePageScroll(gesture, now, limit);
      noteDrag(limit);
    };
    const onScroll = () => {
      if (documentHasOpenOverlay(document)) {
        releaseOverlay();
        return;
      }
      if (pageScrollPaused()) {
        document.documentElement.style.overscrollBehaviorY = "none";
        if (
          held != null &&
          Math.abs(root.scrollTop - held) > 0.5 &&
          !reorderScrollOpen()
        ) {
          root.scrollTop = held;
        }
        return;
      }
      setOverscroll();
      // The glide is already writing scrollTop. Pinning `held` here fights that
      // write: Chrome's integer scrollTop is more than half a pixel off the
      // fractional position, so this handler sets it again in the same frame.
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
    const onButtonFocus = (event: FocusEvent) => {
      if (buttonTouchScroll == null) return;
      if (!(event.target instanceof HTMLButtonElement)) return;
      // Firefox Android focuses the button on touch and scrolls it into view.
      // Put the page back and drop that touch focus so the drag can start cleanly.
      if (Math.abs(root.scrollTop - buttonTouchScroll) > 0.5) root.scrollTop = buttonTouchScroll;
      event.target.blur();
    };
    const onLift = (event: TouchEvent) => {
      buttonTouchScroll = null;
      if (claim(event.target) !== "page") {
        releaseOverlay();
        return;
      }
      if (pageScrollPaused()) {
        gesture = null;
        owned = "native";
        // Leave touchend alone. preventDefault here cancels the synthetic click,
        // so a coin outside the plate cannot close Info. Scroll stays frozen in
        // the touchmove handler and the pinned scrollTop.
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
      const workshop = workshopNode();
      if (workshop?.classList.contains("is-floor-give")) {
        workshop.classList.remove("is-floor-give");
        workshop.classList.add("is-floor-spring");
        workshop.style.setProperty("--floor-give", "0px");
        window.setTimeout(() => workshop.classList.remove("is-floor-spring"), FLOOR_SPRING_MS);
      }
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
      setOverscroll();
      if (target == null) {
        pinScroll(origin);
        rememberRest(origin);
        // Stay pinned until the next finger, wheel, or key. A 180ms release
        // let leftover Chrome/Firefox momentum jump the page off the stop.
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
        pinScroll(root.scrollTop);
      });
    };
    const onWheel = (event: WheelEvent) => {
      if (pageScrollPaused()) {
        if (!touchTargetCanScroll(event.target, -event.deltaY)) event.preventDefault();
        return;
      }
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
      // Chrome fires scrollend after each programmatic write; Firefox often
      // fires it later. A resting pin absorbs those echoes instead of letting
      // them re-arm a settle that would yank the page.
      if (held != null && Math.abs(root.scrollTop - held) > 0.5) root.scrollTop = held;
      rememberRest(root.scrollTop);
    };
    document.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("scrollend", onSettled);
    window.addEventListener("touchstart", releasePinch, { capture: true, passive: true });
    window.addEventListener("touchmove", releasePinch, { capture: true, passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: false });
    window.addEventListener("focusin", onButtonFocus);
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("gesturestart", onGestureStart, { passive: false });
    window.addEventListener("touchend", onLift, { passive: false });
    window.addEventListener("touchcancel", onLift, { passive: false });
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onSettled);
    window.visualViewport?.addEventListener("resize", onSettled);
    return () => {
      stop();
      if (typeof window.cancelAnimationFrame === "function") window.cancelAnimationFrame(scrollFrame);
      scrollPageDriver = null;
      releaseScrollPin = null;
      unsubscribePause();
      document.removeEventListener("scroll", onScroll);
      document.removeEventListener("scrollend", onSettled);
      window.removeEventListener("touchstart", releasePinch, true);
      window.removeEventListener("touchmove", releasePinch, true);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("focusin", onButtonFocus);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("gesturestart", onGestureStart);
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
