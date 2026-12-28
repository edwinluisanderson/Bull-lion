"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type RefObject,
  type WheelEvent,
} from "react";
import { createPortal } from "react-dom";

import { SilverNameTag } from "@/components/silver-name-tag";
import {
  DISPLAY_CURRENCIES,
  hydrateAppSettings,
  readAppSettings,
  subscribeAppSettings,
  writeAppSettings,
  type AppSettings,
  type DisplayCurrency,
} from "@/lib/app-settings";
import { CURRENCY_MARK } from "@/lib/format";
import { PLATE_HEADROOM, PLATE_SLIDE_MS } from "@/lib/info-plate";
import { armDisplayMoney } from "@/lib/format";
import { hydrateFxRates, subscribeFxBook } from "@/lib/fx-rates";
import { hapticDetent, hapticPressTick } from "@/lib/haptics";
import { lockDialPageScroll, unlockDialPageScroll } from "@/lib/dial-scroll-lock";
import { playKnobPop, playKnobTick } from "@/lib/knob-sound";
import { LONG_PRESS_MS, TAP_TRAVEL_PX } from "@/lib/purity-haggle";
import { mixerControlGain } from "@/lib/sound-mixer";
import { resetSteamHint } from "@/lib/steam-hint";
import { CLEAR_STACK_EVENT } from "@/lib/stack-board";
import { scrollPageTo } from "@/components/page-snap";
import { settingsPlateSvg } from "@/lib/settings-plate";

const VOLUME_START = -135;
const VOLUME_SWEEP = 270;
/** Vertical pixels that move master volume by one percent after the knob pops. */
const VOLUME_SLIDE_PX = 1.6;

function volumeAngle(percent: number): number {
  return VOLUME_START + (Math.max(0, Math.min(100, percent)) / 100) * VOLUME_SWEEP;
}

/** The baked dimple sits at the OFF stop, so 0% is the unrotated asset. */
function knobTurn(percent: number): number {
  return volumeAngle(percent) - VOLUME_START;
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
  return `${code} ${CURRENCY_MARK[code]}`;
}

export function SettingsTray({
  id,
  docked,
  plateRef,
  onClose,
}: {
  id: string;
  docked: boolean;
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
  const drumDrag = useRef<{ pointer: number; y: number } | null>(null);

  useEffect(() => subscribeAppSettings(() => setSettings(readAppSettings())), []);
  useEffect(() => subscribeFxBook(() => setSettings(readAppSettings())), []);
  useEffect(() => {
    hydrateAppSettings();
    armDisplayMoney();
    void hydrateFxRates();
  }, []);

  useLayoutEffect(() => {
    const measure = () => {
      const gear = document.querySelector(".hp-settings");
      const plaque = document.querySelector(".A-plaque");
      const ring = document.querySelector(".pack-ice-ring.is-gear");
      const plaqueRect = plaque instanceof HTMLElement ? plaque.getBoundingClientRect() : null;
      const width = plaqueRect ? plaqueRect.width : Math.min(window.innerWidth - 12, 390);
      const trayLeft = plaqueRect ? plaqueRect.left : (window.innerWidth - width) / 2;
      let top = 64;
      let cx = width - 52;
      let plaqueLeft = 8;
      let plaqueTop = PLATE_HEADROOM;
      let scale = 1;
      let glowX = cx;
      let glowY = plaqueTop;
      let glowR = 26;
      if (plaqueRect) {
        scale = plaqueRect.width / 326;
        plaqueLeft = 0;
        plaqueTop = PLATE_HEADROOM * scale;
        top = Math.max(8, plaqueRect.top - plaqueTop);
      }
      if (ring instanceof HTMLElement) {
        const ringRect = ring.getBoundingClientRect();
        cx = ringRect.left + ringRect.width / 2 - trayLeft;
        glowX = cx;
        glowY = plaqueTop;
        glowR = ringRect.width / 2;
      } else if (gear instanceof HTMLElement) {
        const rect = gear.getBoundingClientRect();
        cx = rect.left + rect.width / 2 - trayLeft;
        glowX = cx;
      }
      const height = Math.max(480, window.innerHeight - top - 8);
      setBox({ w: width, h: height, cx, top, left: trayLeft, plaqueLeft, plaqueTop, scale, glowX, glowY, glowR });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [docked]);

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
    const next = Math.max(0, Math.min(100, Math.round(percent)));
    const snapped = next <= 2 ? 0 : next;
    const previous = readAppSettings().volume;
    if (snapped === previous) return;
    writeAppSettings({ volume: snapped });
    playKnobTick();
    hapticDetent();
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
    hapticPressTick();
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

  function cycleCurrency(step: number) {
    const index = DISPLAY_CURRENCIES.indexOf(settings.currency);
    const next = DISPLAY_CURRENCIES[(index + step + DISPLAY_CURRENCIES.length) % DISPLAY_CURRENCIES.length] ?? "USD";
    writeAppSettings({ currency: next });
  }

  function onDrumWheel(event: WheelEvent<HTMLDivElement>) {
    event.preventDefault();
    cycleCurrency(event.deltaY > 0 ? 1 : -1);
  }

  function fogReset() {
    resetSteamHint();
    scrollPageTo(0, 480);
    onClose();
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

  const currencyIndex = DISPLAY_CURRENCIES.indexOf(settings.currency);
  const drumRows = [-1, 0, 1].map((offset) => {
    const code = DISPLAY_CURRENCIES[(currencyIndex + offset + DISPLAY_CURRENCIES.length) % DISPLAY_CURRENCIES.length] ?? "USD";
    return { code, offset };
  });
  if (typeof document === "undefined") return null;
  const host = document.body;

  return createPortal(
    <div
      ref={plateRef}
      id={id}
      className={`settings-tray${docked ? " is-docked" : ""}`}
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
          "--settings-slide-ms": `${PLATE_SLIDE_MS}ms`,
          "--settings-glow-x": `${box.glowX}px`,
          "--settings-glow-y": `${box.glowY}px`,
          "--settings-glow-r": `${box.glowR}px`,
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
                      writeAppSettings({ volume: settings.volume + 5 });
                    }
                    if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
                      event.preventDefault();
                      writeAppSettings({ volume: settings.volume - 5 });
                    }
                    if (event.key === "Home") writeAppSettings({ volume: 0 });
                    if (event.key === "End") writeAppSettings({ volume: 100 });
                  }}
                >
                  <img
                    className="settings-knob-img"
                    src="/settings/knob-champagne-collar.png"
                    alt=""
                    draggable={false}
                    onDragStart={(event) => event.preventDefault()}
                    style={{ transform: `rotate(${knobTurn(settings.volume)}deg)` }}
                  />
                  <VolumeTicks />
                  <span className="settings-knob-off">OFF</span>
                </div>
              </div>
              <div className="settings-cell">
                <SilverNameTag className="settings-nameplate" label="CURRENCY" />
                <div
                  className="settings-drum"
                  role="listbox"
                  tabIndex={0}
                  aria-label="CURRENCY"
                  onWheel={onDrumWheel}
                  onPointerDown={(event) => {
                    drumDrag.current = { pointer: event.pointerId, y: event.clientY };
                  }}
                  onPointerMove={(event) => {
                    const start = drumDrag.current;
                    if (!start || start.pointer !== event.pointerId) return;
                    const delta = event.clientY - start.y;
                    if (Math.abs(delta) < 18) return;
                    cycleCurrency(delta < 0 ? 1 : -1);
                    drumDrag.current = { pointer: event.pointerId, y: event.clientY };
                  }}
                  onPointerUp={() => {
                    drumDrag.current = null;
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
                    {drumRows.map(({ code, offset }) => (
                      <button
                        key={`${code}-${offset}`}
                        type="button"
                        role="option"
                        aria-label={code}
                        aria-selected={offset === 0}
                        className={`settings-drum-cell${offset === 0 ? " is-facing" : ""}${offset < 0 ? " is-prev" : ""}${offset > 0 ? " is-next" : ""}`}
                        onClick={() => writeAppSettings({ currency: code })}
                      >
                        {currencyFace(code)}
                      </button>
                    ))}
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
                  onClick={() => writeAppSettings({ [key]: !on })}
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
                  {coverOpen ? (
                    <span className="settings-delete-open" aria-hidden="true">
                      <img src="/settings/delete-open-unlit.png" alt="" draggable={false} />
                      <img className="delete-open-glow" src="/settings/delete-open-glow.png" alt="" draggable={false} />
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    host,
  );
}
