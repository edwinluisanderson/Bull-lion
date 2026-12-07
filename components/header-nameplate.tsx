"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";

import { AssayPanel } from "@/components/assay-dialog";
import { CoinFace } from "@/components/coin-face";
import { afterCoinPop, prefersReducedMotion } from "@/lib/coin-press";
import { GEAR_SLIDE_MS, PLATE_SLIDE_MS } from "@/lib/info-plate";
import { pausePageScroll, resumePageScroll } from "@/lib/page-scroll-lock";
import {
  COIN_PX,
  GEAR_COIN,
  HEADER_ART_H,
  HEADER_ART_W,
  HEADER_TAGLINE,
  HEADER_TITLE,
  INFO_COIN,
  LOGO_ASSET,
  LOGO_SRC,
  PLAQUE_H,
  PLAQUE_W,
  STAGE_H,
  STAGE_W,
  headerPlaqueSvg,
} from "@/lib/header-plate";

/** Run `done` once a transform transition ends, with a safety net in case it never reports back. */
function afterTransform(el: HTMLElement | null, ms: number, done: () => void) {
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    el?.removeEventListener("transitionend", onEnd);
    window.clearTimeout(net);
    done();
  };
  const onEnd = (event: TransitionEvent) => {
    if (event.target === el && event.propertyName === "transform") finish();
  };
  el?.addEventListener("transitionend", onEnd);
  const net = window.setTimeout(finish, ms + 600);
}

function afterGearSlide(gear: HTMLElement | null, done: () => void) {
  afterTransform(gear, GEAR_SLIDE_MS, done);
}

function afterPlateSlide(plate: HTMLElement | null, done: () => void) {
  afterTransform(plate, PLATE_SLIDE_MS, done);
}

/** Two frames so the plate can paint off-screen before the docked class starts the slide. */
function afterPaint(run: () => void) {
  window.requestAnimationFrame(() => window.requestAnimationFrame(run));
}

export function HeaderNameplate() {
  /** The plate is mounted (on screen, sliding up, or sliding down). */
  const [infoOpen, setInfoOpen] = useState(false);
  /** The plate has finished sliding up and is docked against the nameplate contour. */
  const [plateDocked, setPlateDocked] = useState(false);
  /** The gear coin is down behind the plate (or on its way there). */
  const [gearStowed, setGearStowed] = useState(false);
  const infoBusy = useRef(false);
  const openRef = useRef(false);
  const gearRef = useRef<HTMLButtonElement | null>(null);
  const plateRef = useRef<HTMLDivElement | null>(null);
  const infoId = useId();

  /** While the manual is open the page behind stays put; only the plate's reading well scrolls. */
  useEffect(() => {
    if (!infoOpen) return;
    pausePageScroll();
    return () => resumePageScroll();
  }, [infoOpen]);

  /**
   * The coin finishes its press and pops back up first. Opening: the plate slides up from the bottom and
   * docks against the nameplate, then the gear sinks behind it. Closing: the gear slides back up into its
   * spot first, then the plate slides down off the bottom. Presses during a sequence are ignored. Reduced
   * motion swaps both at once.
   */
  function toggleInfo() {
    if (infoBusy.current) return;
    infoBusy.current = true;
    afterCoinPop(() => {
      const release = () => {
        infoBusy.current = false;
      };
      const reduce = prefersReducedMotion();
      if (!openRef.current) {
        openRef.current = true;
        setInfoOpen(true);
        if (reduce) {
          setPlateDocked(true);
          setGearStowed(true);
          release();
          return;
        }
        afterPaint(() => {
          setPlateDocked(true);
          afterPlateSlide(plateRef.current, () => {
            setGearStowed(true);
            afterGearSlide(gearRef.current, release);
          });
        });
        return;
      }
      openRef.current = false;
      setGearStowed(false);
      if (reduce) {
        setPlateDocked(false);
        setInfoOpen(false);
        release();
        return;
      }
      afterGearSlide(gearRef.current, () => {
        setPlateDocked(false);
        afterPlateSlide(plateRef.current, () => {
          setInfoOpen(false);
          release();
        });
      });
    });
  }

  return (
    <div className={`cabinet-crest hp-crest${infoOpen ? " is-dropped is-info-open" : ""}`}>
      <div
        className="hp-fit"
        style={
          {
            "--hp-art-w": `${HEADER_ART_W}px`,
            "--hp-art-h": `${HEADER_ART_H}px`,
          } as CSSProperties
        }
      >
        <div className="hp-art" style={{ width: HEADER_ART_W, height: HEADER_ART_H }}>
          <div className="A-stage" style={{ width: STAGE_W, height: STAGE_H }}>
            <span className="hp-logo-coin" aria-hidden="true">
              <img
                className="hp-logo"
                src={LOGO_SRC}
                alt=""
                width={LOGO_ASSET.width}
                height={LOGO_ASSET.height}
                draggable={false}
              />
            </span>
            <button
              type="button"
              className="hp-coin assay-info"
              aria-label="Operator's Manual"
              aria-haspopup="dialog"
              aria-expanded={infoOpen}
              aria-controls={infoOpen ? infoId : undefined}
              onClick={toggleInfo}
              style={{
                left: INFO_COIN.left,
                top: INFO_COIN.top,
                width: COIN_PX,
                height: COIN_PX,
              }}
            >
              <CoinFace v="D" g="info" color="amber" lit id="hp-info" px={COIN_PX} />
            </button>
            <button
              type="button"
              ref={gearRef}
              className={`hp-coin hp-settings${gearStowed ? " is-stowed" : ""}`}
              aria-label="Settings"
              aria-hidden={infoOpen || undefined}
              disabled={infoOpen}
              style={{
                right: GEAR_COIN.right,
                top: GEAR_COIN.top,
                width: COIN_PX,
                height: COIN_PX,
              }}
            >
              <CoinFace v="D" g="gear" color="orange" lit id="hp-gear" px={COIN_PX} />
            </button>
            {infoOpen ? <AssayPanel id={infoId} docked={plateDocked} plateRef={plateRef} /> : null}
          </div>
          <div className="A-plaque" style={{ width: PLAQUE_W, height: PLAQUE_H }}>
            <span className="hp-plaque" dangerouslySetInnerHTML={{ __html: headerPlaqueSvg() }} />
            <div className="hp-title">{HEADER_TITLE}</div>
            <div className="A-row">
              <span className="hp-tag">{HEADER_TAGLINE}</span>
            </div>
          </div>
        </div>
        <span className="rivet" data-corner="tl" />
        <span className="rivet" data-corner="tr" />
        <span className="rivet" data-corner="bl" />
        <span className="rivet" data-corner="br" />
      </div>
    </div>
  );
}
