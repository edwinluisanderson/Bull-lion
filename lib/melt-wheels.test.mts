import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { createReelEngine } from "@/components/reel";
import { REEL_SPEED_CAP } from "@/lib/drum";
import { formatWholeDollars } from "@/lib/format";
import { meltValue, usdPerTroyOunce } from "@/lib/value";
import {
  CABINET_RING_PX,
  CENT_INSERT_AT,
  CENT_MARK,
  CENT_WHEEL_STRIP,
  DIGIT_SPIN_START,
  FREE_SPIN_GEAR,
  FREE_SPIN_ONES_FACES_PER_S,
  MELT_BEZEL_PAD_X_PX,
  MELT_PLATE_PAD_TRIM_PX,
  MELT_STACK_TRIM_PX,
  MELT_WHEEL_CH,
  MELT_WHEEL_FONT_REM,
  MELT_WHEEL_HEIGHT_EM,
  MELT_WHEEL_BILLION_CUTOFF,
  MELT_WHEEL_MAX,
  MELT_WHEEL_SIDE_EM,
  ODOMETER_STRIP,
  OVERSHOOT_EM,
  STAGGER_MS,
  WHEEL_COUNT,
  WHEEL_STEP_DEG,
  advanceFreeSpin,
  advanceMeltWheels,
  clampMeltDollars,
  createMeltWheelRun,
  dominoLock,
  dominoShown,
  fittedMeltFontPx,
  freeSpinFacesPerSec,
  isMeltDigit,
  layoutWheels,
  nearestMeltCents,
  legacyMeltFontPx,
  meltBezelContentPx,
  meltCruise,
  meltPlatePadPx,
  meltPlateRounded,
  meltRowPx,
  meltStackMarginPx,
  meltWheelEm,
  meltWheelFace,
  meltWheelLabel,
  meltWheelMotion,
  odometerCell,
  odometerNeighbours,
  wheelCell,
  wheelDurationMs,
  wheelRivetGapPx,
  wheelStaggerMs,
  wheelStrip,
  wrapFreeSpin,
} from "@/lib/melt-wheels";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
const readout = readFileSync(new URL("../components/readout.tsx", import.meta.url), "utf8");
const wheels = readFileSync(new URL("../components/wheel-readout.tsx", import.meta.url), "utf8");

test("melt under a dollar shows exact cents and the last wheel lands on the cent sign", () => {
  const copper = meltValue(usdPerTroyOunce(5.315, "lb"), 50, 1);
  assert.equal(nearestMeltCents(copper), 59);
  const fifty = meltWheelFace(copper);
  assert.equal(fifty.text, "59¢");
  assert.equal(fifty.bulb, false);
  assert.equal(fifty.rounded, false);
  assert.equal(fifty.wheels.at(-1), CENT_MARK);
  assert.equal(fifty.wheels.at(-2), "9");
  assert.equal(fifty.wheels.at(-3), "5");
  assert.equal(fifty.wheels.includes("$"), false);
  assert.equal(fifty.wheels.filter((glyph) => glyph !== "").join(""), "59¢");

  const nickel = meltWheelFace(0.05);
  assert.equal(nickel.text, "5¢");
  assert.equal(nickel.wheels.at(-1), CENT_MARK);
  assert.equal(nickel.wheels.at(-2), "5");
  assert.equal(nickel.wheels.at(-3), "");

  const ninetyNine = meltWheelFace(0.994);
  assert.equal(ninetyNine.text, "99¢");
  assert.equal(ninetyNine.wheels.at(-1), CENT_MARK);
  assert.equal(ninetyNine.wheels.at(-2), "9");
  assert.equal(ninetyNine.wheels.at(-3), "9");

  const dollar = meltWheelFace(0.996);
  assert.equal(dollar.text, "$1");
  assert.equal(dollar.wheels.at(-1), "1");
  assert.equal(dollar.wheels.includes(CENT_MARK), false);
  assert.deepEqual(dollar.wheels, layoutWheels("$1"));
  assert.equal(meltWheelFace(1).text, "$1");
  assert.equal(meltWheelFace(0.999).text, "$1");
  assert.equal(meltWheelFace(1.49).text, "$1");
  assert.equal(meltWheelFace(1.5).text, "$2");

  const dust = meltWheelFace(0.004);
  assert.equal(nearestMeltCents(0.004), 0);
  assert.equal(dust.text, "0¢");
  assert.equal(dust.wheels.at(-1), CENT_MARK);
  assert.equal(dust.wheels.at(-2), "0");
  assert.equal(dust.wheels.at(-3), "");

  assert.equal(nearestMeltCents(0.594), 59);
  assert.equal(meltWheelFace(0.594).text, "59¢");
  assert.equal(nearestMeltCents(0.595), 60);
  assert.equal(meltWheelFace(0.595).text, "60¢");
  assert.equal(meltWheelFace(0.054).text, "5¢");
  assert.equal(meltWheelFace(0.055).text, "6¢");
  assert.equal(isMeltDigit(CENT_MARK), false);

  const held = createMeltWheelRun("59¢");
  const spinning = advanceMeltWheels(held, "free", "59¢");
  assert.equal(spinning.glyphs.at(-1), CENT_MARK);
  assert.equal(spinning.spinning.at(-1), false);
  assert.equal(spinning.spinning.at(-2), true);
});

test("the cent card sits after 9 on the last wheel and uses the digit face", () => {
  const nine = DIGIT_SPIN_START + 9;
  assert.equal(CENT_INSERT_AT, nine + 1);
  assert.equal(ODOMETER_STRIP[nine], "9");
  assert.equal(ODOMETER_STRIP[nine + 1], "0");
  assert.equal(CENT_WHEEL_STRIP[nine - 1], "8");
  assert.equal(CENT_WHEEL_STRIP[nine], "9");
  assert.equal(CENT_WHEEL_STRIP[nine + 1], CENT_MARK);
  assert.equal(CENT_WHEEL_STRIP[nine + 2], "");
  assert.equal(wheelStrip(WHEEL_COUNT - 1), CENT_WHEEL_STRIP);
  assert.equal(wheelStrip(0), ODOMETER_STRIP);
  assert.equal(wheelCell(CENT_MARK, WHEEL_COUNT - 1), nine + 1);
  assert.equal(wheelCell("9", WHEEL_COUNT - 1), nine);
  assert.equal(wheelCell("9", 0), odometerCell("9"));
  for (const glyph of [".", "K", "M", "B", "R"]) {
    assert.equal(CENT_WHEEL_STRIP[wheelCell(glyph, WHEEL_COUNT - 1)], glyph);
  }
  assert.equal(wheelCell("", WHEEL_COUNT - 1), odometerCell(""));

  assert.match(layout, /IBM_Plex_Mono/);
  assert.match(layout, /variable:\s*"--font-readout"/);
  assert.match(css, /\.melt-wheels \{[^}]*font-family:\s*var\(--font-readout\)/);
  assert.match(css, /\.melt-wheels \{[^}]*font-size:\s*1\.62rem/);
  assert.match(css, /\.melt-nx-glow \{[^}]*text-shadow:/);
  assert.match(wheels, /className="melt-glyph"/);
  assert.match(wheels, /wheelStrip\(slot\)/);
  assert.match(wheels, /strip\[nearest\]/);
  assert.equal(wheels.includes("cent-mark"), false);
});

test("a right-locked row of eleven wheels pads blanks on the left and keeps the ones wheel last", () => {
  assert.equal(WHEEL_COUNT, 11);
  assert.equal(MELT_WHEEL_MAX, 99_999_999);
  const small = layoutWheels("$189");
  assert.deepEqual(small, ["", "", "", "", "", "", "", "$", "1", "8", "9"]);
  assert.equal(small.at(-1), "9");

  const grouped = layoutWheels("$1,234");
  assert.deepEqual(grouped, ["", "", "", "", "", "$", "1", ",", "2", "3", "4"]);
  assert.equal(grouped.filter((char) => char === "$").length, 1);
  assert.equal(grouped.filter((char) => char === ",").length, 1);

  const millions = layoutWheels("$9,999,999");
  assert.equal(millions.length, 11);
  assert.deepEqual(millions, ["", "$", "9", ",", "9", "9", "9", ",", "9", "9", "9"]);

  const full = layoutWheels("$99,999,999");
  assert.equal(full.length, 11);
  assert.deepEqual(full, ["$", "9", "9", ",", "9", "9", "9", ",", "9", "9", "9"]);
  assert.equal(full.filter((char) => char === "").length, 0);

  const again = layoutWheels("$2");
  assert.deepEqual(again, ["", "", "", "", "", "", "", "", "", "$", "2"]);
  assert.equal(again.at(-1), "2");
  assert.equal(layoutWheels("$189").at(-1), "9");
});

test("eleven wheels show up to $99,999,999 and abbreviate past that on the drums", () => {
  assert.equal(clampMeltDollars(99_999_999), MELT_WHEEL_MAX);
  assert.equal(clampMeltDollars(99_999_999.4), MELT_WHEEL_MAX);
  assert.equal(clampMeltDollars(100_000_000), MELT_WHEEL_MAX);
  assert.equal(clampMeltDollars(12_345_678), 12_345_678);
  assert.equal(clampMeltDollars(-40), 0);

  assert.equal(meltPlateRounded(12_345_678), false);
  assert.equal(meltPlateRounded(99_999_999), false);
  assert.equal(meltPlateRounded(100_000_000), true);
  assert.equal(meltWheelLabel(12_345_678), "$12,345,678");
  assert.equal(meltWheelLabel(99_999_999), "$99,999,999");
  assert.equal(meltWheelLabel(18698), "$18,698");
  assert.equal(layoutWheels(meltWheelLabel(MELT_WHEEL_MAX)).join(""), "$99,999,999");
  assert.deepEqual(layoutWheels(meltWheelLabel(Number.NaN)), Array(WHEEL_COUNT).fill(""));

  const millions = meltWheelFace(100_000_000);
  assert.equal(millions.text, "$100.0M");
  assert.equal(millions.bulb, true);
  assert.equal(millions.rounded, true);
  assert.equal(millions.exact, "$100,000,000");
  assert.equal(millions.wheels.length, WHEEL_COUNT);
  assert.equal(millions.wheels.join(""), "$100.0M");
  assert.equal(millions.wheels.at(-1), "M");

  const billions = meltWheelFace(2_500_000_000);
  assert.equal(billions.text, "$2.5B");
  assert.equal(billions.bulb, true);
  assert.equal(billions.exact, formatWholeDollars(2_500_000_000));
  assert.ok(billions.wheels.includes("B"));
  assert.ok(billions.wheels.includes("."));

  const thousands = layoutWheels("$100.0K");
  assert.equal(thousands.length, WHEEL_COUNT);
  assert.equal(thousands.at(-1), "K");
  assert.equal(odometerCell("K"), ODOMETER_STRIP.indexOf("K"));
  assert.equal(odometerCell("M"), ODOMETER_STRIP.indexOf("M"));
  assert.equal(odometerCell("B"), ODOMETER_STRIP.indexOf("B"));
  assert.equal(odometerCell("."), ODOMETER_STRIP.indexOf("."));

  const over = meltWheelFace(1e21);
  assert.equal(over.text, "OVER");
  assert.equal(over.bulb, true);
  assert.equal(over.rounded, true);
  assert.equal(over.exact, formatWholeDollars(1e21));
  assert.deepEqual(over.wheels.filter((char) => char !== ""), ["O", "V", "E", "R"]);
  for (const glyph of ["O", "V", "E", "R"]) assert.equal(ODOMETER_STRIP[odometerCell(glyph)], glyph);
});

test("a trillion has no drum face, so $999.95B and above read OVER", () => {
  assert.equal(MELT_WHEEL_BILLION_CUTOFF, 999_950_000_000);
  assert.equal(meltWheelLabel(999_949_999_999), "$999.9B");
  assert.equal(meltWheelFace(999_949_999_999).bulb, true);
  for (const value of [999_950_000_000, 999_999_999_999, 1e15]) {
    const face = meltWheelFace(value);
    assert.equal(face.text, "OVER", String(value));
    assert.equal(face.bulb, true);
    assert.equal(face.rounded, true);
    assert.equal(face.exact, formatWholeDollars(value));
    assert.deepEqual(face.wheels.filter((char) => char !== ""), ["O", "V", "E", "R"]);
    assert.equal(face.wheels.join("").includes("T"), false);
  }
});

test("the pilot lamp stays mounted on the window seam and either tap opens the exact amount", () => {
  assert.equal(readout.includes("melt-overflow"), false);
  assert.match(readout, /<WheelReadout value=\{face\.text\} motion=\{motion\} \/>/);
  assert.match(readout, /<RoundedLight exact=\{face\.exact\} open=\{exactOpen\} lit=\{face\.bulb\} onToggle=\{toggleExact\} \/>/);
  assert.match(readout, /className="melt-exact-hit"/);
  assert.match(readout, /if \(!face\.bulb\) return/);
  assert.match(css, /\.melt-figure > \.rounded-light \{[^}]*position:\s*static/);
  assert.match(css, /\.melt-figure > \.rounded-light \{[^}]*width:\s*0/);
  assert.match(css, /\.melt-figure > \.rounded-light \{[^}]*height:\s*0/);
  assert.match(css, /\.melt-figure \.rounded-lamp \{[^}]*right:\s*3\.05px/);
  assert.match(css, /\.melt-figure \.rounded-lamp \{[^}]*top:\s*calc\(50% \+ 1\.125px\)/);
  assert.match(css, /\.melt-figure \.rounded-lamp \{[^}]*width:\s*12\.15px/);
  assert.match(css, /\.melt-figure \.rounded-lamp \{[^}]*height:\s*12\.15px/);
  assert.match(css, /\.melt-figure \.rounded-lamp \{[^}]*transform:\s*translate\(0, -50%\)/);
  assert.match(css, /\.melt-figure \.rounded-lamp::before \{[^}]*#120a04 0 70%, #1e1208 100%/);
  assert.match(css, /\.melt-figure \.rounded-lamp::before \{[^}]*inset 0\.4px 0\.5px 0\.8px rgba\(0, 0, 0, 0\.9\)/);
  assert.match(css, /\.melt-figure \.rounded-lamp\[data-lit="false"\]::after \{[^}]*#8a8094 0%, #5e5270 34%, #3f3450 68%, #221a30 100%/);
  assert.match(css, /\.melt-figure \.rounded-lamp\[data-lit="true"\]::after \{[^}]*#f1e0ff 0%, #b77cff 30%, #7a3fe0 64%, #3a1580 100%/);
  assert.match(css, /\.melt-figure \.rounded-exact \{[^}]*top:\s*calc\(var\(--nixie-glass-overlap\) \+ 38\.4px\)/);
  assert.match(css, /\.melt-figure \.rounded-exact \{[^}]*left:\s*calc\(var\(--nixie-glass-overlap\) \+ 10px\)/);
  assert.match(css, /\.melt-figure \.rounded-exact \{[^}]*pointer-events:\s*none/);
  assert.match(css, /\.melt-exact-hit \{[^}]*height:\s*calc\(4\.8rem - 12px\)/);
  assert.match(css, /\.rounded-lamp \{[^}]*border-radius:\s*50%/);
  assert.match(wheels, /data-testid="melt-wheels"/);
});

test("odometer neighbours put 9 above 0 and 0 below 9", () => {
  assert.equal(odometerNeighbours("0").above, "9");
  assert.equal(odometerNeighbours("0").below, "1");
  assert.equal(odometerNeighbours("9").below, "0");
  assert.equal(odometerNeighbours("9").above, "8");
  assert.equal(odometerNeighbours("5").above, "4");
  assert.equal(odometerNeighbours("5").below, "6");
  assert.equal(ODOMETER_STRIP[odometerCell("0") - 1], "9");
  assert.equal(ODOMETER_STRIP[odometerCell("9") + 1], "0");
  const neighbour = Math.cos((WHEEL_STEP_DEG * Math.PI) / 180);
  assert.ok(Math.abs(neighbour - 0.48) < 0.01, `neighbour scale ${neighbour}`);
});

test("wheels stagger from the right and a longer trip lasts longer", () => {
  assert.equal(STAGGER_MS, 55);
  assert.equal(OVERSHOOT_EM, 0.14);
  assert.equal(wheelStaggerMs(WHEEL_COUNT - 1), 0);
  assert.equal(wheelStaggerMs(WHEEL_COUNT - 2), STAGGER_MS);
  assert.equal(wheelStaggerMs(0), (WHEEL_COUNT - 1) * STAGGER_MS);
  for (let slot = 0; slot < WHEEL_COUNT - 1; slot += 1) {
    assert.ok(wheelStaggerMs(slot) > wheelStaggerMs(slot + 1));
  }
  assert.ok(wheelDurationMs(8) > wheelDurationMs(1));
  assert.equal(wheelDurationMs(0), 460);
});

test("the eleventh drum fits at 320 and 412 without shrinking the glyphs or meeting the rivets", () => {
  assert.equal(MELT_WHEEL_FONT_REM, 1.62);
  assert.equal(MELT_WHEEL_CH, 0.6);
  assert.equal(MELT_WHEEL_SIDE_EM, 0.14);
  assert.equal(MELT_WHEEL_HEIGHT_EM, 2.1);
  assert.equal(meltWheelEm(), 0.88);
  assert.equal(MELT_PLATE_PAD_TRIM_PX, 5);
  assert.equal(MELT_STACK_TRIM_PX, 2);
  assert.equal(MELT_BEZEL_PAD_X_PX, 5);
  assert.match(css, /\.melt-wheel \{[^}]*width:\s*1ch/);
  assert.match(css, /\.melt-wheel \{[^}]*height:\s*2\.1em/);
  assert.match(css, /\.melt-wheel \{[^}]*padding:\s*0 0\.14em/);
  assert.match(css, /\.melt-wheels \{[^}]*font-size:\s*1\.62rem/);
  assert.match(css, /font-size:\s*min\(1\.62rem, calc\(\(100cqi - 10px\) \/ 9\.68\)\)/);
  assert.match(css, /\.nameplate\.melt-plate \{[^}]*padding-left:\s*calc\(0\.6rem - 5px\)/);
  assert.match(css, /\.nameplate\.melt-plate \{[^}]*padding-right:\s*calc\(0\.6rem - 5px\)/);
  assert.match(css, /\.melt-stack \{[^}]*margin:\s*0\.35rem calc\(0\.9rem - 2px\) 0/);
  assert.match(css, /\.melt-wheels-bezel \{[^}]*padding-left:\s*5px/);
  assert.match(css, /\.melt-wheels-bezel \{[^}]*padding-right:\s*5px/);

  for (const viewport of [320, 360, 390, 412]) {
    for (const root of [16, 18, 20, 24]) {
      const font = fittedMeltFontPx(viewport, root);
      const legacy = legacyMeltFontPx(viewport, root);
      const content = meltBezelContentPx(viewport, root);
      assert.ok(font + 1e-6 >= legacy, `${viewport}px at ${root}px root shrank ${font} < ${legacy}`);
      assert.ok(meltRowPx(font) <= content + 0.05, `${viewport}/${root} row ${meltRowPx(font)} exceeds ${content}`);
      assert.ok(wheelRivetGapPx(viewport, root) > 2, `${viewport}/${root} rivet gap ${wheelRivetGapPx(viewport, root)}`);
      assert.ok(meltStackMarginPx(root) >= CABINET_RING_PX + 1, `${root}px stack margin meets the cabinet ring`);
      assert.ok(meltPlatePadPx(root) > 0);
    }
  }
});

test("a fast flick or lever pull frees the drums and a slow drag keeps the live price", () => {
  assert.equal(meltWheelMotion([{ moving: false, cruising: false }]), "idle");
  assert.equal(meltWheelMotion([{ moving: true, cruising: false }]), "track");
  assert.equal(meltWheelMotion([{ moving: true, cruising: true }]), "free");
  assert.equal(
    meltWheelMotion([
      { moving: true, cruising: false },
      { moving: true, cruising: true },
    ]),
    "free",
  );
  assert.equal(meltCruise({ phase: "drag", armed: true }), false);
  assert.equal(meltCruise({ phase: "idle", armed: true }), false);
  assert.equal(meltCruise({ phase: "coast", armed: false }), false);
  assert.equal(meltCruise({ phase: "coast", armed: true }), true);
  assert.equal(meltCruise({ phase: "script", armed: true }), true);
  assert.equal(meltCruise({ phase: "snap", armed: true }), true);

  let run = createMeltWheelRun("$189");
  run = advanceMeltWheels(run, "track", "$190");
  assert.deepEqual(run.glyphs, layoutWheels("$190"));
  assert.ok(run.spinning.every((flag) => !flag));

  run = advanceMeltWheels(run, "track", "$2,500");
  assert.deepEqual(run.glyphs, layoutWheels("$2,500"));

  const before = run.glyphs.slice();
  run = advanceMeltWheels(run, "free", "$9,999");
  assert.deepEqual(run.glyphs, before);
  assert.equal(run.spinning.at(-1), true);
  assert.equal(isMeltDigit(before.at(-1) ?? ""), true);
  assert.ok(run.spinning.every((flag, index) => flag === isMeltDigit(before[index] ?? "")));
  assert.equal(run.spinning[0], false);

  const frozen = run;
  run = advanceMeltWheels(run, "free", "$99,999,999");
  assert.equal(run, frozen);

  run = advanceMeltWheels(run, "idle", "$12,345,678");
  assert.deepEqual(run.glyphs, layoutWheels("$12,345,678"));
  assert.ok(run.spinning.every((flag) => !flag));
  assert.equal(run.glyphs.filter((glyph) => glyph !== "").length, "$12,345,678".length);

  const wide = run.glyphs.slice();
  run = advanceMeltWheels(run, "free", "$1");
  run = advanceMeltWheels(run, "idle", "$2");
  assert.deepEqual(run.glyphs, layoutWheels("$2"));
  assert.ok(run.glyphs.filter((glyph) => glyph === "").length > wide.filter((glyph) => glyph === "").length);
});

test("free-spin gears down toward the left and the domino lock overshoots onto the price", () => {
  assert.equal(FREE_SPIN_ONES_FACES_PER_S, 12);
  assert.equal(FREE_SPIN_GEAR, 0.86);
  const speeds = Array.from({ length: WHEEL_COUNT }, (_, slot) => freeSpinFacesPerSec(slot));
  assert.equal(speeds.at(-1), FREE_SPIN_ONES_FACES_PER_S);
  for (let slot = 0; slot < WHEEL_COUNT - 1; slot += 1) {
    assert.ok(speeds[slot]! < speeds[slot + 1]!, `${slot} is not slower than the drum on its right`);
    assert.ok(Math.abs(speeds[slot]! / speeds[slot + 1]! - FREE_SPIN_GEAR) < 1e-9);
  }

  const right = advanceFreeSpin(DIGIT_SPIN_START, WHEEL_COUNT - 1, 0.05);
  const left = advanceFreeSpin(DIGIT_SPIN_START, WHEEL_COUNT - 2, 0.05);
  assert.ok(right > left);
  assert.ok(right > DIGIT_SPIN_START);
  assert.ok(left > DIGIT_SPIN_START);
  const wrapped = advanceFreeSpin(15.9, WHEEL_COUNT - 1, 0.2);
  assert.ok(wrapped >= DIGIT_SPIN_START && wrapped < DIGIT_SPIN_START + 10);
  assert.equal(wrapFreeSpin(DIGIT_SPIN_START + 10), DIGIT_SPIN_START);

  const ones = dominoLock(14.2, odometerCell("2"), WHEEL_COUNT - 1, true);
  assert.equal(ones.delayMs, 0);
  assert.equal(ones.forward, true);
  assert.ok(ones.overshoot > ones.dest);
  const peaked = dominoShown(0.78, ones, (t) => t, (t) => t);
  const landed = dominoShown(1, ones, (t) => t, (t) => t);
  assert.ok(peaked > landed);
  assert.equal(Math.round(landed), odometerCell("2"));

  const tens = dominoLock(14.2, odometerCell("2"), WHEEL_COUNT - 2, true);
  assert.equal(tens.delayMs, STAGGER_MS);
  assert.ok(dominoLock(6, 8, 0, true).delayMs > dominoLock(6, 8, 1, true).delayMs);

  const blank = dominoLock(12, odometerCell(""), 2, true);
  assert.equal(blank.forward, false);
  assert.equal(blank.dest, odometerCell(""));
  assert.ok(blank.overshoot < blank.dest);
  assert.ok(dominoShown(0.78, blank, (t) => t, (t) => t) < blank.dest);
  assert.equal(dominoShown(1, blank, (t) => t, (t) => t), odometerCell(""));

  const wake = dominoLock(odometerCell(""), odometerCell("4"), 4, false);
  assert.equal(wake.forward, false);
  assert.ok(wake.dest > wake.start);
  assert.ok(wake.overshoot > wake.dest);
  assert.equal(dominoShown(1, wake, (t) => t, (t) => t), odometerCell("4"));

  assert.match(wheels, /advanceFreeSpin\(at\.current, slot, dt\)/);
  assert.match(wheels, /dominoLock\(from, cell, slot, was\)/);
  assert.match(wheels, /lock\.forward \? wrapFreeSpin\(raw\) : raw/);
});

test("a fast reel flick and a lever pull arm the melt cruise, and a slow drag does not", () => {
  const queued: FrameRequestCallback[] = [];
  const realFrame = globalThis.requestAnimationFrame;
  const realCancel = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = (callback: FrameRequestCallback) => {
    queued.push(callback);
    return queued.length;
  };
  globalThis.cancelAnimationFrame = () => {
    queued.length = 0;
  };
  try {
    const seen: boolean[] = [];
    const engine = createReelEngine({
      initialIndex: 0,
      setKinetics() {},
      getCount: () => 8,
      onIndex() {},
      onMotion() {},
      onCruise(cruising) {
        seen.push(cruising);
      },
      isReduced: () => false,
      isEnabled: () => true,
      getStretch: () => null,
      onPieces() {},
      onStretchFrame() {},
      onGuest() {},
      alternatePullStops: () => false,
      speedCap: REEL_SPEED_CAP,
    });

    engine.pointerDown(100, 1_000);
    engine.pointerMove(99, 1_040);
    engine.pointerUp();
    assert.equal(seen.includes(true), false);

    engine.pointerDown(100, 2_000);
    engine.pointerMove(60, 2_030);
    engine.pointerUp();
    assert.equal(seen.at(-1), true);

    engine.destroy();
    assert.equal(seen.at(-1), false);

    const pull: boolean[] = [];
    const lever = createReelEngine({
      initialIndex: 1,
      setKinetics() {},
      getCount: () => 8,
      onIndex() {},
      onMotion() {},
      onCruise(cruising) {
        pull.push(cruising);
      },
      isReduced: () => false,
      isEnabled: () => true,
      getStretch: () => null,
      onPieces() {},
      onStretchFrame() {},
      onGuest() {},
      alternatePullStops: () => false,
      speedCap: REEL_SPEED_CAP,
      pullRandom: () => 0,
    });
    lever.lever(0);
    assert.equal(pull.at(-1), true);
    lever.destroy();
    assert.equal(pull.at(-1), false);
  } finally {
    globalThis.requestAnimationFrame = realFrame;
    globalThis.cancelAnimationFrame = realCancel;
  }
});
