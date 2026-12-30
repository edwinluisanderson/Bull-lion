"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { DELETE_AHOOGA_EVERY_MS, DELETE_BREATH_MS, breathDelayMs, playDeleteAhooga, stopDeleteAhooga } from "@/lib/delete-alarm";
import { reusedSlotMustSnap } from "@/lib/delete-cover";
import { playSwipeTone } from "@/lib/flap-sound";
import {
  cardAlarmLive,
  freshLockDrag,
  lockDragArmed,
  lockDragMoved,
  lockDragSettled,
  lockOutsideClose,
  playLockCue,
  type LockDrag,
} from "@/lib/lock-sound";
import { unlockAppAudio } from "@/lib/sound-preload";
import { QuartzWell } from "@/components/quartz-well";
import { EditQuill } from "@/components/edit-quill";
import { playRewindSound, startPeacefulMusic, stopPeacefulMusic } from "@/lib/edit-sound";
import { cardTucked, type EditFeedPhase } from "@/lib/edit-mode";

let closeOpenStackCard: (() => void) | null = null;

function openStackCard(): HTMLElement | null {
  const node = document.querySelector(".stack-swipe.is-edit-mode, .stack-swipe.is-edit, .stack-swipe[data-open='true']");
  return node instanceof HTMLElement ? node : null;
}

function cardIsOpen(node: HTMLElement | null): boolean {
  return !!node && (node.classList.contains("is-edit-mode") || node.classList.contains("is-edit") || node.dataset.open === "true");
}
import { isDeleteIntent } from "@/lib/editor-keys";
import {
  BOARD_HOLD_MS,
  SWIPE_COMMIT_PX,
  holdPhase,
  latchedOffset,
  openingClickSuppressed,
  swipeZoneReach,
  type SwipeSide,
} from "@/lib/board-gesture";
import { hapticPageLand } from "@/lib/haptics";
import { onPinchRelease } from "@/lib/pinch-zoom";
import {
  SWIPE_REVEAL_PX,
  LEVER_TAP_GUARD_MS,
  clampSwipe,
  crossedEditLock,
  crossedLock,
  leverTapDeletes,
  settleSwipe,
  swallowGestureClick,
  wellSide,
  type SwipeAxis,
} from "@/lib/swipe-delete";

const pendingMeasures = new Set<() => void>();
let measureFrame = 0;

/** One layout pass for every card after a rotate, instead of a read per card. */
function scheduleMeasure(run: () => void) {
  pendingMeasures.add(run);
  if (measureFrame) return;
  measureFrame = requestAnimationFrame(() => {
    measureFrame = 0;
    const batch = [...pendingMeasures];
    pendingMeasures.clear();
    for (const item of batch) item();
  });
}

/** Unlit wire inside the Delete button. It scales with the bulb. */
function DeleteFilament() {
  return (
    <span className="delete-filament" aria-hidden="true">
      <svg viewBox="0 0 32 14">
        <path d="M1 7 L5 1.5 L9 12.5 L13 1.5 L17 12.5 L21 1.5 L25 12.5 L31 7" />
      </svg>
    </span>
  );
}

/** Keys and presses that belong to the description editor, not the card. */
function fromEditor(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return target.closest("input, textarea, [contenteditable='true'], .stack-key, .stack-edit, .stack-lock, .stack-metal") != null;
}

export function SwipeCard({
  id,
  label,
  open,
  locked = false,
  cover = "row",
  coverShift = 0,
  shell = null,
  leaving = false,
  winch = false,
  paying = false,
  lowering = false,
  hanging = false,
  rising = false,
  reelCard = false,
  onOpen,
  onClose,
  onDelete,
  onDepart,
  canReorder = false,
  reordering = false,
  reorderShift = 0,
  reorderRole = "idle",
  reorderDrag = 0,
  reorderDragX = 0,
  layoutIndex = 0,
  layoutCount = 1,
  onReorderStart,
  onReorderMove,
  onReorderEnd,
  onReorderCancel,
  feedPhase = "idle",
  holdQuill = false,
  waitWell = false,
  feedShift = 0,
  faceShift = 0,
  climbDelayMs = 0,
  climbStepMs = 0,
  onBeginEdit,
  onCancelEdit,
  onFeedRelease,
  children,
}: {
  id: string;
  label: string;
  open: boolean;
  locked?: boolean;
  /** This closed board may lift and move. The Total board is not a swipe card. */
  canReorder?: boolean;
  /** Another board is already lifted, so this one should not start a gesture. */
  reordering?: boolean;
  reorderShift?: number;
  reorderRole?: "idle" | "lifted" | "settling" | "hole";
  reorderDrag?: number;
  reorderDragX?: number;
  layoutIndex?: number;
  layoutCount?: number;
  onReorderStart?: (id: string, clientY: number) => void;
  onReorderMove?: (id: string, clientY: number, clientX?: number) => void;
  onReorderEnd?: (id: string) => void;
  onReorderCancel?: (id: string) => void;
  feedPhase?: EditFeedPhase;
  holdQuill?: boolean;
  waitWell?: boolean;
  feedShift?: number;
  faceShift?: number;
  climbDelayMs?: number;
  climbStepMs?: number;
  onFeedRelease?: () => void;
  onBeginEdit?: (id: string) => void;
  onCancelEdit?: (id: string) => void;
  /** "arm" readies the slot, "over" pulls the rows up across it, "front" paints a row above it. */
  cover?: "row" | "arm" | "over" | "front";
  coverShift?: number;
  /** The empty plate collapses upward. `lift` is how far that plate has been pulled. */
  shell?: { height: number; marginTop: number; marginBottom?: number; lift?: number } | null;
  /** The parent has accepted this row's delete, so the face shoots off. */
  leaving?: boolean;
  /** This card is reeling in the chain under it. */
  winch?: boolean;
  /** The new card is still sliding out from behind the name plate. */
  paying?: boolean;
  /** The stack is easing down to make room for this card. */
  lowering?: boolean;
  /** This row hangs from the plate above, so it owns the link threaded into that plate. */
  hanging?: boolean;
  /** This row is sliding up with a delete. The deleted row is the reel card. */
  rising?: boolean;
  reelCard?: boolean;
  onOpen: () => void;
  onClose: () => void;
  onDelete: () => void;
  onDepart: () => void;
  children: ReactNode;
}) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [reveal, setReveal] = useState(SWIPE_REVEAL_PX);
  const [glowPoint, setGlowPoint] = useState<{ x: number; y: number; r: number } | null>(null);
  const [zone, setZone] = useState({ up: 0, down: 0 });
  const [closing, setClosing] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const editModeRef = useRef(false);
  const springSide = useRef<"delete" | "edit" | null>(null);
  const editCloseTimer = useRef(0);
  const breathStart = useRef<number | null>(null);
  const breathAligned = useRef(false);
  const phase = useRef<LockDrag>(freshLockDrag(0));
  const cardRef = useRef<HTMLLIElement>(null);
  const faceRef = useRef<HTMLDivElement>(null);
  const revealRef = useRef(SWIPE_REVEAL_PX);
  const prevId = useRef(id);
  const prevLeaving = useRef(leaving);
  const replaySettle = useRef(true);
  const suppressClick = useRef(false);
  const suppressTimer = useRef(0);
  const holdTimer = useRef(0);
  const unlisten = useRef<(() => void) | null>(null);
  const swipeFrame = useRef(0);
  const swipePending = useRef<number | null>(null);
  const springing = useRef(false);
  const reactTimer = useRef(0);
  const lastPoint = useRef({ x: 0, y: 0 });
  const drag = useRef({
    pointer: -1,
    axis: "undecided" as SwipeAxis,
    mode: "idle" as "idle" | "pending" | "scroll" | "swipe" | "lift",
    side: "closed" as SwipeSide,
    startX: 0,
    startY: 0,
    origin: 0,
    lastX: 0,
    lastT: 0,
    velocity: 0,
    offset: 0,
    endedAt: Number.NEGATIVE_INFINITY,
    node: null as HTMLElement | null,
  });
  const gestureApi = useRef({
    move: (_event: PointerEvent) => {},
    up: (_event: PointerEvent) => {},
  });
  const pinchOff = useRef<(() => void) | null>(null);
  const shown = dragging || leaving ? offset : open ? reveal : feedPhase === "canceling" || feedPhase === "saving" ? 0 : editMode ? 0 : editOpen ? -reveal : 0;
  const feedLocked = feedPhase === "canceling" || feedPhase === "saving";

  /** Card base well height: the Card minus the Card base ring. That side is the swipe stop. */
  function readWell(): number {
    const card = cardRef.current;
    if (!card) return revealRef.current;
    const raw = getComputedStyle(card).getPropertyValue("--open-y");
    let ring = parseFloat(raw);
    if (!Number.isFinite(ring)) {
      const board = card.querySelector(".stack-card");
      ring = board instanceof HTMLElement ? parseFloat(getComputedStyle(board).borderTopWidth) : 6;
    }
    const side = wellSide(card.getBoundingClientRect().height, ring, revealRef.current);
    revealRef.current = side;
    return side;
  }

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card || typeof ResizeObserver === "undefined") return;
    const publish = () => {
      const side = readWell();
      setReveal((current) => (Math.abs(current - side) < 0.05 ? current : side));
    };
    publish();
    const queued = () => scheduleMeasure(publish);
    const observer = new ResizeObserver(queued);
    observer.observe(card);
    const board = card.querySelector(".stack-card");
    if (board instanceof HTMLElement) observer.observe(board);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const measure = () => {
      const list = card.parentElement;
      if (!list) return;
      const rows = [...list.querySelectorAll(":scope > .stack-swipe")].filter(
        (node): node is HTMLElement => node instanceof HTMLElement,
      );
      const index = rows.indexOf(card);
      if (index < 0) return;
      const boxes = rows.map((row) => {
        const rect = row.getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom };
      });
      const stack = card.closest(".split-stack");
      const head = stack?.querySelector(".split-stack-head");
      const total = stack?.querySelector(".split-total");
      const reach =
        swipeZoneReach(boxes, {
          before: head instanceof HTMLElement ? head.getBoundingClientRect().bottom : undefined,
          after: total instanceof HTMLElement ? total.getBoundingClientRect().top : undefined,
        })[index] ?? { up: 0, down: 0 };
      setZone((current) =>
        Math.abs(current.up - reach.up) < 0.25 && Math.abs(current.down - reach.down) < 0.25 ? current : reach,
      );
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const queued = () => scheduleMeasure(measure);
    const observer = new ResizeObserver(queued);
    observer.observe(card);
    if (card.parentElement) observer.observe(card.parentElement);
    const stack = card.closest(".split-stack");
    const head = stack?.querySelector(".split-stack-head");
    const total = stack?.querySelector(".split-total");
    if (head instanceof HTMLElement) observer.observe(head);
    if (total instanceof HTMLElement) observer.observe(total);
    window.addEventListener("resize", queued);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", queued);
      pendingMeasures.delete(measure);
    };
  }, [id, layoutIndex, layoutCount]);

  const [alarmDisarmed, setAlarmDisarmed] = useState(false);
  const alarmLive = cardAlarmLive(open, dragging, leaving) && !closing && !alarmDisarmed;

  useEffect(() => {
    if (!leaving) return;
    stopDeleteAhooga();
    playSwipeTone("clunk");
  }, [leaving]);

  useLayoutEffect(() => {
    const face = faceRef.current;
    const snap = reusedSlotMustSnap(prevId.current, id, prevLeaving.current, leaving);
    prevId.current = id;
    prevLeaving.current = leaving;
    if (!face || !snap) return;
    setOffset(0);
    setDragging(false);
    drag.current.offset = 0;
    drag.current.pointer = -1;
    drag.current.axis = "undecided";
    face.style.transition = "none";
    face.style.transform = "translateX(0px)";
    void face.offsetWidth;
    face.style.transition = "";
    face.style.transform = "";
  }, [id, leaving]);

  useLayoutEffect(() => {
    if (!alarmLive) return;
    const startedAt = performance.now();
    breathStart.current = startedAt;
    breathAligned.current = false;
    const paintBreath = () => {
      const delay = `${breathDelayMs(startedAt, performance.now())}ms`;
      const ms = `${DELETE_BREATH_MS}ms`;
      const card = cardRef.current;
      if (card) {
        card.style.setProperty("--breath-ms", ms);
        card.style.setProperty("--breath-delay", delay);
      }
      const glow = document.querySelector(".delete-screen-glow");
      if (glow instanceof HTMLElement) {
        glow.style.setProperty("--breath-ms", ms);
        glow.style.setProperty("--breath-delay", delay);
      }
    };
    paintBreath();
    let alive = true;
    let timer = 0;
    const blast = () => {
      if (alive) void playDeleteAhooga();
    };
    const arm = (index: number) => {
      const due = startedAt + index * DELETE_AHOOGA_EVERY_MS;
      timer = window.setTimeout(() => {
        blast();
        if (alive) arm(index + 1);
      }, Math.max(0, due - performance.now()));
    };
    blast();
    arm(1);
    const onHide = () => {
      if (document.visibilityState !== "visible") stopDeleteAhooga();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onHide);
      cardRef.current?.style.removeProperty("--breath-ms");
      cardRef.current?.style.removeProperty("--breath-delay");
      breathStart.current = null;
      breathAligned.current = false;
      stopDeleteAhooga();
    };
  }, [alarmLive]);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      const node = document.querySelector(`[data-swipe-id="${CSS.escape(id)}"]`);
      if (node && event.target instanceof Node && node.contains(event.target)) return;
      const cue = lockOutsideClose(true, drag.current.pointer !== -1);
      if (cue) playLockCue(cue);
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) setClosing(true);
      window.setTimeout(onClose, 0);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [id, open, onClose]);

  useEffect(() => {
    if (!editOpen) return;
    const close = (event: PointerEvent) => {
      if (editModeRef.current || feedPhase !== "idle") return;
      const node = document.querySelector(`[data-swipe-id="${CSS.escape(id)}"]`);
      if (node && event.target instanceof Node && node.contains(event.target)) return;
      const cue = lockOutsideClose(true, drag.current.pointer !== -1);
      if (cue) playLockCue(cue);
      stopPeacefulMusic();
      springSide.current = "edit";
      const host = cardRef.current;
      const face = faceRef.current;
      if (host) host.classList.add("is-edit", "is-edit-closing", "is-raised", "qz-on", "qz-lit");
      if (face && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        springing.current = true;
        face.style.transition = "transform 160ms ease-out";
        face.style.transform = "translateX(0px)";
        host?.style.setProperty("--swipe", "0px");
      }
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) setClosing(true);
      setEditOpen(false);
      editModeRef.current = false;
      setEditMode(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [id, editOpen, feedPhase]);

  function reduced(): boolean {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function clearHold() {
    window.clearTimeout(holdTimer.current);
    holdTimer.current = 0;
  }

  function armGestureClick() {
    suppressClick.current = true;
    window.clearTimeout(suppressTimer.current);
    suppressTimer.current = window.setTimeout(() => {
      suppressClick.current = false;
    }, LEVER_TAP_GUARD_MS);
  }

  function releaseGestureClick() {
    suppressClick.current = false;
    window.clearTimeout(suppressTimer.current);
  }

  function stopListening() {
    unlisten.current?.();
    unlisten.current = null;
  }

  useEffect(() => () => {
    clearHold();
    releaseGestureClick();
    pinchOff.current?.();
    pinchOff.current = null;
    stopListening();
    cancelAnimationFrame(swipeFrame.current);
    window.clearTimeout(reactTimer.current);
  }, []);

  useEffect(() => {
    const onBlur = () => {
      if (drag.current.mode === "lift") onReorderEnd?.(id);
    };
    window.addEventListener("blur", onBlur);
    return () => window.removeEventListener("blur", onBlur);
  }, [id, onReorderEnd]);

  /** One transform per frame. React state catches up when the finger lifts. */
  function paintSwipe(px: number) {
    swipePending.current = px;
    const card = cardRef.current;
    const face = faceRef.current;
    if (card) {
      card.classList.toggle("is-raised", Math.abs(px) > 0.5);
      card.classList.toggle("is-edit", px < 0);
      card.classList.add("qz-on", "qz-lit");
      card.classList.remove("qz-rest");
      if (px < 0) card.classList.add("is-edit-closing");
      if (px > 0.5) card.classList.remove("is-edit-closing", "is-edit", "is-edit-locked");
      if (open && px < revealRef.current - 0.5) {
        card.dataset.alarm = "off";
        setAlarmDisarmed(true);
        stopDeleteAhooga();
        const glow = document.querySelector(".delete-screen-glow");
        if (glow instanceof HTMLElement) glow.style.display = "none";
      }
      if (editOpen && px > -revealRef.current + 0.5) card.classList.remove("is-edit-locked");
      if (editOpen && px <= -revealRef.current + 0.5 && !closing) {
        card.classList.add("is-edit-locked");
        card.classList.remove("is-edit-closing");
      }
      if (px >= 0 && px <= 0.5 && !card.classList.contains("is-edit-closing")) {
        card.classList.remove("qz-on", "is-edit");
        card.classList.add("qz-lit");
      }
    }
    if (face && !face.classList.contains("is-dragging")) face.classList.add("is-dragging");
    if (swipeFrame.current) return;
    swipeFrame.current = requestAnimationFrame(() => {
      swipeFrame.current = 0;
      const next = swipePending.current;
      const node = faceRef.current;
      const host = cardRef.current;
      if (next == null || !node || !host) return;
      host.style.setProperty("--swipe", `${next}px`);
      node.style.transform = `translateX(${next}px)`;
    });
  }

  function onPointerMove(event: PointerEvent) {
    const state = drag.current;
    if (state.pointer !== event.pointerId) return;
    lastPoint.current = { x: event.clientX, y: event.clientY };
    const travelX = event.clientX - state.startX;
    const travelY = event.clientY - state.startY;
    if (state.mode === "lift") {
      onReorderMove?.(id, event.clientY, event.clientX);
      return;
    }
    if (state.mode !== "pending" && state.mode !== "swipe") return;
    if (state.mode === "pending") {
      const nextHold = holdPhase(0, travelX, travelY);
      if (nextHold === "pending") return;
      clearHold();
      if (nextHold === "scroll") {
        state.mode = "scroll";
        state.axis = "scroll";
        return;
      }
      state.mode = "swipe";
      state.axis = "drag";
      armGestureClick();
      const suppress = openingClickSuppressed(open || editOpen, state.origin, travelX, revealRef.current);
      if (suppress) replaySettle.current = false;
      const armed = lockDragArmed(phase.current);
      phase.current = armed.drag;
      if (armed.cue && !suppress) playLockCue(armed.cue);
      paintSwipe(phase.current.offset);
      try {
        state.node?.setPointerCapture(event.pointerId);
      } catch {
        /* The pointer may already be gone. */
      }
    }
    if (state.mode !== "swipe") return;
    const dt = Math.max(1, event.timeStamp - state.lastT);
    state.velocity = (event.clientX - state.lastX) / dt;
    state.lastX = event.clientX;
    state.lastT = event.timeStamp;
    const latched = latchedOffset(state.side, state.origin, travelX, revealRef.current);
    state.side = latched.side;
    const dx = latched.dx;
    const positive = clampSwipe(state.origin + dx, revealRef.current);
    const next = latched.side === "edit" ? latched.offset : positive;
    if (next < revealRef.current) replaySettle.current = true;
    if (
      crossedLock(state.offset, next, revealRef.current) ||
      crossedEditLock(state.offset, next, revealRef.current)
    ) {
      playLockCue("end");
      hapticPageLand();
    }
    const moved = lockDragMoved(phase.current, next, revealRef.current);
    phase.current = moved.drag;
    if (moved.cue) playLockCue(moved.cue);
    state.offset = next;
    paintSwipe(next);
  }

  function finish(event: { pointerId: number }) {
    const state = drag.current;
    if (state.pointer !== event.pointerId) return;
    pinchOff.current?.();
    pinchOff.current = null;
    const mode = state.mode;
    clearHold();
    stopListening();
    cancelAnimationFrame(swipeFrame.current);
    swipeFrame.current = 0;
    state.pointer = -1;
    state.mode = "idle";
    state.axis = "undecided";
    if (mode === "lift") {
      onReorderEnd?.(id);
      return;
    }
    if (mode !== "swipe") {
      const heldClose = !!cardRef.current?.classList.contains("is-edit-closing") && Math.abs(state.offset) > 0.5;
      if ((open || editOpen || heldClose) && mode === "pending") {
        const card = cardRef.current;
        const face = faceRef.current;
        const ease = !reduced();
        if (editOpen || heldClose) springSide.current = "edit";
        if (card && face && ease) {
          springing.current = true;
          card.classList.add("is-raised");
          if (editOpen || heldClose) card.classList.add("is-edit", "is-edit-closing");
          card.classList.remove("is-edit-locked");
          card.dataset.alarm = "off";
          face.style.transition = "transform 160ms ease-out";
          face.style.transform = "translateX(0px)";
          card.style.setProperty("--swipe", "0px");
        }
        window.clearTimeout(reactTimer.current);
        reactTimer.current = window.setTimeout(() => {
          setEditOpen(false);
          if (ease) setClosing(true);
          if (editOpen || heldClose) stopPeacefulMusic();
          onClose();
        }, 0);
      }
      return;
    }
    state.endedAt = performance.now();
    const sideNow = state.side;
    const end = settleSwipe(state.offset, revealRef.current);
    const settled = lockDragSettled(phase.current, end, revealRef.current);
    phase.current = settled.drag;
    const replayCue = Boolean(settled.cue && end === "shut" && replaySettle.current);
    const target = end === "open" ? (sideNow === "edit" ? -revealRef.current : revealRef.current) : 0;
    const from = state.offset;
    const animate = Math.abs(from) > 0.5 && end === "shut" && !reduced();
    if (animate) springSide.current = sideNow === "edit" ? "edit" : "delete";
    const card = cardRef.current;
    const face = faceRef.current;
    if (animate && card && sideNow === "edit") {
      card.classList.add("is-edit", "is-edit-closing");
      card.classList.remove("is-edit-locked");
    }
    if (animate && face) {
      // The drag already painted this transform. Only retarget it. A class
      // change or a --swipe write here recalculates the whole card before paint.
      springing.current = true;
      face.style.transition = "transform 160ms ease-out";
      face.style.transform = "translateX(0px)";
    } else if (card && face) {
      if (replayCue && settled.cue) playLockCue(settled.cue);
      face.classList.remove("is-dragging");
      if (Math.abs(target) > 0.5) card.classList.add("is-raised");
      card.classList.toggle("is-edit", target < -0.5);
      card.style.setProperty("--swipe", `${target}px`);
      springing.current = false;
      face.style.transition = "none";
      face.style.transform = `translateX(${target}px)`;
    }
    window.clearTimeout(reactTimer.current);
    reactTimer.current = window.setTimeout(() => {
      if (animate && replayCue && settled.cue) playLockCue(settled.cue);
      // The drag wrote --swipe directly. React will not write the same
      // number twice, so park the closed value before the inline transform ends.
      cardRef.current?.style.setProperty("--swipe", `${target}px`);
      setDragging(false);
      setOffset(target);
      if (end === "open" && sideNow === "edit") {
        cardRef.current?.classList.remove("is-edit-closing");
        cardRef.current?.classList.add("is-edit-locked");
        setEditOpen(true);
        setClosing(false);
        startPeacefulMusic();
        onClose();
        requestAnimationFrame(() => {
          if (springing.current || drag.current.pointer !== -1) return;
          const node = faceRef.current;
          if (!node) return;
          node.style.transition = "";
          node.style.transform = "";
        });
      } else if (end === "open") {
        if (cardRef.current) cardRef.current.dataset.alarm = "open";
        setAlarmDisarmed(false);
        setEditOpen(false);
        setClosing(false);
        onOpen();
        requestAnimationFrame(() => {
          if (springing.current || drag.current.pointer !== -1) return;
          const node = faceRef.current;
          if (!node) return;
          node.style.transition = "";
          node.style.transform = "";
        });
      } else {
        setEditOpen(false);
        if (animate) setClosing(true);
        else {
          springSide.current = null;
          setClosing(false);
        }
        setAlarmDisarmed(false);
        if (sideNow === "edit" || editOpen) stopPeacefulMusic();
        onClose();
      }
    }, 0);
  }

  gestureApi.current.move = onPointerMove;
  gestureApi.current.up = finish;

  /** A second finger. Put the card back. Do not open, close, or delete. */
  function abortForPinch() {
    pinchOff.current?.();
    pinchOff.current = null;
    const state = drag.current;
    if (state.pointer === -1) return;
    const origin = state.origin;
    clearHold();
    try {
      state.node?.releasePointerCapture(state.pointer);
    } catch {
      /* The pointer is already gone. */
    }
    stopListening();
    cancelAnimationFrame(swipeFrame.current);
    swipeFrame.current = 0;
    state.pointer = -1;
    state.mode = "idle";
    state.axis = "undecided";
    state.offset = origin;
    state.velocity = 0;
    const card = cardRef.current;
    const face = faceRef.current;
    if (card && face) {
      face.classList.remove("is-dragging");
      card.classList.toggle("is-raised", Math.abs(origin) > 0.5);
      card.classList.toggle("is-edit", origin < -0.5);
      card.style.setProperty("--swipe", `${origin}px`);
      face.style.transition = "none";
      face.style.transform = `translateX(${origin}px)`;
    }
    setDragging(false);
    setOffset(origin);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLLIElement>) {
    if (event.button !== 0) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest(".stack-swipe-delete, .stack-swipe-edit")) {
      releaseGestureClick();
      setClosing(false);
      return;
    }
    if (target.closest(".stack-remove, .rounded-lamp")) return;
    if (fromEditor(target)) return;
    if (locked || leaving || reordering) return;
    if (drag.current.pointer !== -1) return;
    if (feedPhase === "canceling" || feedPhase === "saving") onFeedRelease?.();
    const opened = openStackCard();
    if (opened && opened !== event.currentTarget) closeOpenStackCard?.();
    window.setTimeout(() => unlockAppAudio(), 0);
    const side = revealRef.current;
    replaySettle.current = true;
    releaseGestureClick();
    let heldClose = 0;
    if (closing || event.currentTarget.classList.contains("is-edit-closing")) {
      const face = faceRef.current;
      const tx = face ? new DOMMatrix(getComputedStyle(face).transform).m41 : 0;
      if (tx >= 0) {
        setClosing(false);
        event.currentTarget.classList.remove("is-edit-closing");
      } else {
        heldClose = tx;
        if (face) {
          face.style.transition = "none";
          face.style.transform = `translateX(${tx}px)`;
        }
        event.currentTarget.style.setProperty("--swipe", `${tx}px`);
        setOffset(tx);
        setDragging(true);
      }
    }
    phase.current = freshLockDrag(open ? side : editOpen ? -side : heldClose);
    const node = event.currentTarget;
    try {
      node.setPointerCapture(event.pointerId);
    } catch {
      /* The pointer may already be gone. */
    }
    drag.current = {
      pointer: event.pointerId,
      axis: "undecided",
      mode: "pending",
      side: open ? "delete" : editOpen ? "edit" : "closed",
      startX: event.clientX,
      startY: event.clientY,
      origin: open ? side : editOpen ? -side : heldClose,
      lastX: event.clientX,
      lastT: event.timeStamp,
      velocity: 0,
      offset: open ? side : editOpen ? -side : heldClose,
      endedAt: drag.current.endedAt,
      node,
    };
    lastPoint.current = { x: event.clientX, y: event.clientY };
    stopListening();
    const pointerId = event.pointerId;
    const move = (native: PointerEvent) => {
      if (native.pointerId !== pointerId) return;
      gestureApi.current.move(native);
    };
    const up = (native: PointerEvent) => {
      if (native.pointerId !== pointerId) return;
      gestureApi.current.up(native);
      settleEditClose();
    };
    const blockTouch = (touch: TouchEvent) => {
      if (touch.touches.length >= 2) return;
      const state = drag.current;
      const finger = touch.touches[0];
      const horizontal =
        finger != null &&
        Math.abs(finger.clientX - state.startX) >= SWIPE_COMMIT_PX &&
        Math.abs(finger.clientX - state.startX) > Math.abs(finger.clientY - state.startY);
      if ((state.mode === "lift" || state.mode === "swipe" || horizontal) && touch.cancelable) {
        touch.preventDefault();
      }
    };
    pinchOff.current?.();
    pinchOff.current = onPinchRelease(abortForPinch);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerup", up, { passive: true });
    const cancel = (native: PointerEvent) => {
      if (native.pointerId !== pointerId) return;
      const state = drag.current;
      if (state.pointer !== native.pointerId) return;
      if (state.mode === "lift") {
        pinchOff.current?.();
        pinchOff.current = null;
        clearHold();
        stopListening();
        state.pointer = -1;
        state.mode = "idle";
        onReorderCancel?.(id);
        return;
      }
      gestureApi.current.up(native);
      settleEditClose();
    };
    window.addEventListener("pointercancel", cancel, { passive: true });
    window.addEventListener("touchmove", blockTouch, { passive: false });
    unlisten.current = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("touchmove", blockTouch);
      unlisten.current = null;
    };
    clearHold();
    if (!canReorder || open || editOpen || editModeRef.current || reorderRole !== "idle") return;
    if (cardIsOpen(event.currentTarget)) return;
    holdTimer.current = window.setTimeout(() => {
      const state = drag.current;
      if (state.mode !== "pending" || state.pointer !== pointerId) return;
      if (editModeRef.current || cardIsOpen(cardRef.current)) return;
      const held = holdPhase(
        BOARD_HOLD_MS,
        lastPoint.current.x - state.startX,
        lastPoint.current.y - state.startY,
      );
      if (held !== "lift") return;
      const host = cardRef.current;
      if (host) {
        host.classList.add("qz-on", "qz-lit");
        host.classList.remove("qz-rest", "is-edit-closing", "is-edit", "is-edit-locked");
      }
      state.mode = "lift";
      state.axis = "undecided";
      armGestureClick();
      try {
        state.node?.setPointerCapture(pointerId);
      } catch {
        /* The pointer may already be gone. */
      }
      onReorderStart?.(id, lastPoint.current.y);
    }, BOARD_HOLD_MS);
  }

  function depart() {
    if (leaving) return;
    if (reduced()) {
      stopDeleteAhooga();
      playSwipeTone("clunk");
      onDelete();
      return;
    }
    onDepart();
  }

  const prevFeed = useRef(feedPhase);
  useLayoutEffect(() => {
    const was = prevFeed.current;
    prevFeed.current = feedPhase;
    if (feedPhase === "canceling" || feedPhase === "saving") {
      editModeRef.current = false;
    }
    if (was === "idle" && feedPhase !== "idle") {
      const host = cardRef.current;
      const face = faceRef.current;
      const win = host?.querySelector(".stack-swipe-window");
      if (face) face.style.transition = "";
      if (win instanceof HTMLElement) {
        win.style.transition = "";
        win.style.transform = "";
      }
    }
    if (was !== "idle" && feedPhase === "idle") {
      const host = cardRef.current;
      const face = faceRef.current;
      const userSwipe = open || drag.current.pointer !== -1 || drag.current.mode === "swipe" || Math.abs(drag.current.offset) > 0.5;
      editModeRef.current = false;
      setEditMode(false);
      if (!userSwipe) {
        setEditOpen(false);
        setOffset(0);
      }
      if (host) {
        host.classList.remove("is-edit", "is-edit-closing", "is-edit-locked", "is-edit-mode", "is-quill-held", "is-feed");
        if (!userSwipe) host.classList.remove("is-raised");
        host.style.setProperty("--feed-shift", "0px");
        host.style.transform = "";
        if (!userSwipe) host.style.setProperty("--swipe", "0px");
      }
      if (!userSwipe && face) {
        face.style.transition = "none";
        face.style.transform = "";
      }
      const win = host?.querySelector(".stack-swipe-window");
      if (!userSwipe && win instanceof HTMLElement) {
        win.style.transition = "none";
        win.style.transform = "";
      }
    }
  }, [feedPhase, open]);

  const closeEditWellRef = useRef<() => void>(() => {});
  const closeOpenCardRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!open && !editOpen && !editMode) return;
    const close = () => closeOpenCardRef.current();
    closeOpenStackCard = close;
    return () => {
      if (closeOpenStackCard === close) closeOpenStackCard = null;
    };
  }, [open, editOpen, editMode]);

  function settleEditClose() {
    const host = cardRef.current;
    if (editModeRef.current) return;
    if (!host?.classList.contains("is-edit-closing")) return;
    const face = faceRef.current;
    const tx = face ? new DOMMatrix(getComputedStyle(face).transform).m41 : 0;
    if (Math.abs(tx) <= 0.5 && drag.current.pointer === -1 && !editOpen && !editModeRef.current) {
      hideEditQuill(host);
      return;
    }
    if (editCloseTimer.current) return;
    editCloseTimer.current = window.setTimeout(() => hideEditQuillIfShut(cardRef.current), 280);
  }

  function hideEditQuillIfShut(host: HTMLElement | null) {
    const face = faceRef.current;
    const tx = face ? new DOMMatrix(getComputedStyle(face).transform).m41 : 0;
    if (Math.abs(tx) > 0.5) {
      window.clearTimeout(editCloseTimer.current);
      editCloseTimer.current = window.setTimeout(() => hideEditQuillIfShut(cardRef.current), 40);
      return;
    }
    hideEditQuill(host);
  }

  useEffect(() => {
    if (!closing || editModeRef.current) return;
    if (!cardRef.current?.classList.contains("is-edit-closing")) return;
    if (editCloseTimer.current) return;
    editCloseTimer.current = window.setTimeout(() => {
      const host = cardRef.current;
      const face = faceRef.current;
      const tx = face ? new DOMMatrix(getComputedStyle(face).transform).m41 : 0;
      if (host?.classList.contains("is-edit-closing") && Math.abs(tx) <= 0.5) {
        host.classList.remove("is-edit", "is-edit-closing", "is-edit-locked", "is-edit-mode", "is-raised");
      }
    }, 280);
  }, [closing]);

  function hideEditQuill(host: HTMLElement | null) {
    if (editModeRef.current) return;
    window.clearTimeout(editCloseTimer.current);
    editCloseTimer.current = 0;
    springing.current = false;
    springSide.current = null;
    setClosing(false);
    setEditOpen(false);
    setEditMode(false);
    if (host) {
      host.classList.remove("is-edit", "is-edit-closing", "is-edit-locked", "is-edit-mode", "is-quill-held", "is-raised", "qz-on");
      host.classList.add("qz-lit");
      host.style.setProperty("--swipe", "0px");
    }
  }

  function closeEditWell() {
    const host = cardRef.current;
    const face = faceRef.current;
    const ease = !reduced();
    drag.current.offset = 0;
    drag.current.mode = "idle";
    setOffset(0);
    setEditOpen(false);
    editModeRef.current = false;
    setEditMode(false);
    springSide.current = "edit";
    if (host) {
      host.classList.add("is-edit", "is-edit-closing", "is-raised", "qz-on", "qz-lit");
      host.classList.remove("is-edit-mode", "is-edit-locked", "is-quill-held", "qz-rest");
    }
    if (ease && face) {
      springing.current = true;
      setClosing(true);
      face.style.transition = "transform 160ms ease-out";
      face.style.transform = "translateX(0px)";
      host?.style.setProperty("--swipe", "0px");
      window.clearTimeout(editCloseTimer.current);
      editCloseTimer.current = window.setTimeout(() => hideEditQuillIfShut(cardRef.current), 280);
    } else {
      hideEditQuill(host);
      if (face) {
        face.style.transition = "";
        face.style.transform = "";
      }
    }
    stopPeacefulMusic();
    onClose();
  }
  useEffect(() => {
    closeEditWellRef.current = closeEditWell;
    closeOpenCardRef.current = () => {
      if (editModeRef.current || editOpen) {
        closeEditWell();
        return;
      }
      const host = cardRef.current;
      const face = faceRef.current;
      drag.current.offset = 0;
      drag.current.mode = "idle";
      setOffset(0);
      setClosing(false);
      if (host) {
        host.style.setProperty("--swipe", "0px");
        host.classList.remove("is-raised", "qz-on", "qz-rest", "is-edit-closing");
        host.classList.add("qz-lit");
      }
      if (face) {
        face.style.transition = "";
        face.style.transform = "";
      }
      onClose();
    };
  });

  function onLeverClick() {
    if (!leverTapDeletes(performance.now() - drag.current.endedAt)) return;
    depart();
  }

  const liveSwipe = drag.current.mode === "swipe" ? drag.current.offset : shown;
  const editing = !editMode && (liveSwipe < 0 || editOpen || (closing && springSide.current === "edit"));
  const liveDragging = dragging || drag.current.mode === "swipe";
  const alarm = leaving || closing || alarmDisarmed ? "off" : dragging && offset > 0 ? "drag" : open && !dragging ? "open" : "off";
  const holeWell = reorderRole === "hole";
  const wellOn = true;
  const wellLit = true;

  useLayoutEffect(() => {
    if (alarm !== "open") {
      setGlowPoint((current) => (current == null ? current : null));
      return;
    }
    const card = cardRef.current;
    const button = card?.querySelector(".stack-swipe-delete");
    if (!(button instanceof HTMLElement) || !card) return;
    const place = () => {
      const rect = button.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const bulb = button.querySelector(".stack-swipe-push");
      let radius = 0;
      if (bulb instanceof HTMLElement) {
        const box = bulb.getBoundingClientRect();
        const ring = getComputedStyle(bulb).boxShadow.match(/0px 0px 0px ([0-9.]+)px/);
        const spread = ring ? Number(ring[1]) : 0;
        radius = box.width / 2 + spread;
      }
      setGlowPoint((current) => {
        if (
          current &&
          Math.abs(current.x - x) < 0.5 &&
          Math.abs(current.y - y) < 0.5 &&
          Math.abs(current.r - radius) < 0.5
        ) return current;
        return { x, y, r: radius };
      });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(button);
    observer.observe(card);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    const viewport = window.visualViewport;
    viewport?.addEventListener("scroll", place);
    viewport?.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      viewport?.removeEventListener("scroll", place);
      viewport?.removeEventListener("resize", place);
    };
  }, [alarm]);

  useLayoutEffect(() => {
    if (alarm !== "open" || breathAligned.current) return;
    const startedAt = breathStart.current;
    if (startedAt == null) return;
    let frame = 0;
    const align = () => {
      if (breathAligned.current) return;
      const glow = document.querySelector(".delete-screen-glow");
      const nodes = [
        glow,
        cardRef.current?.querySelector(".delete-filament"),
        cardRef.current?.querySelector(".delete-bulb-core"),
      ];
      const glowAnim = glow instanceof Element ? glow.getAnimations()[0] : undefined;
      if (!glowAnim) {
        frame = requestAnimationFrame(align);
        return;
      }
      for (const node of nodes) {
        if (!(node instanceof Element)) continue;
        for (const anim of node.getAnimations()) {
          try {
            anim.startTime = startedAt;
          } catch {
            /* A finished animation can refuse a new start. */
          }
        }
      }
      breathAligned.current = true;
    };
    align();
    return () => cancelAnimationFrame(frame);
  }, [alarm, glowPoint]);

  return (
    <li
      ref={cardRef}
      className={`stack-swipe${feedLocked && !open && !dragging ? "" : (Math.abs(liveSwipe) > 0.5 || editOpen || (editMode && feedPhase !== "idle") || leaving ? " is-raised" : "") + (closing ? " is-raised" : "")}${editing ? " is-edit" : ""}${feedPhase !== "idle" && feedPhase !== "canceling" && feedPhase !== "saving" ? " is-edit-mode" : ""}${holdQuill ? " is-quill-held" : ""}${waitWell ? " is-wait-well" : ""}${feedPhase !== "idle" ? ` is-feed is-feed-${feedPhase}` : ""}${holeWell ? " is-hole" : ""}${leaving ? " is-departing" : ""}${paying ? " is-paying" : ""}${lowering ? " is-lowering" : ""}${cover === "arm" || cover === "over" || shell ? " is-remnant" : ""}${cover === "arm" || cover === "over" ? " is-cover-ready" : ""}${cover === "over" ? " is-covering" : ""}${cover === "front" ? " is-cover-front" : ""}${shell ? " is-collapsing is-reeled" : ""}${rising ? " is-rising" : ""}${reelCard ? " is-reel-card" : ""}${reorderRole === "lifted" || reorderRole === "settling" ? " is-lifted" : ""}${reorderRole === "settling" ? " is-settling" : ""}${reorderShift !== 0 ? " is-slot-shifted" : ""}${feedShift < 0 ? " is-climb-follow" : ""}${feedShift > 0 ? " is-climb-drop" : ""}${wellOn ? " qz-on" : ""} qz-lit${closing && editing ? " is-edit-closing" : ""}${editOpen && !closing && !editMode ? " is-edit-locked" : ""}`}
      data-swipe-id={id}
      data-open={open ? "true" : "false"}
      data-alarm={alarm}
      data-winch={winch ? "card" : undefined}
      data-zone-up={zone.up}
      data-zone-down={zone.down}
      onPointerDown={onPointerDown}
      onClickCapture={(event) => {
        if (!suppressClick.current) return;
        const onLever = event.target instanceof Element && event.target.closest(".stack-swipe-delete") != null;
        if (!swallowGestureClick(onLever)) return;
        releaseGestureClick();
        event.preventDefault();
        event.stopPropagation();
      }}
      onContextMenu={(event) => {
        if (drag.current.mode === "pending" || drag.current.mode === "lift") event.preventDefault();
      }}
      style={{
        ["--reveal" as string]: `${reveal}px`,
        ["--swipe" as string]: `${liveSwipe}px`,
        ["--zone-up" as string]: `${zone.up}px`,
        ["--zone-down" as string]: `${zone.down}px`,
        ["--drag-y" as string]: `${reorderDrag}px`,
        ["--drag-x" as string]: `${reorderDragX}px`,
        ["--slot-shift" as string]: `${reorderShift < 0 ? 0 : reorderShift}px`,
        ["--feed-shift" as string]: `${reorderShift < 0 ? reorderShift : feedShift}px`,
        ["--climb-drop-delay" as string]: `${climbDelayMs}ms`,
        ["--climb-step-ms" as string]: `${climbStepMs}ms`,
        ["--face-shift" as string]: `${faceShift}px`,
        ["--cover" as string]: cover === "arm" || cover === "over" ? `${coverShift}px` : undefined,
        ["--reel" as string]: shell ? `${shell.lift && shell.lift > 0 ? shell.lift + shell.height : shell.height}px` : undefined,
        ["--lift" as string]: shell ? `${shell.lift ?? 0}px` : undefined,
        height: shell ? `${shell.height}px` : undefined,
        marginTop: shell ? `${shell.marginTop}px` : undefined,
        marginBottom: shell?.marginBottom ? `${shell.marginBottom}px` : undefined,
      }}
    >
      {hanging ? (
        <>
          <span className="mock-link is-left" aria-hidden="true" />
          <span className="mock-link is-right" aria-hidden="true" />
        </>
      ) : null}
      <span className="mock-plate" aria-hidden="true" />
      <span className="mock-slot" data-base-well="crystal">
        <QuartzWell id={id} lit={wellLit}>
          <button
            type="button"
            className="stack-swipe-edit qbtn is-flush"
            aria-label={`Edit ${label}`}
            tabIndex={-1}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (waitWell || editModeRef.current || editMode || feedPhase !== "idle") {
                const host = cardRef.current;
                const face = faceRef.current;
                const coverQuill = feedPhase === "editing" || feedPhase === "tuck" || feedPhase === "canceling" || feedPhase === "saving" || waitWell;
                editModeRef.current = false;
                setEditMode(false);
                setEditOpen(false);
                setClosing(false);
                setOffset(0);
                drag.current.offset = 0;
                drag.current.mode = "idle";
                if (host) {
                  host.classList.remove("is-edit", "is-edit-closing", "is-edit-locked", "is-edit-mode", "is-raised");
                  if (coverQuill) host.classList.add("is-quill-held", "qz-on", "qz-lit");
                  else host.classList.remove("is-quill-held");
                  if (!cardTucked(feedPhase) && !coverQuill) host.classList.remove("is-feed");
                  host.style.setProperty("--swipe", "0px");
                }
                if (face) {
                  face.style.transition = "";
                  face.style.transform = "";
                }
                stopPeacefulMusic();
                onCancelEdit?.(id);
                return;
              }
              playRewindSound();
              const host = cardRef.current;
              const face = faceRef.current;
              if (layoutIndex === 0) {
                // Card #1 is already at the dock. Keep the quill where the swipe left it.
                editModeRef.current = true;
                setEditMode(true);
                setEditOpen(true);
                setOffset(0);
                drag.current.offset = 0;
                if (host) {
                  host.classList.add("is-edit-mode", "is-quill-held", "qz-on", "qz-lit");
                  host.style.setProperty("--swipe", "0px");
                }
                if (face) {
                  face.style.transition = "none";
                  face.style.transform = "translateX(0px)";
                }
                onBeginEdit?.(id);
                return;
              }
              // Close the swipe before the climb. Edit Mode stays off until the card is at #1.
              editModeRef.current = false;
              setEditMode(false);
              setEditOpen(false);
              setClosing(false);
              setOffset(0);
              drag.current.offset = 0;
              drag.current.mode = "idle";
              if (host) {
                host.classList.remove("is-edit", "is-edit-closing", "is-edit-locked", "is-edit-mode", "is-quill-held", "is-raised");
                host.classList.add("qz-lit");
                host.style.setProperty("--swipe", "0px");
              }
              if (face) {
                face.style.transition = "none";
                face.style.transform = "translateX(0px)";
              }
              onClose();
              onBeginEdit?.(id);
            }}
          >
            <EditQuill id={id} />
          </button>
        </QuartzWell>
      </span>
      <span className="mock-glow" aria-hidden="true" />
      <span className="mock-hole is-top is-left" aria-hidden="true" />
      <span className="mock-hole is-top is-right" aria-hidden="true" />
      <span className="mock-hole is-bottom is-left" aria-hidden="true" />
      <span className="mock-hole is-bottom is-right" aria-hidden="true" />
      <span className="stack-empty-plate" aria-hidden="true" />
      {zone.up > 0.5 ? <div className="stack-swipe-zone is-up" aria-hidden="true" /> : null}
      {zone.down > 0.5 ? <div className="stack-swipe-zone is-down" aria-hidden="true" /> : null}
      <button
        type="button"
        className="stack-swipe-delete"
        aria-label={`Delete ${label}`}
        onPointerUp={(event) => {
          if (leverTapDeletes(performance.now() - drag.current.endedAt)) return;
          event.preventDefault();
        }}
        onClick={onLeverClick}
      >
        <span className="stack-swipe-plate" aria-hidden="true">
          {/* saved for settings tray: lighthouse beams (.delete-beam) stay in CSS and are not mounted. */}
          <span className="delete-amber" aria-hidden="true" />
          <span className="stack-swipe-push">
            <span className="delete-bulb-core" aria-hidden="true" />
            <DeleteFilament />
          </span>
        </span>
      </button>
      <div className={`stack-swipe-window${paying || lowering ? " is-masked" : ""}`}>
        <div
          ref={faceRef}
          className={liveDragging ? "stack-swipe-face is-dragging" : "stack-swipe-face"}
          onTransitionEnd={(event) => {
            if (event.target !== event.currentTarget || event.propertyName !== "transform") return;
            if (drag.current.mode === "swipe" || drag.current.mode === "lift") return;
            if (drag.current.mode === "pending" && Math.abs(new DOMMatrix(getComputedStyle(event.currentTarget).transform).m41) > 0.5) return;
            if (editModeRef.current) return;
            const face = faceRef.current;
            const host = cardRef.current;
            const tx = face ? new DOMMatrix(getComputedStyle(face).transform).m41 : 0;
            if (Math.abs(tx) > 0.5) return;
            if (host && !open) host.style.setProperty("--swipe", "0px");
            if (face) {
              face.style.transition = "";
              face.style.transform = "";
            }
            hideEditQuill(host);
            setOffset(0);
          }}
          onKeyDown={(event) => {
            if (fromEditor(event.target) || fromEditor(document.activeElement)) return;
            if (event.key !== "Backspace" && event.key !== "Delete") return;
            event.preventDefault();
            event.stopPropagation();
            onDelete();
          }}
          onBeforeInput={(event) => {
            if (fromEditor(event.target)) return;
            const inputType = (event.nativeEvent as InputEvent).inputType;
            if (inputType !== "deleteContentBackward" && inputType !== "deleteContentForward") return;
            event.preventDefault();
          }}
          tabIndex={0}
        >
          {children}
        </div>
      </div>
      {alarm === "open" && glowPoint
        ? createPortal(
            <div
              className="delete-screen-glow"
              style={{
                ["--glow-x" as string]: `${glowPoint.x}px`,
                ["--glow-y" as string]: `${glowPoint.y}px`,
                ["--glow-r" as string]: `${glowPoint.r}px`,
              }}
              aria-hidden="true"
            />,
            document.body,
          )
        : null}
    </li>
  );
}
