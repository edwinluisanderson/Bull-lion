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
} from "react";
import { createPortal } from "react-dom";

import {
  DISPLAY_CURRENCIES,
  hydrateAppSettings,
  readAppSettings,
  subscribeAppSettings,
  writeAppSettings,
  type AppSettings,
  type DisplayCurrency,
} from "@/lib/app-settings";
import { PLATE_SLIDE_MS } from "@/lib/info-plate";
import { hydrateFxRates, subscribeFxBook } from "@/lib/fx-rates";
import { mixerControlGain } from "@/lib/sound-mixer";
import { resetSteamHint } from "@/lib/steam-hint";
import { CLEAR_STACK_EVENT } from "@/lib/stack-board";
import { scrollPageTo } from "@/components/page-snap";
import {
  SETTINGS_DELETE_RED,
  SETTINGS_ROW_H,
  SETTINGS_ROW_W,
  settingsPlateSvg,
} from "@/lib/settings-plate";

const VOLUME_START = -135;
const VOLUME_SWEEP = 270;

function volumeAngle(percent: number): number {
  return VOLUME_START + (Math.max(0, Math.min(100, percent)) / 100) * VOLUME_SWEEP;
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

function BrassPlate({ label }: { label: string }) {
  return (
    <span className="settings-tag">
      <span className="settings-tag-screw is-left" aria-hidden="true" />
      <span className="settings-tag-label">{label}</span>
      <span className="settings-tag-screw is-right" aria-hidden="true" />
    </span>
  );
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
  const [box, setBox] = useState({ w: 320, h: 560, cx: 260 });
  const [coverOpen, setCoverOpen] = useState(false);
  const [armed, setArmed] = useState(false);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ pointer: number } | null>(null);

  useEffect(() => subscribeAppSettings(() => setSettings(readAppSettings())), []);
  useEffect(() => subscribeFxBook(() => setSettings(readAppSettings())), []);
  useEffect(() => {
    hydrateAppSettings();
    void hydrateFxRates();
  }, []);

  useLayoutEffect(() => {
    const measure = () => {
      const gear = document.querySelector(".hp-settings");
      const width = Math.min(window.innerWidth - 16, 390);
      const height = Math.min(window.innerHeight - 12, Math.max(520, window.innerHeight * 0.92));
      let cx = width - 48;
      if (gear instanceof HTMLElement) {
        const rect = gear.getBoundingClientRect();
        const left = (window.innerWidth - width) / 2;
        cx = rect.left + rect.width / 2 - left;
      }
      setBox({ w: width, h: height, cx });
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

  function setVolumeFromPointer(event: PointerEvent<HTMLDivElement>) {
    const node = knobRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (deg > 180) deg -= 360;
    const clamped = Math.max(VOLUME_START, Math.min(VOLUME_START + VOLUME_SWEEP, deg));
    const percent = Math.round(((clamped - VOLUME_START) / VOLUME_SWEEP) * 100);
    writeAppSettings({ volume: percent <= 2 ? 0 : percent });
  }

  function cycleCurrency(step: number) {
    const index = DISPLAY_CURRENCIES.indexOf(settings.currency);
    const next = DISPLAY_CURRENCIES[(index + step + DISPLAY_CURRENCIES.length) % DISPLAY_CURRENCIES.length] ?? "USD";
    writeAppSettings({ currency: next });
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
          "--settings-slide-ms": `${PLATE_SLIDE_MS}ms`,
        } as CSSProperties
      }
    >
      <div
        className="settings-tray-cast"
        dangerouslySetInnerHTML={{ __html: settingsPlateSvg(box) }}
      />
      <span className="settings-beacon is-left" aria-hidden="true" />
      <span className="settings-beacon is-right" aria-hidden="true" />
      <div className="settings-tray-body">
        <div className="settings-title-plate" id={titleId}>
          <span className="settings-rivet" data-corner="tl" />
          <span className="settings-rivet" data-corner="tr" />
          <span className="settings-rivet" data-corner="bl" />
          <span className="settings-rivet" data-corner="br" />
          SETTINGS
        </div>

        <div className="settings-row settings-row-1">
          <div className="settings-cell" style={{ width: SETTINGS_ROW_W, height: SETTINGS_ROW_H }}>
            <BrassPlate label="VOLUME" />
            <div
              ref={knobRef}
              className="settings-knob"
              role="slider"
              tabIndex={0}
              aria-label="VOLUME"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={settings.volume}
              aria-valuetext={settings.volume === 0 ? "OFF" : `${settings.volume}%`}
              onPointerDown={(event) => {
                drag.current = { pointer: event.pointerId };
                event.currentTarget.setPointerCapture(event.pointerId);
                setVolumeFromPointer(event);
              }}
              onPointerMove={(event) => {
                if (drag.current?.pointer !== event.pointerId) return;
                setVolumeFromPointer(event);
              }}
              onPointerUp={() => {
                drag.current = null;
              }}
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
              <span className="settings-knob-collar" aria-hidden="true" />
              <span className="settings-knob-face" style={{ transform: `rotate(${volumeAngle(settings.volume)}deg)` }}>
                <span className="settings-knob-dimple" />
              </span>
              <span className="settings-knob-ticks" aria-hidden="true" />
              <span className="settings-knob-off">OFF</span>
            </div>
          </div>
          <div className="settings-cell" style={{ width: SETTINGS_ROW_W, height: SETTINGS_ROW_H }}>
            <BrassPlate label="CURRENCY" />
            <div className="settings-drum" aria-label="CURRENCY">
              <button type="button" className="settings-drum-step" aria-label="Previous currency" onClick={() => cycleCurrency(-1)}>
                ▲
              </button>
              <div className="settings-drum-window" role="listbox" aria-label="Currency drum">
                {DISPLAY_CURRENCIES.map((code, index) => {
                  const offset = index - currencyIndex;
                  if (Math.abs(offset) > 1) return null;
                  return (
                    <button
                      key={code}
                      type="button"
                      role="option"
                      aria-selected={code === settings.currency}
                      className={`settings-drum-cell${code === settings.currency ? " is-facing" : ""}`}
                      style={{ transform: `translateY(${offset * 22}px)` }}
                      onClick={() => writeAppSettings({ currency: code as DisplayCurrency })}
                    >
                      {code}
                    </button>
                  );
                })}
              </div>
              <button type="button" className="settings-drum-step" aria-label="Next currency" onClick={() => cycleCurrency(1)}>
                ▼
              </button>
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
              <BrassPlate label={label} />
              <span className="settings-switch-well" aria-hidden="true">
                <span className="settings-switch-lever" />
              </span>
              <span className="settings-switch-state">{on ? "ON" : "OFF"}</span>
            </button>
          ))}
        </div>

        <div className="settings-row settings-row-3">
          <div className="settings-reserved">
            <span className="settings-rivet" data-corner="tl" />
            <span className="settings-rivet" data-corner="tr" />
            <span className="settings-rivet" data-corner="bl" />
            <span className="settings-rivet" data-corner="br" />
            MACHINE FINISH · RESERVED
          </div>
        </div>

        <div className="settings-row settings-row-4">
          <button type="button" className="settings-fog" aria-label="FOG RESET" onClick={fogReset}>
            <span className="settings-fog-flange" aria-hidden="true" />
            <span className="settings-fog-plunger">FOG RESET</span>
          </button>
          <div className={`settings-delete-bay${armed ? " is-armed" : ""}`}>
            <button
              type="button"
              className={`settings-porthole${coverOpen ? " is-open" : ""}`}
              aria-label={coverOpen ? "Close DELETE ALL cover" : "Lift DELETE ALL cover"}
              aria-expanded={coverOpen}
              onClick={() => (coverOpen ? closeCover() : liftCover())}
            >
              <span className="settings-porthole-hinge" aria-hidden="true" />
              <span className="settings-porthole-glass" aria-hidden="true" />
              <span className="settings-porthole-latch" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="settings-delete"
              aria-label="DELETE ALL"
              disabled={!armed}
              onClick={pressDelete}
              style={{ background: SETTINGS_DELETE_RED }}
            >
              DELETE ALL
            </button>
          </div>
        </div>
      </div>
    </div>,
    host,
  );
}
