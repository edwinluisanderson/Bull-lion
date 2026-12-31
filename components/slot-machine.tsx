"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { Gauge } from "@/components/gauge";
import { WeightDial } from "@/components/weight-dial";
import { GaugeSurround } from "@/components/gauge-surround";
import { SteampunkLight } from "@/components/steampunk-light";
import { WheelLamps } from "@/components/wheel-lamps";
import { pulseWheelLamp } from "@/lib/wheel-lamp";
import { StackTable } from "@/components/stack-table";
import { CustomDescription } from "@/components/custom-description";
import { FurnaceGrate } from "@/components/furnace-grate";
import { TeslaTubes } from "@/components/tesla-tubes";
import {
  layoutDescBoard,
  openDescDraft,
  draftFromCard,
  syncDescDraft,
  replaceDescDraft,
  type DescDraft,
  type EditFeedPhase,
} from "@/lib/edit-mode";
import { moveFlapCursor, openFlapCursor, pasteFlaps, typeFlapChar } from "@/lib/flap-edit";
import { FastenerSkin } from "@/components/fastener-skin";
import { PullBall } from "@/components/lever";
import { SteamHintBinder, SteamReelFog } from "@/components/steam-hint";
import { ReelHardware } from "@/components/reel-hardware";
import { BrassShutter } from "@/components/brass-shutter";
import { HeaderNameplate } from "@/components/header-nameplate";
import { Readout } from "@/components/readout";
import { Reel, type ReelSymbol } from "@/components/reel";
import { ReelTunePanel } from "@/components/reel-tune-panel";
import { weightShowsDollars } from "@/lib/affordable-weight";
import {
  copperCountAdjustment,
  holdAfterMotion,
  holdForPull,
  IDLE_COUNT_GUARD,
  notePullStarted,
} from "@/lib/count-guard";
import { armDisplayMoney, formatDisplayUsd } from "@/lib/format";
import { subscribeFxBook } from "@/lib/fx-rates";
import {
  hydrateAppSettings,
  pullKeepsSame,
  readAppSettings,
  subscribeAppSettings,
} from "@/lib/app-settings";
import { hydrateFxRates } from "@/lib/fx-rates";
import {
  COUNTS,
  DEFAULT_COUNT_INDEX,
  DEFAULT_METAL_INDEX,
  DEFAULT_WEIGHT_INDEX,
  WEIGHTS,
} from "@/lib/metals";
import { feedStatusForFailures, nextFeedFailures } from "@/lib/live-wire";
import {
  bookAfterCheck,
  browserPriceStore,
  isCompletePriceBook,
  readPriceBackup,
  savePriceBackup,
} from "@/lib/price-backup";
import { LIVE_SPOT_NOTE, parsePriceBook, type PriceBook } from "@/lib/price-book";
import { installDirectTapHaptics, settleReels } from "@/lib/haptics";
import { pullStartsSpin } from "@/lib/pull-stack";
import { TEMP_PULL_SAME } from "@/lib/pull-spin";
import { wakeMachine } from "@/lib/machine-wake";
import { loadShutterSound } from "@/lib/shutter-sound";
import { installAppAudioUnlock, preloadAppSounds, prewarmAppAudio } from "@/lib/sound-preload";
import { playSpinOverlay, spinOverlayFor } from "@/lib/spin-overlay";
import { DIVIDER_BRIGHT, dividerLevels, outerDividerLevels } from "@/lib/reel-dividers";
import { APP_VERSION, appVersionBadge } from "@/lib/version";
import { meltWheelMotion } from "@/lib/melt-wheels";
import type { ReelSpinFrame } from "@/lib/gauge-spin";
import { finePurityStop, linePurityFactor, purityAfterMetalLand, purityLabel } from "@/lib/purity-haggle";
import { getEditSpeeds } from "@/lib/edit-speeds";
import { meltValue } from "@/lib/value";
import { LAMP_FULL, LAMP_LOW, LAMP_MEDIUM, LAMP_OFF } from "@/lib/steampunk-light";
import {
  weightStretchBetween,
  weightStretchLabel,
  weightStretchOrigin,
} from "@/lib/weight-stretch";

/** MOCKUP (compact): muted enamel fills for the segmented METAL selector dial. */
const METAL_SEGMENT_FILL: Record<string, string> = {
  Au: "#d9b65e",
  Ag: "#b8bdc1",
  Pt: "#d4dee5",
  Pd: "#bdb3a6",
  Cu: "#c98a5e",
};

export function SlotMachine({ initialBook }: { initialBook: PriceBook }) {
  const [book, setBook] = useState(initialBook);
  const [feedFailures, setFeedFailures] = useState(() => (initialBook.source === "sample" ? 1 : 0));
  const bookRef = useRef(book);
  useEffect(() => {
    bookRef.current = book;
  }, [book]);
  const [metalIndex, setMetalIndex] = useState(DEFAULT_METAL_INDEX);
  const [purity, setPurity] = useState(() => finePurityStop("XAU").factor);
  const [haggle, setHaggle] = useState(0);
  const [, setMoneyTick] = useState(0);
  const [weightIndex, setWeightIndex] = useState(DEFAULT_WEIGHT_INDEX);
  const [countIndex, setCountIndex] = useState(DEFAULT_COUNT_INDEX);
  const [customPieces, setCustomPieces] = useState<number | null>(null);
  const [customGrams, setCustomGrams] = useState<number | null>(null);
  const [spinToken, setSpinToken] = useState(0);
  const [pullSerial, setPullSerial] = useState(0);
  const [bendDegrees, setBendDegrees] = useState(0);
  const [motion, setMotion] = useState([false, false, false]);
  const [reelSpin, setReelSpin] = useState<[ReelSpinFrame, ReelSpinFrame, ReelSpinFrame]>([
    { position: DEFAULT_METAL_INDEX, velocity: 0, count: 0, active: false },
    { position: DEFAULT_WEIGHT_INDEX, velocity: 0, count: 0, active: false },
    { position: DEFAULT_COUNT_INDEX, velocity: 0, count: 0, active: false },
  ]);
  const [cruise, setCruise] = useState([false, false, false]);
  const motionRef = useRef(motion);
  const [handled, setHandled] = useState([false, false, false]);
  const handledRef = useRef(handled);
  const [countGuard, setCountGuard] = useState(0);
  const [countRoll, setCountRoll] = useState(0);
  const [countRollIndex, setCountRollIndex] = useState(-1);
  const [countGuardHold, setCountGuardHold] = useState(false);
  const [lampCompare, setLampCompare] = useState(false);
  const [pullDebug, setPullDebug] = useState(false);
  const [pullSame, setPullSame] = useState(true);
  const pullHold = useRef(IDLE_COUNT_GUARD);
  const lastPull = useRef(0);
  const saveSpin = useRef(false);
  const saveSpinSeen = useRef(false);
  const [descDraft, setDescDraft] = useState<DescDraft>({ text: "", custom: false });
  const descDraftRef = useRef<DescDraft>({ text: "", custom: false });
  const [descCursor, setDescCursor] = useState(0);
  const [editPhase, setEditPhase] = useState<EditFeedPhase>("idle");
  const [reverseToken, setReverseToken] = useState(0);
  const [reverseMetal, setReverseMetal] = useState(-1);
  const [reverseWeight, setReverseWeight] = useState(-1);
  const [reverseCount, setReverseCount] = useState(-1);
  const [heldWeightStop, setHeldWeightStop] = useState<number | null>(null);
  const [heldCountStop, setHeldCountStop] = useState<number | null>(null);
  const [heldBoard, setHeldBoard] = useState({ weight: "", purity: "", metal: "" });

  const metal = book.metals[metalIndex] ?? book.metals[0];
  const metalSymbolRef = useRef(metal?.symbol);
  const landedMetalRef = useRef<string | null>(metal?.symbol ?? null);
  const metalIndexRef = useRef(metalIndex);
  const purityRef = useRef(purity);
  const restingPurityRef = useRef<number | null>(null);
  const editPurityRef = useRef<number | null>(null);
  const editSymbolRef = useRef<string | null>(null);
  const cancelPurityByMetalRef = useRef<Record<string, number> | null>(null);
  const listedWeight = WEIGHTS[weightIndex] ?? WEIGHTS[DEFAULT_WEIGHT_INDEX];
  const customFace = customGrams == null ? null : weightStretchLabel(customGrams);
  const weight =
    customGrams == null || !customFace
      ? listedWeight
      : { id: `stretch-${customGrams}`, face: customFace.mark, detail: customFace.detail, grams: customGrams };
  const pieces = customPieces ?? COUNTS[countIndex] ?? COUNTS[0];
  const spinning = motion.some(Boolean);
  const meltMotion = meltWheelMotion([
    { moving: motion[0] ?? false, cruising: cruise[0] ?? false },
    { moving: motion[1] ?? false, cruising: cruise[1] ?? false },
    { moving: motion[2] ?? false, cruising: cruise[2] ?? false },
  ]);
  const dividers = dividerLevels(motion);
  const outers = outerDividerLevels(handled);

  const metalItems = useMemo<ReelSymbol[]>(
    () =>
      book.metals.map((entry) => ({
        key: entry.symbol,
        mark: entry.mark,
        detail: entry.name,
        tint: entry.tint,
      })),
    [book.metals],
  );

  const weightStops = useMemo(() => WEIGHTS.map((entry) => entry.grams), []);
  const weightItems = useMemo<ReelSymbol[]>(
    () =>
      WEIGHTS.map((entry) => ({
        key: entry.id,
        mark: entry.face,
        detail: entry.detail,
        tint: "var(--melt-digit)",
      })),
    [],
  );

  const countItems = useMemo<ReelSymbol[]>(() => {
    const copper = countGuardHold || metal?.symbol !== "HG" ? null : metal.usdPerTroyOz;
    const unaffordable =
      copper === null
        ? COUNTS.map(() => false)
        : COUNTS.map((count) => !weightShowsDollars(copper, weight.grams, count));
    const anyAffordable = unaffordable.some((gray) => !gray);
    return COUNTS.map((count, index) => ({
      key: String(count),
      mark: `×${count}`,
      detail: count === 1 ? "piece" : "pieces",
      tint: "var(--melt-digit)",
      disabled: anyAffordable ? unaffordable[index] : index !== COUNTS.length - 1,
    }));
  }, [countGuardHold, metal, weight.grams]);

  const setReelMotion = useCallback((reel: number, moving: boolean) => {
    if (moving) wakeMachine();
    const current = motionRef.current;
    if (current[reel] === moving) return;
    const next = [...current];
    next[reel] = moving;
    motionRef.current = next;
    settleReels(current, next);
    const step = holdAfterMotion(pullHold.current, next);
    pullHold.current = step.hold;
    setCountGuardHold(step.hold.holding);
    setMotion(next);
  }, []);

  const onMetalMotion = useCallback((moving: boolean) => {
    setReelMotion(0, moving);
    if (moving) return;
    const symbol = bookRef.current.metals[metalIndexRef.current]?.symbol;
    if (!symbol) return;
    const previous = landedMetalRef.current;
    landedMetalRef.current = symbol;
    const editingCard = editSymbolRef.current != null && symbol === editSymbolRef.current && editPurityRef.current != null;
    const remembered = cancelPurityByMetalRef.current?.[symbol];
    const nextPurity = editingCard
      ? editPurityRef.current!
      : remembered != null
        ? remembered
        : purityAfterMetalLand(previous, symbol, purityRef.current);
    if (nextPurity !== purityRef.current) {
      purityRef.current = nextPurity;
      setPurity(nextPurity);
    }
  }, [setReelMotion]);
  const onWeightMotion = useCallback((moving: boolean) => setReelMotion(1, moving), [setReelMotion]);
  const onCountMotion = useCallback((moving: boolean) => setReelMotion(2, moving), [setReelMotion]);

  const setReelSpinFrame = useCallback((reel: 0 | 1 | 2, frame: ReelSpinFrame) => {
    setReelSpin((current) => {
      const prev = current[reel];
      if (
        prev.active === frame.active &&
        prev.position === frame.position &&
        prev.velocity === frame.velocity &&
        prev.count === frame.count
      ) {
        return current;
      }
      const next: [ReelSpinFrame, ReelSpinFrame, ReelSpinFrame] = [current[0], current[1], current[2]];
      next[reel] = frame;
      return next;
    });
  }, []);
  const onMetalSpin = useCallback((frame: ReelSpinFrame) => setReelSpinFrame(0, frame), [setReelSpinFrame]);
  const onWeightSpin = useCallback((frame: ReelSpinFrame) => setReelSpinFrame(1, frame), [setReelSpinFrame]);
  const onCountSpin = useCallback((frame: ReelSpinFrame) => setReelSpinFrame(2, frame), [setReelSpinFrame]);

  const setReelCruise = useCallback((reel: number, cruising: boolean) => {
    setCruise((current) => {
      if (current[reel] === cruising) return current;
      const next = [...current];
      next[reel] = cruising;
      return next;
    });
  }, []);
  const onMetalCruise = useCallback((cruising: boolean) => setReelCruise(0, cruising), [setReelCruise]);
  const onWeightCruise = useCallback((cruising: boolean) => setReelCruise(1, cruising), [setReelCruise]);
  const onCountCruise = useCallback((cruising: boolean) => setReelCruise(2, cruising), [setReelCruise]);

  const setReelHandled = useCallback((reel: number, moving: boolean) => {
    if (moving) wakeMachine();
    const current = handledRef.current;
    if (current[reel] === moving) return;
    const next = [...current];
    next[reel] = moving;
    handledRef.current = next;
    setHandled(next);
  }, []);
  const onMetalHandled = useCallback((moving: boolean) => setReelHandled(0, moving), [setReelHandled]);
  const onWeightHandled = useCallback((moving: boolean) => setReelHandled(1, moving), [setReelHandled]);
  const onCountHandled = useCallback((moving: boolean) => setReelHandled(2, moving), [setReelHandled]);

  const noun = pieces === 1 ? "piece" : "pieces";
  const total = metal ? meltValue(metal.usdPerTroyOz, weight.grams, pieces) * purity * (1 + haggle / 100) : 0;
  const announcement = spinning
    ? "Reels in motion"
    : metal
      ? `${formatDisplayUsd(total)} melt value for ${pieces} ${noun} of ${weight.face} ${metal.name}`
      : "";

  useEffect(() => {
    preloadAppSounds();
    prewarmAppAudio();
    installAppAudioUnlock();
    void loadShutterSound();
    armDisplayMoney();
    const stopSettings = subscribeAppSettings(() => {
      setPullSame(pullKeepsSame(readAppSettings()));
      setMoneyTick((tick) => tick + 1);
    });
    const stopFx = subscribeFxBook(() => setMoneyTick((tick) => tick + 1));
    hydrateAppSettings();
    void hydrateFxRates();
    queueMicrotask(() => {
      setPullSame(pullKeepsSame(readAppSettings()));
      setMoneyTick((tick) => tick + 1);
    });
    const stopHaptics = installDirectTapHaptics();
    return () => {
      stopSettings();
      stopFx();
      stopHaptics();
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("lamps") === "compare") setLampCompare(true);
    if (params.get("debug") === "1") setPullDebug(true);
  }, []);

  useEffect(() => {
    const store = browserPriceStore();
    if (!store) return;
    if (isCompletePriceBook(initialBook)) {
      savePriceBackup(store, initialBook);
      return;
    }
    const saved = readPriceBackup(store);
    if (saved) setBook(saved); // eslint-disable-line react-hooks/set-state-in-effect -- the saved book is on the device, which the server render cannot see
  }, [initialBook]);

  useEffect(() => {
    let stopped = false;

    async function refresh() {
      if (document.visibilityState === "hidden") return;
      const store = browserPriceStore();
      let incoming: PriceBook | null = null;
      try {
        const response = await fetch("/api/prices", { cache: "no-store" });
        if (response.ok) incoming = parsePriceBook(await response.json());
      } catch {
        incoming = null;
      }
      if (stopped) return;
      const saved = store ? readPriceBackup(store) : null;
      const next = bookAfterCheck(bookRef.current, incoming, saved);
      if (next.gotPrice && store && isCompletePriceBook(next.book)) {
        savePriceBackup(store, next.book);
      }
      setFeedFailures((count) => nextFeedFailures(count, next.gotPrice));
      setBook(next.book);
    }

    const id = window.setInterval(() => void refresh(), 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  function pull() {
    const now = performance.now();
    if (!pullStartsSpin(now, lastPull.current)) return;
    lastPull.current = now;
    wakeMachine();
    const saving = editPhase === "editing" || document.documentElement.dataset.editPhase === "editing";
    if (!saving) cancelPurityByMetalRef.current = null;
    if (saving) {
      saveSpin.current = true;
      saveSpinSeen.current = false;
      const fadeMs = getEditSpeeds().glowFadeMs;
      document.documentElement.style.setProperty("--glow-fade-ms", `${fadeMs}ms`);
      document.documentElement.dataset.saveGlow = "fade";
      window.dispatchEvent(new Event("bull-lion-commit-edit"));
    } else {
      setPullSerial((serial) => serial + 1);
      pullHold.current = holdForPull(pullHold.current);
      setCountGuardHold(true);
    }
    setBendDegrees(0);
    setSpinToken((token) => token + 1);
    if (spinOverlayFor("pull")) playSpinOverlay();
  }

  useEffect(() => {
    if (spinToken === 0) return;
    const hold = notePullStarted(pullHold.current, motionRef.current);
    pullHold.current = hold;
    setCountGuardHold(hold.holding);
  }, [spinToken]);

  const purityMark = metal ? purityLabel(metal.symbol, purity) : "";
  const liveBoard = { weight: weight.face, purity: purityMark, metal: metal?.name ?? "Gold" };
  if (!spinning && (heldBoard.weight !== liveBoard.weight || heldBoard.purity !== liveBoard.purity || heldBoard.metal !== liveBoard.metal)) {
    setHeldBoard(liveBoard);
  }
  const boardWeight = spinning && heldBoard.weight ? heldBoard.weight : liveBoard.weight;
  const boardPurity = spinning && heldBoard.purity ? heldBoard.purity : liveBoard.purity;
  const boardMetal = spinning && heldBoard.metal ? heldBoard.metal : liveBoard.metal;
  const liveDraft = useMemo(() => {
    const descCap = layoutDescBoard(boardWeight, descDraft.text, boardPurity).descriptionCap;
    const syncedDraft = syncDescDraft(descDraft, boardMetal);
    if (syncedDraft.custom && [...syncedDraft.text].length > descCap) {
      return { text: [...syncedDraft.text].slice(0, descCap).join(""), custom: true };
    }
    return syncedDraft;
  }, [descDraft, boardMetal, boardPurity, boardWeight]);
  useEffect(() => {
    descDraftRef.current = liveDraft;
  }, [liveDraft]);

  useEffect(() => {
    if (pullSerial === 0) return;
    if (saveSpin.current) return;
    const name = bookRef.current.metals[metalIndexRef.current]?.name ?? "Gold";
    const next = openDescDraft(name);
    descDraftRef.current = next;
    setDescDraft(next);
    setDescCursor(0);
  }, [pullSerial]);

  useEffect(() => {
    if (!saveSpin.current) return;
    if (motion.some(Boolean)) {
      saveSpinSeen.current = true;
      return;
    }
    if (saveSpinSeen.current) {
      saveSpin.current = false;
      saveSpinSeen.current = false;
      window.dispatchEvent(new Event("bull-lion-save-edit"));
      return;
    }
    const timer = window.setTimeout(() => {
      if (!saveSpin.current || saveSpinSeen.current) return;
      saveSpin.current = false;
      window.dispatchEvent(new Event("bull-lion-save-edit"));
    }, 1600);
    return () => window.clearTimeout(timer);
  }, [motion]);

  useEffect(() => {
    const onSession = (event: Event) => {
      const detail = (event as CustomEvent<{ phase: EditFeedPhase; line?: { symbol: string; grams: number; qty: number; description: string; purity?: number } | null } | null>).detail;
      if (!detail) {
        setEditPhase("idle");
        setHeldWeightStop(null);
        setHeldCountStop(null);
        setCustomGrams(null);
        setCustomPieces(null);
        if (document.documentElement.dataset.editExit === "cancel" && restingPurityRef.current != null) {
          const symbol = bookRef.current.metals[metalIndexRef.current]?.symbol;
          const remembered = symbol ? cancelPurityByMetalRef.current?.[symbol] : undefined;
          const restored = remembered ?? (symbol ? finePurityStop(symbol).factor : restingPurityRef.current);
          purityRef.current = restored;
          setPurity(restored);
        } else {
          cancelPurityByMetalRef.current = null;
        }
        restingPurityRef.current = null;
        editPurityRef.current = null;
        editSymbolRef.current = null;
        delete document.documentElement.dataset.packGlow;
        delete document.documentElement.dataset.editExit;
        window.setTimeout(() => {
          if (document.documentElement.dataset.editPhase === "idle" || !document.documentElement.dataset.editPhase) {
            delete document.documentElement.dataset.saveGlow;
          }
        }, getEditSpeeds().glowFadeMs);
        const name = bookRef.current.metals[metalIndexRef.current]?.name ?? "Gold";
        const next = openDescDraft(name);
        descDraftRef.current = next;
        setDescDraft(next);
        return;
      }
      setEditPhase(detail.phase);
      if (detail.phase === "tuck" || detail.phase === "editing") {
        const fadeMs = getEditSpeeds().glowFadeMs;
        document.documentElement.style.setProperty("--glow-fade-ms", `${fadeMs}ms`);
        delete document.documentElement.dataset.saveGlow;
        document.documentElement.dataset.packGlow = "in";
      } else if (detail.phase === "canceling") {
        const fadeMs = getEditSpeeds().glowFadeMs;
        document.documentElement.style.setProperty("--glow-fade-ms", `${fadeMs}ms`);
        delete document.documentElement.dataset.packGlow;
        document.documentElement.dataset.saveGlow = "fade";
      }
      if (detail.phase === "tuck" && detail.line) {
        const metalAt = bookRef.current.metals.findIndex((entry) => entry.symbol === detail.line?.symbol);
        const weightAt = WEIGHTS.findIndex((entry) => Math.abs(entry.grams - (detail.line?.grams ?? 0)) < 1e-6);
        const countAt = COUNTS.indexOf(detail.line.qty);
        setReverseMetal(metalAt);
        setReverseWeight(weightAt);
        setReverseCount(countAt);
        if (weightAt < 0 && detail.line.grams > 0) {
          setCustomGrams(detail.line.grams);
          setHeldWeightStop(detail.line.grams);
        } else {
          setCustomGrams(null);
          setHeldWeightStop(null);
        }
        if (countAt < 0 && detail.line.qty > 0) {
          setCustomPieces(detail.line.qty);
          setHeldCountStop(detail.line.qty);
        } else {
          setCustomPieces(null);
          setHeldCountStop(null);
        }
        if (restingPurityRef.current == null) {
          restingPurityRef.current = purityRef.current;
          const restingSymbol = bookRef.current.metals[metalIndexRef.current]?.symbol;
          cancelPurityByMetalRef.current = restingSymbol ? { [restingSymbol]: purityRef.current } : {};
        }
        const cardPurity = linePurityFactor({ symbol: detail.line.symbol, purity: detail.line.purity });
        editSymbolRef.current = detail.line.symbol;
        editPurityRef.current = cardPurity;
        purityRef.current = cardPurity;
        setPurity(cardPurity);
        setReverseToken((token) => token + 1);
        const metalName = bookRef.current.metals[metalAt]?.name ?? "Gold";
        const weightLabel = WEIGHTS[weightAt]?.face ?? weightStretchLabel(detail.line.grams).mark;
        const loaded = draftFromCard(detail.line.description, metalName, weightLabel);
        descDraftRef.current = loaded;
        setDescDraft(loaded);
      }
    };
    window.addEventListener("bull-lion-edit-session", onSession);
    return () => window.removeEventListener("bull-lion-edit-session", onSession);
  }, []);

  useLayoutEffect(() => {
    const cabinet = document.querySelector<HTMLElement>(".cabinet");
    const head = document.querySelector<HTMLElement>(".split-stack-head");
    if (!cabinet || !head) return;
    const sync = () => {
      const cabBox = cabinet.getBoundingClientRect();
      const headBox = head.getBoundingClientRect();
      const past = Math.max(0, cabBox.bottom - headBox.bottom);
      cabinet.style.setProperty("--cabinet-wood-bottom", `${past}px`);
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(cabinet);
    observer.observe(head);
    window.addEventListener("resize", sync);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", sync);
    };
  }, []);

  useEffect(() => {
    const symbol = metal?.symbol;
    const symbolChanged = metalSymbolRef.current !== symbol;
    metalSymbolRef.current = symbol;
    // Edit Mode rewinds the count reel to the card. A metal change during that
    // rewind used to cancel the count roll, so the dial stayed on the previous quantity.
    if (editPhase !== "idle") return;
    const next = copperCountAdjustment({
      holding: countGuardHold,
      metalSymbol: symbol,
      usdPerTroyOz: metal?.usdPerTroyOz ?? 0,
      grams: weight.grams,
      countIndex,
      customPieces,
      counts: COUNTS,
    });
    // A metal change rolls the printed count. The old face stays put (and grays)
    // until the cylinder starts, and the selected index updates when it lands.
    const printed = customPieces === null && next.customPieces === null;
    if (symbolChanged && next.guard && printed) {
      setCountRollIndex(next.countIndex);
      setCountRoll((token) => token + 1);
      return;
    }
    if (symbolChanged) {
      setCountRollIndex(-1);
      setCountRoll((token) => token + 1);
    }
    if (next.customPieces !== customPieces) setCustomPieces(next.customPieces);
    if (next.countIndex !== countIndex) setCountIndex(next.countIndex);
    if (next.guard) setCountGuard((token) => token + 1);
  }, [countGuardHold, metal?.symbol, metal?.usdPerTroyOz, weight.grams, countIndex, customPieces, editPhase]);

  return (
    <div className="workshop">
      <p className="app-version" aria-hidden="true">{APP_VERSION}{appVersionBadge().slice(APP_VERSION.length)}</p>
      <SteamHintBinder />
      <main className="machine-wrap">
        <section className="cabinet" data-edit-phase={editPhase} aria-label="Bullion slot machine">
          <FastenerSkin />

          <HeaderNameplate />
          <BrassShutter />

          {metal ? (
            <Readout
              metal={metal}
              metalNames={book.metals.map((entry) => entry.name)}
              weight={weight}
              pieces={pieces}
              spinning={spinning}
              motion={meltMotion}
              source={book.source}
              fetchedAt={book.fetchedAt}
              feed={feedStatusForFailures(feedFailures)}
              purity={purity}
              haggle={haggle}
              onPurity={(factor) => {
                purityRef.current = factor;
                if (editPurityRef.current != null) editPurityRef.current = factor;
                const symbol = bookRef.current.metals[metalIndexRef.current]?.symbol;
                if (symbol && cancelPurityByMetalRef.current && editPurityRef.current == null) {
                  cancelPurityByMetalRef.current[symbol] = factor;
                }
                setPurity(factor);
              }}
              onHaggle={setHaggle}
            />
          ) : null}

          <div className="between-plates">
            <div className="between-plates-dock" />
            <GaugeSurround />
            <div className="gauge-row">
              <Gauge
                label="METAL"
                stops={book.metals.length}
                index={metalIndex}
                spin={reelSpin[0]}
                needle={6}
                segments={book.metals.map((entry) => ({ mark: entry.mark, fill: METAL_SEGMENT_FILL[entry.mark] ?? "#cbbf9f" }))}
              />
              <div className="gauge-center">
                <WeightDial grams={weight.grams} spin={reelSpin[1]} face={4} rampPos="mid" rampTone="blue" needle={6} />
              </div>
              <Gauge
                label="STACK"
                face={4}
                stackBand="a"
                rampPos="mid"
                rampTone="green"
                needle={6}
                stops={COUNTS.length}
                index={countIndex}
                spin={reelSpin[2]}
              />
            </div>
          </div>

          <div className="playfield" data-snap="wheels">
            <div className="window-frame">
              <span className="rivet frame-rivet" data-corner="tl" />
              <span className="rivet frame-rivet" data-corner="tr" />
              <span className="rivet frame-rivet" data-corner="bl" />
              <span className="rivet frame-rivet" data-corner="br" />
              <ReelHardware />
              <div className="reel-stage">
                <div
                  className="reel-grid"
                  data-divider-left={dividers.left === DIVIDER_BRIGHT ? "bright" : "dim"}
                  data-divider-right={dividers.right === DIVIDER_BRIGHT ? "bright" : "dim"}
                >
                {pullDebug ? (
                  <p className="pull-debug">
                    {`build ${(process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || "local").slice(0, 7)}`}
                  </p>
                ) : null}
                <Reel
                  lampIndex={0}
                  label="Metal"
                  driveNameDrum
                  debug={pullDebug}
                  items={metalItems}
                  initialIndex={DEFAULT_METAL_INDEX}
                  spinToken={spinToken}
                  spinOrder={0}
                  reverseToken={reverseToken}
                  reverseIndex={reverseMetal}
                  bendDegrees={bendDegrees}
                  onIndex={(index) => {
                    pulseWheelLamp(0);
                    metalIndexRef.current = index;
                    setMetalIndex(index);
                  }}
                  onMotion={onMetalMotion}
                  onGestureMotion={onMetalHandled}
                  onCruise={onMetalCruise}
                  onFreeSpin={onMetalSpin}
                  pullSame={(TEMP_PULL_SAME && pullSame) || editPhase === "editing" || editPhase === "saving"}
                />
                <Reel
                  lampIndex={1}
                  label="Weight"
                  debug={pullDebug}
                  items={weightItems}
                  initialIndex={DEFAULT_WEIGHT_INDEX}
                  spinToken={spinToken}
                  spinOrder={1}
                  reverseToken={reverseToken}
                  reverseIndex={reverseWeight}
                  bendDegrees={bendDegrees}
                  centerPieces={customGrams}
                  holdStop={heldWeightStop}
                  stretch={{
                    stops: weightStops,
                    isValueEnabled: () => true,
                    between: weightStretchBetween,
                    origin: weightStretchOrigin,
                    label: weightStretchLabel,
                  }}
                  onPieces={(grams) => {
                    const index = WEIGHTS.findIndex((entry) => entry.grams === grams);
                    if (index >= 0) {
                      setCustomGrams(null);
                      setWeightIndex(index);
                      return;
                    }
                    setCustomGrams(grams);
                  }}
                  onIndex={(index) => {
                    pulseWheelLamp(1);
                    setWeightIndex(index);
                    setCustomGrams(null);
                  }}
                  onMotion={onWeightMotion}
                  onGestureMotion={onWeightHandled}
                  onCruise={onWeightCruise}
                  onFreeSpin={onWeightSpin}
                  alternatePullStops
                  pullSame={(TEMP_PULL_SAME && pullSame) || editPhase === "editing" || editPhase === "saving"}
                />
                <Reel
                  lampIndex={2}
                  label="Count"
                  debug={pullDebug}
                  items={countItems}
                  initialIndex={DEFAULT_COUNT_INDEX}
                  spinToken={spinToken}
                  spinOrder={2}
                  reverseToken={reverseToken}
                  reverseIndex={reverseCount}
                  bendDegrees={bendDegrees}
                  guardToken={countGuard}
                  guardIndex={countIndex}
                  rollToken={countRoll}
                  rollIndex={countRollIndex}
                  centerPieces={customPieces}
                  holdStop={heldCountStop}
                  stretch={{
                    stops: COUNTS,
                    isValueEnabled: (value) => {
                      if (metal?.symbol !== "HG") return true;
                      const marks = COUNTS.map((count) =>
                        weightShowsDollars(metal.usdPerTroyOz, weight.grams, count),
                      );
                      if (!marks.some(Boolean)) return value === COUNTS[COUNTS.length - 1];
                      return weightShowsDollars(metal.usdPerTroyOz, weight.grams, value);
                    },
                  }}
                  onPieces={(value) => {
                    const index = COUNTS.indexOf(value);
                    if (index >= 0) {
                      setCustomPieces(null);
                      setCountIndex(index);
                      return;
                    }
                    setCustomPieces(value);
                  }}
                  onIndex={(index) => {
                    pulseWheelLamp(2);
                    setCountIndex(index);
                    setCustomPieces(null);
                  }}
                  onMotion={onCountMotion}
                  onGestureMotion={onCountHandled}
                  onCruise={onCountCruise}
                  onFreeSpin={onCountSpin}
                  pullSame={(TEMP_PULL_SAME && pullSame) || editPhase === "editing" || editPhase === "saving"}
                />
                </div>
                <div className="payline" aria-hidden="true" />
                <div className="glass" aria-hidden="true" />
                <SteamReelFog />
              </div>
              <span
                className="reel-outer-light"
                data-edge="left"
                data-lit={outers.left === DIVIDER_BRIGHT ? "bright" : "dim"}
                aria-hidden="true"
              />
              <span
                className="reel-outer-light"
                data-edge="right"
                data-lit={outers.right === DIVIDER_BRIGHT ? "bright" : "dim"}
                aria-hidden="true"
              />
            </div>
            <PullBall onCommit={pull} onBend={setBendDegrees} saveMode={editPhase === "editing" || editPhase === "saving"} legendSave={editPhase === "tuck" || editPhase === "editing"} />
          </div>

          <div className="cabinet-gears" aria-hidden="true">
            <WheelLamps />
          </div>

          <TeslaTubes spin={reelSpin} />

          <FurnaceGrate>
          <CustomDescription
            weightLabel={boardWeight}
            purityLabel={boardPurity}
            draft={liveDraft}
            editing={editPhase === "editing"}
            cursor={descCursor}
            onActivate={(index) => setDescCursor(moveFlapCursor(openFlapCursor(descDraftRef.current.text, layoutDescBoard(weight.face, descDraftRef.current.text, purityMark).descriptionCap, index), index).cursor)}
            onMove={(index) => setDescCursor(moveFlapCursor(openFlapCursor(descDraftRef.current.text, layoutDescBoard(weight.face, descDraftRef.current.text, purityMark).descriptionCap, index), index).cursor)}
            onType={(raw) => {
              const current = descDraftRef.current;
              const cap = layoutDescBoard(weight.face, current.text, purityMark).descriptionCap;
              if (!current.custom) {
                const next = replaceDescDraft(raw, true);
                descDraftRef.current = next;
                setDescDraft(next);
                setDescCursor(Math.min(Math.max(0, cap - 1), [...next.text].length));
                return;
              }
              let state = openFlapCursor(current.text, cap, descCursor);
              for (const char of raw) state = typeFlapChar(state, char);
              const next = { text: state.text, custom: true };
              descDraftRef.current = next;
              setDescDraft(next);
              setDescCursor(state.cursor);
            }}
            onBackspace={() => {
              const current = descDraftRef.current;
              const cap = layoutDescBoard(weight.face, current.text, purityMark).descriptionCap;
              const chars = [...current.text.padEnd(cap, " ")].slice(0, cap);
              let at = Math.max(0, Math.min(Math.max(0, cap - 1), descCursor));
              if (at > 0) {
                chars[at - 1] = " ";
                at -= 1;
              } else if ((chars[0] ?? " ") !== " ") {
                chars[0] = " ";
              }
              const next = { text: chars.join("").replace(/ +$/g, ""), custom: true };
              descDraftRef.current = next;
              setDescDraft(next);
              setDescCursor(at);
            }}
            onBlur={() => {
              if (descDraftRef.current.text.trim()) return;
              const next = openDescDraft(boardMetal);
              descDraftRef.current = next;
              setDescDraft(next);
            }}
            onPaste={(raw) => {
              const current = descDraftRef.current;
              const cap = layoutDescBoard(weight.face, current.text, purityMark).descriptionCap;
              const state = pasteFlaps(openFlapCursor(current.custom ? current.text : "", cap, current.custom ? descCursor : 0), raw);
              const next = { text: state.text, custom: true };
              descDraftRef.current = next;
              setDescDraft(next);
              setDescCursor(state.cursor);
            }}
          />
          </FurnaceGrate>

          {book.note === LIVE_SPOT_NOTE ? null : (
            <footer className="cabinet-foot">
              <p className="fine-print">{book.note}</p>
            </footer>
          )}
        <div className="stack-plate" data-snap="stack">
          <span className="settings-snap" data-snap="floor" aria-hidden="true" />
          <StackTable
            selection={
              metal
                ? {
                    symbol: metal.symbol,
                    mark: metal.mark,
                    name: metal.name,
                    grams: weight.grams,
                    weightLabel: weight.face,
                    qty: pieces,
                    purity,
                  }
                : null
            }
            quotes={book.metals.map((entry) => ({ symbol: entry.symbol, usdPerTroyOz: entry.usdPerTroyOz }))}
            pullSerial={pullSerial}
            descText={liveDraft.text}
          />
        </div>
        </section>
        {lampCompare ? (
          <div className="lamp-compare">
            {(
              [
                [LAMP_OFF, "Off"],
                [LAMP_LOW, "Low"],
                [LAMP_MEDIUM, "Medium"],
                [LAMP_FULL, "Full"],
              ] as const
            ).map(([level, label]) => (
              <figure key={label}>
                <SteampunkLight brightness={level} />
                <figcaption>{label}</figcaption>
              </figure>
            ))}
          </div>
        ) : null}
        <p className="sr-only" aria-live="polite">
          {announcement}
        </p>
      </main>
      <ReelTunePanel />
    </div>
  );
}
