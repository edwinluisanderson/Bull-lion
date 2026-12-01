"use client";

import { useSyncExternalStore } from "react";

import {
  defaultMixerPercents,
  readMixerPercents,
  setMixerPercent,
  subscribeMixer,
  type MixerControl,
} from "@/lib/sound-mixer";

const ROWS: readonly { id: MixerControl; label: string }[] = [
  { id: "master", label: "Master" },
  { id: "reels", label: "Reels" },
  { id: "flaps", label: "Flaps" },
  { id: "leverLock", label: "Lever & Lock" },
  { id: "coins", label: "Coins" },
  { id: "popsAlarm", label: "Pops & Alarm" },
];

export function SoundMixer() {
  const levels = useSyncExternalStore(subscribeMixer, readMixerPercents, defaultMixerPercents);

  return (
    <div className="sound-mixer" role="group" aria-label="Sound volume">
      {ROWS.map((row) => {
        const inputId = `sound-mixer-${row.id}`;
        const percent = levels[row.id];
        return (
          <div className="sound-mixer-row" key={row.id}>
            <label htmlFor={inputId}>{row.label}</label>
            <input
              id={inputId}
              className="sound-mixer-slider"
              type="range"
              min={0}
              max={100}
              step={1}
              value={percent}
              aria-label={row.label}
              aria-valuetext={`${percent}%`}
              onChange={(event) => {
                setMixerPercent(row.id, event.target.valueAsNumber);
              }}
            />
            <span className="sound-mixer-readout">{percent}%</span>
          </div>
        );
      })}
    </div>
  );
}
