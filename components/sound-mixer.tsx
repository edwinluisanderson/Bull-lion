"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { mixerPreview } from "@/lib/mixer-preview";
import {
  MIXER_GROUPS,
  MIXER_PERCENT_MAX,
  defaultMixerPercents,
  isMixerFilter,
  readMixerPercents,
  setMixerPercent,
  subscribeMixer,
  type MixerControl,
} from "@/lib/sound-mixer";

export function MixerRow({ id, label, percent }: { id: MixerControl; label: string; percent: number }) {
  const nodeRef = useRef<HTMLInputElement | null>(null);
  const inputId = `sound-mixer-${id}`;
  const filter = isMixerFilter(id);

  useEffect(() => {
    const node = nodeRef.current;
    if (!node) return;
    const onCommit = () => mixerPreview().change(id);
    node.addEventListener("change", onCommit);
    return () => node.removeEventListener("change", onCommit);
  }, [id]);

  return (
    <div className="sound-mixer-row">
      <label htmlFor={inputId}>{label}</label>
      <input
        ref={nodeRef}
        id={inputId}
        className="sound-mixer-slider"
        type="range"
        min={0}
        max={MIXER_PERCENT_MAX}
        step={filter ? 5 : 1}
        value={percent}
        aria-label={label}
        aria-valuetext={filter ? `${percent}%` : `${percent}`}
        onPointerDown={() => mixerPreview().pointerDown(id)}
        onPointerUp={() => mixerPreview().pointerUp(id)}
        onPointerCancel={() => mixerPreview().pointerUp(id)}
        onBlur={() => mixerPreview().cancel(id)}
        onChange={(event) => {
          setMixerPercent(id, event.target.valueAsNumber);
          mixerPreview().input(id);
        }}
      />
      <span className="sound-mixer-readout">{filter ? `${percent}%` : percent}</span>
    </div>
  );
}

export function SoundMixer({ showMaster = true }: { showMaster?: boolean }) {
  const levels = useSyncExternalStore(subscribeMixer, readMixerPercents, defaultMixerPercents);
  const [openGroup, setOpenGroup] = useState<string | null>(null);

  useEffect(() => () => mixerPreview().cancel(), []);

  return (
    <div className="sound-mixer" role="group" aria-label="Sound volume">
      {showMaster ? <MixerRow id="master" label="Master" percent={levels.master} /> : null}
      {MIXER_GROUPS.map((group) => {
        const open = openGroup === group.id;
        return (
          <div key={group.id} className="sound-mixer-group">
            <button
              type="button"
              className="sound-mixer-group-toggle"
              aria-expanded={open}
              aria-controls={`sound-mixer-group-${group.id}`}
              onClick={() => setOpenGroup((current) => (current === group.id ? null : group.id))}
            >
              <span>{group.label}</span>
              <span aria-hidden="true">{open ? "▴" : "▾"}</span>
            </button>
            {open ? (
              <div id={`sound-mixer-group-${group.id}`} className="sound-mixer-group-body">
                {group.rows.map((row) => (
                  <MixerRow key={row.id} id={row.id} label={row.label} percent={levels[row.id]} />
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
