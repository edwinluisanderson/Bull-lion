"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent } from "react";

import { AssayPanel } from "@/components/assay-dialog";
import { BlurVeil, armCoinGlint } from "@/components/blur-veil";
import { CoinFace } from "@/components/coin-face";
import { COIN_PRESS_CLASS, coinPressProps, prefersReducedMotion } from "@/lib/coin-press";
import { GEAR_SLIDE_MS, PLATE_SLIDE_MS } from "@/lib/info-plate";
import { logoScrollTop } from "@/lib/page-floor";
import { pausePageScroll, resumePageScroll } from "@/lib/page-scroll-lock";
import { scrollPageTo } from "@/components/page-snap";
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

/** The underglow opacity fade. Settings keeps its raised rim until this ends. */
const GLOW_FADE_MS = 350;
/** If opacity never reports transitionend, the raised rim still comes off. */
const GLOW_FALLBACK_MS = GLOW_FADE_MS + 600;

/** Run `done` on the opacity fade, on the matching timeout, and always on the fallback. */
function afterOpacity(el: Element | null, done: () => void): () => void {
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    el?.removeEventListener("transitionend", onEnd);
    window.clearTimeout(match);
    window.clearTimeout(fallback);
    done();
  };
  const onEnd = (event: Event) => {
    const transition = event as TransitionEvent;
    if (transition.target === el && transition.propertyName === "opacity") finish();
  };
  el?.addEventListener("transitionend", onEnd);
  const match = window.setTimeout(finish, GLOW_FADE_MS);
  const fallback = window.setTimeout(finish, GLOW_FALLBACK_MS);
  return () => {
    finished = true;
    el?.removeEventListener("transitionend", onEnd);
    window.clearTimeout(match);
    window.clearTimeout(fallback);
  };
}

export function HeaderNameplate() {
  /** The plate is mounted (on screen, sliding up, or sliding down). */
  const [infoOpen, setInfoOpen] = useState(false);
  /** The plate has finished sliding up and is docked against the nameplate contour. */
  const [plateDocked, setPlateDocked] = useState(false);
  /** The gear coin is down behind the plate (or on its way there). */
  const [gearStowed, setGearStowed] = useState(false);
  /** Sunk face while the gear coin itself is sliding behind the plate. Not the Settings press. */
  const [gearPressed, setGearPressed] = useState(false);
  /** Pointer is on the Info coin. Cleared on release, cancel, leave, or lost capture. */
  const [infoPointer, setInfoPointer] = useState(false);
  /** Raised extras (spill, shadow, gap, rim tint). On from the open tap until the closing press. */
  const [infoRaised, setInfoRaised] = useState(false);
  /** Pointer is on the Settings coin. Separate from the gear's slide behind the plate. */
  const [settingsPointer, setSettingsPointer] = useState(false);
  /** Visual toggle only. No Settings tray yet. The face stays put; is-raised is the floating rim. */
  const [gearOpen, setGearOpen] = useState(false);
  /** Stays through the underglow fade so the rim and the glow leave together. */
  const [settingsRaised, setSettingsRaised] = useState(false);
  const infoBusy = useRef(false);
  const openRef = useRef(false);
  const crestRef = useRef<HTMLDivElement | null>(null);
  const gearRef = useRef<HTMLButtonElement | null>(null);
  const glintTimer = useRef(0);
  const savedScroll = useRef(0);
  const [infoGlint, setInfoGlint] = useState(false);
  const plateRef = useRef<HTMLDivElement | null>(null);
  const infoId = useId();
  const infoRaiseGen = useRef(0);
  const settingsRaiseGen = useRef(0);
  const settingsOpened = useRef(false);

  useEffect(() => {
    if (gearOpen) {
      settingsOpened.current = true;
      settingsRaiseGen.current += 1;
      setSettingsRaised(true);
      return;
    }
    if (!settingsOpened.current) return;
    const gen = settingsRaiseGen.current + 1;
    settingsRaiseGen.current = gen;
    if (prefersReducedMotion()) {
      setSettingsRaised(false);
      return;
    }
    const spill = crestRef.current?.querySelector(".pack-ice-spill.is-gear") ?? null;
    return afterOpacity(spill, () => {
      if (settingsRaiseGen.current !== gen) return;
      setSettingsRaised(false);
    });
  }, [gearOpen]);

  /** While the manual is open the page behind stays put; only the plate's reading well scrolls. */
  useEffect(() => {
    if (!infoOpen) return;
    pausePageScroll();
    return () => resumePageScroll();
  }, [infoOpen]);

  useEffect(() => () => window.clearTimeout(glintTimer.current), []);

  function pulseInfo() {
    armCoinGlint(setInfoGlint, glintTimer);
  }

  function scrollLogo(ms: number) {
    const root = document.scrollingElement;
    const logo = document.querySelector(".hp-logo-coin");
    if (!root || !(logo instanceof Element)) return;
    scrollPageTo(logoScrollTop(root.scrollTop, logo.getBoundingClientRect().top), ms);
  }

  const infoPress = coinPressProps(setInfoPointer);

  /** A closing press drops the raised look before the spring. A drag off the coin puts it back. */
  function sinkInfoRaised(event: PointerEvent<HTMLButtonElement>) {
    infoPress.onPointerDown(event);
    if (openRef.current && !infoBusy.current && event.button === 0) setInfoRaised(false);
  }
  function rejoinInfoRaised(event: PointerEvent<HTMLButtonElement>) {
    infoPress.onPointerEnter(event);
    if (openRef.current && !infoBusy.current && (event.buttons & 1) !== 0) setInfoRaised(false);
  }
  function restoreInfoRaised(event: PointerEvent<HTMLButtonElement>) {
    infoPress.onPointerLeave(event);
    if (openRef.current) setInfoRaised(true);
  }
  function cancelInfoRaised(event: PointerEvent<HTMLButtonElement>) {
    infoPress.onPointerCancel(event);
    if (openRef.current) setInfoRaised(true);
  }

  /**
   * The slide starts on the click. The Info coin's face follows the pointer and springs
   * back when that press ends; it does not wait for the plate or the gear. A closing press
   * drops the raised look first, so the spring lands on the resting face. The thin near-rim
   * ring stays up with aria-expanded until the plate has left. Taps stay ignored until both
   * slides finish. The gear coin stays sunk only for its own slide. Reduced motion snaps the plate.
   */
  function toggleInfo() {
    if (infoBusy.current) return;
    infoBusy.current = true;
    const reduce = prefersReducedMotion();
    const ms = reduce ? 0 : PLATE_SLIDE_MS;
    if (!openRef.current) {
      openRef.current = true;
      infoRaiseGen.current += 1;
      setInfoRaised(true);
      savedScroll.current = document.scrollingElement?.scrollTop ?? 0;
      setInfoOpen(true);
      if (reduce) {
        setPlateDocked(true);
        setGearStowed(true);
        infoBusy.current = false;
        scrollLogo(0);
        return;
      }
      afterPaint(() => {
        setPlateDocked(true);
        scrollLogo(ms);
        afterPlateSlide(plateRef.current, () => {
          setGearPressed(true);
          setGearStowed(true);
          afterGearSlide(gearRef.current, () => {
            setGearPressed(false);
            infoBusy.current = false;
          });
        });
      });
      return;
    }
    openRef.current = false;
    const closeGen = infoRaiseGen.current + 1;
    infoRaiseGen.current = closeGen;
    setInfoRaised(false);
    setGearStowed(false);
    scrollPageTo(savedScroll.current, ms);
    if (reduce) {
      setPlateDocked(false);
      setInfoOpen(false);
      infoBusy.current = false;
      return;
    }
    setGearPressed(true);
    afterGearSlide(gearRef.current, () => {
      setGearPressed(false);
      setPlateDocked(false);
      afterPlateSlide(plateRef.current, () => {
        if (infoRaiseGen.current !== closeGen || openRef.current) return;
        setInfoOpen(false);
        infoBusy.current = false;
      });
    });
  }

  return (
    <div ref={crestRef} className={`cabinet-crest hp-crest${infoOpen ? " is-dropped is-info-open" : ""}`}>
      {infoOpen ? (
        <BlurVeil open={plateDocked} onBlockedTap={pulseInfo} lift={[crestRef]} />
      ) : null}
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
            <span className="pack-ice-ring is-info" aria-hidden="true" />
            <span className="pack-ice-ring is-gear" aria-hidden="true" />
            <button
              type="button"
              className={`hp-coin assay-info${infoPointer ? ` ${COIN_PRESS_CLASS}` : ""}${infoRaised ? " is-raised" : ""}`}
              data-glint={infoGlint ? "" : undefined}
              aria-label="Operator's Manual"
              aria-haspopup="dialog"
              aria-expanded={infoOpen}
              aria-controls={infoOpen ? infoId : undefined}
              {...infoPress}
              onPointerDown={sinkInfoRaised}
              onPointerEnter={rejoinInfoRaised}
              onPointerLeave={restoreInfoRaised}
              onPointerCancel={cancelInfoRaised}
              onClick={toggleInfo}
              style={{
                left: INFO_COIN.left,
                top: INFO_COIN.top,
                width: COIN_PX,
                height: COIN_PX,
              }}
            >
              <CoinFace v="D" g="info" color="emerald" lit id="hp-info" px={COIN_PX} />
              <span className="coin-enamel" aria-hidden="true">
                <CoinFace v="D" g="info" color="emerald" enamel="cobalt" lit id="hp-info-open" px={COIN_PX} />
              </span>
            </button>
            {/* Switch back to aria-expanded when the Settings tray lands. */}
            <button
              type="button"
              ref={gearRef}
              className={`hp-coin hp-settings${gearStowed ? " is-stowed" : ""}${gearPressed || settingsPointer ? ` ${COIN_PRESS_CLASS}` : ""}${settingsRaised ? " is-raised" : ""}`}
              aria-label="Settings"
              aria-hidden={infoOpen || undefined}
              disabled={infoOpen}
              aria-pressed={gearOpen}
              {...coinPressProps(setSettingsPointer)}
              onClick={() => setGearOpen((open) => !open)}
              style={{
                right: GEAR_COIN.right,
                top: GEAR_COIN.top,
                width: COIN_PX,
                height: COIN_PX,
              }}
            >
              <CoinFace v="D" g="gear" color="emerald" lit id="hp-gear" px={COIN_PX} />
              <span className="coin-enamel" aria-hidden="true">
                <CoinFace v="D" g="gear" color="emerald" enamel="iron" lit id="hp-gear-open" px={COIN_PX} />
              </span>
            </button>
            {infoOpen ? <AssayPanel id={infoId} docked={plateDocked} plateRef={plateRef} /> : null}
          </div>
          <div className="A-plaque" style={{ width: PLAQUE_W, height: PLAQUE_H }}>
            <span className="pack-ice-spill is-info" aria-hidden="true" />
            <span className="pack-ice-spill is-gear" aria-hidden="true" />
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
