"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type Ref } from "react";
import { createPortal } from "react-dom";

import { MixerRow, SoundMixer } from "@/components/sound-mixer";
import { scrollPageTo } from "@/components/page-snap";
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
  clientHaloTune,
  clientReelTune,
  rectsOverlap,
  resetReelTune,
  setHaloTune,
  setReelTune,
  stepReelTune,
  subscribeReelTune,
  toggleReelPanel,
} from "@/lib/reel-tune";
import {
  MIXER_DEFAULTS,
  MIXER_GROUPS,
  defaultMixerPercents,
  readMixerPercents,
  resetMixer,
  subscribeMixer,
  type MixerPercents,
} from "@/lib/sound-mixer";
import { APP_VERSION } from "@/lib/version";
import {
  EDIT_SPEED_DEFAULTS,
  EDIT_GLOW_FADE_MAX_MS,
  EDIT_SPEED_MAX_MS,
  EDIT_SPEED_MIN_MS,
  EDIT_SPEED_STEP_MS,
  TRAY_SLIDE_MAX_MS,
  TRAY_SLIDE_MIN_MS,
  TRAY_SLIDE_STEP_MS,
  clientEditSpeeds,
  resetEditSpeeds,
  setEditSpeeds,
  subscribeEditSpeeds,
  type EditSpeeds,
} from "@/lib/edit-speeds";

const REEL_IDS = ["reel-metal", "reel-weight", "reel-count"];

type PanelField =
  | { kind: "reel"; key: keyof ReelTune; label: string; fallback: number }
  | { kind: "halo"; key: keyof HaloTune; label: string; fallback: number };

type TuneDrawer = "physics" | "sounds" | "speeds" | null;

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

function changedMark(current: number, fallback: number): string {
  return current === fallback ? "" : " (changed)";
}

export function tuneCopySummary(
  tune: ReelTune,
  halo: HaloTune,
  mixer: MixerPercents,
  version = APP_VERSION,
): string {
  const lines = [`Bull-lion Tune ${version}`, "", "Reel physics"];
  const changed: string[] = [];
  for (const field of PANEL_FIELDS) {
    const value = field.kind === "reel" ? tune[field.key] : halo[field.key];
    lines.push(`${field.label}: ${value}${changedMark(value, field.fallback)}`);
    if (value !== field.fallback) changed.push(`${field.label}: ${value} (default ${field.fallback})`);
  }
  lines.push("", "Sounds", `Master: ${mixer.master}${changedMark(mixer.master, MIXER_DEFAULTS.master)}`);
  if (mixer.master !== MIXER_DEFAULTS.master) {
    changed.push(`Master: ${mixer.master} (default ${MIXER_DEFAULTS.master})`);
  }
  for (const group of MIXER_GROUPS) {
    lines.push(group.label);
    for (const row of group.rows) {
      const value = mixer[row.id];
      const fallback = MIXER_DEFAULTS[row.id];
      const suffix = row.id === "ratchetLowPass" || row.id === "freewheelLowPass" ? "%" : "";
      lines.push(`${row.label}: ${value}${suffix}${changedMark(value, fallback)}`);
      if (value !== fallback) changed.push(`${row.label}: ${value}${suffix} (default ${fallback}${suffix})`);
    }
  }
  lines.push("", "Changed from defaults");
  if (changed.length === 0) lines.push("None");
  else lines.push(...changed);
  return lines.join("\n");
}

async function writeClipboard(text: string): Promise<void> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch {
    /* Fall through to the textarea copy. */
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.left = "-9999px";
  document.body.appendChild(area);
  area.select();
  document.execCommand("copy");
  document.body.removeChild(area);
}

export function ReelTunePanel() {
  const [open, setOpen] = useState(false);
  const [drawer, setDrawer] = useState<TuneDrawer>(null);
  const [index, setIndex] = useState(0);
  const [copied, setCopied] = useState(false);
  const tune = useSyncExternalStore(subscribeReelTune, clientReelTune, () => REEL_TUNE_DEFAULTS);
  const halo = useSyncExternalStore(subscribeReelTune, clientHaloTune, () => HALO_TUNE_DEFAULTS);
  const mixer = useSyncExternalStore(subscribeMixer, readMixerPercents, defaultMixerPercents);
  const speeds = useSyncExternalStore(subscribeEditSpeeds, clientEditSpeeds, () => EDIT_SPEED_DEFAULTS);
  const dockRef = useRef<HTMLDivElement>(null);
  const savedScroll = useRef<number | null>(null);
  const copyTimer = useRef<number | null>(null);
  const openTuneAfterSettings = useRef(false);

  useLayoutEffect(() => {
    const dock = dockRef.current;
    if (!dock) return;
    const liftTune = () => {
      if (document.documentElement.dataset.settingsOpen === "1") {
        dock.dataset.aboveVeil = "";
        dock.removeAttribute("inert");
      } else {
        delete dock.dataset.aboveVeil;
      }
    };
    liftTune();
    const liftWatch = new MutationObserver(liftTune);
    liftWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-settings-open"] });
    liftWatch.observe(dock, { attributes: true, attributeFilter: ["inert"] });
    if (open) {
      delete dock.dataset.clear;
      return () => liftWatch.disconnect();
    }
    if (document.documentElement.dataset.settingsOpen === "1") {
      dock.dataset.clear = "true";
      return () => liftWatch.disconnect();
    }
    const update = () => {
      frame = 0;
      if (document.documentElement.dataset.settingsOpen === "1") {
        dock.dataset.clear = "true";
        return;
      }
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
      dock.dataset.clear = "false";
      if (frame) return;
      frame = window.requestAnimationFrame(update);
    };
    update();
    document.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    const settingsWatch = new MutationObserver(schedule);
    settingsWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-settings-open"] });
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      document.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
      settingsWatch.disconnect();
      liftWatch.disconnect();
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
  }, [open, drawer]);

  useEffect(() => {
    const openWhenSettingsCloses = () => {
      if (!openTuneAfterSettings.current) return;
      if (document.documentElement.dataset.settingsOpen === "1") return;
      openTuneAfterSettings.current = false;
      setOpen(true);
    };
    const watch = new MutationObserver(openWhenSettingsCloses);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-settings-open"] });
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimer.current != null) window.clearTimeout(copyTimer.current);
    };
  }, []);

  const dock = (
    <ReelTuneDock
      dockRef={dockRef}
      open={open}
      index={index}
      tune={tune}
      halo={halo}
      drawer={drawer}
      copied={copied}
      onStep={(dir) => setIndex((i) => (i + dir + PANEL_FIELDS.length) % PANEL_FIELDS.length)}
      onToggle={() => {
        if (!open && document.documentElement.dataset.settingsOpen === "1") {
          openTuneAfterSettings.current = true;
          window.dispatchEvent(new Event("bull-lion-close-settings"));
          setDrawer(null);
          setCopied(false);
          return;
        }
        setOpen((value) => toggleReelPanel(value));
        setDrawer(null);
        setCopied(false);
      }}
      onDrawer={(next) => setDrawer((current) => (current === next ? null : next))}
      onTune={(next) => setReelTune(next)}
      onHalo={(next) => setHaloTune(next)}
      onCopy={async () => {
        await writeClipboard(tuneCopySummary(tune, halo, mixer));
        setCopied(true);
        if (copyTimer.current != null) window.clearTimeout(copyTimer.current);
        copyTimer.current = window.setTimeout(() => setCopied(false), 1500);
      }}
      speeds={speeds}
      onSpeeds={(next) => setEditSpeeds(next)}
      onReset={() => {
        resetReelTune();
        resetMixer();
        resetEditSpeeds();
      }}
    />
  );
  if (typeof document === "undefined") return dock;
  return createPortal(dock, document.body);
}

export function ReelTuneDock({
  dockRef,
  open,
  index,
  tune,
  halo = HALO_TUNE_DEFAULTS,
  drawer = null,
  copied = false,
  speeds = EDIT_SPEED_DEFAULTS,
  onStep,
  onToggle,
  onDrawer,
  onTune,
  onHalo,
  onSpeeds,
  onCopy,
  onReset,
}: {
  dockRef?: Ref<HTMLDivElement>;
  open: boolean;
  index?: number;
  tune: ReelTune;
  halo?: HaloTune;
  drawer?: TuneDrawer;
  copied?: boolean;
  onStep?: (dir: -1 | 1) => void;
  onToggle: () => void;
  onDrawer?: (next: Exclude<TuneDrawer, null>) => void;
  onTune: (next: Partial<ReelTune>) => void;
  onHalo?: (next: HaloTune) => void;
  speeds?: EditSpeeds;
  onSpeeds?: (next: Partial<EditSpeeds>) => void;
  onCopy?: () => void;
  onReset: () => void;
}) {
  const field = PANEL_FIELDS[index ?? 0] ?? PANEL_FIELDS[0];
  const value = field.kind === "reel" ? tune[field.key] : halo[field.key];
  const step = (direction: -1 | 1) => {
    if (field.kind === "reel") onTune(stepReelTune(tune, field.key, direction));
    else onHalo?.(stepHaloTune(halo, field.key, direction));
  };
  const mixer = useSyncExternalStore(subscribeMixer, readMixerPercents, defaultMixerPercents);
  const physicsOpen = drawer === "physics";
  const soundsOpen = drawer === "sounds";
  const speedsOpen = drawer === "speeds";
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
          <div className="reel-tune-topbar">
            <span className="reel-tune-topbar-title">Tune</span>
            <div className="reel-tune-topbar-actions">
              <button type="button" className="reel-tune-copy-btn" onClick={onCopy}>
                {copied ? "Copied!" : "Copy"}
              </button>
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
          </div>
          <button
            type="button"
            className="reel-tune-drawer-toggle"
            aria-expanded={physicsOpen}
            aria-controls="reel-tune-physics"
            onClick={() => onDrawer?.("physics")}
          >
            <span>Reel physics</span>
            <span aria-hidden="true">{physicsOpen ? "▴" : "▾"}</span>
          </button>
          {physicsOpen ? (
            <div id="reel-tune-physics" className="reel-tune-physics">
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
            </div>
          ) : null}
          <div className="reel-tune-master-bar">
            <MixerRow id="master" label="Master" percent={mixer.master} />
            <button
              type="button"
              className="reel-tune-drawer-toggle reel-tune-sounds-toggle"
              aria-label="Sounds"
              aria-expanded={soundsOpen}
              aria-controls="reel-tune-sounds"
              onClick={() => onDrawer?.("sounds")}
            >
              <span className="reel-tune-sounds-name">Sounds</span>
              <span aria-hidden="true">{soundsOpen ? "▴" : "▾"}</span>
            </button>
          </div>
          {soundsOpen ? (
            <div id="reel-tune-sounds" className="reel-tune-sounds">
              <SoundMixer showMaster={false} />
            </div>
          ) : null}
          <button
            type="button"
            className="reel-tune-drawer-toggle"
            aria-expanded={speedsOpen}
            aria-controls="reel-tune-speeds"
            onClick={() => onDrawer?.("speeds")}
          >
            <span>Edit Mode Speeds</span>
            <span aria-hidden="true">{speedsOpen ? "▴" : "▾"}</span>
          </button>
          {speedsOpen ? (
            <div id="reel-tune-speeds" className="reel-tune-speeds">
              <label className="reel-tune-speed-row" htmlFor="edit-speed-climb">
                <span>Card-to-card climb</span>
                <strong>{speeds.climbMs} ms</strong>
              </label>
              <input
                id="edit-speed-climb"
                className="reel-tune-speed-slider"
                type="range"
                min={EDIT_SPEED_MIN_MS}
                max={EDIT_SPEED_MAX_MS}
                step={EDIT_SPEED_STEP_MS}
                value={speeds.climbMs}
                aria-valuemin={EDIT_SPEED_MIN_MS}
                aria-valuemax={EDIT_SPEED_MAX_MS}
                aria-valuenow={speeds.climbMs}
                aria-label="Card-to-card climb speed"
                onChange={(event) => onSpeeds?.({ climbMs: Number(event.target.value) })}
              />
              <label className="reel-tune-speed-row" htmlFor="edit-speed-machine">
                <span>Machine suck-up and push-out</span>
                <strong>{speeds.machineMs} ms</strong>
              </label>
              <input
                id="edit-speed-machine"
                className="reel-tune-speed-slider"
                type="range"
                min={EDIT_SPEED_MIN_MS}
                max={EDIT_SPEED_MAX_MS}
                step={EDIT_SPEED_STEP_MS}
                value={speeds.machineMs}
                aria-valuemin={EDIT_SPEED_MIN_MS}
                aria-valuemax={EDIT_SPEED_MAX_MS}
                aria-valuenow={speeds.machineMs}
                aria-label="Machine suck-up and push-out speed"
                onChange={(event) => onSpeeds?.({ machineMs: Number(event.target.value) })}
              />
              <label className="reel-tune-speed-row" htmlFor="edit-speed-glow">
                <span>Pack-Ice glow fade</span>
                <strong>{speeds.glowFadeMs} ms</strong>
              </label>
              <input
                id="edit-speed-glow"
                className="reel-tune-speed-slider"
                type="range"
                min={EDIT_SPEED_MIN_MS}
                max={EDIT_GLOW_FADE_MAX_MS}
                step={EDIT_SPEED_STEP_MS}
                value={speeds.glowFadeMs}
                aria-valuemin={EDIT_SPEED_MIN_MS}
                aria-valuemax={EDIT_GLOW_FADE_MAX_MS}
                aria-valuenow={speeds.glowFadeMs}
                aria-label="Pack-Ice glow fade speed"
                onChange={(event) => onSpeeds?.({ glowFadeMs: Number(event.target.value) })}
              />
              <label className="reel-tune-speed-row" htmlFor="edit-speed-tray">
                <span>Tray slide speed</span>
                <strong>{speeds.traySlideMs} ms</strong>
              </label>
              <input
                id="edit-speed-tray"
                className="reel-tune-speed-slider"
                type="range"
                min={TRAY_SLIDE_MIN_MS}
                max={TRAY_SLIDE_MAX_MS}
                step={TRAY_SLIDE_STEP_MS}
                value={speeds.traySlideMs}
                aria-valuemin={TRAY_SLIDE_MIN_MS}
                aria-valuemax={TRAY_SLIDE_MAX_MS}
                aria-valuenow={speeds.traySlideMs}
                aria-label="Tray slide speed"
                onChange={(event) => onSpeeds?.({ traySlideMs: Number(event.target.value) })}
              />
              <button
                type="button"
                className="reel-tune-reset"
                onClick={() => {
                  resetEditSpeeds();
                  onSpeeds?.(EDIT_SPEED_DEFAULTS);
                }}
              >
                Reset speeds
              </button>
            </div>
          ) : null}
        </section>
      )}
    </div>
  );
}
