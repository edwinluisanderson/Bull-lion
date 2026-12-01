"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

import { mixerPreview } from "@/lib/mixer-preview";
import {
  MIXER_PERCENT_MAX,
  defaultMixerPercents,
  readMixerPercents,
  setMixerPercent,
  subscribeMixer,
  type MixerControl,
} from "@/lib/sound-mixer";

const ROWS: readonly { id: MixerControl; label: string }[] = [
  { id: "master", label: "Master" },
  { id: "deleteHorn", label: "Delete Horn" },
  { id: "coins", label: "Coins" },
  { id: "flaps", label: "Flaps" },
  { id: "reels", label: "Reels" },
  { id: "lever", label: "Lever" },
  { id: "lock", label: "Lock" },
  { id: "pops", label: "Pops" },
];

function MixerRow({ id, label, percent }: { id: MixerControl; label: string; percent: number }) {
  const nodeRef = useRef<HTMLInputElement | null>(null);
  const inputId = `sound-mixer-${id}`;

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
        step={1}
        value={percent}
        aria-label={label}
        aria-valuetext={`${percent}%`}
        onPointerDown={() => mixerPreview().pointerDown(id)}
        onPointerUp={() => mixerPreview().pointerUp(id)}
        onPointerCancel={() => mixerPreview().pointerUp(id)}
        onBlur={() => mixerPreview().cancel(id)}
        onChange={(event) => {
          setMixerPercent(id, event.target.valueAsNumber);
          mixerPreview().input(id);
        }}
      />
      <span className="sound-mixer-readout">{percent}%</span>
    </div>
  );
}

export function SoundMixer() {
  const levels = useSyncExternalStore(subscribeMixer, readMixerPercents, defaultMixerPercents);

  useEffect(() => () => mixerPreview().cancel(), []);

  return (
    <div className="sound-mixer" role="group" aria-label="Sound volume">
      {ROWS.map((row) => (
        <MixerRow key={row.id} id={row.id} label={row.label} percent={levels[row.id]} />
      ))}
    </div>
  );
}
