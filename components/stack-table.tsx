"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from "react";

import { BlurVeil, armCoinGlint } from "@/components/blur-veil";

/** A wheel or swipe inside the panel's own scroller stays there, until that scroller is at its end. */
function scrollsInside(target: EventTarget | null, deltaY: number): boolean {
  return touchTargetCanScroll(target, deltaY);
}
import { COIN_PRESS_BOTTOM_MS, COIN_PRESS_CLASS, coinPressProps, prefersReducedMotion } from "@/lib/coin-press";
import { applyTraySlideMs, EDIT_MACHINE_DEFAULT_MS, traySlideMs } from "@/lib/edit-speeds";
import { PUSH_SEAM_PX, PUSH_STYLE, pushFor, pushMax } from "@/lib/nameplate-push";
import { downloadComboScrollTop, downloadTrayFloor } from "@/lib/page-floor";
import { syncPageFloor } from "@/components/page-floor";
import { releasePageScrollPin, scrollPageTo } from "@/components/page-snap";
import { DownloadList } from "@/components/download-list";
import { CoinFace } from "@/components/coin-face";
import { playFurnaceRoar, stopFurnaceRoar } from "@/lib/furnace-sound";
import { publishForge, restForge, type ForgeCard } from "@/lib/furnace";
import { RoundedLight } from "@/components/rounded-light";
import { SplitFlap } from "@/components/split-flap";
import { EditQuill } from "@/components/edit-quill";
import { QuartzWell } from "@/components/quartz-well";
import { DELETE_SHOOT_MS } from "@/lib/delete-alarm";
import {
  COVER_FRAME_MS,
  COVER_SLIDE_MS,
  advanceDeleteCover,
  beginDeleteCover,
  deleteRowLocked,
  queuedCoverId,
  type DeleteCover,
} from "@/lib/delete-cover";
import { playDownloadSound, unlockDownloadSound } from "@/lib/download-sound";
import { playSwipeTone, unlockFlapSamples } from "@/lib/flap-sound";
import {
  REORDER_SLIDE_MS,
  clampLiftTop,
  holeFromLift,
  reorderDrift,
  reorderLines,
  restingTranslate,
  type SlotBox,
} from "@/lib/board-gesture";
import { hapticClick } from "@/lib/haptics";
import { setFlapTalkHeld } from "@/lib/flap-sound";
import { playReelClick } from "@/lib/reel-click";
import { spinSoundEnabled } from "@/lib/spin-overlay";
import { pausePageScroll, resumePageScroll, touchTargetCanScroll } from "@/lib/page-scroll-lock";
import { playBoardLiftPop } from "@/lib/stretch-pop";
import { emptyPullAdd, finishPullCascade, notePullAdd, type PullAddResult } from "@/lib/pull-stack";
import { linePurityFactor, linePurityLabel } from "@/lib/purity-haggle";
import { DescriptionFlaps } from "@/components/description-flaps";
import { SwipeCard } from "@/components/swipe-card";
import { unlockReelClick } from "@/lib/reel-click";
import {
  FLAP_BOARD_COLUMNS,
  FLAP_CAP_MS,
  FLAP_DESCRIPTION,
  flapText,
  FLAP_TOTAL_COLUMNS,
  FLAP_TOTAL_WORD_COLUMNS,
} from "@/lib/split-flap";
import {
  flapMoney,
  readStack,
  CLEAR_STACK_EVENT,
  TEMP_CLEAR_ALL,
  clearAllLines,
  removeLine,
  renameLine,
  updateLine,
  rowMelt,
  STACK_CASCADE_MS,
  writeStack,
  type StackFace,
  type StackLine,
} from "@/lib/stack-board";
import {
  TOTAL_BOARD_ID,
  TOTAL_WORD_ID,
  priceCascade,
  rectIntersectsViewport,
  seedCascade,
  settleCascade,
  startCascade,
  syncCascadeLines,
  type CascadeBoard,
  type CascadeEffect,
  type CascadeSlot,
} from "@/lib/stack-cascade";
import { backspaceFlap, moveFlapCursor, openFlapCursor, pasteFlaps, typeFlapChar } from "@/lib/flap-edit";
import { commitDescription, cardRowLayout, cardMoneyRow, metalTone, type FlapSpan } from "@/lib/stack-face";
import { freshCardSnaps } from "@/lib/stack-flips";
import { STACK_LOWER_MS } from "@/lib/stack-motion";
import {
  EDIT_SPEED_DEFAULTS,
  clientEditSpeeds,
  editPayoutMs,
  subscribeEditSpeeds,
} from "@/lib/edit-speeds";
import { stackExport, type StackExportKind } from "@/lib/stack-export";
import { formatTotalAmount, totalBoardCopy } from "@/lib/stack-total";
import {
  editFeedTiming,
  cardTucked,
  chainsDocked,
  feedPlan,
  quillHeldUntilCovered,
  saveDescription,
  type EditFeedTiming,
  type EditSession,
} from "@/lib/edit-mode";
import { playSeatClick, stopPeacefulMusic } from "@/lib/edit-sound";
import { subscribeAppSettings } from "@/lib/app-settings";
import { armDisplayMoney } from "@/lib/format";
import { subscribeFxBook } from "@/lib/fx-rates";

export type StackSelection = {
  symbol: string;
  mark: string;
  name: string;
  grams: number;
  weightLabel: string;
  qty: number;
  purity?: number;
};

export type StackQuote = {
  symbol: string;
  usdPerTroyOz: number;
};

function coverSlack(): HTMLDivElement {
  const existing = document.querySelector<HTMLDivElement>("[data-cover-slack]");
  if (existing) return existing;
  const spacer = document.createElement("div");
  spacer.dataset.coverSlack = "";
  spacer.style.pointerEvents = "none";
  document.body.appendChild(spacer);
  return spacer;
}

/** Drop slack that sits below the viewport. Slack still on screen stays, or the rows snap back. */
function releaseCoverSlack(): void {
  const spacer = document.querySelector<HTMLDivElement>("[data-cover-slack]");
  const root = document.scrollingElement;
  if (!spacer || !root) return;
  const spare = root.scrollHeight - root.clientHeight - root.scrollTop;
  const next = Math.max(0, spacer.offsetHeight - Math.floor(spare));
  if (next === spacer.offsetHeight) return;
  spacer.style.height = `${next}px`;
  if (next === 0) spacer.remove();
}

function priceFor(quotes: readonly StackQuote[], symbol: string): number | null {
  const quote = quotes.find((entry) => entry.symbol === symbol);
  return quote && Number.isFinite(quote.usdPerTroyOz) ? quote.usdPerTroyOz : null;
}

export function StackTable({
  selection,
  quotes,
  pullSerial = 0,
  descText = "",
}: {
  selection: StackSelection | null;
  quotes: readonly StackQuote[];
  /** Increments once each time a full pull starts a spin. */
  pullSerial?: number;
  descText?: string;
}) {
  const [lines, setLines] = useState<StackLine[]>([]);
  const [ready, setReady] = useState(false);
  const [moneyKey, setMoneyKey] = useState("USD");
  const [editing, setEditing] = useState<string | null>(null);
  const [feed, setFeed] = useState<EditSession | null>(null);
  const [feedGeom, setFeedGeom] = useState({ rise: 0, pitch: 80, dockLift: 8 });
  const [chainHold, setChainHold] = useState(false);
  const chainHoldRef = useRef(false);
  const [feedMs, setFeedMs] = useState<EditFeedTiming>(() => editFeedTiming(0));
  const editSpeeds = useSyncExternalStore(subscribeEditSpeeds, clientEditSpeeds, () => EDIT_SPEED_DEFAULTS);
  const payoutMs = editPayoutMs(editSpeeds.machineMs);
  const payoutRef = useRef(payoutMs);
  payoutRef.current = payoutMs;
  useEffect(() => {
    const current = feedRef.current;
    if (!current) return;
    setFeedMs(editFeedTiming(current.fromIndex));
  }, [editSpeeds]);
  const [feedSnap, setFeedSnap] = useState(false);
  const feedRef = useRef<EditSession | null>(null);
  const saveCommitted = useRef(false);
  const feedTimers = useRef<number[]>([]);
  const descTextRef = useRef(descText);
  descTextRef.current = descText;
  feedRef.current = feed;
  const [editDraft, setEditDraft] = useState("");
  const [editCursor, setEditCursor] = useState(0);
  const draftRef = useRef<{ id: string; text: string; cursor: number; cap: number } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [cover, setCover] = useState<DeleteCover | null>(null);
  const [shift, setShift] = useState<StackFace[][] | null>(null);
  const [shiftStep, setShiftStep] = useState(0);
  const finalRef = useRef<StackLine[] | null>(null);
  const linesRef = useRef(lines);
  const phaseRef = useRef(emptyPullAdd());
  const seenPull = useRef(0);
  const selectionRef = useRef(selection);
  const quotesRef = useRef(quotes);
  const boardRef = useRef<HTMLElement>(null);
  const cardNodes = useRef(new Map<string, HTMLElement>());
  const totalNode = useRef<HTMLDivElement>(null);
  const slotsRef = useRef<CascadeSlot[] | null>(null);
  const cascadeTimers = useRef(new Map<string, number>());
  const quoteSeen = useRef<string | null>(null);
  const linesSeen = useRef<string | null>(null);
  const moneySeen = useRef<string | null>(null);
  const beginRef = useRef<(id: string) => void>(() => {});
  const [cascadeSlots, setCascadeSlots] = useState<CascadeSlot[] | null>(null);
  const decidedCards = useRef(new Set<string>());
  const introFlip = useRef(new Set<string>());
  const snapFresh = useRef(new Set<string>());
  const [introVersion, setIntroVersion] = useState(0);
  const payingRef = useRef<string | null>(null);
  const loweringRef = useRef<string | null>(null);
  const paidRef = useRef<string | null>(null);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [loweringId, setLoweringId] = useState<string | null>(null);
  /** The Download panel is mounted: sliding up, docked, or sliding down. */
  const [exportOpen, setExportOpen] = useState(false);
  useLayoutEffect(() => {
    applyTraySlideMs(exportPanel.current, traySlideMs(prefersReducedMotion()));
  }, [editSpeeds.traySlideMs, exportOpen]);
  /** The panel has slid up and sits on the nameplate. */
  const [exportDocked, setExportDocked] = useState(false);
  /** The notch crescent. Stays off while the panel is sliding, then fades in. */
  const [downloadGlow, setDownloadGlow] = useState(false);
  /** Crystal, thin ring, and the open glow. Clears at the bottom of a closing press, not with the panel. */
  const [iceOn, setIceOn] = useState(false);
  /** Wide spill, brass cover, shadow, and rim tint. Clears with the crystal, at the pressed spot. */
  const [downloadRaised, setDownloadRaised] = useState(false);
  /** Pointer is on the Download coin. Cleared on release, cancel, leave, or lost capture. */
  const [downloadPointer, setDownloadPointer] = useState(false);
  const [downloadGlint, setDownloadGlint] = useState(false);
  const downloadCoin = useRef<HTMLButtonElement | null>(null);
  const downloadScroll = useRef({ x: 0, y: 0, dragged: false, touch: false, handled: false });
  const glintTimer = useRef(0);
  const savedScroll = useRef(0);
  const downloadBusy = useRef(false);
  const downloadOpen = useRef(false);
  const downloadSnap = useRef(0);
  const downloadSnapGen = useRef(0);
  const exportPanel = useRef<HTMLDivElement | null>(null);
  const headRef = useRef<HTMLDivElement | null>(null);
  const pushLoop = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (pushLoop.current !== null) cancelAnimationFrame(pushLoop.current);
      window.clearTimeout(glintTimer.current);
      window.clearTimeout(downloadSnap.current);
    },
    [],
  );

  function pulseDownload() {
    armCoinGlint(setDownloadGlint, glintTimer);
  }

  /**
   * Hold flap ticks for the whole time the panel is mounted.
   * The flag is also set in the click, before this render, so the drums
   * that walk on the open frame stay quiet. Clearing waits until after
   * the close frame's layout effects.
   */
  useEffect(() => {
    if (!exportOpen) setFlapTalkHeld(false);
  }, [exportOpen]);

  /** Same page lock as the Info plate. The dialog keeps its own scroll; the plate behind it does not. */
  useEffect(() => {
    if (!exportOpen) return;
    pausePageScroll();
    const panel = exportPanel.current;
    let y: number | null = null;
    const hold = (event: Event) => {
      let delta = 0;
      if (event.type === "touchmove" && "touches" in event) {
        const touch = (event as TouchEvent).touches[0];
        if (touch) {
          delta = y == null ? 0 : touch.clientY - y;
          y = touch.clientY;
        }
      } else if (event.type === "wheel" && "deltaY" in event) {
        delta = -(event as WheelEvent).deltaY;
      }
      if (event.type === "touchmove" && delta === 0) return;
      if (scrollsInside(event.target, delta)) return;
      if (event.cancelable) event.preventDefault();
    };
    panel?.addEventListener("wheel", hold, { passive: false });
    panel?.addEventListener("touchmove", hold, { passive: false });
    return () => {
      panel?.removeEventListener("wheel", hold);
      panel?.removeEventListener("touchmove", hold);
      resumePageScroll();
    };
  }, [exportOpen]);
  const [precise, setPrecise] = useState<string | null>(null);
  const slackMark = useRef<string | null>(null);
  const reorderRef = useRef<{
    id: string;
    from: number;
    hole: number;
    anchorY: number;
    anchorX: number;
    slots: SlotBox[];
    dragY: number;
    dragX: number;
    windowNode: HTMLElement | null;
  } | null>(null);
  const reorderPin = useRef<(() => void) | null>(null);
  const reorderScrollTo = useRef<((next: number) => void) | null>(null);
  const dropTimer = useRef(0);
  const editClimbFrame = useRef(0);
  const editClimbOwned = useRef(false);
  const pendingEdit = useRef<{ id: string; fromIndex: number; originalDescription: string } | null>(null);
  const [reorder, setReorder] = useState<{
    id: string;
    from: number;
    hole: number;
    dragY: number;
    dragX: number;
    settling: boolean;
    slots: SlotBox[];
  } | null>(null);

  useEffect(() => () => {
    window.clearTimeout(dropTimer.current);
    reorderPin.current?.();
  }, []);
  const queuedDelete = useRef<string | null>(null);
  const queueFrame = useRef(0);
  const coverRef = useRef<DeleteCover | null>(null);
  const shiftRef = useRef<StackFace[][] | null>(null);
  linesRef.current = lines;
  coverRef.current = cover;
  shiftRef.current = shift;
  selectionRef.current = selection;
  quotesRef.current = quotes;
  const quoteKey = quotes.map((quote) => `${quote.symbol}:${quote.usdPerTroyOz}`).join("|");
  const lineKey = lines.map((line) => `${line.id}:${line.symbol}:${line.grams}:${line.qty}`).join("|");

  const elementVisible = useCallback((node: Element | null): boolean => {
    if (!node) return false;
    const view = node.ownerDocument?.defaultView;
    if (!view) return false;
    return rectIntersectsViewport(node.getBoundingClientRect(), { width: view.innerWidth, height: view.innerHeight });
  }, []);

  const measureVisible = useCallback(
    (id: string): boolean => {
      if (id === TOTAL_BOARD_ID) return elementVisible(totalNode.current);
      return elementVisible(cardNodes.current.get(id) ?? null);
    },
    [elementVisible],
  );

  const buildBoards = useCallback((): CascadeBoard[] => {
    const rows = linesRef.current;
    const priced = quotesRef.current;
    const next: CascadeBoard[] = rows.map((line) => ({
      id: line.id,
      live: cardMoneyRow(line.qty, rowMelt(priceFor(priced, line.symbol), line.grams, line.qty, linePurityFactor(line))).text,
      visible: measureVisible(line.id),
    }));
    const sum = rows.reduce((total, line) => {
      const melt = rowMelt(priceFor(priced, line.symbol), line.grams, line.qty, linePurityFactor(line));
      return total + (melt ?? 0);
    }, 0);
    const copy = totalBoardCopy(rows.length, formatTotalAmount(rows.length === 0 ? null : sum));
    const visible = measureVisible(TOTAL_BOARD_ID);
    next.push({ id: TOTAL_WORD_ID, live: copy.top, visible });
    next.push({ id: TOTAL_BOARD_ID, live: copy.bottom, visible });
    return next;
  }, [measureVisible]);

  const armEffects = useCallback((effects: readonly CascadeEffect[], now: number) => {
    for (const effect of effects) {
      if (effect.type === "cancel") {
        const timer = cascadeTimers.current.get(effect.id);
        if (timer !== undefined) window.clearTimeout(timer);
        cascadeTimers.current.delete(effect.id);
      } else if (effect.type === "schedule") {
        const existing = cascadeTimers.current.get(effect.id);
        if (existing !== undefined) window.clearTimeout(existing);
        const delay = Math.max(0, effect.at - now);
        const id = effect.id;
        const timer = window.setTimeout(() => {
          cascadeTimers.current.delete(id);
          beginRef.current(id);
        }, delay);
        cascadeTimers.current.set(id, timer);
      }
    }
  }, []);

  const adoptCascade = useCallback(
    (slots: CascadeSlot[], effects: readonly CascadeEffect[], now: number) => {
      slotsRef.current = slots;
      setCascadeSlots(slots);
      armEffects(effects, now);
    },
    [armEffects],
  );

  beginRef.current = (id: string) => {
    const slots = slotsRef.current;
    if (!slots) return;
    const now = performance.now();
    const step = startCascade(slots, id, now, measureVisible(id), motionReduced());
    adoptCascade(step.slots, step.effects, now);
  };

  function settleBoard(id: string) {
    const slots = slotsRef.current;
    if (!slots?.some((slot) => slot.id === id && slot.status === "flipping")) return;
    const now = performance.now();
    const step = settleCascade(slots, id, now, motionReduced(), buildBoards());
    adoptCascade(step.slots, step.effects, now);
  }

  function faceFor(id: string, live: string): { text: string; instant: boolean } {
    const slot = cascadeSlots?.find((entry) => entry.id === id);
    if (!slot) return { text: live, instant: false };
    return { text: slot.committed, instant: !slot.animate };
  }

  useEffect(() => () => window.cancelAnimationFrame(queueFrame.current), []);

  useEffect(() => {
    const timers = cascadeTimers.current;
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  useLayoutEffect(() => {
    if (!ready) return;
    let changed = false;
    for (const line of linesRef.current) {
      if (payingRef.current === line.id || loweringRef.current === line.id) continue;
      if (decidedCards.current.has(line.id)) continue;
      decidedCards.current.add(line.id);
      const node = cardNodes.current.get(line.id) ?? null;
      const view = node?.ownerDocument?.defaultView ?? null;
      const snaps = freshCardSnaps(
        node ? node.getBoundingClientRect() : null,
        view ? { width: view.innerWidth, height: view.innerHeight } : null,
      );
      if (snaps) {
        snapFresh.current.add(line.id);
        if (paidRef.current === line.id) releaseQueue(line.id);
      } else introFlip.current.add(line.id);
      changed = true;
    }
    if (changed) setIntroVersion((version) => version + 1);
  }, [ready, lineKey, payingId, loweringId]);

  useEffect(() => {
    snapFresh.current.clear();
  }, [introVersion]);

  useLayoutEffect(() => {
    if (!ready) return;
    const boards = buildBoards();
    const now = performance.now();
    if (quoteSeen.current === null) {
      quoteSeen.current = quoteKey;
      linesSeen.current = lineKey;
      moneySeen.current = moneyKey;
      const seeded = seedCascade(boards).map((slot) => ({ ...slot, animate: slot.visible }));
      slotsRef.current = seeded;
      setCascadeSlots(seeded);
      return;
    }
    const quoteChanged = quoteSeen.current !== quoteKey;
    const linesChanged = linesSeen.current !== lineKey;
    quoteSeen.current = quoteKey;
    linesSeen.current = lineKey;
    const moneyChanged = moneySeen.current !== moneyKey;
    moneySeen.current = moneyKey;
    if (!quoteChanged && !linesChanged && !moneyChanged) return;
    const step = quoteChanged || moneyChanged
      ? priceCascade(slotsRef.current ?? [], boards, now, motionReduced())
      : syncCascadeLines(slotsRef.current ?? [], boards);
    adoptCascade(step.slots, step.effects, now);
  }, [ready, quoteKey, lineKey, moneyKey, buildBoards, adoptCascade]);

  useEffect(() => {
    const stored = readStack(window.localStorage);
    phaseRef.current = { ...phaseRef.current, lines: stored };
    setLines(stored);
    setReady(true);
  }, []);

  useEffect(() => {
    armDisplayMoney();
    const bump = () => setMoneyKey(`${Date.now()}`);
    const stopSettings = subscribeAppSettings(bump);
    const stopFx = subscribeFxBook(bump);
    bump();
    return () => {
      stopSettings();
      stopFx();
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    writeStack(window.localStorage, lines);
  }, [lines, ready]);

  useEffect(() => {
    if (!TEMP_CLEAR_ALL) return;
    const onClear = () => {
      if (linesRef.current.length === 0) return;
      window.cancelAnimationFrame(queueFrame.current);
      queuedDelete.current = null;
      finalRef.current = null;
      playSwipeTone("clunk");
      phaseRef.current = { ...emptyPullAdd(), lines: clearAllLines() };
      setOpenId(null);
      draftRef.current = null;
      setEditing(null);
      setCover(null);
      setShift(null);
      setShiftStep(0);
      setLines(clearAllLines());
    };
    window.addEventListener(CLEAR_STACK_EVENT, onClear);
    return () => window.removeEventListener(CLEAR_STACK_EVENT, onClear);
  }, []);

  useLayoutEffect(() => {
    if (!cover || cover.tail) return;
    const marker = `${cover.id}:${cover.distance}`;
    if (slackMark.current === marker) return;
    slackMark.current = marker;
    const spacer = coverSlack();
    spacer.style.height = `${spacer.offsetHeight + cover.distance}px`;
  }, [cover]);

  useEffect(() => {
    if (cover) return;
    const release = () => releaseCoverSlack();
    release();
    document.addEventListener("scroll", release, { passive: true });
    return () => document.removeEventListener("scroll", release);
  }, [cover]);

  const rowBox = useRef(new Map<string, { rowHeight: number; totalHeight: number }>());

  useLayoutEffect(() => {
    const totalNode = boardRef.current?.querySelector(".split-total");
    const totalHeight = totalNode instanceof HTMLElement ? totalNode.offsetHeight : 0;
    for (const [id, node] of cardNodes.current) {
      rowBox.current.set(id, { rowHeight: node.offsetHeight, totalHeight });
    }
  }, [lines, ready]);

  function measureRow(lineId: string): { rowHeight: number; totalHeight: number } {
    const cached = rowBox.current.get(lineId);
    if (cached) return cached;
    return { rowHeight: 72, totalHeight: 40 };
  }

  function armCover(lineId: string, rows: readonly StackLine[]) {
    const index = rows.findIndex((entry) => entry.id === lineId);
    if (index < 0) return;
    const { rowHeight, totalHeight } = measureRow(lineId);
    setOpenId((current) => (current === lineId ? null : current));
    setCover(beginDeleteCover(lineId, index, rows.length, rowHeight, totalHeight));
  }

  function requestDelete(lineId: string) {
    if (shiftRef.current) return;
    const rows = linesRef.current;
    if (!rows.some((entry) => entry.id === lineId)) return;
    const active = coverRef.current;
    if (active) {
      if (active.id !== lineId) queuedDelete.current = lineId;
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const next = removeLine(rows, lineId);
      phaseRef.current = { ...phaseRef.current, lines: next };
      setOpenId((current) => (current === lineId ? null : current));
      setLines(next);
      return;
    }
    window.setTimeout(() => armCover(lineId, rows), 0);
  }

  useEffect(() => {
    if (!cover) return;
    if (cover.phase === "shoot") {
      const timer = window.setTimeout(() => {
        setCover((current) => {
          if (!current || current.id !== cover.id || current.phase !== "shoot") return current;
          const next = advanceDeleteCover(current);
          return next === "remove" ? current : next;
        });
      }, DELETE_SHOOT_MS);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => {
      const id = cover.id;
      if (advanceDeleteCover(cover) !== "remove") return;
      const kept = removeLine(linesRef.current, id);
      const queued = queuedCoverId(id, queuedDelete.current);
      queuedDelete.current = null;
      phaseRef.current = { ...phaseRef.current, lines: kept };
      setCover(null);
      setLines(kept);
      if (!queued || !kept.some((line) => line.id === queued)) return;
      const nextId = queued;
      queueFrame.current = window.requestAnimationFrame(() => {
        if (coverRef.current) return;
        if (!linesRef.current.some((line) => line.id === nextId)) return;
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          const quieter = removeLine(linesRef.current, nextId);
          phaseRef.current = { ...phaseRef.current, lines: quieter };
          setOpenId((current) => (current === nextId ? null : current));
          setLines(quieter);
          return;
        }
        armCover(nextId, linesRef.current);
      });
    }, COVER_SLIDE_MS + COVER_FRAME_MS);
    return () => window.clearTimeout(timer);
  }, [cover]);

  useEffect(() => {
    if (!shift) return;
    if (shiftStep === shift.length - 1 && finalRef.current) {
      setLines(finalRef.current);
      finalRef.current = null;
    }
    const done = shiftStep >= shift.length - 1;
    const timer = window.setTimeout(() => {
      if (done) {
        setShift(null);
        setShiftStep(0);
        phaseRef.current = { ...phaseRef.current, cascading: false };
        applyPull(finishPullCascade(phaseRef.current));
        return;
      }
      setShiftStep((step) => step + 1);
    }, STACK_CASCADE_MS);
    return () => window.clearTimeout(timer);
  }, [shift, shiftStep]);

  function motionReduced(): boolean {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function commitDescriptionDraft(id: string) {
    const draft = draftRef.current;
    if (!draft || draft.id !== id) return;
    draftRef.current = null;
    const line = linesRef.current.find((entry) => entry.id === id);
    setEditing((current) => (current === id ? null : current));
    if (!line) return;
    const next = commitDescription(line.description, draft.text, draft.cap);
    if (!next || next === flapText(line.description).trim()) return;
    const renamed = renameLine(linesRef.current, line.id, next);
    phaseRef.current = { ...phaseRef.current, lines: renamed };
    setLines(renamed);
  }

  function cancelDescriptionDraft(id: string) {
    if (draftRef.current?.id === id) draftRef.current = null;
    setEditing((current) => (current === id ? null : current));
  }

  function activateDescription(id: string, shown: string, cap: number, index: number) {
    const current = draftRef.current;
    if (current && current.id !== id) commitDescriptionDraft(current.id);
    if (!draftRef.current || draftRef.current.id !== id) {
      const opened = openFlapCursor(shown, cap, index);
      draftRef.current = { id, ...opened };
      setEditing(id);
      setEditDraft(opened.text);
      setEditCursor(opened.cursor);
      return;
    }
    const moved = moveFlapCursor(draftRef.current, index);
    draftRef.current = { id, ...moved };
    setEditCursor(moved.cursor);
  }

  function moveDescription(id: string, index: number) {
    const draft = draftRef.current;
    if (!draft || draft.id !== id) return;
    const moved = moveFlapCursor(draft, index);
    draftRef.current = { id, ...moved };
    setEditCursor(moved.cursor);
  }

  function publishDescription(id: string, next: { text: string; cursor: number; cap: number }) {
    draftRef.current = { id, ...next };
    setEditDraft(next.text);
    setEditCursor(next.cursor);
  }

  function typeDescription(id: string, raw: string) {
    const draft = draftRef.current;
    if (!draft || draft.id !== id) return;
    const chars = [...flapText(raw)];
    if (chars.length === 0) return;
    const next = chars.length === 1 ? typeFlapChar(draft, chars[0] ?? "") : pasteFlaps(draft, raw);
    publishDescription(id, next);
  }

  function backspaceDescription(id: string) {
    const draft = draftRef.current;
    if (!draft || draft.id !== id) return;
    publishDescription(id, backspaceFlap(draft));
  }

  function pasteDescription(id: string, raw: string) {
    const draft = draftRef.current;
    if (!draft || draft.id !== id) return;
    publishDescription(id, pasteFlaps(draft, raw));
  }

  function releaseQueue(id?: string) {
    if (id && paidRef.current !== id) return;
    if (!phaseRef.current.cascading && paidRef.current == null) return;
    const forgePhase = typeof document === "undefined" ? "" : document.documentElement.dataset.forgePhase;
    const landed = paidRef.current;
    if (landed) snapFresh.current.add(landed);
    paidRef.current = null;
    payingRef.current = null;
    loweringRef.current = null;
    setPayingId(null);
    setLoweringId(null);
    if (forgePhase === "docking" || forgePhase === "rolling" || forgePhase === "docked" || forgePhase === "feeding") restForge();
    phaseRef.current = { ...phaseRef.current, cascading: false };
    const result = finishPullCascade(phaseRef.current);
    phaseRef.current = result.phase;
    if (!result.playNow || !result.draft) return;
    const incoming = result.phase.lines[0];
    if (!incoming) return;
    unlockReelClick();
    unlockFlapSamples();
    beginArrival(result.phase.lines);
  }

  function forgeCardFrom(line: StackLine): ForgeCard {
    const melt = rowMelt(priceFor(quotesRef.current, line.symbol), line.grams, line.qty, linePurityFactor(line));
    const money = cardMoneyRow(line.qty, melt);
    return {
      metal: line.symbol,
      mark: line.mark,
      weight: line.weightLabel,
      qty: line.qty,
      description: line.description,
      purity: linePurityLabel(line),
      price: money.text,
    };
  }

  function beginArrival(finalLines: StackLine[]) {
    const incoming = finalLines[0];
    phaseRef.current = { ...phaseRef.current, lines: finalLines, cascading: true };
    setShift(null);
    setShiftStep(0);
    finalRef.current = null;
    setLines(finalLines);
    if (!incoming || motionReduced()) {
      restForge();
      releaseQueue();
      return;
    }
    paidRef.current = incoming.id;
    loweringRef.current = incoming.id;
    setLoweringId(incoming.id);
    const lowerMs = payoutRef.current || STACK_LOWER_MS;
    const pace = lowerMs / EDIT_MACHINE_DEFAULT_MS;
    const dockHoldMs = Math.round(160 * pace);
    const settleMs = Math.round((FLAP_CAP_MS + 400) * pace);
    const card = forgeCardFrom(incoming);
    boardRef.current?.classList.add("is-forging");
    publishForge({ phase: "docking", ms: lowerMs, reverse: false, card });
    playFurnaceRoar(Math.round(lowerMs * 0.68));
    window.setTimeout(() => {
      if (loweringRef.current !== incoming.id) return;
      publishForge({ phase: "rolling", ms: lowerMs, reverse: false, card });
    }, Math.round(lowerMs * 0.34));
    window.setTimeout(() => {
      if (paidRef.current !== incoming.id) return;
      publishForge({ phase: "docked", ms: lowerMs, reverse: false, card });
      stopFurnaceRoar(Math.round(280 * pace));
      window.setTimeout(() => {
        if (paidRef.current !== incoming.id) return;
        publishForge({ phase: "feeding", ms: Math.round(lowerMs * 0.32), reverse: false, card });
        window.setTimeout(() => {
          if (paidRef.current !== incoming.id) return;
          restForge();
        }, Math.round(lowerMs * 0.32));
        window.setTimeout(() => {
          if (paidRef.current === incoming.id) releaseQueue(incoming.id);
        }, Math.round(lowerMs * 0.32) + settleMs);
      }, dockHoldMs);
    }, Math.round(lowerMs * 0.68));
  }

  function landNewest(finalLines: StackLine[]) {
    beginArrival(finalLines);
  }

  function applyPull(result: PullAddResult) {
    phaseRef.current = result.phase;
    if (!result.playNow || !result.draft) return;
    const incoming = result.phase.lines[0];
    if (!incoming) return;
    const custom = descTextRef.current.trim();
    if (custom) {
      incoming.description = custom;
      result.phase.lines[0] = { ...incoming, description: custom };
    }
    unlockReelClick();
    unlockFlapSamples();
    landNewest(result.phase.lines);
  }

  function clearFeedTimers() {
    for (const timer of feedTimers.current) window.clearTimeout(timer);
    feedTimers.current = [];
  }

  function publishFeed(next: EditSession | null) {
    feedRef.current = next;
    setFeed(next);
    const root = document.documentElement;
    if (!next) {
      delete root.dataset.editMode;
      delete root.dataset.editPhase;
      delete root.dataset.quillHeld;
      delete root.dataset.quillSeen;
      window.dispatchEvent(new CustomEvent("bull-lion-edit-session", { detail: null }));
      return;
    }
    root.dataset.editMode = next.phase === "idle" ? "0" : "1";
    root.dataset.editPhase = next.phase;
    if (quillHeldUntilCovered(next.fromIndex, next.phase)) {
      root.dataset.quillHeld = "1";
      root.dataset.quillSeen = "1";
    } else delete root.dataset.quillHeld;
    const line = linesRef.current.find((entry) => entry.id === next.id) ?? null;
    window.dispatchEvent(new CustomEvent("bull-lion-edit-session", { detail: { ...next, line } }));
  }

  function measureFeedGeom(fromIndex: number) {
    const cards = [...(boardRef.current?.querySelectorAll<HTMLElement>(".stack-swipe") ?? [])];
    const first = cards[0]?.getBoundingClientRect();
    const edited = cards[fromIndex]?.getBoundingClientRect();
    const head = headRef.current?.getBoundingClientRect();
    const pitch = cards[1] && first ? cards[1].getBoundingClientRect().top - first.top : (first?.height ?? 72) + 8;
    setFeedGeom({
      rise: first && edited ? first.top - edited.top : 0,
      pitch,
      dockLift: chainHoldRef.current ? feedGeom.dockLift : head && first ? Math.max(0, first.top - head.bottom) : 8,
    });
  }

  function beginDockAfterClimb(pending: { id: string; fromIndex: number; originalDescription: string }) {
    const { id, fromIndex, originalDescription } = pending;
    clearFeedTimers();
    measureFeedGeom(0);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timing = editFeedTiming(fromIndex);
    setFeedMs(timing);
    setFeedSnap(false);
    publishFeed({ id, fromIndex, phase: "seat", originalDescription });
    playSeatClick();
    setFeedSnap(true);
    const snapTimer = window.setTimeout(() => setFeedSnap(false), reduced ? 0 : 32);
    feedTimers.current.push(snapTimer);
    const dockTimer = window.setTimeout(() => {
      const live = feedRef.current;
      if (!live || live.id !== id) return;
      publishFeed({ ...live, phase: "dock" });
    }, reduced ? 0 : timing.seat);
    feedTimers.current.push(dockTimer);
    const tuckTimer = window.setTimeout(() => {
      const settleTuck = (previousTop: number | null, attempt: number) => {
        const currentFeed = feedRef.current;
        if (!currentFeed || currentFeed.id !== id) return;
        if (currentFeed.phase !== "dock" && currentFeed.phase !== "seat") {
          if (attempt < 500) {
            const retry = window.setTimeout(() => settleTuck(previousTop, attempt + 1), 16);
            feedTimers.current.push(retry);
          }
          return;
        }
        setFeedSnap(false);
        const stack = boardRef.current;
        stack?.classList.remove("is-feed-snap");
        const rows = stack?.querySelector(".split-rows");
        const docked = stack?.querySelector(".stack-swipe.is-feed .stack-swipe-window");
        const top = rows instanceof HTMLElement ? rows.getBoundingClientRect().top : 0;
        if (docked instanceof HTMLElement) void docked.getBoundingClientRect();
        const lift = stack ? Number.parseFloat(getComputedStyle(stack).getPropertyValue("--dock-lift")) || 8 : 8;
        const shifted = rows instanceof HTMLElement ? new DOMMatrixReadOnly(getComputedStyle(rows).transform).m42 : -lift;
        const dockedRows = Math.abs(shifted + lift) < 0.5;
        const moving = previousTop != null && Math.abs(top - previousTop) > 0.4;
        if (!reduced && (!dockedRows || moving || previousTop == null) && attempt < 40) {
          const retry = window.setTimeout(() => settleTuck(top, attempt + 1), 16);
          feedTimers.current.push(retry);
          return;
        }
        publishFeed({ ...currentFeed, phase: "tuck" });
        const meltLine = linesRef.current.find((entry) => entry.id === id);
        if (meltLine) {
          publishForge({ phase: "melting", ms: timing.tuck, reverse: true, card: forgeCardFrom(meltLine) });
          playFurnaceRoar(timing.tuck);
        }
        const editTimer = window.setTimeout(() => {
          const editingFeed = feedRef.current;
          if (!editingFeed || editingFeed.id !== id || editingFeed.phase !== "tuck") return;
          stopFurnaceRoar(280);
          restForge();
          publishFeed({ ...editingFeed, phase: "editing" });
          const scrollTimer = window.setTimeout(() => {
            if (feedRef.current?.phase !== "editing") return;
            const ball = document.querySelector(".pull-ball");
            if (ball instanceof HTMLElement) {
              const ballTop = ball.getBoundingClientRect().top + window.scrollY;
              scrollPageTo(Math.max(0, ballTop - 12), reduced ? 0 : 280);
            }
          }, reduced ? 0 : 1400);
          feedTimers.current.push(scrollTimer);
        }, reduced ? 0 : timing.tuck);
        feedTimers.current.push(editTimer);
      };
      settleTuck(null, 0);
    }, reduced ? 0 : timing.seat + timing.dock);
    feedTimers.current.push(tuckTimer);
  }

  function beginEdit(id: string) {
    const fromIndex = linesRef.current.findIndex((line) => line.id === id);
    const line = linesRef.current[fromIndex];
    if (!line || fromIndex < 0) return;
    clearFeedTimers();
    if (fromIndex > 0) {
      // Plain long-press reorder. Edit Mode stays off until the session ends at #1.
      document.documentElement.dataset.quillSeen = "1";
      setOpenId(null);
      const pickup = document.querySelector(`[data-swipe-id="${CSS.escape(id)}"]`);
      const pickupBox = pickup instanceof HTMLElement ? pickup.getBoundingClientRect() : null;
      const clientY = pickupBox ? pickupBox.top + pickupBox.height / 2 : 0;
      onReorderStart(id, clientY);
      if (!reorderRef.current || reorderRef.current.id !== id) return;
      pendingEdit.current = { id, fromIndex, originalDescription: line.description };
      editClimbOwned.current = true;
      document.documentElement.dataset.editClimbPath = "reorder";
      const timing = editFeedTiming(fromIndex);
      setFeedMs(timing);
      driveEditClimb(id, timing.drift);
      return;
    }
    const start: EditSession = {
      id,
      fromIndex,
      phase: "pop",
      originalDescription: line.description,
    };
    const cards = [...(boardRef.current?.querySelectorAll<HTMLElement>(".stack-swipe") ?? [])];
    const first = cards[0]?.getBoundingClientRect();
    const edited = cards[fromIndex]?.getBoundingClientRect();
    const head = headRef.current?.getBoundingClientRect();
    const pitch = cards[1] && first ? cards[1].getBoundingClientRect().top - first.top : (first?.height ?? 72) + 8;
    setFeedGeom({
      rise: first && edited ? first.top - edited.top : 0,
      pitch,
      dockLift: chainHoldRef.current ? feedGeom.dockLift : head && first ? Math.max(0, first.top - head.bottom) : 8,
    });
    publishFeed(start);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timing = editFeedTiming(fromIndex);
    setFeedMs(timing);
    const plan = feedPlan(fromIndex).filter((phase) => phase !== "pop");
    let wait = reduced ? 0 : timing.pop;
    setFeedSnap(false);
    for (const phase of plan) {
      const timer = window.setTimeout(() => {
        const current = feedRef.current;
        if (!current || current.id !== id) return;
        if (phase === "seat" || phase === "dock") {
          const startedWait = performance.now();
          const afterClimb = () => {
            const live = feedRef.current;
            if (!live || live.id !== id) return;
            const climbing = editClimbOwned.current || editClimbFrame.current !== 0 || reorderRef.current?.id === id;
            if (climbing && performance.now() - startedWait < 8000) {
              const retry = window.setTimeout(afterClimb, 16);
              feedTimers.current.push(retry);
              return;
            }
            if (phase === "seat") {
              playSeatClick();
              setFeedSnap(true);
              const snapTimer = window.setTimeout(() => setFeedSnap(false), reduced ? 0 : 32);
              feedTimers.current.push(snapTimer);
            }
            publishFeed({ ...live, phase });
          };
          afterClimb();
          return;
        }
        if (phase === "tuck") {
          const settleTuck = (previousTop: number | null, attempt: number) => {
            const currentFeed = feedRef.current;
            if (!currentFeed || currentFeed.id !== id) return;
            if (currentFeed.phase !== "dock" && currentFeed.phase !== "seat") {
              if (attempt < 500) {
                const retry = window.setTimeout(() => settleTuck(previousTop, attempt + 1), 16);
                feedTimers.current.push(retry);
              }
              return;
            }
            setFeedSnap(false);
            const stack = boardRef.current;
            stack?.classList.remove("is-feed-snap");
            const rows = stack?.querySelector(".split-rows");
            const docked = stack?.querySelector(".stack-swipe.is-feed .stack-swipe-window");
            const top = rows instanceof HTMLElement ? rows.getBoundingClientRect().top : 0;
            if (docked instanceof HTMLElement) void docked.getBoundingClientRect();
            const lift = stack ? Number.parseFloat(getComputedStyle(stack).getPropertyValue("--dock-lift")) || 8 : 8;
            const shifted = rows instanceof HTMLElement ? new DOMMatrixReadOnly(getComputedStyle(rows).transform).m42 : -lift;
            const dockedRows = Math.abs(shifted + lift) < 0.5;
            const moving = previousTop != null && Math.abs(top - previousTop) > 0.4;
            if (!reduced && (!dockedRows || moving || previousTop == null) && attempt < 40) {
              const retry = window.setTimeout(() => settleTuck(top, attempt + 1), 16);
              feedTimers.current.push(retry);
              return;
            }
            publishFeed({ ...currentFeed, phase: "tuck" });
            const meltLine = linesRef.current.find((entry) => entry.id === id);
            if (meltLine) {
              publishForge({ phase: "melting", ms: timing.tuck, reverse: true, card: forgeCardFrom(meltLine) });
              playFurnaceRoar(timing.tuck);
            }
            const editTimer = window.setTimeout(() => {
              const editingFeed = feedRef.current;
              if (!editingFeed || editingFeed.id !== id || editingFeed.phase !== "tuck") return;
              stopFurnaceRoar(280);
              restForge();
              publishFeed({ ...editingFeed, phase: "editing" });
              const scrollTimer = window.setTimeout(() => {
                if (feedRef.current?.phase !== "editing") return;
                const ball = document.querySelector(".pull-ball");
                if (ball instanceof HTMLElement) {
                  const ballTop = ball.getBoundingClientRect().top + window.scrollY;
                  scrollPageTo(Math.max(0, ballTop - 12), reduced ? 0 : 280);
                }
              }, reduced ? 0 : 1400);
              feedTimers.current.push(scrollTimer);
            }, reduced ? 0 : timing.tuck);
            feedTimers.current.push(editTimer);
          };
          settleTuck(null, 0);
          return;
        }
        if (phase === "editing") return;
        publishFeed({ ...current, phase });
      }, wait);
      feedTimers.current.push(timer);
      if (phase !== "editing" && phase !== "idle") wait += reduced ? 0 : timing[phase];
      if (phase === "drift") wait += reduced ? 0 : REORDER_SLIDE_MS;
    }
  }

  function finishFeed() {
    stopEditClimb();
    const phase = feedRef.current?.phase;
    if (phase && chainsDocked(phase)) {
      chainHoldRef.current = true;
      setChainHold(true);
    }
    clearFeedTimers();
    stopPeacefulMusic();
    stopFurnaceRoar(240);
    restForge();
    setFeedSnap(false);
    saveCommitted.current = false;
    publishFeed(null);
    releasePageScrollPin();
  }

  function cancelEdit() {
    if (saveCommitted.current) return;
    const current = feedRef.current;
    if (!current) return;
    clearFeedTimers();
    if (!cardTucked(current.phase) && current.phase !== "saving" && current.phase !== "canceling") {
      finishFeed();
      return;
    }
    document.documentElement.dataset.editExit = "cancel";
    publishFeed({ ...current, phase: "canceling" });
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timing = editFeedTiming(current.fromIndex);
    setFeedMs(timing);
    const cancelLine = linesRef.current.find((entry) => entry.id === current.id);
    if (cancelLine) {
      publishForge({ phase: "canceling", ms: timing.canceling, reverse: false, card: forgeCardFrom(cancelLine) });
      playFurnaceRoar(timing.canceling);
    }
    const timer = window.setTimeout(() => finishFeed(), reduced ? 0 : timing.canceling);
    feedTimers.current.push(timer);
  }

  function writeEditedLine() {
    const current = feedRef.current;
    const shown = selectionRef.current;
    if (!current || current.phase !== "editing" || !shown) return false;
    const description = saveDescription(descTextRef.current, current.originalDescription);
    const next = updateLine(linesRef.current, current.id, {
      symbol: shown.symbol,
      mark: shown.mark,
      weightLabel: shown.weightLabel,
      grams: shown.grams,
      qty: shown.qty,
      description,
      purity: shown.purity,
    });
    phaseRef.current = { ...phaseRef.current, lines: next };
    setLines(next);
    return true;
  }

  function commitEdit() {
    if (saveCommitted.current) return;
    if (!writeEditedLine()) return;
    saveCommitted.current = true;
  }

  function saveEdit() {
    const current = feedRef.current;
    if (!current || current.phase !== "editing") return;
    if (!saveCommitted.current && !writeEditedLine()) return;
    saveCommitted.current = false;
    clearFeedTimers();
    document.documentElement.dataset.editExit = "save";
    publishFeed({ ...current, phase: "saving" });
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timing = editFeedTiming(current.fromIndex);
    setFeedMs(timing);
    const saveLine = linesRef.current.find((entry) => entry.id === current.id);
    if (saveLine) {
      publishForge({ phase: "saving", ms: timing.saving, reverse: false, card: forgeCardFrom(saveLine) });
      playFurnaceRoar(timing.saving);
    }
    const timer = window.setTimeout(() => finishFeed(), reduced ? 0 : timing.saving);
    feedTimers.current.push(timer);
  }

  useEffect(() => {
    if (!ready) return;
    if (pullSerial === seenPull.current) return;
    seenPull.current = pullSerial;
    if (pullSerial === 0) return;
    const shown = selectionRef.current;
    const price = shown ? priceFor(quotesRef.current, shown.symbol) : null;
    const result = notePullAdd(phaseRef.current, shown, price, FLAP_DESCRIPTION);
    applyPull(result);
  }, [pullSerial, ready]);

  useEffect(() => {
    const onCommit = () => commitEdit();
    const onSave = () => saveEdit();
    window.addEventListener("bull-lion-commit-edit", onCommit);
    window.addEventListener("bull-lion-save-edit", onSave);
    return () => {
      window.removeEventListener("bull-lion-commit-edit", onCommit);
      window.removeEventListener("bull-lion-save-edit", onSave);
    };
  });

  useEffect(() => () => clearFeedTimers(), []);

  const downloadLines = phaseRef.current.cascading ? phaseRef.current.lines : lines;

  /** Run `done` when the panel's slide ends, with a timer as a safety net. */
  function afterPanelSlide(done: () => void) {
    const panel = exportPanel.current;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      panel?.removeEventListener("transitionend", onEnd);
      window.clearTimeout(net);
      done();
    };
    const onEnd = (event: TransitionEvent) => {
      if (event.target === panel && event.propertyName === "transform") finish();
    };
    panel?.addEventListener("transitionend", onEnd);
    const net = window.setTimeout(finish, traySlideMs(prefersReducedMotion()) + 600);
  }

  /** The nameplate's push, in px. The head's own `--push` drives the lettering, the top section and the stretch. */
  function setPush(px: number) {
    const head = headRef.current;
    if (!head) return;
    head.style.setProperty("--push", `${px.toFixed(2)}px`);
    head.style.setProperty("--push-on", String(Math.min(1, px / PUSH_SEAM_PX)));
  }

  /** While the panel slides, read its live offset every frame so the nameplate moves in step with it. */
  function trackPush() {
    if (pushLoop.current !== null) cancelAnimationFrame(pushLoop.current);
    const tick = () => {
      const panel = exportPanel.current;
      const head = headRef.current;
      if (panel && head) {
        const slide = new DOMMatrix(getComputedStyle(panel).transform).m42;
        setPush(pushFor(head.offsetHeight, slide));
      }
      pushLoop.current = requestAnimationFrame(tick);
    };
    tick();
  }

  /** The slide is over: stop following the panel and rest at the docked push, or at none once it has left. */
  function settlePush(docked: boolean) {
    if (pushLoop.current !== null) cancelAnimationFrame(pushLoop.current);
    pushLoop.current = null;
    const head = headRef.current;
    setPush(docked && head ? pushMax(head.offsetHeight) : 0);
  }

  function alignStack(opening: boolean, attempt = 0) {
    const ms = traySlideMs(prefersReducedMotion());
    if (!opening) {
      syncPageFloor(0, 0);
      scrollPageTo(savedScroll.current, ms);
      return;
    }
    const head = headRef.current;
    const push = head ? pushMax(head.offsetHeight) : 0;
    const root = document.scrollingElement;
    const panel = exportPanel.current;
    if (!root || !head) return;
    if (!panel) {
      if (attempt < 8) window.requestAnimationFrame(() => alignStack(true, attempt + 1));
      return;
    }
    const viewHeight = root.clientHeight;
    const headTop = head.getBoundingClientRect().top;
    const comboTop = headTop - push;
    const trayTop = headTop + head.offsetHeight / 2;
    const comboBottom = trayTop + panel.offsetHeight;
    const trayBottomDoc = trayTop + root.scrollTop + panel.offsetHeight;
    const target = downloadComboScrollTop({
      scrollTop: root.scrollTop,
      comboTop,
      comboBottom,
      trayTop,
      viewHeight,
    });
    syncPageFloor(push, Math.max(downloadTrayFloor(trayBottomDoc, viewHeight), target));
    scrollPageTo(target, ms);
  }

  /** The panel closes: it slides down off the bottom, then unmounts. The coin does not wait for that slide. */
  function closeExport() {
    downloadOpen.current = false;
    setDownloadGlow(false);
    alignStack(false);
    const finish = () => {
      downloadBusy.current = false;
    };
    if (prefersReducedMotion()) {
      setExportDocked(false);
      setExportOpen(false);
      settlePush(false);
      finish();
      return;
    }
    setExportDocked(false);
    trackPush();
    afterPanelSlide(() => {
      settlePush(false);
      setExportOpen(false);
      finish();
    });
  }

  const downloadPress = coinPressProps(setDownloadPointer);

  function showDownloadLook() {
    setDownloadRaised(true);
    setIceOn(true);
  }
  function hideDownloadLook() {
    setDownloadRaised(false);
    setIceOn(false);
  }
  function endDownloadSnap() {
    window.clearTimeout(downloadSnap.current);
    downloadSnap.current = 0;
    downloadSnapGen.current += 1;
  }
  /** Effects stay through the sink, then vanish at the pressed spot. Reduced motion skips the wait. */
  function armDownloadSnap() {
    endDownloadSnap();
    if (!downloadOpen.current || downloadBusy.current) return;
    if (prefersReducedMotion()) {
      hideDownloadLook();
      return;
    }
    const gen = downloadSnapGen.current;
    downloadSnap.current = window.setTimeout(() => {
      downloadSnap.current = 0;
      if (gen !== downloadSnapGen.current || !downloadOpen.current) return;
      hideDownloadLook();
    }, COIN_PRESS_BOTTOM_MS);
  }
  function sinkDownloadRaised(event: PointerEvent<HTMLButtonElement>) {
    const touch = event.pointerType === "touch" || event.pointerType === "pen";
    downloadScroll.current = { x: event.clientX, y: event.clientY, dragged: false, touch, handled: false };
    if (touch) {
      event.preventDefault();
      return;
    }
    downloadPress.onPointerDown(event);
    if (event.button !== 0) return;
    armDownloadSnap();
  }

  function noteDownloadScroll(event: PointerEvent<HTMLButtonElement>) {
    if (Math.hypot(event.clientX - downloadScroll.current.x, event.clientY - downloadScroll.current.y) > 8) {
      downloadScroll.current.dragged = true;
      setDownloadPointer(false);
      endDownloadSnap();
    }
  }
  function rejoinDownloadRaised(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType === "touch" || event.pointerType === "pen") return;
    if (downloadScroll.current.dragged || downloadScroll.current.touch) return;
    downloadPress.onPointerEnter(event);
    if ((event.buttons & 1) === 0) return;
    armDownloadSnap();
  }
  function restoreDownloadRaised(event: PointerEvent<HTMLButtonElement>) {
    downloadPress.onPointerLeave(event);
    endDownloadSnap();
    if (!downloadOpen.current) return;
    showDownloadLook();
  }
  function cancelDownloadRaised(event: PointerEvent<HTMLButtonElement>) {
    downloadPress.onPointerCancel(event);
    endDownloadSnap();
    if (!downloadOpen.current) return;
    showDownloadLook();
  }
  function releaseDownloadRaised(event: PointerEvent<HTMLButtonElement>) {
    downloadPress.onPointerUp(event);
    endDownloadSnap();
    if (downloadScroll.current.touch && !downloadScroll.current.dragged && event.button === 0) {
      downloadScroll.current.handled = true;
      toggleDownload();
    }
    if (!downloadOpen.current || downloadBusy.current || event.button !== 0) return;
    hideDownloadLook();
  }

  /**
   * The slide starts on the click. The crystal shifts to ice blue from the click. The coin springs
   * back when the pointer press ends; it does not wait for the panel to dock or retract. A closing
   * press keeps the open look until the face bottoms out, then snaps it off, so the spring lands
   * on the resting coin. A press during either slide is ignored. Reduced motion swaps the panel at once.
   */
  function toggleDownload() {
    if (downloadBusy.current) return;
    downloadBusy.current = true;
    const opening = !downloadOpen.current;
    const reduce = prefersReducedMotion();
    // Before the re-render. The stretch and the open both reach the flap drums.
    setFlapTalkHeld(opening || downloadOpen.current);
    if (opening) showDownloadLook();
    else {
      endDownloadSnap();
      hideDownloadLook();
    }
    if (!opening) {
      closeExport();
      return;
    }
    savedScroll.current = document.scrollingElement?.scrollTop ?? 0;
    downloadOpen.current = true;
    setExportOpen(true);
    if (reduce) {
      setExportDocked(true);
      setDownloadGlow(true);
      settlePush(true);
      alignStack(true);
      downloadBusy.current = false;
      return;
    }
    // Two frames so the panel paints below the screen before the docked class starts the slide.
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() => {
        setExportDocked(true);
        alignStack(true);
        trackPush();
        afterPanelSlide(() => {
          if (downloadOpen.current) setDownloadGlow(true);
          settlePush(true);
          syncPageFloor(headRef.current ? pushMax(headRef.current.offsetHeight) : 0);
          // The sliding tray inflates scroll height, then that extra vanishes
          // when it docks. Recenter from the docked box so the floor can hold
          // the nameplate-and-tray combo on screen.
          alignStack(true);
          downloadBusy.current = false;
        });
      }),
    );
  }

  /** A pick starts the file at once. The crystal goes green and the panel leaves on its own. The coin is not held for either. */
  function downloadStack(kind: StackExportKind, name: string) {
    if (downloadLines.length === 0) return;
    unlockDownloadSound();
    playDownloadSound();
    const file = stackExport(kind, downloadLines, quotesRef.current, new Date(), name);
    const blob = new Blob([file.bytes.buffer.slice(file.bytes.byteOffset, file.bytes.byteOffset + file.bytes.byteLength) as ArrayBuffer], { type: file.mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.filename;
    link.click();
    URL.revokeObjectURL(url);
    if (downloadBusy.current) return;
    downloadBusy.current = true;
    endDownloadSnap();
    hideDownloadLook();
    closeExport();
  }

  function pinReorderScroll(): void {
    reorderPin.current?.();
    pausePageScroll();
    const root = document.scrollingElement;
    if (!root) {
      reorderPin.current = () => {
        reorderPin.current = null;
        resumePageScroll();
      };
      return;
    }
    const html = document.documentElement;
    const prevHtml = html.style.overflow;
    const prevRoot = root instanceof HTMLElement ? root.style.overflow : "";
    html.style.overflow = "hidden";
    html.dataset.reorderScroll = "1";
    if (root instanceof HTMLElement) root.style.overflow = "hidden";
    let y = root.scrollTop;
    const pin = () => {
      if (root.scrollTop !== y) root.scrollTop = y;
    };
    document.addEventListener("scroll", pin, true);
    reorderPin.current = () => {
      document.removeEventListener("scroll", pin, true);
      html.style.overflow = prevHtml;
      delete html.dataset.reorderScroll;
      reorderScrollTo.current = null;
      if (root instanceof HTMLElement) root.style.overflow = prevRoot;
      reorderPin.current = null;
      resumePageScroll();
    };
    reorderScrollTo.current = (next: number) => {
      y = next;
      root.scrollTop = next;
    };
  }

  function autoScrollReorder(clientY: number): void {
    const root = document.scrollingElement;
    if (!root) return;
    const view = root.clientHeight;
    const edge = 56;
    let delta = 0;
    if (clientY < edge) delta = -Math.ceil((edge - clientY) * 0.45);
    else if (clientY > view - edge) delta = Math.ceil((clientY - (view - edge)) * 0.45);
    if (delta === 0) return;
    const max = Math.max(0, root.scrollHeight - root.clientHeight);
    const next = Math.min(max, Math.max(0, root.scrollTop + delta));
    if (reorderScrollTo.current) reorderScrollTo.current(next);
    else root.scrollTop = next;
  }

  function measureReorderSlots(rows: readonly StackLine[]): SlotBox[] {
    return rows.map((line) => {
      const node = document.querySelector(`[data-swipe-id="${CSS.escape(line.id)}"]`);
      const rect = node instanceof HTMLElement ? node.getBoundingClientRect() : null;
      return { top: rect?.top ?? 0, height: rect?.height ?? 0 };
    });
  }

  function startReorderSession(id: string, clientY: number) {
    if (reorderRef.current || shiftRef.current || coverRef.current) return false;
    if (feedRef.current) finishFeed();
    const rows = linesRef.current;
    const from = rows.findIndex((line) => line.id === id);
    if (from < 0) return false;
    const slots = measureReorderSlots(rows);
    const windowNode = document.querySelector(`[data-swipe-id="${CSS.escape(id)}"] .stack-swipe-window`);
    reorderRef.current = {
      id,
      from,
      hole: from,
      anchorY: clientY,
      anchorX: Number.NaN,
      slots,
      dragY: 0,
      dragX: 0,
      windowNode: windowNode instanceof HTMLElement ? windowNode : null,
    };
    setReorder({ id, from, hole: from, dragY: 0, dragX: 0, settling: false, slots });
    setOpenId(null);
    hapticClick();
    playBoardLiftPop();
    pinReorderScroll();
    return true;
  }

  function onReorderStart(id: string, clientY: number) {
    startReorderSession(id, clientY);
  }

  function paintNeighbors(session: { id: string; from: number; hole: number; slots: SlotBox[] }) {
    const rows = linesRef.current;
    for (let index = 0; index < rows.length; index += 1) {
      const line = rows[index];
      if (!line || line.id === session.id) continue;
      const shift = restingTranslate(index, session.from, session.hole, session.slots);
      const node = document.querySelector(`[data-swipe-id="${CSS.escape(line.id)}"]`);
      if (node instanceof HTMLElement) {
        node.style.setProperty("--slot-shift", `${shift}px`);
        if (editClimbOwned.current) {
          const win = node.querySelector(".stack-swipe-window");
          if (win instanceof HTMLElement) {
            win.style.transition = "none";
            win.style.transform = `translateY(${shift}px)`;
          }
        }
      }
    }
    paintVacatedWell(session);
  }

  function paintVacatedWell(session: { id: string; from: number; hole: number }) {
    const rows = linesRef.current;
    for (let index = 0; index < rows.length; index += 1) {
      const line = rows[index];
      if (!line) continue;
      const node = document.querySelector(`[data-swipe-id="${CSS.escape(line.id)}"]`);
      if (!(node instanceof HTMLElement)) continue;
      const vacated = index === session.hole && line.id !== session.id;
      node.classList.toggle("is-hole", vacated);
      if (vacated) {
        node.classList.add("qz-on", "qz-lit");
        node.classList.remove("qz-rest");
      } else if (line.id !== session.id) {
        node.classList.remove("is-hole", "qz-on", "qz-rest");
        node.classList.add("qz-lit");
      }
    }
  }

  function moveReorderSession(id: string, clientY: number, clientX = 0) {
    const session = reorderRef.current;
    if (!session || session.id !== id) return;
    if (!Number.isFinite(session.anchorX)) session.anchorX = clientX;
    autoScrollReorder(clientY);
    session.slots = measureReorderSlots(linesRef.current);
    const height = session.slots[session.from]?.height ?? 0;
    const rawTop = (session.slots[session.from]?.top ?? 0) + (clientY - session.anchorY);
    const top = clampLiftTop(rawTop, height, session.slots);
    const dragY = top - (session.slots[session.from]?.top ?? 0);
    const dragX = reorderDrift(clientX - session.anchorX);
    let hole = holeFromLift(top, height, session.slots);
    const slot0 = session.slots[0]?.top ?? top;
    if (editClimbOwned.current && hole === 0 && top > slot0 + 2) hole = Math.max(1, session.hole);
    const holeChanged = hole !== session.hole;
    session.hole = hole;
    session.dragY = dragY;
    session.dragX = dragX;
    const liveWindow = document.querySelector(`[data-swipe-id="${CSS.escape(id)}"] .stack-swipe-window`);
    if (liveWindow instanceof HTMLElement) session.windowNode = liveWindow;
    if (session.windowNode) session.windowNode.style.transform = `translate(${dragX}px, ${dragY}px) scale(1.04)`;
    if (holeChanged) {
      paintNeighbors(session);
      setReorder((current) => (current && current.id === id ? { ...current, hole, dragY, dragX } : current));
      hapticClick();
    }
  }

  function onReorderMove(id: string, clientY: number, clientX = 0) {
    moveReorderSession(id, clientY, clientX);
  }

  function onReorderCancel(id: string) {
    const session = reorderRef.current;
    if (!session || session.id !== id) return;
    window.clearTimeout(dropTimer.current);
    if (session.windowNode) {
      session.windowNode.style.transition = "";
      session.windowNode.style.transform = "";
    }
    const rows = linesRef.current;
    for (const line of rows) {
      const node = document.querySelector(`[data-swipe-id="${CSS.escape(line.id)}"]`);
      if (node instanceof HTMLElement) {
        node.style.setProperty("--slot-shift", "0px");
        const win = node.querySelector(".stack-swipe-window");
        if (win instanceof HTMLElement && line.id !== id) {
          win.style.transition = "";
          win.style.transform = "";
        }
        node.classList.remove("is-hole", "qz-on", "qz-rest");
        node.classList.add("qz-lit");
      }
    }
    reorderRef.current = null;
    reorderPin.current?.();
    setReorder(null);
  }

  function endReorderSession(id: string) {
    const session = reorderRef.current;
    if (!session || session.id !== id) return;
    hapticClick();
    if (spinSoundEnabled()) playReelClick(false, false, true, true);
    const target = (session.slots[session.hole]?.top ?? 0) - (session.slots[session.from]?.top ?? 0);
    session.dragY = target;
    const board = document.querySelector(`[data-swipe-id="${CSS.escape(id)}"]`);
    if (board instanceof HTMLElement) board.classList.add("is-settling");
    if (session.windowNode) {
      session.windowNode.style.transition = "transform 180ms cubic-bezier(0.22, 1.15, 0.36, 1), filter 180ms ease";
      session.windowNode.style.transform = `translate(0px, ${target}px) scale(1)`;
    }
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(() => {
      const current = reorderRef.current;
      if (!current || current.id !== id) return;
      setReorder({
        id,
        from: current.from,
        hole: current.hole,
        dragY: target,
        dragX: 0,
        settling: true,
        slots: current.slots,
      });
    }, 0);
    window.clearTimeout(dropTimer.current);
    dropTimer.current = window.setTimeout(() => {
      const latest = reorderRef.current;
      const liveWindow = latest
        ? document.querySelector(`[data-swipe-id="${CSS.escape(latest.id)}"] .stack-swipe-window`)
        : null;
      if (liveWindow instanceof HTMLElement) {
        liveWindow.style.transition = "none";
        liveWindow.style.transform = "";
      }
      for (const line of linesRef.current) {
        if (latest && line.id === latest.id) continue;
        const node = document.querySelector(`[data-swipe-id="${CSS.escape(line.id)}"] .stack-swipe-window`);
        if (node instanceof HTMLElement && node.style.transform) {
          node.style.transition = "";
          node.style.transform = "";
        }
      }
      reorderRef.current = null;
      reorderPin.current?.();
      setReorder(null);
      const pending = pendingEdit.current;
      if (latest && latest.from !== latest.hole) {
        const at = linesRef.current.findIndex((line) => line.id === latest.id);
        const next = reorderLines(linesRef.current, at < 0 ? latest.from : at, latest.hole);
        linesRef.current = next;
        phaseRef.current = { ...phaseRef.current, lines: next };
        setLines(next);
        window.requestAnimationFrame(() => {
          if (liveWindow instanceof HTMLElement) liveWindow.style.transition = "";
        });
      } else if (liveWindow instanceof HTMLElement) {
        window.requestAnimationFrame(() => {
          liveWindow.style.transition = "";
        });
      }
      if (pending && latest && pending.id === latest.id) {
        pendingEdit.current = null;
        beginDockAfterClimb(pending);
      }
    }, reducedMotion ? 0 : REORDER_SLIDE_MS);
  }

  function onReorderEnd(id: string) {
    endReorderSession(id);
  }

  function stopEditClimb() {
    if (editClimbFrame.current) window.cancelAnimationFrame(editClimbFrame.current);
    editClimbFrame.current = 0;
    pendingEdit.current = null;
    if (!editClimbOwned.current) return;
    editClimbOwned.current = false;
    const session = reorderRef.current;
    if (session) onReorderCancel(session.id);
    delete document.documentElement.dataset.editClimbPath;
  }

  function driveEditClimb(id: string, climbMs: number) {
    const session = reorderRef.current;
    if (!session || session.id !== id) {
      editClimbOwned.current = false;
      return;
    }
    const from = session.from;
    const anchorY = session.anchorY;
    const anchorX = 0;
    session.anchorX = anchorX;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = reduced ? 0 : Math.max(0, climbMs);
    // Begin a frame into the climb so the shut swipe and the lifted card paint together.
    const started = performance.now() - (reduced ? 0 : 32);
    const tick = (now: number) => {
      const live = reorderRef.current;
      if (!live || live.id !== id) {
        editClimbOwned.current = false;
        return;
      }
      live.slots = measureReorderSlots(linesRef.current);
      const startTop = live.slots[from]?.top ?? 0;
      const endTop = live.slots[0]?.top ?? startTop;
      const t = duration <= 0 ? 1 : Math.min(1, Math.max(0, (now - started) / duration));
      const desiredTop = startTop + (endTop - startTop) * t;
      onReorderMove(id, anchorY + (desiredTop - startTop), anchorX);
      document.documentElement.dataset.editClimbPath = "reorder";
      if (t < 1) {
        editClimbFrame.current = window.requestAnimationFrame(tick);
        return;
      }
      editClimbFrame.current = 0;
      onReorderEnd(id);
      editClimbOwned.current = false;
    };
    // Apply that opening step in the Edit click, after the swipe has snapped shut.
    tick(performance.now());
  }

  const shown: StackFace[] = shift ? (shift[shiftStep] ?? shift[0] ?? []) : lines;
  const stackSum = lines.reduce((sum, line) => {
    const melt = rowMelt(priceFor(quotes, line.symbol), line.grams, line.qty, linePurityFactor(line));
    return sum + (melt ?? 0);
  }, 0);
  const totalCopy = totalBoardCopy(lines.length, formatTotalAmount(lines.length === 0 ? null : stackSum));
  const wordFace = faceFor(TOTAL_WORD_ID, totalCopy.top);
  const amountFace = faceFor(TOTAL_BOARD_ID, totalCopy.bottom);

  return (
    <section ref={boardRef} className={`split-stack${loweringId ? " is-arriving is-forging" : ""}${payoutMs !== STACK_LOWER_MS ? " is-speed-tuned" : ""}${reorder ? " is-reordering" : ""}${feed ? ` is-edit-feed is-feed-${feed.phase}` : ""}${feedSnap ? " is-feed-snap" : ""}${(feed && chainsDocked(feed.phase) && !(feed.fromIndex === 0 && feed.phase === "dock")) || chainHold ? " is-chains-docked" : ""}`} data-edit-phase={feed?.phase ?? "idle"} style={{ ["--dock-lift" as string]: `${feedGeom.dockLift}px`, ["--slot-pitch" as string]: `${feedGeom.pitch}px`, ["--feed-climb-ms" as string]: `${feedMs.climb}ms`, ["--feed-dock-ms" as string]: `${feedMs.dock}ms`, ["--feed-tuck-ms" as string]: `${feedMs.tuck}ms`, ["--feed-exit-ms" as string]: `${feedMs.canceling}ms`, ["--stack-lower-ms" as string]: `${payoutMs}ms` }} aria-label="My Stack">
      {exportOpen ? (
        <BlurVeil open={exportDocked} onBlockedTap={pulseDownload} lift={[headRef]} />
      ) : null}
      <div ref={headRef} className={`split-stack-head push-${PUSH_STYLE}${exportOpen ? " is-dropped" : ""}`}>
        <span className="stack-snap" data-snap="stack" aria-hidden="true" />
        {PUSH_STYLE === "telescope" ? (
          <>
            <span className="plate-sleeve" aria-hidden="true" />
            <span className="plate-cap" aria-hidden="true" />
            <span className="plate-collar" aria-hidden="true" />
          </>
        ) : null}
        <span className="mock-hole is-bottom is-left" aria-hidden="true" />
        <span className="mock-hole is-bottom is-right" aria-hidden="true" />
        {lines.length === 0 ? (
          <>
            <span className="mock-link is-left" aria-hidden="true" />
            <span className="mock-link is-right" aria-hidden="true" />
          </>
        ) : null}
        <span className="rivet" data-corner="tl" />
        <span className="rivet" data-corner="tr" />
        <span className="rivet" data-corner="bl" />
        <span className="rivet" data-corner="br" />
        <p className="split-stack-title">My Stack</p>
        <span className="dl-glow-top" aria-hidden="true" />
        <span className="pack-ice-ring is-upload" aria-hidden="true" />
        <span className="pack-ice-ring" aria-hidden="true" />
        <button
          type="button"
          className="stack-upload"
          aria-label="Upload My Stack"
          data-upload-standby="1"
          disabled
        >
          <CoinFace v="D" g="up" color="emerald" lit={false} id="stack-up" px={44} />
        </button>
        <button
          ref={downloadCoin}
          type="button"
          className={`stack-download${downloadLines.length > 0 ? " is-live" : ""}${iceOn ? " is-ice" : ""}${downloadRaised ? " is-raised" : ""}${downloadPointer ? ` ${COIN_PRESS_CLASS}` : ""}`}
          data-glint={downloadGlint ? "" : undefined}
          aria-label="Download My Stack"
          aria-expanded={exportOpen}
          disabled={downloadLines.length === 0}
          {...downloadPress}
          onPointerDown={sinkDownloadRaised}
          onPointerMove={noteDownloadScroll}
          onClickCapture={(event) => {
            if (!downloadScroll.current.dragged && !downloadScroll.current.handled) return;
            event.preventDefault();
            event.stopPropagation();
          }}
          onPointerEnter={rejoinDownloadRaised}
          onPointerUp={releaseDownloadRaised}
          onPointerLeave={restoreDownloadRaised}
          onPointerCancel={cancelDownloadRaised}
          onClick={toggleDownload}
        >
          <CoinFace v="D" g="down" color="emerald" lit={downloadLines.length > 0} id="stack-down" px={44} />
          <span className="coin-enamel" aria-hidden="true">
            <CoinFace v="D" g="down" color="emerald" enamel="ink" lit={downloadLines.length > 0} id="stack-down-ink" px={44} />
          </span>
        </button>
        {exportOpen ? <DownloadList onPick={downloadStack} docked={exportDocked} glow={downloadGlow} panelRef={exportPanel} /> : null}
      </div>
      {feed && feed.fromIndex > 0 && (feed.phase === "dock" || feed.phase === "tuck" || feed.phase === "editing" || feed.phase === "canceling" || feed.phase === "saving") ? (
        <div className="split-edit-well is-wait-well is-edit is-edit-mode qz-on qz-lit" data-base-well="crystal">
          <span className="mock-plate" aria-hidden="true" />
          <span className="mock-slot" data-base-well="crystal">
            <QuartzWell id="split-edit-cancel" lit>
              <button type="button" className="stack-swipe-edit qbtn is-flush" aria-label="Cancel edit" onClick={() => cancelEdit()}>
                <EditQuill id="split-edit-cancel" />
              </button>
            </QuartzWell>
          </span>
          <span className="mock-glow" aria-hidden="true" />
        </div>
      ) : null}
      <ul className="split-rows">{shown.map((line, index) => {
          const blank = line == null;
          const dropping = false;
          const arriving = line != null && loweringId === line.id;
          const melt = blank ? null : rowMelt(priceFor(quotes, line.symbol), line.grams, line.qty, linePurityFactor(line));
          const money = blank || !line ? null : cardMoneyRow(line.qty, melt);
          const meltFace = blank || !line || !money ? null : faceFor(line.id, money.text);
          const boardInstant = line
            ? dropping || arriving
              ? true
              : snapFresh.current.has(line.id)
                ? true
                : introFlip.current.has(line.id)
                  ? false
                  : (meltFace?.instant ?? false)
            : false;
          void introVersion;
          const layout = line && !dropping ? cardRowLayout(line.weightLabel, line.description, linePurityLabel(line)) : null;
          const detailText = layout?.row ?? "";
          const bottomText = meltFace?.text ?? "";
          const holdFixed = (event: { preventDefault: () => void; stopPropagation: () => void }) => {
            event.preventDefault();
            event.stopPropagation();
          };
          const lockFlap = (text: string, span: FlapSpan | null, part: "weight" | "purity" | "gap") =>
            span ? (
              <span
                className="stack-lock"
                data-fixed={part}
                style={{ gridColumn: `${span.start} / span ${span.length}` }}
                onPointerDown={holdFixed}
                onMouseDown={holdFixed}
              >
                <SplitFlap text={text} width={span.length} instant={boardInstant} />
              </span>
            ) : null;
          const description = layout == null ? (
            <SplitFlap text={detailText} width={FLAP_DESCRIPTION} instant={boardInstant || dropping} />
          ) : (
            <>
              {lockFlap(layout.weight, layout.weightSpan, "weight")}
              {lockFlap(" ", layout.leadGap, "gap")}
              {layout.descriptionSpan && line ? (
                <DescriptionFlaps
                  label={line.description}
                  text={editing === line.id ? editDraft : layout.description}
                  cap={layout.descriptionCap}
                  active={editing === line.id}
                  cursor={editCursor}
                  instant={boardInstant}
                  style={{ gridColumn: `${layout.descriptionSpan.start} / span ${layout.descriptionSpan.length}` }}
                  onActivate={(index) => activateDescription(line.id, layout.description, layout.descriptionCap, index)}
                  onMove={(index) => moveDescription(line.id, index)}
                  onType={(raw) => typeDescription(line.id, raw)}
                  onBackspace={() => backspaceDescription(line.id)}
                  onPaste={(raw) => pasteDescription(line.id, raw)}
                  onCommit={() => commitDescriptionDraft(line.id)}
                  onCancel={() => cancelDescriptionDraft(line.id)}
                />
              ) : null}
              {lockFlap(" ", layout.tailGap, "gap")}
              {lockFlap(layout.purity, layout.puritySpan, "purity")}
            </>
          );
          const rising = cover != null && cover.phase === "slide" && index >= cover.index;
          const above = cover != null && cover.phase === "slide" && index === cover.index - 1;
          const coverRole = above ? "front" : "row";
          const liveReorder = reorderRef.current;
          const moving = reorder != null && line != null && reorder.id === line.id ? reorder : null;
          const holeCard = reorder != null && line != null && reorder.id !== line.id && index === reorder.hole;
          const neighborShift =
            liveReorder && line != null && liveReorder.id !== line.id
              ? restingTranslate(index, liveReorder.from, liveReorder.hole, liveReorder.slots)
              : 0;
          return (
            <SwipeCard
              key={line == null ? `blank-${index}` : line.id}
              id={line ? line.id : `blank-${index}`}
              label={line?.description ?? "entry"}
              open={line != null && openId === line.id}
              locked={deleteRowLocked(shift !== null, blank, cover?.id ?? null, line?.id ?? null)}
              canReorder={line != null && shift == null && cover == null && reorder == null && (feed == null || feed.id !== line.id || feed.phase === "canceling" || feed.phase === "saving")}
              reordering={reorder != null}
              reorderShift={neighborShift}
              reorderRole={moving == null ? (holeCard ? "hole" : "idle") : moving.settling ? "settling" : "lifted"}
              reorderDrag={moving == null ? 0 : moving.dragY}
              reorderDragX={moving == null ? 0 : moving.dragX}
              layoutIndex={index}
              layoutCount={shown.length}
              onReorderStart={onReorderStart}
              onReorderMove={onReorderMove}
              onReorderEnd={onReorderEnd}
              onReorderCancel={onReorderCancel}
              feedPhase={feed && line?.id === feed.id ? feed.phase : "idle"}
              holdQuill={!!feed && !!line && line.id === feed.id && (quillHeldUntilCovered(feed.fromIndex, feed.phase) || feed.phase === "tuck" || feed.phase === "canceling" || feed.phase === "saving")}
              waitWell={!!feed && feed.fromIndex === 0 && index === 0 && (feed.phase === "editing" || feed.phase === "saving" || feed.phase === "canceling" || feed.phase === "tuck")}
              feedShift={0}
              faceShift={0}
              onBeginEdit={beginEdit}
              onCancelEdit={() => cancelEdit()}
              onFeedRelease={() => {
                const current = feedRef.current;
                if (current && (current.phase === "canceling" || current.phase === "saving")) finishFeed();
              }}
              leaving={line != null && cover?.id === line.id}
              winch={cover?.phase === "slide" && index === cover.index - 1}
              paying={false}
              lowering={line != null && loweringId === line.id}
              hanging={true}
              rising={rising}
              reelCard={rising && line != null && line.id === cover?.id}
              cover={coverRole}
              onOpen={() => {
                if (line) setOpenId(line.id);
              }}
              onClose={() => {
                if (!line) return;
                setOpenId((current) => (current === line.id ? null : current));
              }}
              onDelete={() => {
                if (line) requestDelete(line.id);
              }}
              onDepart={() => {
                if (line) requestDelete(line.id);
              }}
            >
            <div
              className={`stack-card${payingId === line?.id ? " is-paying" : ""}${feed && line?.id === feed.id && cardTucked(feed.phase) ? " is-edit-tucked" : ""}`}
              data-rows={2}
              ref={(node) => {
                if (!line) return;
                if (node) cardNodes.current.set(line.id, node);
                else cardNodes.current.delete(line.id);
              }}
              style={{ ["--flap-cols" as string]: FLAP_BOARD_COLUMNS }}
            >
              {blank ? null : (
                <span className="sr-only">
                  {line.mark}, {line.weightLabel}, quantity {line.qty}, {line.description}, melt {flapMoney(melt)}
                </span>
              )}
              <span
                className="stack-metal"
                data-fixed="metal"
                data-tone={blank || !line || dropping ? "silver" : metalTone(line.mark)}
                style={{ gridColumn: "1 / span 2", gridRow: 1 }}
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                }}
                onMouseDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                }}
              >
                <span className="stack-face-top" aria-hidden="true" />
                <span className="stack-face-bottom" aria-hidden="true" />
                <span className="stack-face-label">{blank || dropping ? "" : line.mark.toUpperCase()}</span>
                <span className="flap-stack" aria-hidden="true" />
              </span>
              <span className="stack-span" style={{ gridColumn: "3 / -1", gridRow: 1 }}>
                {description}
              </span>
              <span className="stack-qty" style={{ gridColumn: "1 / span 2", gridRow: 2 }}>
                <span className="stack-face-top" aria-hidden="true" />
                <span className="stack-face-bottom" aria-hidden="true" />
                <span className="stack-face-label">{blank || dropping ? "" : "QTY"}</span>
                <span className="flap-stack" aria-hidden="true" />
              </span>
              <span className="stack-span" style={{ gridColumn: "3 / -1", gridRow: 2 }}>
                <SplitFlap
                  text={bottomText}
                  width={FLAP_DESCRIPTION}
                  instant={boardInstant}
                  onSettled={
                    line
                      ? () => {
                          introFlip.current.delete(line.id);
                          settleBoard(line.id);
                          if (paidRef.current === line.id) releaseQueue(line.id);
                        }
                      : undefined
                  }
                />
              </span>
              {money && money.rounded ? (
                <RoundedLight
                  exact={money.exact}
                  open={precise === line?.id}
                  onToggle={() => setPrecise((current) => (current === line?.id ? null : line?.id ?? null))}
                />
              ) : null}
            </div>
            </SwipeCard>
          );
        })}</ul>
      <div
        ref={totalNode}
        className={`split-total${cover?.phase === "slide" ? " is-rising" : ""}${cover?.phase === "slide" && !cover.tail ? " is-cover-front" : ""}${cover?.phase === "slide" && cover.tail ? " is-rise" : ""}`}
      >
        {lines.length > 0 ? (
          <>
            <span className="mock-link is-left" aria-hidden="true" />
            <span className="mock-link is-right" aria-hidden="true" />
          </>
        ) : null}
        <span className="mock-plate" aria-hidden="true" />
        <span className="mock-slot" aria-hidden="true" />
        <span className="mock-glow" aria-hidden="true" />
        <span className="mock-hole is-top is-left" aria-hidden="true" />
        <span className="mock-hole is-top is-right" aria-hidden="true" />
        <span className="sr-only">
          {lines.length === 0 ? "Let's get stacking!" : `My hoard ${formatTotalAmount(stackSum)}`}
        </span>
        <span className={`split-total-word${lines.length === 0 ? "" : " is-start"}`}>
          <SplitFlap
            text={wordFace.text}
            width={FLAP_TOTAL_WORD_COLUMNS}
            instant={wordFace.instant}
            onSettled={() => settleBoard(TOTAL_WORD_ID)}
          />
        </span>
        <span className="split-total-amount" style={{ ["--total-flaps" as string]: FLAP_TOTAL_COLUMNS }}>
          <SplitFlap
            text={amountFace.text}
            width={FLAP_TOTAL_COLUMNS}
            instant={amountFace.instant}
            onSettled={() => settleBoard(TOTAL_BOARD_ID)}
          />
        </span>
        {totalCopy.rounded ? (
          <RoundedLight
            exact={totalCopy.exact}
            open={precise === TOTAL_BOARD_ID}
            onToggle={() => setPrecise((current) => (current === TOTAL_BOARD_ID ? null : TOTAL_BOARD_ID))}
          />
        ) : null}
      </div>
      {exportOpen ? <div className={`blur-veil stack-card-veil${exportDocked ? " is-in" : ""}`} aria-hidden="true" /> : null}
    </section>
  );
}
