"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";

import { SilverNameTag } from "@/components/silver-name-tag";
import {
  hydrateAppSettings,
  readAppSettings,
  subscribeAppSettings,
  writeAppSettings,
  type AppSettings,
  type DisplayCurrency,
} from "@/lib/app-settings";
import { currencyDrumLabel } from "@/lib/format";
import {
  currencyCoastTarget,
  currencyCylinderPose,
  currencyDrumStep,
  currencyDrumWindow,
  currencyFlickVelocity,
  wrapCurrencyIndex,
} from "@/lib/currency-drum";
import { currencyDrumStops, type CurrencyDrumStop } from "@/lib/world-currencies";
import { clientEditSpeeds, subscribeEditSpeeds } from "@/lib/edit-speeds";
import { PLATE_HEADROOM } from "@/lib/info-plate";
import { armDisplayMoney } from "@/lib/format";
import { hydrateFxRates, subscribeFxBook } from "@/lib/fx-rates";
import { cancelHaptics, hapticPressTick } from "@/lib/haptics";
import { lockDialPageScroll, unlockDialPageScroll } from "@/lib/dial-scroll-lock";
import { playKnobPop, playKnobTick, playVolumeLockClick } from "@/lib/knob-sound";
import { LONG_PRESS_MS, TAP_TRAVEL_PX } from "@/lib/purity-haggle";
import { mixerControlGain } from "@/lib/sound-mixer";
import { resetSteamHint } from "@/lib/steam-hint";
import { CLEAR_STACK_EVENT } from "@/lib/stack-board";
import { scrollPageTo } from "@/components/page-snap";
import { settingsPlateSvg } from "@/lib/settings-plate";

const DELETE_OPEN_ART = ["/settings/delete-open-unlit.png", "/settings/delete-open-glow.png"] as const;

function preloadDeleteOpenArt(): void {
  if (typeof window === "undefined") return;
  for (const src of DELETE_OPEN_ART) {
    const image = new Image();
    image.src = src;
    if (typeof image.decode === "function") void image.decode().catch(() => undefined);
  }
}

const VOLUME_START = -135;
const VOLUME_SWEEP = 270;
/** Vertical pixels that move master volume by one percent after the knob pops. */
const VOLUME_SLIDE_PX = 1.6;

function volumeAngle(percent: number): number {
  return VOLUME_START + (Math.max(0, Math.min(100, percent)) / 100) * VOLUME_SWEEP;
}

/**
 * Native dimple angle on knob-champagne-collar.png, clockwise from 12 o'clock.
 * Tick angles run from -135 (OFF, 7:30) through 0 (50%, 12:00) to 135 (100%, 4:30).
 */
const KNOB_NATIVE_DEG = 232.5;
function knobTurn(percent: number): number {
  const tick = volumeAngle(percent <= 0 ? 0 : percent);
  const clock = tick < 0 ? tick + 360 : tick;
  return clock - KNOB_NATIVE_DEG;
}

function VolumeTicks() {
  const cx = 56;
  const cy = 55;
  const collarR = 39.5;
  const majors = new Set([-120, -90, -60, -30, 0, 30, 60, 90, 120]);
  const lines = [];
  for (let a = -135; a <= 135.01; a += 7.5) {
    const aa = Math.round(a * 10) / 10;
    const major = [...majors].some((mark) => Math.abs(mark - aa) < 1.2) || Math.abs(aa + 135) < 0.2 || Math.abs(aa - 135) < 0.2;
    const rad = ((aa - 90) * Math.PI) / 180;
    const r1 = collarR + 3.4;
    const r2 = major ? collarR + 11.2 : collarR + 8.6;
    lines.push(
      <line
        key={aa}
        x1={cx + Math.cos(rad) * r1}
        y1={cy + Math.sin(rad) * r1}
        x2={cx + Math.cos(rad) * r2}
        y2={cy + Math.sin(rad) * r2}
        stroke={major ? "#e6cf98" : "#d8ba78"}
        strokeWidth={major ? 1.7 : 1.05}
        strokeLinecap="round"
      />,
    );
  }
  return (
    <svg className="settings-knob-ticks" viewBox="0 0 112 112" aria-hidden="true">
      {lines}
    </svg>
  );
}

function playArmBell(): void {
  if (!(mixerControlGain("master") > 0)) return;
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = 880;
    gain.gain.value = 0.08 * mixerControlGain("master");
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.28);
    osc.stop(ctx.currentTime + 0.3);
    window.setTimeout(() => void ctx.close(), 400);
  } catch {
    /* Bell is optional. */
  }
}

function currencyFace(code: DisplayCurrency): string {
  return currencyDrumLabel(code);
}

export function SettingsTray({
  id,
  docked,
  settled,
  plateRef,
  onClose,
}: {
  id: string;
  docked: boolean;
  settled: boolean;
  plateRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
}) {
  const titleId = useId();
  const [settings, setSettings] = useState<AppSettings>(() =>
    typeof window === "undefined" ? hydrateAppSettings() : readAppSettings(),
  );
  const [box, setBox] = useState({
    w: 320,
    h: 560,
    cx: 260,
    top: 72,
    left: 16,
    plaqueLeft: 8,
    plaqueTop: 4,
    scale: 1,
    glowX: 268,
    glowY: 4,
    glowR: 26,
  });
  const [deletePressed, setDeletePressed] = useState(false);
  const [coverOpen, setCoverOpen] = useState(false);
  const [armed, setArmed] = useState(false);
  const [knobPopped, setKnobPopped] = useState(false);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const drumRef = useRef<HTMLDivElement | null>(null);
  const volumeHold = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    popY: number;
    origin: number;
    last: number;
    popped: boolean;
    travel: number;
    timer: number;
    node: HTMLDivElement | null;
  } | null>(null);
  const drumOrder = useRef<CurrencyDrumStop[]>(currencyDrumStops());
  const [drumPosition, setDrumPosition] = useState(() => {
    const order = currencyDrumStops();
    const index = order.findIndex((stop) => stop.code === settings.currency);
    return index < 0 ? 0 : index;
  });
  const drumMotion = useRef({
    position: (() => {
      const order = currencyDrumStops();
      const index = order.findIndex((stop) => stop.code === settings.currency);
      return index < 0 ? 0 : index;
    })(),
    goal: null as number | null,
    frame: 0,
    dragging: false,
    moved: false,
    pointer: -1,
    lastY: 0,
    samples: [] as Array<{ y: number; t: number }>,
    travel: 0,
    pressIndex: null as number | null,
  });
  const [fogPuff, setFogPuff] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => subscribeAppSettings(() => setSettings(readAppSettings())), []);
  useEffect(() => {
    drumOrder.current = currencyDrumStops();
    const current = drumOrder.current[wrapCurrencyIndex(Math.round(drumMotion.current.position), drumOrder.current.length)];
    if (current?.code === settings.currency || drumMotion.current.dragging || drumMotion.current.frame) return;
    const index = drumOrder.current.findIndex((stop) => stop.code === settings.currency);
    if (index < 0) return;
    drumMotion.current.position = index;
    setDrumPosition(index);
  }, [settings.currency]);
  useEffect(() => subscribeFxBook(() => setSettings(readAppSettings())), []);
  const traySlide = useSyncExternalStore(subscribeEditSpeeds, () => clientEditSpeeds().traySlideMs, () => 350);
  useEffect(() => {
    hydrateAppSettings();
    armDisplayMoney();
    void hydrateFxRates();
    preloadDeleteOpenArt();
  }, []);

  useLayoutEffect(() => {
    const measure = () => {
      const gear = document.querySelector(".hp-settings");
      const plaque = document.querySelector(".A-plaque");
      const stage = document.querySelector(".A-stage");
      const ring = document.querySelector(".pack-ice-ring.is-gear");
      const plaqueRect = plaque instanceof HTMLElement ? plaque.getBoundingClientRect() : null;
      const stageRect = stage instanceof HTMLElement ? stage.getBoundingClientRect() : null;
      const width = plaqueRect ? plaqueRect.width : Math.min(window.innerWidth - 12, 390);
      let trayLeft = 0;
      let top = 64;
      let cx = width - 52;
      let plaqueLeft = 8;
      let plaqueTop = PLATE_HEADROOM;
      let scale = 1;
      let glowX = cx;
      let glowY = plaqueTop;
      let glowR = 26;
      if (plaqueRect && plaque instanceof HTMLElement) {
        const layoutWidth = plaque.offsetWidth || 326;
        scale = plaqueRect.width / layoutWidth;
        plaqueLeft = 0;
        plaqueTop = PLATE_HEADROOM * scale;
        top = -plaqueTop;
        if (stageRect && scale > 0) {
          trayLeft = (plaqueRect.left - stageRect.left) / scale;
          top = (plaqueRect.top - stageRect.top) / scale - plaqueTop;
        }
      }
      if (ring instanceof HTMLElement && plaqueRect) {
        const ringRect = ring.getBoundingClientRect();
        cx = ringRect.left + ringRect.width / 2 - plaqueRect.left;
        glowX = cx;
        glowY = plaqueTop;
        glowR = ringRect.width / 2;
      } else if (gear instanceof HTMLElement && plaqueRect) {
        const rect = gear.getBoundingClientRect();
        cx = rect.left + rect.width / 2 - plaqueRect.left;
        glowX = cx;
      }
      const visible = window.visualViewport?.height ?? window.innerHeight;
      const trayScreenTop = plaqueRect ? plaqueRect.top - plaqueTop : top;
      const height = Math.max(320, Math.min(visible, window.innerHeight) - trayScreenTop - 4);
      const tray = plateRef.current;
      const nextUnscale = scale > 0 ? 1 / scale : 1;
      if (tray?.classList.contains("is-docked")) {
        const currentUnscale = Number(tray.style.getPropertyValue("--settings-unscale") || "1");
        const transform = getComputedStyle(tray).transform;
        const slideY = transform && transform !== "none" ? new DOMMatrix(transform).m42 : 0;
        if (Math.abs(currentUnscale - nextUnscale) > 0.0001 && Math.abs(slideY) < 1) {
          tray.style.transition = "none";
          tray.style.setProperty("--settings-unscale", String(nextUnscale));
          void tray.getBoundingClientRect();
          window.requestAnimationFrame(() => {
            if (plateRef.current) plateRef.current.style.transition = "";
          });
        }
      }
      setBox({ w: width, h: height, cx, top, left: trayLeft, plaqueLeft, plaqueTop, scale, glowX, glowY, glowR });
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true });
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [docked, plateRef]);

  useEffect(() => {
    if (!armed) return;
    const cancel = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".settings-delete-bay")) return;
      setArmed(false);
      setCoverOpen(false);
    };
    window.addEventListener("pointerdown", cancel, true);
    return () => window.removeEventListener("pointerdown", cancel, true);
  }, [armed]);

  function writeVolume(percent: number) {
    const previous = readAppSettings().volume;
    if (previous > 0 && percent <= 0) {
      playVolumeLockClick();
      writeAppSettings({ volume: 0 });
      hapticPressTick();
      return;
    }
    const next = Math.max(0, Math.min(100, Math.round(percent)));
    if (next === previous) return;
    if (previous === 0 && next > 0) {
      writeAppSettings({ volume: next });
      playVolumeLockClick();
      return;
    }
    writeAppSettings({ volume: next });
    playKnobTick();
  }

  function finishVolumeHold() {
    const state = volumeHold.current;
    if (!state) return;
    window.clearTimeout(state.timer);
    window.removeEventListener("pointermove", moveVolumeHold);
    window.removeEventListener("pointerup", endVolumeHold);
    window.removeEventListener("pointercancel", onVolumePointerCancel);
    window.removeEventListener("blur", finishVolumeHold);
    try {
      if (state.node?.hasPointerCapture(state.pointerId)) state.node.releasePointerCapture(state.pointerId);
    } catch {
      /* Capture may already be released. */
    }
    unlockDialPageScroll();
    volumeHold.current = null;
    setKnobPopped(false);
  }

  function liftVolumeKnob() {
    const state = volumeHold.current;
    if (!state || state.popped) return;
    state.popped = true;
    state.popY = state.startY;
    state.origin = readAppSettings().volume;
    state.last = state.origin;
    setKnobPopped(true);
    playKnobPop();
    lockDialPageScroll();
    try {
      state.node?.setPointerCapture(state.pointerId);
    } catch {
      /* The pointer may already be gone. */
    }
  }

  function onVolumePointerCancel(event: globalThis.PointerEvent) {
    const state = volumeHold.current;
    if (!state || state.pointerId !== event.pointerId) return;
    try {
      state.node?.setPointerCapture(state.pointerId);
    } catch {
      finishVolumeHold();
    }
  }

  function moveVolumeHold(event: globalThis.PointerEvent) {
    const state = volumeHold.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const dy = event.clientY - state.startY;
    const dx = event.clientX - state.startX;
    state.travel = Math.hypot(dx, dy);
    if (!state.popped) {
      if (event.pointerType === "mouse" && Math.abs(dy) > 4) {
        window.clearTimeout(state.timer);
        liftVolumeKnob();
      } else if (event.pointerType !== "mouse" && state.travel > TAP_TRAVEL_PX) {
        window.clearTimeout(state.timer);
        finishVolumeHold();
        return;
      } else {
        return;
      }
    }
    event.preventDefault();
    const next = state.origin - (event.clientY - state.popY) / VOLUME_SLIDE_PX;
    writeVolume(next);
  }

  function endVolumeHold(event: globalThis.PointerEvent) {
    const state = volumeHold.current;
    if (!state || state.pointerId !== event.pointerId) return;
    finishVolumeHold();
  }

  function beginVolumeHold(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    finishVolumeHold();
    window.addEventListener("pointermove", moveVolumeHold, { passive: false });
    window.addEventListener("pointerup", endVolumeHold);
    window.addEventListener("pointercancel", onVolumePointerCancel);
    window.addEventListener("blur", finishVolumeHold);
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* Capture is retried when the knob pops. */
    }
    const timer = window.setTimeout(() => {
      if (!volumeHold.current) return;
      liftVolumeKnob();
    }, LONG_PRESS_MS);
    volumeHold.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      popY: event.clientY,
      origin: readAppSettings().volume,
      last: readAppSettings().volume,
      popped: false,
      travel: 0,
      timer,
      node: event.currentTarget,
    };
  }

  useEffect(
    () => () => {
      const state = volumeHold.current;
      if (!state) return;
      window.clearTimeout(state.timer);
      window.removeEventListener("pointermove", moveVolumeHold);
      window.removeEventListener("pointerup", endVolumeHold);
      window.removeEventListener("pointercancel", onVolumePointerCancel);
      window.removeEventListener("blur", finishVolumeHold);
      unlockDialPageScroll();
      volumeHold.current = null;
    },
    // The hold handlers close over refs only, and this cleanup runs once on unmount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  function commitDrum(position: number) {
    const order = drumOrder.current;
    const index = wrapCurrencyIndex(Math.round(position), order.length);
    const code = order[index]?.code ?? "USD";
    drumMotion.current.position = index;
    setDrumPosition(index);
    if (code !== readAppSettings().currency) writeAppSettings({ currency: code });
  }

  function stopDrumFrame() {
    if (drumMotion.current.frame) window.cancelAnimationFrame(drumMotion.current.frame);
    drumMotion.current.frame = 0;
  }

  function animateDrumTo(target: number) {
    stopDrumFrame();
    drumMotion.current.goal = target;
    const start = drumMotion.current.position;
    const started = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / 180);
      const eased = 1 - (1 - t) ** 3;
      const position = start + (target - start) * eased;
      drumMotion.current.position = position;
      setDrumPosition(position);
      if (t < 1) {
        drumMotion.current.frame = window.requestAnimationFrame(tick);
        return;
      }
      drumMotion.current.goal = null;
      commitDrum(target);
    };
    drumMotion.current.frame = window.requestAnimationFrame(tick);
  }

  function cycleCurrency(step: number) {
    const base = drumMotion.current.goal ?? Math.round(drumMotion.current.position);
    animateDrumTo(base + step);
  }

  useEffect(() => {
    const node = drumRef.current;
    if (!node) return;
    const onWheel = (event: globalThis.WheelEvent) => {
      event.preventDefault();
      const delta = event.deltaY === 0 ? event.deltaX : event.deltaY;
      const next = currencyDrumStep(drumMotion.current.position, -delta);
      drumMotion.current.position = next;
      setDrumPosition(next);
      animateDrumTo(Math.round(next));
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
    // The drum mounts with the tray, and the wheel handler reads refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function fogReset(event: { currentTarget: HTMLButtonElement }) {
    const valve = event.currentTarget.getBoundingClientRect();
    setFogPuff({ x: valve.left + valve.width / 2, y: valve.top + valve.height / 2 });
    resetSteamHint();
    scrollPageTo(0, 480);
    window.setTimeout(() => {
      setFogPuff(null);
      onClose();
    }, 850);
  }

  function liftCover() {
    setCoverOpen(true);
    setArmed(true);
    playArmBell();
  }

  function closeCover() {
    setCoverOpen(false);
    setArmed(false);
  }

  function pressDelete() {
    if (!armed) {
      liftCover();
      return;
    }
    window.dispatchEvent(new Event(CLEAR_STACK_EVENT));
    closeCover();
  }

  if (typeof document === "undefined") return null;
  const host = document.body;

  return (
    <div
      ref={plateRef}
      id={id}
      className={`settings-tray${docked ? " is-docked" : ""}${settled ? " is-settled" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-above-veil=""
      style={
        {
          "--settings-w": `${box.w}px`,
          "--settings-h": `${box.h}px`,
          "--settings-top": `${box.top}px`,
          "--settings-left": `${box.left}px`,
          "--settings-slide-ms": `${traySlide}ms`,
          "--settings-glow-x": `${box.glowX}px`,
          "--settings-glow-y": `${box.glowY}px`,
          "--settings-glow-r": `${box.glowR}px`,
          "--settings-unscale": `${box.scale > 0 ? 1 / box.scale : 1}`,
        } as CSSProperties
      }
    >
      <div className="settings-tray-cast" dangerouslySetInnerHTML={{ __html: settingsPlateSvg(box) }} />
      <div className="settings-tray-body">
        <h2 className="settings-title settings-title-plate" id={titleId}>
          SETTINGS
        </h2>

        <div className="settings-hazard">
          <span className="settings-hazard-wear" aria-hidden="true" />
          <div className="settings-panel">
            <div className="settings-row settings-row-1">
              <div className="settings-cell">
                <SilverNameTag className="settings-nameplate" label="VOLUME" />
                <div
                  ref={knobRef}
                  className={`settings-knob${knobPopped ? " is-popped" : ""}`}
                  role="slider"
                  tabIndex={0}
                  aria-label="VOLUME"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={settings.volume}
                  aria-valuetext={settings.volume === 0 ? "OFF" : `${settings.volume}%`}
                  draggable={false}
                  onDragStart={(event) => event.preventDefault()}
                  onPointerDown={beginVolumeHold}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
                      event.preventDefault();
                      writeVolume(settings.volume + 5);
                    }
                    if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
                      event.preventDefault();
                      writeVolume(settings.volume - 5);
                    }
                    if (event.key === "Home") writeVolume(0);
                    if (event.key === "End") writeVolume(100);
                  }}
                >
                  <span className="settings-knob-face">
                    <img
                      className="settings-knob-img"
                      src="/settings/knob-champagne-collar.png"
                      alt=""
                      draggable={false}
                      onDragStart={(event) => event.preventDefault()}
                      style={{ transform: `rotate(${knobTurn(settings.volume)}deg)` }}
                    />
                  </span>
                  <VolumeTicks />
                  <span className="settings-knob-off">OFF</span>
                </div>
              </div>
              <div className="settings-cell">
                <SilverNameTag className="settings-nameplate" label="CURRENCY" />
                <div
                  ref={drumRef}
                  className="settings-drum"
                  role="listbox"
                  tabIndex={0}
                  aria-label="CURRENCY"
                  data-drum-position={drumPosition.toFixed(3)}
                  onPointerDown={(event) => {
                    stopDrumFrame();
                    drumMotion.current.dragging = true;
                    drumMotion.current.moved = false;
                    drumMotion.current.pointer = event.pointerId;
                    drumMotion.current.lastY = event.clientY;
                    drumMotion.current.samples = [{ y: event.clientY, t: performance.now() }];
                    drumMotion.current.travel = 0;
                    const option = event.target instanceof Element ? event.target.closest("[data-drum-index]") : null;
                    drumMotion.current.pressIndex = option ? Number(option.getAttribute("data-drum-index")) : null;
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }}
                  onPointerMove={(event) => {
                    const motion = drumMotion.current;
                    if (!motion.dragging || motion.pointer !== event.pointerId) return;
                    const delta = event.clientY - motion.lastY;
                    motion.travel = (motion.travel ?? 0) + Math.abs(delta);
                    if (motion.travel > 8) motion.moved = true;
                    motion.lastY = event.clientY;
                    motion.position = currencyDrumStep(motion.position, delta);
                    motion.samples.push({ y: event.clientY, t: performance.now() });
                    if (motion.samples.length > 6) motion.samples.shift();
                    setDrumPosition(motion.position);
                  }}
                  onPointerUp={(event) => {
                    const motion = drumMotion.current;
                    if (!motion.dragging || motion.pointer !== event.pointerId) return;
                    motion.dragging = false;
                    if (!motion.moved && motion.pressIndex != null) {
                      animateDrumTo(motion.pressIndex);
                      return;
                    }
                    const velocity = currencyFlickVelocity(motion.samples);
                    const target = currencyCoastTarget(motion.position, velocity, drumOrder.current.length);
                    animateDrumTo(target);
                  }}
                  onPointerCancel={() => {
                    drumMotion.current.dragging = false;
                    animateDrumTo(Math.round(drumMotion.current.position));
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
                      event.preventDefault();
                      cycleCurrency(1);
                    }
                    if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
                      event.preventDefault();
                      cycleCurrency(-1);
                    }
                  }}
                >
                  <div className="settings-drum-window">
                    <span className="settings-drum-rail is-left" aria-hidden="true" />
                    <span className="settings-drum-rail is-right" aria-hidden="true" />
                    <div className="settings-drum-cylinder">
                      {currencyDrumWindow(drumPosition).map((index) => {
                        const order = drumOrder.current;
                        const stop = order[wrapCurrencyIndex(index, order.length)];
                        const code = stop?.code ?? "USD";
                        const previous = order[wrapCurrencyIndex(index - 1, order.length)];
                        const divided = previous != null && stop != null && previous.section !== stop.section;
                        const offset = index - drumPosition;
                        const pose = currencyCylinderPose(offset);
                        const facing = Math.abs(offset) < 0.5;
                        const label = currencyFace(code);
                        const wide = label.length >= 6;
                        const longer = label.length >= 8;
                        return (
                          <button
                            key={`${stop?.section ?? 0}-${code}-${index}`}
                            type="button"
                            role="option"
                            aria-label={code}
                            aria-selected={facing}
                            data-drum-index={index}
                            data-drum-section={stop?.section ?? 3}
                            className={`settings-drum-cell${facing ? " is-facing" : ""}${offset < -0.5 ? " is-prev" : ""}${offset > 0.5 ? " is-next" : ""}${divided ? " is-divided" : ""}${wide ? " is-wide" : ""}${longer ? " is-longer" : ""}`}
                            style={{
                              transform: `translateY(${pose.y}px) scaleY(${pose.scaleY})`,
                              opacity: pose.opacity,
                              zIndex: Math.round(pose.z * 4),
                            }}
                            onClick={() => {
                              if (drumMotion.current.moved) return;
                              animateDrumTo(index);
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="settings-row settings-row-2">
              {(
                [
                  ["HAPTICS", "haptics", settings.haptics],
                  ["ZOOM", "zoom", settings.zoom],
                  ["LEFTY", "lefty", settings.lefty],
                  ["RANDOM", "random", settings.random],
                ] as const
              ).map(([label, key, on]) => (
                <button
                  key={key}
                  type="button"
                  className={`settings-switch${on ? " is-on" : ""}`}
                  role="switch"
                  aria-checked={on}
                  aria-label={label}
                  onClick={() => {
                    writeAppSettings({ [key]: !on });
                    if (key === "haptics" && on) cancelHaptics();
                  }}
                >
                  <SilverNameTag className="settings-nameplate is-small" label={label} />
                  <img
                    className="settings-switch-img"
                    src={on ? "/settings/sw-on.png" : "/settings/sw-off.png"}
                    alt=""
                    draggable={false}
                  />
                </button>
              ))}
            </div>

            <div className="settings-row settings-row-3">
              <div className="settings-reserved">
                <span className="settings-bar-screw is-tl" aria-hidden="true" />
                <span className="settings-bar-screw is-tr" aria-hidden="true" />
                <span className="settings-bar-screw is-bl" aria-hidden="true" />
                <span className="settings-bar-screw is-br" aria-hidden="true" />
                MACHINE FINISH · RESERVED
              </div>
            </div>

            <div className="settings-row settings-row-4">
              <div className="settings-action">
                <SilverNameTag className="settings-nameplate" label="FOG RESET" />
                <button type="button" className="settings-fog" aria-label="FOG RESET" onClick={fogReset}>
                  <img src="/settings/fog-flange.png" alt="" draggable={false} />
                </button>
              </div>
              <div className="settings-action">
                <SilverNameTag className="settings-nameplate" label="DELETE ALL" />
                <div className={`settings-delete-bay${armed ? " is-armed" : ""}${deletePressed ? " is-pressed" : ""}`}>
                  <span className="settings-delete-bezel" aria-hidden="true" />
                  <button
                    type="button"
                    className="settings-delete"
                    aria-label="DELETE ALL"
                    disabled={!armed}
                    onPointerDown={() => setDeletePressed(true)}
                    onPointerUp={() => setDeletePressed(false)}
                    onPointerCancel={() => setDeletePressed(false)}
                    onPointerLeave={() => setDeletePressed(false)}
                    onClick={pressDelete}
                  >
                    DELETE ALL
                  </button>
                  <button
                    type="button"
                    className={`settings-porthole${coverOpen ? " is-open" : ""}`}
                    aria-label={coverOpen ? "Close DELETE ALL cover" : "Lift DELETE ALL cover"}
                    aria-expanded={coverOpen}
                    onClick={() => (coverOpen ? closeCover() : liftCover())}
                  >
                    <img
                      src="/settings/delete-porthole.png"
                      alt=""
                      draggable={false}
                      onDragStart={(event) => event.preventDefault()}
                    />
                  </button>
                  <span className={`settings-delete-open${coverOpen ? " is-open" : ""}`} aria-hidden="true">
                    <img src="/settings/delete-open-unlit.png" alt="" draggable={false} />
                    <img className="delete-open-glow" src="/settings/delete-open-glow.png" alt="" draggable={false} />
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      {fogPuff
        ? createPortal(
            <div className="settings-fog-puff" style={{ left: fogPuff.x, top: fogPuff.y }} aria-hidden="true">
              {Array.from({ length: 12 }, (_, index) => (
                <span
                  key={index}
                  style={
                    {
                      "--fog-i": index,
                      "--fog-size": `${42 + ((index * 7) % 27)}px`,
                      "--fog-blur": `${8 + (index % 5)}px`,
                      "--fog-dist": `${45 + ((index * 5) % 31)}px`,
                    } as CSSProperties
                  }
                />
              ))}
            </div>,
            host,
          )
        : null}
    </div>
  );
}
