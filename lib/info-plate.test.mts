import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { PLAQUE_RX, PLAQUE_RY, PLAQUE_W } from "@/lib/header-plate";
import { GEAR_SLIDE_MS, PLATE_SLIDE_MS, archTop, infoPlateSvg, plateNotchPoints, plateOutline } from "@/lib/info-plate";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const header = readFileSync(new URL("../components/header-nameplate.tsx", import.meta.url), "utf8");
const lever = readFileSync(new URL("../components/lever.tsx", import.meta.url), "utf8");

test("the plate's top is the nameplate's own arch, drawn with the same ellipse arcs", () => {
  const d = plateOutline(600);
  assert.ok(d.startsWith(`M0 586L0 ${PLAQUE_RY}A${PLAQUE_RX} ${PLAQUE_RY} 0 0 1 `));
  assert.match(d, new RegExp(`A${PLAQUE_RX} ${PLAQUE_RY} 0 0 1 ${PLAQUE_W} ${PLAQUE_RY}L${PLAQUE_W} 586`));
  assert.equal(archTop(0), PLAQUE_RY);
  assert.equal(archTop(PLAQUE_W), PLAQUE_RY);
  assert.equal(archTop(163), 0);
});

test("the Info notch and the logo notch are cut; the gear side has no ear and no notch", () => {
  const { info, i0, i1, l0, l1 } = plateNotchPoints();
  for (const [x, y] of [i0, i1, l0, l1]) assert.ok(Math.abs(archTop(x) - y) < 0.01);
  assert.ok(i0[0] < info.cx && i1[0] > info.cx);
  const arcs = plateOutline(600).match(/A/g) ?? [];
  assert.equal(arcs.length, 7, "3 arch arcs, 2 notch arcs, 2 base corners");
  assert.ok(l1[0] < PLAQUE_W - 56, "nothing is cut past the logo notch on the gear side");
});

test("the rim is the same bands all the way round", () => {
  const svg = infoPlateSvg(600);
  assert.match(svg, /clip-path/);
  assert.equal(/linearGradient|radialGradient/.test(svg), false, "no gradient, so no light dip mid-plate");
});

test("the plate slides up from the bottom and docks, then the gear slides down behind it", () => {
  assert.equal(PLATE_SLIDE_MS, 200);
  assert.equal(GEAR_SLIDE_MS, 250);
  assert.match(css, /\.info-plate \{[^}]*z-index:\s*7/);
  assert.match(css, /\.info-plate \{[^}]*transform:\s*translateY\(110%\)/);
  assert.match(css, /\.info-plate \{[^}]*transition:\s*transform 200ms cubic-bezier/);
  assert.match(css, /\.info-plate\.is-docked \{[^}]*transform:\s*translateY\(0\)/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{[\s\S]*?\.info-plate \{[^}]*transition:\s*none/);
  assert.match(css, /\.hp-coin \{[^}]*z-index:\s*6/);
  assert.match(css, /\.hp-crest \.hp-coin\.hp-settings \{[^}]*transition:\s*transform 250ms cubic-bezier/);
  assert.match(css, /\.hp-crest \.hp-coin\.hp-settings\.is-stowed \{[^}]*transform:\s*translateY\(46px\)/);
  assert.equal(/\.hp-settings[^{]*\{[^}]*opacity/.test(css), false, "it slides behind, it does not fade");
  assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.hp-crest \.hp-coin\.hp-settings \{\s*transition:\s*none/);
  const open = header.slice(header.indexOf("if (!openRef.current)"), header.indexOf("openRef.current = false"));
  assert.ok(open.indexOf("setInfoOpen(true)") < open.indexOf("plate(true)"), "the plate mounts first");
  assert.ok(open.indexOf("plate(true)") < open.indexOf("setGearStowed(true)"), "it docks, then the gear sinks");
  const docked = open.slice(open.indexOf("afterPlateSlide"));
  assert.ok(docked.startsWith("afterPlateSlide"), "Info pops when the plate docks");
  assert.ok(docked.indexOf("setInfoPressed(false)") < docked.indexOf("setGearPressed(true)"));
  assert.ok(docked.indexOf("setGearPressed(true)") < docked.indexOf("setGearStowed(true)"));
  assert.ok(docked.indexOf("afterGearSlide") < docked.indexOf("setGearPressed(false)"), "the gear pops when its slide ends");
  const close = header.slice(header.indexOf("openRef.current = false"));
  assert.ok(close.indexOf("setGearStowed(false)") < close.indexOf("plate(false)"), "the gear comes back first");
  assert.ok(
    close.indexOf("plate(false)") < close.lastIndexOf("setInfoOpen(false)"),
    "then the plate slides off and unmounts",
  );
  const gearBack = close.slice(close.indexOf("afterGearSlide"));
  assert.ok(gearBack.indexOf("setGearPressed(false)") < gearBack.indexOf("plate(false)"));
  assert.ok(gearBack.indexOf("afterPlateSlide") < gearBack.indexOf("setInfoPressed(false)"), "Info pops when the plate retracts");
  assert.ok(
    header.indexOf("setInfoPressed(true)") < header.indexOf("setInfoOpen(true)"),
    "the press locks as the slide starts",
  );
  assert.equal(header.includes("afterCoinPop("), false);
  assert.match(header, /if \(infoBusy\.current\) return;/);
});

test("only the Info coin closes the manual; it sits above the plate and the gear can't be pressed", () => {
  assert.match(css, /\.hp-crest\.is-info-open \.assay-info \{[^}]*z-index:\s*8/);
  assert.match(header, /disabled=\{infoOpen\}/);
  assert.match(css, /\.hp-settings:disabled \{[^}]*pointer-events:\s*none/);
  assert.equal(/pointerdown|mousedown|touchstart/.test(header), false);
});

test("the PULL lever fades with the Info plate and cannot be tapped while it is gone", () => {
  assert.match(
    css,
    /\.pull-rig,\s*\.pull-handle \{[^}]*transition:\s*opacity 200ms cubic-bezier\(0\.22, 0\.78, 0\.32, 1\.07\)/,
  );
  assert.match(css, /html\[data-info-plate="open"\] \.pull-rig,\s*html\[data-info-plate="open"\] \.pull-handle \{[^}]*opacity:\s*0/);
  assert.match(css, /html\[data-info-plate="open"\] \.pull-ball::before \{[^}]*pointer-events:\s*none/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{[\s\S]*?\.pull-rig,\s*\.pull-handle \{[^}]*transition:\s*none/);
  assert.match(header, /dataset\.infoPlate = "open"/);
  assert.match(header, /delete document\.documentElement\.dataset\.infoPlate/);
  assert.match(lever, /inert=\{infoHidden \? true : undefined\}/);
  assert.match(lever, /aria-hidden=\{infoHidden \|\| undefined\}/);
});
