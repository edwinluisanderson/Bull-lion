import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { HAPTIC_PRESS_MS } from "@/lib/haptics";
import {
  COIN_PRESS_CLASS,
  COIN_PRESS_RELEASES,
  INSTANT_POP_COINS,
  coinActivates,
  coinFaceSunk,
  coinPressProps,
  type CoinPointerEventLike,
  type CoinPressPhase,
  type InstantPopCoin,
} from "@/lib/coin-press";

const header = readFileSync(new URL("../components/header-nameplate.tsx", import.meta.url), "utf8");
const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const haptics = readFileSync(new URL("./haptics.ts", import.meta.url), "utf8");
const pressSource = readFileSync(new URL("./coin-press.ts", import.meta.url), "utf8");

const RELEASED: readonly CoinPressPhase[] = ["pointerup", "panel", "dialog", "download"];

function between(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `${start} .. ${end}`);
  return source.slice(from, to);
}

function pressHarness() {
  let down = false;
  let captureCalls = 0;
  const target = {
    contains(node: unknown) {
      return node === face;
    },
    setPointerCapture() {
      captureCalls += 1;
    },
  };
  const face = { parent: target };
  const props = coinPressProps((value) => {
    down = value;
  });
  const fire = (
    type: keyof typeof props,
    button = 0,
    extra: Partial<CoinPointerEventLike> = {},
  ) => {
    const event: CoinPointerEventLike = {
      button,
      buttons: extra.buttons ?? (button === 0 ? 1 : 0),
      pointerId: 4,
      currentTarget: target,
      ...extra,
    };
    props[type](event);
  };
  return {
    fire,
    face,
    get down() {
      return down;
    },
    get captureCalls() {
      return captureCalls;
    },
  };
}

test("Info, Download, and Settings release on press end, not when the panel finishes", () => {
  assert.deepEqual([...INSTANT_POP_COINS], ["info", "download", "settings"]);
  for (const coin of INSTANT_POP_COINS) {
    assert.equal(coinFaceSunk(coin, "pointerdown"), true, `${coin} sinks while the pointer is down`);
    for (const phase of RELEASED) {
      assert.equal(coinFaceSunk(coin, phase), false, `${coin} is still sunk during ${phase}`);
    }
  }
});

test("pointerdown sinks Info, Download, and Settings, and release clears them at once", () => {
  assert.equal(COIN_PRESS_CLASS, "is-pressing");
  assert.deepEqual([...COIN_PRESS_RELEASES], ["pointerup", "pointercancel", "pointerleave", "pointerout"]);
  const harness = pressHarness();
  harness.fire("onPointerDown");
  assert.equal(harness.down, true);
  assert.equal(harness.captureCalls, 0);
  for (const coin of INSTANT_POP_COINS) {
    assert.equal(coinFaceSunk(coin, "panel"), false);
    assert.equal(coinFaceSunk(coin, "dialog"), false);
    assert.equal(coinFaceSunk(coin, "download"), false);
  }
  assert.equal(harness.down, true, "a panel phase does not clear the pointer press");
  harness.fire("onPointerUp");
  assert.equal(harness.down, false);

  for (const release of ["onPointerCancel", "onPointerLeave", "onPointerOut"] as const) {
    const next = pressHarness();
    next.fire("onPointerDown");
    assert.equal(next.down, true, release);
    next.fire(release);
    assert.equal(next.down, false, release);
    assert.equal(next.captureCalls, 0, release);
  }

  const right = pressHarness();
  right.fire("onPointerDown", 2);
  assert.equal(right.down, false, "a right click does not sink the coin");
  assert.equal(right.captureCalls, 0);
});

test("a mouse drag off and release outside does not activate the coin or leave it pressed", () => {
  const harness = pressHarness();
  harness.fire("onPointerDown");
  assert.equal(harness.down, true);
  harness.fire("onPointerLeave");
  harness.fire("onPointerOut");
  assert.equal(harness.down, false, "dragging off lets the coin spring back");
  assert.equal(coinActivates(false), false, "release outside is not a click");
  assert.equal(harness.captureCalls, 0);
  assert.equal(pressSource.includes("setPointerCapture"), false);
  assert.equal(pressSource.includes("releasePointerCapture"), false);

  const back = pressHarness();
  back.fire("onPointerDown");
  back.fire("onPointerLeave");
  back.fire("onPointerEnter", 0, { buttons: 1 });
  assert.equal(back.down, true, "a held pointer that returns may sink the coin again");
  back.fire("onPointerLeave");
  assert.equal(back.down, false, "leaving again does not stick");
  back.fire("onPointerEnter", 0, { buttons: 0 });
  assert.equal(back.down, false, "a hover without the button does not sink the coin");
  assert.equal(coinActivates(true), true, "release back on the coin is still a click");

  const inside = pressHarness();
  inside.fire("onPointerDown");
  inside.fire("onPointerOut", 0, { relatedTarget: inside.face });
  assert.equal(inside.down, true, "moving onto the coin's own face is not a drag off");
});

test("moving between inner SVG children while held keeps the press", () => {
  const rect = { name: "rect" };
  const circle = { name: "circle" };
  const outside = { name: "outside" };
  let down = false;
  const coin: { contains: (node: Node | null) => boolean } = {
    contains(node) {
      if (this !== coin) throw new TypeError("Illegal invocation");
      return node === (rect as unknown as Node) || node === (circle as unknown as Node);
    },
  };
  const props = coinPressProps((value) => {
    down = value;
  });
  props.onPointerDown({ button: 0, buttons: 1, currentTarget: coin });
  assert.equal(down, true);
  props.onPointerOut({
    button: 0,
    buttons: 1,
    currentTarget: coin,
    relatedTarget: circle,
  });
  assert.equal(down, true, "rect to circle is still on the coin");
  props.onPointerOut({
    button: 0,
    buttons: 1,
    currentTarget: coin,
    relatedTarget: rect,
  });
  assert.equal(down, true, "circle to rect is still on the coin");
  props.onPointerLeave({
    button: 0,
    buttons: 1,
    currentTarget: coin,
    relatedTarget: circle,
  });
  assert.equal(down, true, "a leave whose target is still inside does not pop");
  props.onPointerOut({
    button: 0,
    buttons: 1,
    currentTarget: coin,
    relatedTarget: outside,
  });
  assert.equal(down, false, "leaving the coin still clears the press");
  assert.match(header, /coinPressProps\(setInfoPointer\)/);
  assert.match(header, /coinPressProps\(setSettingsPointer\)/);
  assert.match(table, /coinPressProps\(setDownloadPointer\)/);
});

test("the pointer press does not wait on a panel, and mouse :active shares one transform", () => {
  const body = between(pressSource, "export function coinPressProps", "export function prefersReducedMotion");
  assert.equal(/setTimeout|transitionend|afterPlateSlide|afterGearSlide|afterPanelSlide|await /.test(body), false);
  const rule = css.match(/\.hp-coin:active > \.coin-face svg,[\s\S]*?\}/)?.[0] ?? "";
  assert.match(rule, /\.hp-coin\.is-pressing > \.coin-face svg/);
  assert.match(rule, /\.stack-download:active svg/);
  assert.match(rule, /\.stack-download\.is-pressing svg/);
  assert.match(rule, /transform:\s*translateY\(1\.5px\) scale\(0\.955\)/);
  assert.equal(rule.split("translateY").length - 1, 1, "one transform, so :active and the class do not stack");
  const phone = between(css, "A phone's Chromium applies :active after touchend", ".melt-stack {");
  assert.match(phone, /@media \(hover: none\), \(pointer: coarse\)/);
  assert.match(phone, /\.hp-coin:active:not\(\.is-pressing\) > \.coin-face svg/);
  assert.match(phone, /\.stack-download:active:not\(\.is-pressing\) > \.coin-face svg/);
  assert.match(phone, /transform:\s*none/);
  assert.equal(phone.includes("translateY(1.5px)"), false, "the touchend blip is not a second press");
});

test("the Info coin is not held by the plate slide or the gear slide", () => {
  const toggle = between(header, "function toggleInfo()", "return (");
  const button = between(header, "hp-coin assay-info", "ref={gearRef}");
  assert.match(button, /onClick=\{toggleInfo\}/);
  assert.match(header, /const infoPress = coinPressProps\(setInfoPointer\)/);
  assert.match(button, /\{\.\.\.infoPress\}/);
  assert.match(button, /infoPointer \? ` \$\{COIN_PRESS_CLASS\}`/);
  assert.equal(toggle.includes("setInfoPressed"), false);
  assert.equal(toggle.includes("setInfoPointer"), false);
  assert.equal(toggle.includes("coinPressProps"), false);
  assert.equal(toggle.includes("afterCoinPop("), false);
  assert.equal(/await |\.then\(/.test(toggle), false, "the press is not an awaited promise");
  assert.ok(toggle.indexOf("setInfoOpen(true)") < toggle.indexOf("afterPlateSlide"), "the plate opens on its own");
  assert.ok(toggle.indexOf("afterPlateSlide") < toggle.indexOf("afterGearSlide"));
  const plateDone = toggle.slice(toggle.indexOf("afterPlateSlide"));
  const gearDone = toggle.slice(toggle.indexOf("afterGearSlide"));
  assert.equal(plateDone.includes("setInfoPressed"), false);
  assert.equal(gearDone.includes("setInfoPressed"), false, "transitionend does not release the Info coin, because it was never held");
  assert.match(toggle, /if \(reduce\)/);
  assert.match(toggle, /setPlateDocked\(true\)/);
  assert.match(toggle, /setGearStowed\(true\)/);
});

test("the Download coin is not held by the panel slide or the file download", () => {
  const toggle = between(table, "function toggleDownload()", "function downloadStack");
  const close = between(table, "function closeExport()", "function toggleDownload()");
  const pick = between(table, "function downloadStack", "function pinReorderScroll");
  const button = between(table, "ref={downloadCoin}", "<DownloadList");
  assert.match(button, /onClick=\{toggleDownload\}/);
  assert.match(table, /const downloadPress = coinPressProps\(setDownloadPointer\)/);
  assert.match(button, /\{\.\.\.downloadPress\}/);
  assert.match(button, /downloadPointer \? ` \$\{COIN_PRESS_CLASS\}`/);
  assert.equal(button.includes("setDownloadPressed"), false);
  assert.equal(toggle.includes("setDownloadPointer"), false);
  for (const part of [toggle, close, pick]) {
    assert.equal(part.includes("setDownloadPressed"), false);
    assert.equal(part.includes("is-pressing"), false);
    assert.equal(part.includes("afterCoinPop("), false);
    assert.equal(/await |\.then\(/.test(part), false);
  }
  assert.ok(toggle.indexOf("showDownloadLook()") < toggle.indexOf("setExportOpen(true)"));
  assert.ok(toggle.indexOf("setExportOpen(true)") < toggle.indexOf("afterPanelSlide"), "the panel opens without waiting for the coin");
  const dock = toggle.slice(toggle.indexOf("afterPanelSlide"));
  assert.match(dock, /settlePush\(true\)/);
  assert.equal(dock.includes("Pressed"), false, "transitionend settles the panel and does not release the coin");
  assert.ok(close.indexOf("afterPanelSlide") < close.lastIndexOf("setExportOpen(false)"));
  assert.equal(close.slice(close.indexOf("afterPanelSlide")).includes("Pressed"), false);
  assert.match(pick, /link\.click\(\)/);
  assert.ok(pick.indexOf("link.click()") < pick.indexOf("closeExport()"), "the file starts, then the panel leaves");
  assert.match(pick, /hideDownloadLook\(\)/);
  assert.match(toggle, /if \(reduce\)/);
  assert.match(close, /prefersReducedMotion\(\)/);
});

test("the Settings press springs back on pointer-up and does not wait for a panel", () => {
  const button = between(header, "ref={gearRef}", 'id="hp-gear"');
  assert.match(button, /aria-label="Settings"/);
  assert.match(button, /onClick=\{\(\) => setGearOpen\(\(open\) => !open\)\}/);
  assert.match(button, /coinPressProps\(setSettingsPointer\)/);
  assert.match(button, /gearPressed \|\| settingsPointer \? ` \$\{COIN_PRESS_CLASS\}`/);
  assert.equal(/afterGearSlide|afterPlateSlide|transitionend|setTimeout|await /.test(button), false);
  assert.equal(button.includes("setGearPressed"), false, "a Settings press does not sink the coin past pointer-up");
  assert.equal(button.includes("setSettingsPointer("), false, "the click does not set the pointer class");
  const toggle = between(header, "function toggleInfo()", "return (");
  assert.equal(toggle.includes("setGearOpen"), false, "the Info plate does not toggle Settings");
  assert.ok(
    toggle.indexOf("setGearPressed(true)") > toggle.indexOf("afterPlateSlide"),
    "the sunk face during the stow is the gear's own slide, not a Settings press",
  );
});

test("press depth, the 10ms tick, and the logo coin stay as they are", () => {
  const press = css.slice(css.indexOf(".hp-coin:active > .coin-face svg"), css.indexOf(".hp-coin:active .r8-face"));
  assert.match(press, /translateY\(1\.5px\) scale\(0\.955\)/);
  assert.match(press, /transition-duration:\s*60ms/);
  assert.equal(press.includes("transition-delay"), false, "the spring is not postponed");
  assert.match(press, /\.stack-download:active svg/);
  assert.match(press, /\.hp-coin:active > \.coin-enamel svg/);
  const spring = css.match(/\.hp-coin > \.coin-face svg,\s*\.hp-coin > \.coin-enamel svg,\s*\.stack-download svg \{[^}]*\}/)?.[0] ?? "";
  assert.match(spring, /transform 140ms cubic-bezier\(0\.3, 1\.7, 0\.5, 1\)/);
  assert.equal(spring.includes("transition-delay"), false);
  assert.equal(HAPTIC_PRESS_MS, 10);
  assert.match(haptics, /export const HAPTIC_PRESS_MS = 10/);
  assert.match(haptics, /if \(directCoin\(event\.target\)\) hapticPressTick\(\)/);
  assert.match(haptics, /closest\("\.hp-coin, \.stack-download, \.hp-logo-coin"\)/);
  const logo = between(header, 'className="hp-logo-coin"', "pack-ice-ring is-info");
  assert.equal(logo.includes("onClick"), false);
  assert.equal(logo.includes("is-pressing"), false);
  assert.equal(logo.includes("coinPressProps"), false);
  assert.equal((INSTANT_POP_COINS as readonly string[]).includes("logo"), false);
});

test("reduced motion zeroes the coin SVG transform and filter transition in every state", () => {
  const blocks = css.split("@media (prefers-reduced-motion: reduce)");
  const snap = blocks.find((block) => block.includes(".hp-coin svg") && block.includes("transition: none !important"));
  assert.ok(snap, "a reduced-motion rule covers the coin SVGs");
  for (const selector of [
    ".hp-coin svg",
    ".hp-coin > .coin-face svg",
    ".hp-coin > .coin-enamel svg",
    ".hp-coin:active > .coin-face svg",
    ".hp-coin.is-pressing > .coin-face svg",
    ".hp-coin:active > .coin-enamel svg",
    ".hp-coin.is-pressing > .coin-enamel svg",
    ".hp-coin:active:not(.is-pressing) > .coin-face svg",
    ".hp-coin:active:not(.is-pressing) > .coin-enamel svg",
    ".stack-download svg",
    ".stack-download:active svg",
    ".stack-download.is-pressing svg",
    ".stack-download:active:not(.is-pressing) > .coin-face svg",
    ".stack-download:active:not(.is-pressing) .coin-enamel svg",
    ".assay-info svg",
    ".assay-info.is-raised:not(.is-pressing):not(:active) > .coin-face svg",
    ".assay-info.is-raised:not(.is-pressing):not(:active) > .coin-enamel svg",
    ".hp-settings svg",
    ".hp-settings.is-raised:not(.is-pressing):not(:active) > .coin-face svg",
    ".hp-settings.is-raised:not(.is-pressing):not(:active) > .coin-enamel svg",
    ".stack-download.is-raised:not(.is-pressing):not(:active) > .coin-face svg",
    ".assay-info[aria-expanded=\"true\"]:not(.is-raised):not(.is-pressing):not(:active) > .coin-face svg",
    ".stack-download.is-ice:not(.is-raised):not(.is-pressing):not(:active) > .coin-face svg",
  ]) {
    assert.ok(snap.includes(selector), selector);
  }
  assert.match(snap, /transition:\s*none !important/);
  const spring = css.match(/\.hp-coin > \.coin-face svg,\s*\.hp-coin > \.coin-enamel svg,\s*\.stack-download svg \{[^}]*\}/)?.[0] ?? "";
  assert.match(spring, /transform 140ms cubic-bezier\(0\.3, 1\.7, 0\.5, 1\)/);
  assert.match(spring, /filter 140ms cubic-bezier\(0\.3, 1\.7, 0\.5, 1\)/);
});

test("a panel that is still moving does not keep any of the three coins down", () => {
  const coins: InstantPopCoin[] = ["info", "download", "settings"];
  const stillMoving = coins.map((coin) => coinFaceSunk(coin, "panel") || coinFaceSunk(coin, "dialog") || coinFaceSunk(coin, "download"));
  assert.deepEqual(stillMoving, [false, false, false]);
  const pressed = coins.map((coin) => coinFaceSunk(coin, "pointerdown"));
  assert.deepEqual(pressed, [true, true, true]);
  const released = coins.map((coin) => coinFaceSunk(coin, "pointerup"));
  assert.deepEqual(released, [false, false, false]);
});
