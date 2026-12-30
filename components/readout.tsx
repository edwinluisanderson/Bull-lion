"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { MeltControls } from "@/components/melt-controls";
import { NameDrum } from "@/components/name-drum";
import { RoundedLight } from "@/components/rounded-light";
import { SilverNameTag } from "@/components/silver-name-tag";
import { WheelReadout } from "@/components/wheel-readout";
import { subscribeAppSettings } from "@/lib/app-settings";
import { armDisplayMoney } from "@/lib/format";
import { subscribeFxBook } from "@/lib/fx-rates";
import { meltWheelFace, type MeltWheelPhase } from "@/lib/melt-wheels";
import {
  LIVE_WIRE_TICK_MS,
  liveWireLabel,
  liveWireStampParts,
  liveWireState,
  type FeedStatus,
} from "@/lib/live-wire";
import type { WeightSpec } from "@/lib/metals";
import type { MetalQuote, PriceBook } from "@/lib/price-book";
import { meltValue } from "@/lib/value";

export function Readout({
  metal,
  metalNames,
  weight,
  pieces,
  spinning: _spinning,
  motion = "idle",
  source,
  fetchedAt,
  feed,
  purity,
  haggle,
  onPurity,
  onHaggle,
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
  /** Feed words. Separate from the bulb, which follows the age of `fetchedAt`. */
  feed: FeedStatus;
  purity: number;
  haggle: number;
  onPurity: (factor: number) => void;
  onHaggle: (value: number) => void;
}) {
  const [, setMoneyTick] = useState(0);
  useEffect(() => {
    armDisplayMoney();
    const bump = () => setMoneyTick((tick) => tick + 1);
    const stopSettings = subscribeAppSettings(bump);
    const stopFx = subscribeFxBook(bump);
    bump();
    return () => {
      stopSettings();
      stopFx();
    };
  }, []);
  const total = meltValue(metal.usdPerTroyOz, weight.grams, pieces) * purity * (1 + haggle / 100);
  const face = meltWheelFace(total);
  const [exactOpen, setExactOpen] = useState(false);
  const swallowClose = useRef(false);
  const toggleExact = () => {
    if (!face.bulb) return;
    if (swallowClose.current) {
      swallowClose.current = false;
      return;
    }
    setExactOpen((open) => !open);
  };
  useEffect(() => {
    if (!exactOpen) return;
    const onPointerDown = () => {
      swallowClose.current = true;
      setExactOpen(false);
      const stopClick = (event: MouseEvent) => {
        window.clearTimeout(release);
        document.removeEventListener("click", stopClick, true);
        swallowClose.current = false;
        event.preventDefault();
        event.stopPropagation();
      };
      const release = window.setTimeout(() => {
        document.removeEventListener("click", stopClick, true);
        swallowClose.current = false;
      }, 500);
      document.addEventListener("click", stopClick, true);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [exactOpen]);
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
  const stamp = now == null ? null : liveWireStampParts(fetchedAt, navigator.language);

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
            <button type="button" className="melt-exact-hit" aria-label={`Exact amount ${face.exact}`} aria-expanded={exactOpen} />
          ) : null}
          <SilverNameTag className="melt-price-tag" label="Melt Price" />
          <p className="lamp" data-state={wire} data-testid="price-source">
            <i />
            <span className="lamp-text">
              {liveWireLabel(feed)}
              <span suppressHydrationWarning>
                {stamp ? (
                  <>
                    {" · "}
                    {stamp.time}
                    {" · "}
                    {stamp.date}
                    <span className="lamp-year">{stamp.year}</span>
                  </>
                ) : null}
              </span>
            </span>
          </p>
        </div>
        <div className="melt-shutter-band" aria-hidden="true">
          <div className="melt-shutter-slot" />
        </div>
        <MeltControls symbol={metal.symbol} purity={purity} haggle={haggle} onPurity={onPurity} onHaggle={onHaggle} />
      </div>
    </div>
  );
}
