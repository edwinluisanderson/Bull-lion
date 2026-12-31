"use client";

import { useEffect, useState, type ReactNode } from "react";

import {
  FORGE_EVENT,
  GRATE_SLOT_COUNT,
  PILOT_SLOTS,
  restForge,
  type ForgeDetail,
} from "@/lib/furnace";

const IDLE: ForgeDetail = { phase: "idle", ms: 0, reverse: false, card: null };

export function FurnaceGrate({ children }: { children: ReactNode }) {
  const [forge, setForge] = useState<ForgeDetail>(IDLE);

  useEffect(() => {
    restForge();
    const onForge = (event: Event) => {
      const detail = (event as CustomEvent<ForgeDetail>).detail;
      if (detail) setForge(detail);
    };
    window.addEventListener(FORGE_EVENT, onForge);
    return () => window.removeEventListener(FORGE_EVENT, onForge);
  }, []);

  const roaring = forge.phase !== "idle" && forge.phase !== "docked";
  const rolling = forge.phase === "rolling" || forge.phase === "docking" || forge.phase === "saving" || forge.phase === "canceling" || forge.phase === "melting" || forge.phase === "feeding";

  return (
    <div
      className={`furnace-grate${roaring ? " is-roaring" : " is-pilot"}${rolling ? " is-rolling" : ""}${forge.reverse ? " is-reverse" : ""}`}
      data-furnace-grate=""
      data-grate-slots={GRATE_SLOT_COUNT}
      data-furnace={roaring ? "roar" : "pilot"}
      data-forge-phase={forge.phase}
      style={{ ["--forge-ms" as string]: `${Math.max(0, forge.ms)}ms` }}
    >
      <div className="furnace-fire" aria-hidden="true">
        {Array.from({ length: GRATE_SLOT_COUNT }, (_, index) => {
          const slot = index + 1;
          const pilot = (PILOT_SLOTS as readonly number[]).includes(slot);
          return (
            <span
              key={slot}
              className={`furnace-flame${pilot ? " is-pilot-slot" : ""}`}
              data-grate-slot={slot}
              data-pilot={pilot ? "1" : "0"}
            />
          );
        })}
      </div>
      <div className="forge-roller" data-forge-roller="" aria-hidden="true">
        <span className="forge-roller-drum" />
        <span className="forge-roller-cap is-left" />
        <span className="forge-roller-cap is-right" />
      </div>
      {forge.card ? (
        <div className={`forge-card is-${forge.phase}`} data-forge-card="" aria-hidden="true">
          <span className="forge-card-metal">{forge.card.mark}</span>
          <span className="forge-card-weight">{forge.card.weight}</span>
          <span className="forge-card-desc">{forge.card.description || forge.card.metal}</span>
          <span className="forge-card-purity">{forge.card.purity}</span>
          <span className="forge-card-price">{forge.card.price}</span>
        </div>
      ) : null}
      <div className="furnace-trough">{children}</div>
      {/* Same raw img as the other cabinet art, so the grate stays pixel-aligned. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="furnace-grate-iron" src="/furnace/unified-grate.png" alt="" draggable={false} />
      <div className="furnace-slots" aria-hidden="true">
        {Array.from({ length: GRATE_SLOT_COUNT }, (_, index) => (
          <span key={index + 1} className="furnace-slot" data-slot={index + 1} />
        ))}
      </div>
    </div>
  );
}
