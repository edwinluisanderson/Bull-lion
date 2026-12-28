"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { createPortal } from "react-dom";

import { AssayPanel } from "@/components/assay-dialog";
import { BlurVeil, armCoinGlint } from "@/components/blur-veil";
import { SettingsTray } from "@/components/settings-tray";
import { BullLionLids } from "@/components/bull-lion-lids";
import { CoinFace } from "@/components/coin-face";
import { hydrateMachineWake, useShutterPhase } from "@/lib/machine-wake";
import { COIN_PRESS_BOTTOM_MS, COIN_PRESS_CLASS, coinPressProps, prefersReducedMotion } from "@/lib/coin-press";
import { GEAR_SLIDE_MS, PLATE_SLIDE_MS } from "@/lib/info-plate";
import { logoScrollTop } from "@/lib/page-floor";
import { pausePageScroll, resumePageScroll } from "@/lib/page-scroll-lock";
import {
  armSettingsScrollGuard,
  glideSettingsPageToTop,
  lockSettingsPageScroll,
  rememberSettingsScroll,
  settingsPageAtTop,
  unlockSettingsPageScroll,
} from "@/lib/settings-scroll-lock";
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
  const awake = useShutterPhase() !== "closed";
  useLayoutEffect(() => {
    hydrateMachineWake();
  }, []);
  /** The plate is mounted (on screen, sliding up, or sliding down). */
  const [infoOpen, setInfoOpen] = useState(false);
  /** The plate has finished sliding up and is docked against the nameplate contour. */
  const [plateDocked, setPlateDocked] = useState(false);
  /** The lower plate glow. Stays off while the plate is sliding, then fades in. */
  const [infoGlow, setInfoGlow] = useState(false);
  /** The gear coin is down behind the plate (or on its way there). */
  const [gearStowed, setGearStowed] = useState(false);
  /** The Info coin is down behind the Settings tray, the same way the gear stows behind the Info plate. */
  const [infoStowed, setInfoStowed] = useState(false);
  /** Sunk face while the gear coin itself is sliding behind the plate. Not the Settings press. */
  const [gearPressed, setGearPressed] = useState(false);
  /** Pointer is on the Info coin. Cleared on release, cancel, leave, or lost capture. */
  const [infoPointer, setInfoPointer] = useState(false);
  const coinScroll = useRef({ x: 0, y: 0, dragged: false, touch: false, handled: false });
  /** Wide spill, ring, shadow, gap, and rim tint. On from the open tap until the press bottoms out. */
  const [infoRaised, setInfoRaised] = useState(false);
  /** Near-rim ring and spill. Separate from aria-expanded, so they leave with the press, not the plate. */
  const [infoIce, setInfoIce] = useState(false);
  /** Pointer is on the Settings coin. Separate from the gear's slide behind the plate. */
  const [settingsPointer, setSettingsPointer] = useState(false);
  /** Visual toggle only. No Settings tray yet. The face stays put; is-raised is the floating rim. */
  const [gearOpen, setGearOpen] = useState(false);
  /** The Settings tray is mounted (sliding up, docked, or sliding down). */
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** The tray has finished the 350ms slide and notched into the gear coin. */
  const [settingsDocked, setSettingsDocked] = useState(false);
  /** True only after the tray slide finishes, so the gear-notch glow stays off during the slide. */
  const [settingsSettled, setSettingsSettled] = useState(false);
  /** Stays through the underglow fade so the rim and the glow leave together. */
  const [settingsRaised, setSettingsRaised] = useState(false);
  const [gearPin, setGearPin] = useState<{ left: number; top: number; size: number } | null>(null);
  const [logoPin, setLogoPin] = useState<{ left: number; top: number; size: number; scale: number } | null>(null);
  const infoBusy = useRef(false);
  const openRef = useRef(false);
  const crestRef = useRef<HTMLDivElement | null>(null);
  const gearRef = useRef<HTMLButtonElement | null>(null);
  const glintTimer = useRef(0);
  const savedScroll = useRef(0);
  const [infoGlint, setInfoGlint] = useState(false);
  const plateRef = useRef<HTMLDivElement | null>(null);
  const settingsRef = useRef<HTMLDivElement | null>(null);
  const infoId = useId();
  const settingsId = useId();
  const settingsBusy = useRef(false);
  const settingsOpenRef = useRef(false);
  const settingsGenRef = useRef(0);
  const settingsCloseTimer = useRef(0);
  const infoRaiseGen = useRef(0);
  const infoSnap = useRef(0);
  const infoSnapGen = useRef(0);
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

  useLayoutEffect(() => {
    if (!settingsOpen) return;
    document.documentElement.dataset.settingsOpen = "1";
    let frame = 0;
    const lockWhenAtTop = () => {
      if (settingsPageAtTop()) lockSettingsPageScroll();
      if (document.body.style.position === "fixed") {
        window.requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
        return;
      }
      frame = window.requestAnimationFrame(lockWhenAtTop);
    };
    lockWhenAtTop();
    return () => {
      window.cancelAnimationFrame(frame);
      delete document.documentElement.dataset.settingsOpen;
      unlockSettingsPageScroll();
    };
  }, [settingsOpen]);

  useLayoutEffect(() => {
    if (!settingsOpen) return;
    const pin = () => {
      const ring = document.querySelector(".pack-ice-ring.is-gear");
      const stage = document.querySelector(".A-stage");
      if (!(ring instanceof HTMLElement) || !(stage instanceof HTMLElement)) return;
      const socket = ring.getBoundingClientRect();
      const scale = stage.getBoundingClientRect().width / 334;
      const size = 44 * scale;
      if (socket.width < 8) return;
      setGearPin({
        left: socket.left + socket.width / 2 - size / 2,
        top: socket.top + socket.height / 2 - size / 2,
        size,
      });
    };
    pin();
    const frame = window.requestAnimationFrame(pin);
    window.addEventListener("resize", pin);
    const plaque = document.querySelector(".A-plaque");
    const observer = plaque instanceof HTMLElement ? new ResizeObserver(pin) : null;
    if (plaque instanceof HTMLElement) observer?.observe(plaque);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", pin);
      observer?.disconnect();
      setGearPin(null);
    };
  }, [settingsOpen]);

  useLayoutEffect(() => {
    if (!settingsOpen) return;
    const pinLogo = () => {
      const logo = document.querySelector(".hp-logo-coin");
      if (!(logo instanceof HTMLElement)) return;
      const box = logo.getBoundingClientRect();
      if (box.width < 8) return;
      setLogoPin((current) => {
        const next = { left: box.left, top: box.top, size: box.width, scale: box.width / 150 };
        if (
          current &&
          Math.abs(current.left - next.left) < 0.2 &&
          Math.abs(current.top - next.top) < 0.2 &&
          Math.abs(current.size - next.size) < 0.2
        ) {
          return current;
        }
        return next;
      });
    };
    pinLogo();
    let frame = 0;
    const follow = () => {
      pinLogo();
      frame = window.requestAnimationFrame(follow);
    };
    frame = window.requestAnimationFrame(follow);
    window.addEventListener("resize", pinLogo);
    window.addEventListener("scroll", pinLogo, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", pinLogo);
      window.removeEventListener("scroll", pinLogo);
      setLogoPin(null);
    };
  }, [settingsOpen]);

  useEffect(() => {
    if (gearOpen === settingsOpenRef.current) return;
    if (settingsBusy.current && !settingsOpenRef.current) {
      setGearOpen(false);
      return;
    }
    toggleSettings();
    // toggleSettings reads the latest refs; gearOpen is the tap that should open or close the tray.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gearOpen]);

  useEffect(
    () => () => {
      window.clearTimeout(glintTimer.current);
      window.clearTimeout(infoSnap.current);
    },
    [],
  );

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

  function showInfoLook() {
    setInfoRaised(true);
    setInfoIce(true);
  }
  function hideInfoLook() {
    setInfoRaised(false);
    setInfoIce(false);
  }
  function endInfoSnap() {
    window.clearTimeout(infoSnap.current);
    infoSnap.current = 0;
    infoSnapGen.current += 1;
  }
  /** Effects stay through the sink, then vanish at the pressed spot. Reduced motion skips the wait. */
  function armInfoSnap() {
    endInfoSnap();
    if (!openRef.current || infoBusy.current) return;
    if (prefersReducedMotion()) {
      hideInfoLook();
      return;
    }
    const gen = infoSnapGen.current;
    infoSnap.current = window.setTimeout(() => {
      infoSnap.current = 0;
      if (gen !== infoSnapGen.current || !openRef.current) return;
      hideInfoLook();
    }, COIN_PRESS_BOTTOM_MS);
  }
  function sinkInfoRaised(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType === "touch" || event.pointerType === "pen") return;
    infoPress.onPointerDown(event);
    if (event.button !== 0) return;
    armInfoSnap();
  }
  function rejoinInfoRaised(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType === "touch" || event.pointerType === "pen") return;
    if (coinScroll.current.dragged || coinScroll.current.touch) return;
    infoPress.onPointerEnter(event);
    if ((event.buttons & 1) === 0) return;
    armInfoSnap();
  }
  function closeSettingsTray() {
    setGearOpen(false);
  }

  useEffect(() => {
    const closeForTune = () => {
      if (settingsOpenRef.current) closeSettingsTray();
    };
    window.addEventListener("bull-lion-close-settings", closeForTune);
    return () => window.removeEventListener("bull-lion-close-settings", closeForTune);
  }, []);

  function toggleSettings() {
    if (settingsBusy.current && !settingsOpenRef.current) return;
    if (infoOpen) return;
    settingsBusy.current = true;
    const reduce = prefersReducedMotion();
    if (!settingsOpenRef.current) {
      const gen = settingsGenRef.current + 1;
      settingsGenRef.current = gen;
      window.clearTimeout(settingsCloseTimer.current);
      rememberSettingsScroll();
      armSettingsScrollGuard();
      settingsOpenRef.current = true;
      setSettingsDocked(() => false);
      setSettingsSettled(false);
      setSettingsOpen(true);
      if (reduce) {
        glideSettingsPageToTop(0);
        setSettingsDocked(true);
        setSettingsSettled(true);
        setInfoStowed(true);
        settingsBusy.current = false;
        return;
      }
      const dock = () => {
        if (settingsGenRef.current !== gen || !settingsOpenRef.current) return;
        if (!settingsRef.current) {
          window.requestAnimationFrame(dock);
          return;
        }
        void settingsRef.current.getBoundingClientRect();
        setSettingsDocked(true);
        glideSettingsPageToTop(PLATE_SLIDE_MS);
        afterPlateSlide(settingsRef.current, () => {
          if (settingsGenRef.current !== gen || !settingsOpenRef.current) return;
          setSettingsSettled(true);
          setInfoStowed(true);
          settingsBusy.current = false;
        });
      };
      afterPaint(dock);
      return;
    }
    const closeGen = settingsGenRef.current + 1;
    settingsGenRef.current = closeGen;
    settingsOpenRef.current = false;
    setSettingsSettled(false);
    setInfoStowed(false);
    if (reduce) {
      setSettingsDocked(false);
      setSettingsOpen(false);
      settingsBusy.current = false;
      return;
    }
    window.clearTimeout(settingsCloseTimer.current);
    settingsCloseTimer.current = window.setTimeout(() => {
      if (settingsGenRef.current !== closeGen || settingsOpenRef.current) return;
      setSettingsDocked(false);
      afterPlateSlide(settingsRef.current, () => {
        if (settingsGenRef.current !== closeGen || settingsOpenRef.current) return;
        setSettingsOpen(false);
        settingsBusy.current = false;
      });
    }, 250);
  }

  function restoreInfoRaised(event: PointerEvent<HTMLButtonElement>) {
    infoPress.onPointerLeave(event);
    endInfoSnap();
    if (!openRef.current) return;
    showInfoLook();
  }
  function cancelInfoRaised(event: PointerEvent<HTMLButtonElement>) {
    infoPress.onPointerCancel(event);
    endInfoSnap();
    if (!openRef.current) return;
    showInfoLook();
  }
  function releaseInfoRaised(event: PointerEvent<HTMLButtonElement>) {
    infoPress.onPointerUp(event);
    endInfoSnap();
    finishCoinTouchTap(event, toggleInfo);
    if (!openRef.current || infoBusy.current || event.button !== 0) return;
    hideInfoLook();
  }

  /**
   * The slide starts on the click. The Info coin's face follows the pointer and springs
   * back when that press ends; it does not wait for the plate or the gear. The ring, spill,
   * and raised look snap off at the bottom of a closing press, so the spring lands on the
   * resting coin. Taps stay ignored until both slides finish. The gear coin stays sunk only
   * for its own slide. Reduced motion snaps the plate.
   */
  function noteCoinScrollStart(event: PointerEvent<HTMLButtonElement>) {
    const touch = event.pointerType === "touch" || event.pointerType === "pen";
    coinScroll.current = { x: event.clientX, y: event.clientY, dragged: false, touch, handled: false };
    // Firefox focuses the coin on touch-down and scrolls it into view, which jumps the page.
    if (touch) event.preventDefault();
  }

  function noteCoinScrollMove(event: PointerEvent<HTMLButtonElement>) {
    if (Math.hypot(event.clientX - coinScroll.current.x, event.clientY - coinScroll.current.y) > 8) {
      coinScroll.current.dragged = true;
      setInfoPointer(false);
      setSettingsPointer(false);
      endInfoSnap();
    }
  }

  function coinScrollBlocked() {
    return coinScroll.current.dragged || coinScroll.current.handled;
  }

  function blockCoinScrollClick(event: { preventDefault: () => void; stopPropagation: () => void }) {
    if (!coinScrollBlocked()) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function finishCoinTouchTap(event: PointerEvent<HTMLButtonElement>, activate: () => void) {
    if (!coinScroll.current.touch || coinScroll.current.dragged || event.button !== 0) return;
    coinScroll.current.handled = true;
    activate();
  }

  function toggleInfo() {
    if (infoBusy.current) return;
    if (settingsOpenRef.current) closeSettingsTray();
    infoBusy.current = true;
    const reduce = prefersReducedMotion();
    const ms = reduce ? 0 : PLATE_SLIDE_MS;
    if (!openRef.current) {
      openRef.current = true;
      infoRaiseGen.current += 1;
      showInfoLook();
      savedScroll.current = document.scrollingElement?.scrollTop ?? 0;
      setInfoOpen(true);
      if (reduce) {
        setPlateDocked(true);
        setInfoGlow(true);
        setGearStowed(true);
        infoBusy.current = false;
        scrollLogo(0);
        return;
      }
      const openGen = infoRaiseGen.current;
      afterPaint(() => {
        setPlateDocked(true);
        scrollLogo(ms);
        afterPlateSlide(plateRef.current, () => {
          if (openRef.current && infoRaiseGen.current === openGen) setInfoGlow(true);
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
    endInfoSnap();
    hideInfoLook();
    setInfoGlow(false);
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
      {settingsOpen ? (
        <BlurVeil open={settingsDocked} onBlockedTap={() => undefined} lift={[crestRef, settingsRef]} />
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
            {(() => {
              const logoCoin = (
                <span
                  className="hp-logo-coin"
                  aria-hidden="true"
                  style={
                    settingsOpen && logoPin
                      ? {
                          position: "fixed",
                          left: logoPin.left,
                          top: logoPin.top,
                          width: 150,
                          height: 150,
                          zIndex: 94,
                          transform: `scale(${logoPin.scale})`,
                          transformOrigin: "top left",
                        }
                      : undefined
                  }
                >
                  <img
                    className="hp-logo"
                    src={LOGO_SRC}
                    alt=""
                    width={LOGO_ASSET.width}
                    height={LOGO_ASSET.height}
                    draggable={false}
                  />
                  <BullLionLids awake={awake} />
                </span>
              );
              if (!(settingsOpen && logoPin)) return logoCoin;
              return (
                <>
                  <span className="hp-logo-coin" aria-hidden="true" style={{ visibility: "hidden" }} />
                  {createPortal(logoCoin, document.body)}
                </>
              );
            })()}
            <span className="pack-ice-ring is-info" aria-hidden="true" />
            <span className="pack-ice-ring is-gear" aria-hidden="true" />
            <button
              type="button"
              className={`hp-coin assay-info${infoPointer ? ` ${COIN_PRESS_CLASS}` : ""}${infoIce ? " is-ice" : ""}${infoRaised ? " is-raised" : ""}`}
              data-stowed={infoStowed ? "" : undefined}
              data-glint={infoGlint ? "" : undefined}
              aria-label="Operator's Manual"
              aria-haspopup="dialog"
              aria-expanded={infoOpen}
              aria-controls={infoOpen ? infoId : undefined}
              aria-hidden={settingsOpen || undefined}
              disabled={settingsOpen}
              {...infoPress}
              onPointerDown={(event) => {
                noteCoinScrollStart(event);
                sinkInfoRaised(event);
              }}
              onPointerMove={noteCoinScrollMove}
              onClickCapture={blockCoinScrollClick}
              onPointerEnter={rejoinInfoRaised}
              onPointerUp={releaseInfoRaised}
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
            {(() => {
              const gearButton = (
                <button
                  type="button"
                  ref={gearRef}
                  className={`hp-coin hp-settings${gearStowed ? " is-stowed" : ""}${gearPressed || settingsPointer ? ` ${COIN_PRESS_CLASS}` : ""}${settingsRaised ? " is-raised" : ""}`}
                  aria-label="Settings"
                  data-above-veil={settingsOpen && gearPin ? "" : undefined}
                  aria-hidden={infoOpen || undefined}
                  disabled={infoOpen}
                  aria-pressed={gearOpen}
                  {...coinPressProps(setSettingsPointer)}
                  onPointerDown={(event) => {
                    noteCoinScrollStart(event);
                    if (event.pointerType !== "touch" && event.pointerType !== "pen") {
                      coinPressProps(setSettingsPointer).onPointerDown(event);
                    }
                  }}
                  onPointerMove={noteCoinScrollMove}
                  onPointerEnter={(event) => {
                    if (event.pointerType === "touch" || event.pointerType === "pen") return;
                    coinPressProps(setSettingsPointer).onPointerEnter(event);
                  }}
                  onPointerUp={(event) => {
                    coinPressProps(setSettingsPointer).onPointerUp(event);
                    finishCoinTouchTap(event, () => setGearOpen((open) => !open));
                  }}
                  onClickCapture={blockCoinScrollClick}
                  onClick={() => setGearOpen((open) => !open)}
                  style={
                    settingsOpen && gearPin
                      ? {
                          position: "fixed",
                          left: gearPin.left + gearPin.size / 2 - COIN_PX / 2,
                          top: gearPin.top + gearPin.size / 2 - COIN_PX / 2,
                          right: "auto",
                          width: COIN_PX,
                          height: COIN_PX,
                          zIndex: 90,
                          transform: `scale(${gearPin.size / COIN_PX})`,
                          transformOrigin: "center center",
                        }
                      : {
                          right: GEAR_COIN.right,
                          top: GEAR_COIN.top,
                          width: COIN_PX,
                          height: COIN_PX,
                        }
                  }
                >
                  <CoinFace v="D" g="gear" color="emerald" lit id="hp-gear" px={COIN_PX} />
                  <span className="coin-enamel" aria-hidden="true">
                    <CoinFace v="D" g="gear" color="emerald" enamel="iron" lit id="hp-gear-open" px={COIN_PX} />
                  </span>
                </button>
              );
              return settingsOpen && gearPin ? createPortal(gearButton, document.body) : gearButton;
            })()}
            {infoOpen ? <AssayPanel id={infoId} docked={plateDocked} glow={infoGlow} plateRef={plateRef} /> : null}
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
      {settingsOpen ? (
        <SettingsTray id={settingsId} docked={settingsDocked} settled={settingsSettled} plateRef={settingsRef} onClose={closeSettingsTray} />
      ) : null}
    </div>
  );
}
