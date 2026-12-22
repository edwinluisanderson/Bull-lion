"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type Ref } from "react";

import { scrollPageTo } from "@/components/page-snap";
import {
  COAST_SOUND_DEFAULTS,
  COAST_SOUND_MIN_SPEED_DEFAULT,
  COAST_SOUND_MIN_SPEED_MAX,
  COAST_SOUND_MIN_SPEED_MIN,
  COAST_SOUND_MIN_SPEED_STEP,
  COAST_SOUND_MIXES,
  COAST_SOUND_MODE_LABELS,
  COAST_SOUND_MODES,
  COAST_SOUND_VOLUME_DEFAULT,
  COAST_SOUND_VOLUME_MAX,
  COAST_SOUND_VOLUME_MIN,
  COAST_SOUND_VOLUME_STEP,
  type CoastSoundTune,
  stepCoastSoundMinSpeed,
  stepCoastSoundVolume,
} from "@/lib/coast-sound";
import {
  HALO_TUNE_DEFAULTS,
  HALO_TUNE_FIELDS,
  type HaloTune,
  stepHaloTune,
} from "@/lib/halo-fade";
import {
  REEL_TUNE_DEFAULTS,
  REEL_TUNE_FIELDS,
  type ReelTune,
  clientCoastSoundTune,
  clientHaloTune,
  clientReelTune,
  rectsOverlap,
  resetReelTune,
  setCoastSoundTune,
  setHaloTune,
  setReelTune,
  stepReelTune,
  subscribeReelTune,
  toggleReelPanel,
} from "@/lib/reel-tune";

const REEL_IDS = ["reel-metal", "reel-weight", "reel-count"];

type PanelField =
  | { kind: "reel"; key: keyof ReelTune; label: string; fallback: number }
  | { kind: "halo"; key: keyof HaloTune; label: string; fallback: number };

/** Physics rows first, in their existing order, then the three halo sliders. */
const PANEL_FIELDS: readonly PanelField[] = [
  ...REEL_TUNE_FIELDS.map((field) => ({
    kind: "reel" as const,
    key: field.key,
    label: field.label,
    fallback: field.fallback,
  })),
  ...HALO_TUNE_FIELDS.map((field) => ({
    kind: "halo" as const,
    key: field.key,
    label: field.label,
    fallback: field.fallback,
  })),
];

function coastSoundSummary(coast: CoastSoundTune): string {
  const mix = coast.coastSoundMix === "layer" ? "Layer" : "Swap";
  return `${COAST_SOUND_MODE_LABELS[coast.coastSoundMode]} · ${mix} · ${coast.coastSoundVolume}% · ${coast.coastSoundMinSpeed}`;
}

/** Page position that centres all three reels in the band above the open dock, or null if they already fit there. */
function reelsTargetScroll(dockTop: number): number | null {
  const rects = REEL_IDS.map((id) => document.querySelector(`[data-testid="${id}"]`))
    .filter((el): el is Element => el != null)
    .map((el) => el.getBoundingClientRect());
  if (!rects.length) return null;
  const top = Math.min(...rects.map((r) => r.top));
  const bottom = Math.max(...rects.map((r) => r.bottom));
  const bandTop = 8;
  const bandBottom = dockTop - 10;
  if (top >= bandTop && bottom <= bandBottom) return null;
  const shift = (top + bottom) / 2 - (bandTop + bandBottom) / 2;
  const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  return Math.min(max, Math.max(0, window.scrollY + shift));
}

export function ReelTunePanel() {
  const [open, setOpen] = useState(false);
  const [coastOpen, setCoastOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const tune = useSyncExternalStore(subscribeReelTune, clientReelTune, () => REEL_TUNE_DEFAULTS);
  const halo = useSyncExternalStore(subscribeReelTune, clientHaloTune, () => HALO_TUNE_DEFAULTS);
  const coast = useSyncExternalStore(subscribeReelTune, clientCoastSoundTune, () => COAST_SOUND_DEFAULTS);
  const dockRef = useRef<HTMLDivElement>(null);
  const savedScroll = useRef<number | null>(null);

  useLayoutEffect(() => {
    const dock = dockRef.current;
    if (!dock) return;
    if (open) {
      delete dock.dataset.clear;
      return;
    }
    const update = () => {
      frame = 0;
      const button = dock.querySelector(".reel-tune-toggle");
      if (!(button instanceof HTMLElement)) return;
      const box = button.getBoundingClientRect();
      const obstacles = document.querySelectorAll(
        '[data-testid^="reel-"], .pull-ball, .hp-coin, .hp-logo-coin, .window-frame',
      );
      let hit = false;
      for (const el of obstacles) {
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) continue;
        const pad = el.classList.contains("window-frame") ? 8 : 0;
        if (
          rectsOverlap(
            { left: box.left, top: box.top, right: box.right, bottom: box.bottom },
            { left: r.left - pad, top: r.top - pad, right: r.right + pad, bottom: r.bottom + pad },
          )
        ) {
          hit = true;
          break;
        }
      }
      dock.dataset.clear = hit ? "false" : "true";
    };
    let frame = 0;
    const schedule = () => {
      // Hide for this frame. The scroll event can run before geometry moves,
      // so the show-or-keep decision waits until the next paint.
      dock.dataset.clear = "false";
      if (frame) return;
      frame = window.requestAnimationFrame(update);
    };
    update();
    document.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      document.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
    };
  }, [open]);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      const dock = dockRef.current;
      if (!dock) return;
      if (open) {
        const target = reelsTargetScroll(dock.getBoundingClientRect().top);
        if (target != null) {
          savedScroll.current = window.scrollY;
          scrollPageTo(target, 280);
        }
      } else if (savedScroll.current != null) {
        scrollPageTo(savedScroll.current, 280);
        savedScroll.current = null;
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, [open]);

  return (
    <ReelTuneDock
      dockRef={dockRef}
      open={open}
      index={index}
      tune={tune}
      halo={halo}
      coast={coast}
      coastOpen={coastOpen}
      onStep={(dir) => setIndex((i) => (i + dir + PANEL_FIELDS.length) % PANEL_FIELDS.length)}
      onToggle={() => {
        setOpen((value) => toggleReelPanel(value));
        setCoastOpen(false);
      }}
      onCoastToggle={() => setCoastOpen((value) => !value)}
      onTune={(next) => setReelTune(next)}
      onHalo={(next) => setHaloTune(next)}
      onCoast={(next) => setCoastSoundTune(next)}
      onReset={() => resetReelTune()}
    />
  );
}

export function ReelTuneDock({
  dockRef,
  open,
  index,
  tune,
  halo = HALO_TUNE_DEFAULTS,
  coast = COAST_SOUND_DEFAULTS,
  coastOpen = false,
  onStep,
  onToggle,
  onTune,
  onHalo,
  onCoast,
  onCoastToggle,
  onReset,
}: {
  dockRef?: Ref<HTMLDivElement>;
  open: boolean;
  index?: number;
  tune: ReelTune;
  halo?: HaloTune;
  coast?: CoastSoundTune;
  coastOpen?: boolean;
  onStep?: (dir: -1 | 1) => void;
  onToggle: () => void;
  onTune: (next: Partial<ReelTune>) => void;
  onHalo?: (next: HaloTune) => void;
  onCoast?: (next: Partial<CoastSoundTune>) => void;
  onCoastToggle?: () => void;
  onReset: () => void;
}) {
  const field = PANEL_FIELDS[index ?? 0] ?? PANEL_FIELDS[0];
  const value = field.kind === "reel" ? tune[field.key] : halo[field.key];
  const step = (direction: -1 | 1) => {
    if (field.kind === "reel") onTune(stepReelTune(tune, field.key, direction));
    else onHalo?.(stepHaloTune(halo, field.key, direction));
  };
  return (
    <div className="reel-tune-dock" data-open={open ? "true" : "false"} ref={dockRef}>
      {!open ? (
        <button
          type="button"
          className="reel-tune-toggle"
          aria-expanded={false}
          aria-controls="reel-tune-panel"
          onClick={onToggle}
        >
          Tune
        </button>
      ) : (
        <section id="reel-tune-panel" className="reel-tune-panel" aria-label="Reel tuning">
          <div className="reel-tune-nav">
            <button type="button" className="reel-tune-step reel-tune-prev" aria-label="Previous setting" onClick={() => onStep?.(-1)}>
              ‹
            </button>
            <div className="reel-tune-title">
              <span className="reel-tune-label" id={`reel-tune-${field.key}`}>
                {field.label}
              </span>
            </div>
            <button type="button" className="reel-tune-step reel-tune-next" aria-label="Next setting" onClick={() => onStep?.(1)}>
              ›
            </button>
          </div>
          <div className="reel-tune-adjust">
            <button
              type="button"
              className="reel-tune-step"
              aria-label={`Decrease ${field.label}`}
              onClick={() => step(-1)}
            >
              −
            </button>
            <input
              className="reel-tune-value"
              aria-labelledby={`reel-tune-${field.key}`}
              inputMode="decimal"
              value={value}
              onChange={(event) => {
                const next = Number(event.target.value);
                if (!Number.isFinite(next)) return;
                if (field.kind === "reel") onTune({ [field.key]: next });
                else onHalo?.({ ...halo, [field.key]: next });
              }}
            />
            <button
              type="button"
              className="reel-tune-step"
              aria-label={`Increase ${field.label}`}
              onClick={() => step(1)}
            >
              +
            </button>
            <span className="reel-tune-default">Default {field.fallback}</span>
          </div>
          <div className="reel-tune-coast">
            <button
              type="button"
              className="reel-tune-coast-toggle"
              aria-expanded={coastOpen}
              aria-controls="reel-tune-coast-body"
              aria-label="Coast sound"
              onClick={onCoastToggle}
            >
              <span className="reel-tune-coast-toggle-title">Coast sound</span>
              <span className="reel-tune-coast-summary">{coastSoundSummary(coast)}</span>
              <span className="reel-tune-coast-arrow" aria-hidden="true">
                {coastOpen ? "▴" : "▾"}
              </span>
            </button>
            {coastOpen ? (
              <div id="reel-tune-coast-body" className="reel-tune-coast-body">
                <div className="reel-tune-coast-mode" role="group" aria-label="Free-coast sound">
                  <div className="reel-tune-coast-head">
                    <span className="reel-tune-coast-label" id="reel-tune-coast-sound">
                      Free-coast sound
                    </span>
                    <span className="reel-tune-default">Default Freewheel ticks</span>
                  </div>
                  <div className="reel-tune-coast-switch">
                    {COAST_SOUND_MODES.map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        className="reel-tune-coast-option"
                        aria-pressed={coast.coastSoundMode === mode}
                        onClick={() => onCoast?.({ coastSoundMode: mode })}
                      >
                        {COAST_SOUND_MODE_LABELS[mode]}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="reel-tune-coast-mode" role="group" aria-label="Coast mix">
                  <div className="reel-tune-coast-head">
                    <span className="reel-tune-coast-label">Coast mix</span>
                    <span className="reel-tune-default">Default Layer</span>
                  </div>
                  <div className="reel-tune-coast-switch">
                    {COAST_SOUND_MIXES.map((mix) => (
                      <button
                        key={mix}
                        type="button"
                        className="reel-tune-coast-option"
                        aria-pressed={coast.coastSoundMix === mix}
                        onClick={() => onCoast?.({ coastSoundMix: mix })}
                      >
                        {mix === "layer" ? "Layer" : "Swap"}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="reel-tune-coast-speed">
                  <div className="reel-tune-coast-head">
                    <label className="reel-tune-coast-label" htmlFor="reel-tune-coast-volume">
                      Coast sound volume
                    </label>
                    <span className="reel-tune-default">Default {COAST_SOUND_VOLUME_DEFAULT}</span>
                  </div>
                  <div className="reel-tune-coast-speed-row">
                    <button
                      type="button"
                      className="reel-tune-step"
                      aria-label="Decrease Coast sound volume"
                      onClick={() => onCoast?.(stepCoastSoundVolume(coast, -1))}
                    >
                      −
                    </button>
                    <input
                      id="reel-tune-coast-volume"
                      className="reel-tune-coast-slider"
                      type="range"
                      min={COAST_SOUND_VOLUME_MIN}
                      max={COAST_SOUND_VOLUME_MAX}
                      step={COAST_SOUND_VOLUME_STEP}
                      value={coast.coastSoundVolume}
                      aria-valuemin={COAST_SOUND_VOLUME_MIN}
                      aria-valuemax={COAST_SOUND_VOLUME_MAX}
                      aria-valuenow={coast.coastSoundVolume}
                      aria-valuetext={`${coast.coastSoundVolume}%`}
                      onChange={(event) => {
                        const next = Number(event.target.value);
                        if (!Number.isFinite(next)) return;
                        onCoast?.({ coastSoundVolume: next });
                      }}
                    />
                    <button
                      type="button"
                      className="reel-tune-step"
                      aria-label="Increase Coast sound volume"
                      onClick={() => onCoast?.(stepCoastSoundVolume(coast, 1))}
                    >
                      +
                    </button>
                    <span className="reel-tune-coast-value">{coast.coastSoundVolume}</span>
                  </div>
                </div>
                <div className="reel-tune-coast-speed">
                  <div className="reel-tune-coast-head">
                    <label className="reel-tune-coast-label" htmlFor="reel-tune-coast-min-speed">
                      Coast sound min speed
                    </label>
                    <span className="reel-tune-default">Default {COAST_SOUND_MIN_SPEED_DEFAULT}</span>
                  </div>
                  <div className="reel-tune-coast-speed-row">
                    <button
                      type="button"
                      className="reel-tune-step"
                      aria-label="Decrease Coast sound min speed"
                      onClick={() => onCoast?.(stepCoastSoundMinSpeed(coast, -1))}
                    >
                      −
                    </button>
                    <input
                      id="reel-tune-coast-min-speed"
                      className="reel-tune-coast-slider"
                      type="range"
                      min={COAST_SOUND_MIN_SPEED_MIN}
                      max={COAST_SOUND_MIN_SPEED_MAX}
                      step={COAST_SOUND_MIN_SPEED_STEP}
                      value={coast.coastSoundMinSpeed}
                      aria-valuemin={COAST_SOUND_MIN_SPEED_MIN}
                      aria-valuemax={COAST_SOUND_MIN_SPEED_MAX}
                      aria-valuenow={coast.coastSoundMinSpeed}
                      aria-valuetext={`${coast.coastSoundMinSpeed} faces/sec`}
                      onChange={(event) => {
                        const next = Number(event.target.value);
                        if (!Number.isFinite(next)) return;
                        onCoast?.({ coastSoundMinSpeed: next });
                      }}
                    />
                    <button
                      type="button"
                      className="reel-tune-step"
                      aria-label="Increase Coast sound min speed"
                      onClick={() => onCoast?.(stepCoastSoundMinSpeed(coast, 1))}
                    >
                      +
                    </button>
                    <span className="reel-tune-coast-value">{coast.coastSoundMinSpeed}</span>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
          <div className="reel-tune-actions">
            <button type="button" className="reel-tune-reset" onClick={onReset}>
              Reset
            </button>
            <button
              type="button"
              className="reel-tune-toggle"
              aria-expanded={true}
              aria-controls="reel-tune-panel"
              onClick={onToggle}
            >
              Close
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
