import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { PLAQUE_RX, PLAQUE_RY, PLAQUE_W } from "@/lib/header-plate";
import { GEAR_SLIDE_MS, PLATE_SLIDE_MS, archTop, infoPlateSvg, plateNotchPoints, plateOutline } from "@/lib/info-plate";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const header = readFileSync(new URL("../components/header-nameplate.tsx", import.meta.url), "utf8");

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
  assert.equal(PLATE_SLIDE_MS, 350);
  assert.equal(GEAR_SLIDE_MS, 250);
  assert.match(css, /\.info-plate \{[^}]*z-index:\s*7/);
  assert.match(css, /\.info-plate \{[^}]*transform:\s*translateY\(110%\)/);
  assert.match(css, /\.info-plate \{[^}]*transition:\s*transform 350ms ease-in/);
  assert.match(css, /\.info-plate\.is-docked \{[^}]*transition:\s*transform 350ms ease-out/);
  assert.match(css, /\.info-plate\.is-docked \{[^}]*transform:\s*translateY\(0\)/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{[\s\S]*?\.info-plate,[\s\S]*?transition:\s*none/);
  assert.match(css, /\.hp-coin \{[^}]*z-index:\s*6/);
  assert.match(css, /\.hp-crest \.hp-coin\.hp-settings \{[^}]*transition:\s*transform 250ms cubic-bezier/);
  assert.match(css, /\.hp-crest \.hp-coin\.hp-settings\.is-stowed \{[^}]*transform:\s*translateY\(46px\)/);
  assert.equal(/\.hp-settings[^{]*\{[^}]*[^-\w]opacity/.test(css), false, "it slides behind, it does not fade");
  assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.hp-crest \.hp-coin\.hp-settings \{\s*transition:\s*none/);
  const open = header.slice(header.indexOf("if (!openRef.current)"), header.indexOf("openRef.current = false"));
  assert.ok(open.indexOf("setInfoOpen(true)") < open.indexOf("setPlateDocked(true)"), "the plate mounts first");
  assert.ok(open.indexOf("setPlateDocked(true)") < open.indexOf("setGearStowed(true)"), "it docks, then the gear sinks");
  const docked = open.slice(open.indexOf("afterPlateSlide"));
  assert.ok(docked.startsWith("afterPlateSlide"), "the plate docks, then the gear sinks");
  assert.ok(docked.indexOf("setGearPressed(true)") < docked.indexOf("setGearStowed(true)"));
  const gearDone = docked.slice(docked.indexOf("afterGearSlide"));
  assert.ok(gearDone.indexOf("setGearPressed(false)") < gearDone.indexOf("infoBusy.current = false"));
  assert.ok(docked.indexOf("afterGearSlide") < docked.indexOf("setGearPressed(false)"), "the gear pops when its slide ends");
  assert.equal(open.includes("setInfoPressed"), false, "the Info coin is not held for the plate or the gear");
  const close = header.slice(header.indexOf("openRef.current = false"));
  assert.ok(close.indexOf("setGearStowed(false)") < close.indexOf("setPlateDocked(false)"), "the gear comes back first");
  assert.ok(
    close.indexOf("setPlateDocked(false)") < close.lastIndexOf("setInfoOpen(false)"),
    "then the plate slides off and unmounts",
  );
  const gearBack = close.slice(close.indexOf("afterGearSlide"));
  assert.ok(gearBack.indexOf("setGearPressed(false)") < gearBack.indexOf("setPlateDocked(false)"));
  assert.ok(
    gearBack.indexOf("afterPlateSlide") < gearBack.indexOf("infoBusy.current = false"),
    "taps return after the plate retracts",
  );
  assert.equal(close.includes("setInfoPressed"), false, "closing does not hold the Info coin");
  assert.equal(header.includes("infoPressed"), false, "the Info coin has no pressed state tied to the plate");
  assert.equal(header.includes("afterCoinPop("), false);
  assert.match(header, /if \(infoBusy\.current\) return;/);
  assert.equal(header.includes("data-info-plate"), false);
  assert.equal(header.includes("infoPlate"), false);
});

test("Info keeps is-raised until the plate close ends, and Settings until the glow fade ends", () => {
  const close = header.slice(header.indexOf("openRef.current = false"));
  const animated = close.slice(close.indexOf("setGearPressed(true)"));
  assert.ok(animated.indexOf("afterPlateSlide") < animated.indexOf("setInfoRaised(false)"), "the rim stays through the plate close");
  const plateDone = animated.slice(animated.indexOf("afterPlateSlide"));
  assert.ok(plateDone.indexOf("setInfoOpen(false)") < plateDone.indexOf("setInfoRaised(false)"));
  assert.match(plateDone, /infoRaiseGen\.current !== closeGen \|\| openRef\.current/);
  const reduce = close.slice(close.indexOf("if (reduce)"), close.indexOf("setGearPressed(true)"));
  assert.ok(reduce.indexOf("setInfoRaised(false)") < reduce.indexOf("setInfoOpen(false)"), "reduced motion snaps the rim off");
  assert.match(header, /const GLOW_FADE_MS = 350/);
  assert.match(header, /const GLOW_FALLBACK_MS = GLOW_FADE_MS \+ 600/);
  assert.match(header, /transition\.propertyName === "opacity"/);
  assert.match(header, /addEventListener\("transitionend"/);
  assert.match(header, /settingsRaiseGen\.current !== gen/);
  assert.match(header, /\$\{settingsRaised \? " is-raised" : ""\}/);
  assert.equal(header.includes('gearOpen ? " is-raised"'), false);
});

test("the Download close crossfades the socket and the raised rims tint toward the plate", () => {
  assert.match(css, /@property --dl-cover \{[^}]*syntax:\s*"<number>"/);
  assert.match(css, /\.split-stack-head:has\(\.stack-download\.is-raised\) \{\s*--dl-cover:\s*1;\s*transition:\s*--dl-cover 350ms ease-out;/);
  assert.match(css, /\.split-stack-head:has\(\.stack-download\.is-raised\) > \.dl-glow-top \{\s*opacity:\s*1;/);
  assert.match(css, /\.split-stack-head > \.dl-glow-top \{\s*background:\s*var\(--dl-glow-soft\)/);
  assert.match(css, /\.split-stack-head\.is-dropped::before \{[^}]*rgba\(0, 0, 0, var\(--dl-cover\)\)/);
  assert.match(css, /\.split-stack-head\.is-dropped::after \{[^}]*calc\(1 - var\(--dl-cover\)\)/);
  assert.equal(/\.split-stack-head::before \{[^}]*--dl-cover/.test(css), false, "the brass cover stays on the open plate");
  assert.match(css, /\.assay-info\.is-raised:not\(\.is-pressing\):not\(:active\) \.r8-edge \{ stroke: #2a1a06; stroke-opacity: 0\.55; stroke-width: 0\.5px; \}/);
  assert.match(css, /\.assay-info\.is-raised linearGradient\[id\^="hp-info"\]\[id\$="rim"\] stop:nth-of-type\(1\) \{ stop-color: #fae9b2; \}/);
  assert.match(css, /\.stack-download\.is-raised linearGradient\[id\^="stack-down"\]\[id\$="r8edge"\] stop:nth-of-type\(3\) \{ stop-color: #f5dfa2; \}/);
  assert.equal(css.includes('.hp-settings.is-raised linearGradient'), false, "Settings keeps its own rim");
  assert.match(
    css,
    /prefers-reduced-motion: reduce\) \{\s*\.assay-info linearGradient\[id\^="hp-info"\]\[id\$="rim"\] stop,[\s\S]*?transition:\s*none;\s*\}/,
  );
  assert.match(css, /\.split-stack-head,\s*\.split-stack-head:has\(\.stack-download\.is-raised\) \{\s*transition:\s*none !important;/);
});

test("only the Info coin closes the manual; it sits above the plate and the gear can't be pressed", () => {
  assert.match(css, /\.hp-crest\.is-info-open \.assay-info \{[^}]*z-index:\s*8/);
  assert.match(header, /disabled=\{infoOpen\}/);
  assert.match(css, /\.hp-settings:disabled \{[^}]*pointer-events:\s*none/);
  assert.equal(/pointerdown|mousedown|touchstart/.test(header), false);
});
