import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { HAPTIC_PRESS_MS } from "@/lib/haptics";
import {
  INSTANT_POP_COINS,
  coinFaceSunk,
  type CoinPressPhase,
  type InstantPopCoin,
} from "@/lib/coin-press";

const header = readFileSync(new URL("../components/header-nameplate.tsx", import.meta.url), "utf8");
const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const haptics = readFileSync(new URL("./haptics.ts", import.meta.url), "utf8");

const RELEASED: readonly CoinPressPhase[] = ["pointerup", "panel", "dialog", "download"];

function between(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `${start} .. ${end}`);
  return source.slice(from, to);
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

test("the Info coin is not held by the plate slide or the gear slide", () => {
  const toggle = between(header, "function toggleInfo()", "return (");
  const button = between(header, 'className="hp-coin assay-info"', "ref={gearRef}");
  assert.match(button, /onClick=\{toggleInfo\}/);
  assert.equal(button.includes("is-pressing"), false);
  assert.equal(toggle.includes("setInfoPressed"), false);
  assert.equal(toggle.includes("is-pressing"), false);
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
  assert.equal(button.includes("is-pressing"), false);
  assert.equal(button.includes("Pressed"), false);
  for (const part of [toggle, close, pick]) {
    assert.equal(part.includes("setDownloadPressed"), false);
    assert.equal(part.includes("is-pressing"), false);
    assert.equal(part.includes("afterCoinPop("), false);
    assert.equal(/await |\.then\(/.test(part), false);
  }
  assert.ok(toggle.indexOf("setIceOn(opening)") < toggle.indexOf("setExportOpen(true)"));
  assert.ok(toggle.indexOf("setExportOpen(true)") < toggle.indexOf("afterPanelSlide"), "the panel opens without waiting for the coin");
  const dock = toggle.slice(toggle.indexOf("afterPanelSlide"));
  assert.match(dock, /settlePush\(true\)/);
  assert.equal(dock.includes("Pressed"), false, "transitionend settles the panel and does not release the coin");
  assert.ok(close.indexOf("afterPanelSlide") < close.lastIndexOf("setExportOpen(false)"));
  assert.equal(close.slice(close.indexOf("afterPanelSlide")).includes("Pressed"), false);
  assert.match(pick, /link\.click\(\)/);
  assert.ok(pick.indexOf("link.click()") < pick.indexOf("closeExport()"), "the file starts, then the panel leaves");
  assert.match(pick, /setIceOn\(false\)/);
  assert.match(toggle, /if \(reduce\)/);
  assert.match(close, /prefersReducedMotion\(\)/);
});

test("the Settings press springs back on pointer-up and does not wait for a panel", () => {
  const button = between(header, "ref={gearRef}", 'id="hp-gear"');
  assert.match(button, /aria-label="Settings"/);
  assert.match(button, /onClick=\{\(\) => setGearOpen\(\(open\) => !open\)\}/);
  assert.equal(/afterGearSlide|afterPlateSlide|transitionend|setTimeout|await /.test(button), false);
  assert.equal(button.includes("setGearPressed"), false, "a Settings press does not sink the coin past pointer-up");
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
  assert.equal((INSTANT_POP_COINS as readonly string[]).includes("logo"), false);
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
