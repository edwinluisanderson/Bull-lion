"use client";

import { useEffect, useLayoutEffect, useState } from "react";

import { NameDrum } from "@/components/name-drum";
import { RoundedLight } from "@/components/rounded-light";
import { SilverNameTag } from "@/components/silver-name-tag";
import { WheelReadout } from "@/components/wheel-readout";
import { formatStamp } from "@/lib/format";
import { meltWheelFace, type MeltWheelPhase } from "@/lib/melt-wheels";
import { LIVE_WIRE_TICK_MS, liveWireState } from "@/lib/live-wire";
import type { WeightSpec } from "@/lib/metals";
import type { MetalQuote, PriceBook } from "@/lib/price-book";
import { meltValue } from "@/lib/value";
import { formatStackPhrase } from "@/lib/weight-label";

export function Readout({
  metal,
  metalNames,
  weight,
  pieces,
  spinning: _spinning,
  motion = "idle",
  source,
  fetchedAt,
}: {
  metal: MetalQuote;
  /** METAL reel order. The drum rolls through these names. */
  metalNames: readonly string[];
  weight: WeightSpec;
  pieces: number;
  spinning: boolean;
  /** Fast flick or lever pull frees the drums. A drag keeps them on the live price. */
  motion?: MeltWheelPhase;
  source: PriceBook["source"];
  fetchedAt: string;
}) {
  const total = meltValue(metal.usdPerTroyOz, weight.grams, pieces);
  const face = meltWheelFace(total);
  const [exactOpen, setExactOpen] = useState(false);
  const toggleExact = () => {
    if (!face.bulb) return;
    setExactOpen((open) => !open);
  };
  useEffect(() => {
    setExactOpen(false);
  }, [face.exact]);
  const [now, setNow] = useState<number | null>(null);
  useLayoutEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = window.setInterval(tick, LIVE_WIRE_TICK_MS);
    return () => window.clearInterval(id);
  }, []);
  const wire =
    source === "sample" || now == null
      ? source === "sample"
        ? "red"
        : "green"
      : liveWireState(fetchedAt, now, false);

  return (
    <div className="melt-stack">
      <div className="nameplate melt-plate" data-snap="melt">
        <span className="rivet" data-corner="tl" />
        <span className="rivet" data-corner="tr" />
        <span className="rivet" data-corner="bl" />
        <span className="rivet" data-corner="br" />
        <div className="melt-heading" data-metal={metal.name}>
          <NameDrum names={metalNames} />
        </div>
        <div className="melt-figure">
          <WheelReadout value={face.text} motion={motion} />
          <RoundedLight exact={face.exact} open={exactOpen} lit={face.bulb} onToggle={toggleExact} />
          {face.bulb ? (
            <button type="button" className="melt-exact-hit" aria-label={`Exact amount ${face.exact}`} aria-expanded={exactOpen} onClick={toggleExact} />
          ) : null}
          <SilverNameTag className="melt-price-tag" label="Melt Price" />
        </div>
        <p className="tagline">{formatStackPhrase(weight, pieces)}</p>
        <p className="lamp" data-state={wire} data-testid="price-source">
          <i />
          Live wire
          <span> · {formatStamp(fetchedAt)}</span>
        </p>
      </div>
    </div>
  );
}
