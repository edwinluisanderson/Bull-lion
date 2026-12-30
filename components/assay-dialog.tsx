"use client";

import { useEffect, useLayoutEffect, useState, useSyncExternalStore, type RefObject } from "react";

import { applyTraySlideMs, clientEditSpeeds, subscribeEditSpeeds } from "@/lib/edit-speeds";
import { prefersReducedMotion } from "@/lib/coin-press";
import { PLATE_BOTTOM_GAP, PLATE_HEADROOM, infoPlateSvg } from "@/lib/info-plate";
import { touchTargetCanScroll } from "@/lib/page-scroll-lock";
import { STAGE_ORIGIN, STAGE_W } from "@/lib/header-plate";

const MIN_PLATE_H = 300;

/**
 * The Operator's Manual as one casting over the nameplate and the melt plate. Its top follows the
 * Bull-lion.app nameplate's arch and keeps the Info coin in its notch. On the gear side the top simply
 * follows the arch. The plate slides up from the bottom of the screen and docks against the nameplate,
 * then the gear coin slides down behind it. Only the recessed reading area scrolls, and it closes only
 * from the Info coin.
 */
export function AssayPanel({
  id,
  docked,
  glow,
  plateRef,
}: {
  id: string;
  docked: boolean;
  /** The slide has finished. The lower glow fades in only then. */
  glow: boolean;
  plateRef: RefObject<HTMLDivElement | null>;
}) {
  const box = plateRef;
  const [h, setH] = useState(MIN_PLATE_H);
  const slideMs = useSyncExternalStore(subscribeEditSpeeds, () => clientEditSpeeds().traySlideMs, () => 350);

  useLayoutEffect(() => {
    applyTraySlideMs(box.current, prefersReducedMotion() ? 0 : slideMs);
  }, [box, slideMs]);

  useLayoutEffect(() => {
    const measure = () => {
      const stage = box.current?.parentElement;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const s = rect.width / STAGE_W;
      const plaqueTop = rect.top + STAGE_ORIGIN.py * s;
      const room = (window.innerHeight - PLATE_BOTTOM_GAP - plaqueTop) / s;
      setH(Math.max(MIN_PLATE_H, Math.floor(room)));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  // Only the reading well scrolls, and only while it still has room in that direction.
  // At either end the move is cancelled so it cannot chain to the page or the browser chrome.
  useEffect(() => {
    const plate = box.current;
    if (!plate) return;
    let y = 0;
    const start = (event: TouchEvent) => {
      const touch = event.changedTouches[0] ?? event.touches[0];
      if (touch) y = touch.clientY;
    };
    const hold = (event: Event) => {
      let delta = 0;
      if (event.type === "touchmove" && "touches" in event) {
        const touch = (event as TouchEvent).touches[0];
        delta = touch ? touch.clientY - y : 0;
        if (touch) y = touch.clientY;
      } else if (event.type === "wheel" && "deltaY" in event) {
        delta = -(event as WheelEvent).deltaY;
      }
      if (touchTargetCanScroll(event.target, delta)) return;
      if (event.cancelable) event.preventDefault();
    };
    plate.addEventListener("touchstart", start, { passive: true });
    plate.addEventListener("wheel", hold, { passive: false });
    plate.addEventListener("touchmove", hold, { passive: false });
    return () => {
      plate.removeEventListener("touchstart", start);
      plate.removeEventListener("wheel", hold);
      plate.removeEventListener("touchmove", hold);
    };
  }, []);

  return (
    <div
      ref={box}
      id={id}
      className={`info-plate${docked ? " is-docked" : ""}${glow ? " is-glow" : ""}`}
      role="dialog"
      aria-label="The Bull-lion Operator's Manual"
      style={{
        left: STAGE_ORIGIN.px,
        top: STAGE_ORIGIN.py - PLATE_HEADROOM,
        height: h + PLATE_HEADROOM,
      }}
    >
      <span className="info-plate-cast" dangerouslySetInnerHTML={{ __html: infoPlateSvg(h) }} />
      <h2 className="info-plate-title">
        <span className="info-plate-name">Bull-lion.app</span>
        <span className="info-plate-sub">{"Operator's Manual"}</span>
      </h2>
      <div className="info-plate-well">
        {/* Glass sheen layer, masked to fade out (see .manual-sheen). */}
        <span className="manual-sheen" aria-hidden="true" />
        <div className="info-plate-scroll overflow-y-auto overscroll-contain touch-pan-y">
          <p className="assay-sub">
            <em>{"Est. 2026. No refunds on gold you don't actually own."}</em>
          </p>
          <div className="assay-copy">
            <h3>1. Choose thy metal.</h3>
            <p>Spin the first reel. Gold, silver, platinum, palladium, or copper for the humble.</p>
            <h3>2. Weigh thy treasure.</h3>
            <p>
              {
                "Spin the second reel to the weight of one piece. Grams, troy ounces, or kilos — the machine doesn't judge."
              }
            </p>
            <h3>3. Count thy hoard.</h3>
            <p>
              Spin the third reel. Missing a weight or a number? Press and hold the weight or quantity reel to fill in
              any missing number you might need. Give the reel a spin to clear them. You can even go past 100. Show-off.
            </p>
            <h3>4. Behold the melt plate.</h3>
            <p>{"That's what your stack is worth if you melted it down. Please don't melt it down."}</p>
            <h3>5. Pull the lever to stack it.</h3>
            <p>{"That's how your treasure goes onto My Stack. Pull hard. The lion respects commitment."}</p>
            <h3>6. Manage My Stack.</h3>
            <p>
              Every pull drops a flop board onto the pile. Swipe right to toss one, swipe left to rewrite history, or
              press and hold to lift and reorder your hoard. Your stack lives on this device—download a copy anytime to
              keep a backup.
            </p>
            <h3>7. Mind the Live Wire.</h3>
            <p>
              The light shows how old the price is. Green means 30 minutes or less, amber means from 30 minutes up to
              2 hours, and red means older than 2 hours. The words are separate and show the feed. Live Wire means the
              last check got a price. Live Wire Lag means that check failed and the machine is trying again. Live Wire
              Down means three checks in a row failed, so you are seeing the last price saved on this device. If Gold
              API is quiet, a second free feed is asked before that saved price. The old workshop card is only used
              when nothing has been saved.
            </p>
            <h3>The fine print</h3>
            <p>
              {
                "Pure metal at spot price only. Dealers, taxes, and your uncle's opinion not included. Prices supplied by Gold API, not by the lion."
              }
            </p>
            <p>
              <strong>Final warning:</strong> This machine contains hidden tricks. Poke things. Hold things. The lion is
              watching.
            </p>
          </div>
        </div>
      </div>
      <footer className="info-plate-credit">
        <span className="info-plate-credit-line">Built by Winged Creations</span>
        <span className="info-plate-credit-line">Hecho con cariño</span>
      </footer>
    </div>
  );
}
