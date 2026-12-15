"use client";

import { useState, useSyncExternalStore } from "react";

import {
  REEL_TUNE_DEFAULTS,
  REEL_TUNE_FIELDS,
  type ReelTune,
  clientReelTune,
  resetReelTune,
  setReelTune,
  stepReelTune,
  subscribeReelTune,
  toggleReelPanel,
} from "@/lib/reel-tune";

export function ReelTunePanel() {
  const [open, setOpen] = useState(false);
  const tune = useSyncExternalStore(subscribeReelTune, clientReelTune, () => REEL_TUNE_DEFAULTS);

  return (
    <ReelTuneDock
      open={open}
      tune={tune}
      onToggle={() => setOpen((value) => toggleReelPanel(value))}
      onTune={(next) => setReelTune(next)}
      onReset={() => resetReelTune()}
    />
  );
}

export function ReelTuneDock({
  open,
  tune,
  onToggle,
  onTune,
  onReset,
}: {
  open: boolean;
  tune: ReelTune;
  onToggle: () => void;
  onTune: (next: Partial<ReelTune>) => void;
  onReset: () => void;
}) {
  return (
    <div className="reel-tune-dock">
      <button
        type="button"
        className="reel-tune-toggle"
        aria-expanded={open}
        aria-controls="reel-tune-panel"
        onClick={onToggle}
      >
        {open ? "Close" : "Tune"}
      </button>
      {open ? (
        <section id="reel-tune-panel" className="reel-tune-panel" aria-label="Reel tuning">
          {REEL_TUNE_FIELDS.map((field) => (
            <div className="reel-tune-row" key={field.key}>
              <div className="reel-tune-copy">
                <span className="reel-tune-label" id={`reel-tune-${field.key}`}>
                  {field.label}
                </span>
                <span className="reel-tune-default">Default {field.fallback}</span>
                <span className="reel-tune-detail">{field.detail}</span>
              </div>
              <div className="reel-tune-stepper">
                <button
                  type="button"
                  className="reel-tune-step"
                  aria-label={`Decrease ${field.label}`}
                  onClick={() => onTune(stepReelTune(tune, field.key, -1))}
                >
                  −
                </button>
                <input
                  className="reel-tune-value"
                  aria-labelledby={`reel-tune-${field.key}`}
                  inputMode="decimal"
                  value={tune[field.key]}
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    if (Number.isFinite(next)) onTune({ [field.key]: next });
                  }}
                />
                <button
                  type="button"
                  className="reel-tune-step"
                  aria-label={`Increase ${field.label}`}
                  onClick={() => onTune(stepReelTune(tune, field.key, 1))}
                >
                  +
                </button>
              </div>
            </div>
          ))}
          <button type="button" className="reel-tune-reset" onClick={onReset}>
            Reset
          </button>
        </section>
      ) : null}
    </div>
  );
}
