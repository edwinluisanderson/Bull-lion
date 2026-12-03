"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { sprite } from "@/lib/fasteners.js";
import {
  BRASS_STOPS,
  RING,
  earGeometry,
  mountGeometry,
  mountPlatePath,
  ringLayout,
  rivetTone,
  rodCovers,
  spriteBox,
  type RingRivet,
} from "@/lib/reel-ring";

type Placed = RingRivet & { url: string; box: number };

type Model = {
  W: number;
  H: number;
  ox: number;
  oy: number;
  edge: Placed[];
  mounts: Placed[];
  path: string;
  earBody: string;
  earEdge: string;
  earRail: number;
  earOuter: number;
  earYs: number;
  earYe2: number;
};

function place(rivet: RingRivet, frameH: number): Placed {
  const box = spriteBox(rivet.size);
  const url = sprite("brass", { diameter: rivet.size, tone: rivetTone(rivet, frameH) }, box, 8);
  return { ...rivet, url, box };
}

function readModel(): { model: Model; rig: HTMLElement | null } | null {
  const frame = document.querySelector<HTMLElement>(".window-frame");
  const rig = document.querySelector<HTMLElement>(".pull-rig");
  if (!frame || !rig) return null;
  const fr = frame.getBoundingClientRect();
  const rigBox = rig.getBoundingClientRect();
  const W = fr.width;
  const H = fr.height;
  if (W < 40 || H < 40) return null;
  const layout = ringLayout({ W, H });
  const gap = parseFloat(getComputedStyle(rig).getPropertyValue("--pull-gap"));
  // Same point the removed slot used: rig center, 24px (ball center) plus the arm gap.
  const hubX = rigBox.left + rigBox.width / 2 - fr.left;
  const hubY = rigBox.top + 24 + (Number.isFinite(gap) ? gap : 0) - fr.top;
  const y1 = layout.rivets.find((rivet) => rivet.id === "r2")?.y ?? hubY;
  const y2 = layout.rivets.find((rivet) => rivet.id === "r3")?.y ?? hubY;
  const mount = mountGeometry(W, hubX, hubY, y1, y2);
  const ear = earGeometry(W, mount.ymid);

  for (const rivet of layout.rivets) {
    if (rivet.group !== "corner") continue;
    const el = frame.querySelector<HTMLElement>(`.frame-rivet[data-corner="${rivet.id}"]`);
    if (!el) continue;
    const placed = place(rivet, H);
    el.style.background = `url("${placed.url}") center / ${placed.box}px ${placed.box}px no-repeat`;
  }

  return {
    rig,
    model: {
      W,
      H,
      ox: rigBox ? fr.left - rigBox.left : 0,
      oy: rigBox ? fr.top - rigBox.top : 0,
      edge: layout.rivets.filter((rivet) => rivet.group !== "corner" && !rivet.mount).map((rivet) => place(rivet, H)),
      mounts: layout.rivets.filter((rivet) => rivet.mount).map((rivet) => place(rivet, H)),
      path: mountPlatePath(mount),
      earBody: ear.body,
      earEdge: ear.edge,
      earRail: ear.rail,
      earOuter: ear.outer,
      earYs: ear.ys,
      earYe2: ear.ye2,
    },
  };
}

export function ReelHardware() {
  const [model, setModel] = useState<Model | null>(null);
  const [rig, setRig] = useState<HTMLElement | null>(null);
  const sig = useRef("");

  useLayoutEffect(() => {
    const measure = () => {
      const next = readModel();
      if (!next) return;
      const { model: incoming, rig: host } = next;
      const key = [
        incoming.W.toFixed(2),
        incoming.H.toFixed(2),
        incoming.ox.toFixed(2),
        incoming.oy.toFixed(2),
        incoming.path,
      ].join("|");
      if (key === sig.current) return;
      sig.current = key;
      setModel(incoming);
      setRig(host);
    };

    measure();
    const frame = document.querySelector(".window-frame");
    const rigEl = document.querySelector(".pull-rig");
    const observer = new ResizeObserver(measure);
    if (frame) observer.observe(frame);
    if (rigEl) observer.observe(rigEl);
    const styles = new MutationObserver(measure);
    if (rigEl) styles.observe(rigEl, { attributes: true, attributeFilter: ["style"] });
    window.addEventListener("resize", measure);
    const later = requestAnimationFrame(() => requestAnimationFrame(measure));
    return () => {
      observer.disconnect();
      styles.disconnect();
      window.removeEventListener("resize", measure);
      cancelAnimationFrame(later);
    };
  }, []);

  if (!model) return null;

  const plate = (
    <>
      <svg
        className="reel-mount-plate"
        width="120"
        height="400"
        aria-hidden="true"
        style={{
          position: "absolute",
          left: model.ox,
          top: model.oy,
          overflow: "visible",
          pointerEvents: "none",
          zIndex: 1,
          filter: "drop-shadow(0.5px 1.5px 1.5px rgba(0,0,0,.5))",
        }}
      >
        <defs>
          <linearGradient id="plateBrass" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={model.H}>
            {BRASS_STOPS.map(([offset, color]) => (
              <stop key={offset} offset={String(offset)} stopColor={color} />
            ))}
          </linearGradient>
          <linearGradient id="plateEdge" gradientUnits="userSpaceOnUse" x1={model.W - RING.run - RING.mount.cap} y1="0" x2={model.W} y2="0">
            <stop offset="0" stopColor="#fff0c0" stopOpacity="0.3" />
            <stop offset="0.5" stopColor="#fff0c0" stopOpacity="0" />
            <stop offset="1" stopColor="#2e1a06" stopOpacity="0.28" />
          </linearGradient>
        </defs>
        <path d={model.path} fill="url(#plateBrass)" />
        <path d={model.path} fill="url(#plateEdge)" />
        <path d={model.path} fill="none" stroke="rgba(40,22,5,.7)" strokeWidth="0.6" />
      </svg>
      {model.mounts.map((rivet) => (
        <span
          key={rivet.id}
          className="frame-rivet-edge is-mount"
          data-slot={rivet.id}
          style={{
            left: model.ox + rivet.x - rivet.box / 2,
            top: model.oy + rivet.y - rivet.box / 2,
            width: rivet.box,
            height: rivet.box,
            zIndex: 1,
            background: `url("${rivet.url}") center / ${rivet.box}px ${rivet.box}px no-repeat`,
          }}
        />
      ))}
    </>
  );

  return (
    <>
      <svg
        className="reel-ear"
        width={model.W + 40}
        height={model.H}
        viewBox={`0 0 ${model.W + 40} ${model.H}`}
        aria-hidden="true"
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          overflow: "visible",
          pointerEvents: "none",
          zIndex: 8,
        }}
      >
        <defs>
          <linearGradient id="earBrass" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={model.H}>
            {BRASS_STOPS.map(([offset, color]) => (
              <stop key={offset} offset={String(offset)} stopColor={color} />
            ))}
          </linearGradient>
          <linearGradient id="earShade" gradientUnits="userSpaceOnUse" x1={model.earRail} y1="0" x2={model.earOuter} y2="0">
            <stop offset="0" stopColor="#2a1706" stopOpacity="0.16" />
            <stop offset="0.22" stopColor="#2a1706" stopOpacity="0.10" />
            <stop offset="0.48" stopColor="#ffe3a0" stopOpacity="0.16" />
            <stop offset="0.78" stopColor="#3a220a" stopOpacity="0.20" />
            <stop offset="1" stopColor="#3a220a" stopOpacity="0.36" />
          </linearGradient>
          <linearGradient id="earEdgeFade" gradientUnits="userSpaceOnUse" x1="0" y1={model.earYs} x2="0" y2={model.earYe2}>
            <stop offset="0" stopColor="#2c1806" stopOpacity="0" />
            <stop offset="0.14" stopColor="#2c1806" stopOpacity="0.62" />
            <stop offset="0.86" stopColor="#2c1806" stopOpacity="0.62" />
            <stop offset="1" stopColor="#2c1806" stopOpacity="0" />
          </linearGradient>
          <filter id="earShadow" x="-40%" y="-20%" width="180%" height="140%">
            <feGaussianBlur in="SourceAlpha" stdDeviation="1" />
            <feOffset dx="1.5" dy="2" />
            <feComponentTransfer><feFuncA type="linear" slope="0.4" /></feComponentTransfer>
          </filter>
          <clipPath id="earOutside"><rect x={model.W - 1} y="0" width="60" height={model.H} /></clipPath>
        </defs>
        <g clipPath="url(#earOutside)">
          <path d={model.earBody} fill="#000" filter="url(#earShadow)" />
        </g>
        <path d={model.earBody} fill="url(#earBrass)" />
        <path d={model.earBody} fill="url(#earShade)" />
        <path d={model.earEdge} fill="none" stroke="url(#earEdgeFade)" strokeWidth="0.7" />
      </svg>
      {model.edge.map((rivet) => (
        <span
          key={rivet.id}
          className="frame-rivet-edge"
          data-slot={rivet.id}
          data-rod={rodCovers(rivet.id) ? "over" : undefined}
          style={{
            left: rivet.x - rivet.box / 2,
            top: rivet.y - rivet.box / 2,
            width: rivet.box,
            height: rivet.box,
            zIndex: 6,
            background: `url("${rivet.url}") center / ${rivet.box}px ${rivet.box}px no-repeat`,
          }}
        />
      ))}
      {rig ? createPortal(plate, rig) : null}
    </>
  );
}
