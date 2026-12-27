"use client";

import { useLayoutEffect, useState, type CSSProperties } from "react";

import {
  SHUTTER_ROLL_MS,
  SHUTTER_SLOT_HEIGHT_PX,
  shutterCoverHeight,
  shutterHandleWidth,
  shutterSlotWidth,
} from "@/lib/brass-shutter";
import { hydrateMachineWake, useShutterPhase } from "@/lib/machine-wake";

type Layout = {
  left: number;
  top: number;
  dockTop: number;
  width: number;
  cover: number;
  slotWidth: number;
  handleWidth: number;
};

function readLayout(): Layout | null {
  const plate = document.querySelector(".melt-plate");
  const slot = document.querySelector(".melt-shutter-slot");
  const frame = document.querySelector(".window-frame");
  const cabinet = document.querySelector(".cabinet");
  if (!(plate instanceof HTMLElement) || !(slot instanceof HTMLElement) || !(frame instanceof HTMLElement) || !(cabinet instanceof HTMLElement)) {
    return null;
  }
  const plateBox = plate.getBoundingClientRect();
  const slotBox = slot.getBoundingClientRect();
  const frameBox = frame.getBoundingClientRect();
  const cabinetBox = cabinet.getBoundingClientRect();
  return {
    left: plateBox.left - cabinetBox.left,
    top: slotBox.top - cabinetBox.top,
    dockTop: slotBox.top - cabinetBox.top,
    width: plateBox.width,
    cover: shutterCoverHeight(slotBox.top, frameBox.top),
    slotWidth: shutterSlotWidth(plateBox.width),
    handleWidth: shutterHandleWidth(plateBox.width),
  };
}

export function BrassShutter() {
  const phase = useShutterPhase();
  const [layout, setLayout] = useState<Layout | null>(null);

  useLayoutEffect(() => {
    hydrateMachineWake();
  }, []);

  useLayoutEffect(() => {
    const update = () => setLayout(readLayout());
    update();
    const observer = new ResizeObserver(update);
    const cabinet = document.querySelector(".cabinet");
    if (cabinet) observer.observe(cabinet);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update);
    };
  }, [phase]);

  if (!layout) return null;

  const docked = phase === "open";
  const rolling = phase === "rolling";
  const visible = docked ? SHUTTER_SLOT_HEIGHT_PX : layout.cover;
  const style = {
    left: layout.left + (layout.width - layout.slotWidth) / 2,
    top: layout.top,
    width: layout.slotWidth,
    height: visible,
    "--shutter-slot-w": `${layout.slotWidth}px`,
    "--shutter-handle-w": `${layout.handleWidth}px`,
    "--shutter-roll-ms": `${SHUTTER_ROLL_MS}ms`,
    "--shutter-slot-h": `${SHUTTER_SLOT_HEIGHT_PX}px`,
    "--shutter-cover": `${layout.cover}px`,
    "--shutter-dock": `${SHUTTER_SLOT_HEIGHT_PX}px`,
  } as CSSProperties;

  return (
    <div
      className={`brass-shutter${rolling ? " is-rolling" : ""}${docked ? " is-docked" : ""}${phase === "closed" ? " is-closed" : ""}`}
      data-shutter={phase}
      data-docked={docked ? "1" : "0"}
      aria-hidden="true"
      style={style}
    >
      <div className="brass-shutter-clip">
        <div className="brass-shutter-slats" />
        <div className="brass-shutter-rail">
          <span className="brass-shutter-plate is-left">
            <i />
          </span>
          <span className="brass-shutter-handle" />
          <span className="brass-shutter-plate is-right">
            <i />
          </span>
        </div>
      </div>
    </div>
  );
}
