"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { SilverNameTag } from "@/components/silver-name-tag";

import {
  FORGE_EVENT,
  GRATE_SLOT_COUNT,
  PILOT_SLOTS,
  restForge,
  type ForgeDetail,
} from "@/lib/furnace";

const IDLE: ForgeDetail = { phase: "idle", ms: 0, reverse: false, card: null };

function flameRoaring(phase: ForgeDetail["phase"]): boolean {
  return phase !== "idle" && phase !== "docked" && phase !== "feeding";
}

function FlameFilm({
  kind,
  slot,
}: {
  kind: "roar" | "pilot";
  slot: number;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || fallback) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let settled = false;
    const fail = () => {
      if (settled) return;
      settled = true;
      setFallback(true);
    };
    const start = () => {
      const span = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1.4;
      video.currentTime = ((slot * 0.17) % span);
      if (reduce) {
        video.pause();
        return;
      }
      void video.play().then(() => {
        if (video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) fail();
      }).catch((error: unknown) => {
        const name = error instanceof DOMException ? error.name : "";
        if (name === "AbortError" || name === "NotAllowedError") return;
        fail();
      });
    };
    const sources = [...video.querySelectorAll("source")];
    const lastSource = sources[sources.length - 1];
    lastSource?.addEventListener("error", fail);
    if (video.readyState >= 1) start();
    else video.addEventListener("loadedmetadata", start, { once: true });
    const stall = window.setTimeout(() => {
      if (video.readyState < 2 && video.paused) fail();
    }, 800);
    return () => {
      window.clearTimeout(stall);
      lastSource?.removeEventListener("error", fail);
    };
  }, [fallback, kind, slot]);

  const film = fallback ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={`furnace-flame-film is-${kind}`} src={`/furnace/${kind}.webp`} alt="" draggable={false} />
  ) : (
    <video
      ref={videoRef}
      className={`furnace-flame-film is-${kind}`}
      muted
      loop
      playsInline
      autoPlay
      preload="auto"
      aria-hidden="true"
    >
      <source src={`/furnace/${kind}.webm`} type="video/webm" />
      <source src={`/furnace/${kind}.webp`} type="image/webp" />
    </video>
  );
  if (kind !== "pilot") return film;
  return <span className="furnace-pilot-clip">{film}</span>;
}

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

  const roaring = flameRoaring(forge.phase);
  const rolling =
    forge.phase === "rolling" ||
    forge.phase === "docking" ||
    forge.phase === "saving" ||
    forge.phase === "canceling" ||
    forge.phase === "melting" ||
    forge.phase === "feeding";
  const cardMotion = forge.reverse || forge.phase === "melting" ? "is-melt" : "is-feed";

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
            >
              {roaring ? <FlameFilm key={`roar-${slot}`} kind="roar" slot={slot} /> : pilot ? <FlameFilm key={`pilot-${slot}`} kind="pilot" slot={slot} /> : null}
              {roaring ? <span className="furnace-ember" style={{ ["--ember-delay" as string]: `${slot * 0.18}s` }} /> : null}
            </span>
          );
        })}
      </div>
      <div className="forge-roller" data-forge-roller="" aria-hidden="true">
        <span className="forge-roller-drum" />
      </div>
      {forge.card ? (
        <div className={`forge-card ${cardMotion} is-${forge.phase}`} data-forge-card="" aria-hidden="true">
          <span className="forge-card-row">
            <span className="forge-card-metal">{forge.card.mark}</span>
            <span className="forge-card-weight">{forge.card.weight}</span>
            <span className="forge-card-desc">{forge.card.description || forge.card.metal}</span>
            <span className="forge-card-purity">{forge.card.purity}</span>
          </span>
          <span className="forge-card-row">
            <span className="forge-card-qty">QTY {forge.card.qty}</span>
            <span className="forge-card-price">{forge.card.price}</span>
          </span>
        </div>
      ) : null}
      <SilverNameTag className="desc-board-tag" label="Customizable Description" />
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
