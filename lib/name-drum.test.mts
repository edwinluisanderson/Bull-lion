import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { dragFollowShown } from "@/components/reel";
import { METAL_CATALOG } from "@/lib/metals";
import {
  NAME_DRUM_CUT_H,
  NAME_DRUM_CUT_W,
  NAME_DRUM_FACE_SCALE,
  NAME_DRUM_FLOURISH,
  NAME_DRUM_GEAR_TEETH,
  NAME_DRUM_INK,
  NAME_DRUM_METALS,
  NAME_DRUM_STOCK_HEADER,
  nameDrumBoxesOverlap,
  nameDrumCellTop,
  nameDrumGearDegrees,
  nameDrumGearRadians,
  nameDrumGearSvg,
  nameDrumHalfStopCrossed,
  nameDrumHeaderHeight,
  nameDrumInk,
  nameDrumLayout,
  nameDrumMod,
  nameDrumScrollSvg,
  nameDrumWindowIndices,
  noteNameDrumMotion,
  publishNameDrum,
  readNameDrum,
  resetNameDrumForTests,
} from "@/lib/name-drum";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const readout = readFileSync(new URL("../components/readout.tsx", import.meta.url), "utf8");
const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
const reel = readFileSync(new URL("../components/reel.tsx", import.meta.url), "utf8");
const drum = readFileSync(new URL("../components/name-drum.tsx", import.meta.url), "utf8");

test("the cutout is the locked 212×46 hole and it fits the header at 320 and 412", () => {
  assert.equal(NAME_DRUM_CUT_W, 212);
  assert.equal(NAME_DRUM_CUT_H, 46);
  assert.equal(NAME_DRUM_FACE_SCALE, 1.75);
  assert.equal(NAME_DRUM_STOCK_HEADER, 72);
  assert.ok(Math.abs(nameDrumHeaderHeight(412) - 72) < 0.5);
  assert.ok(nameDrumHeaderHeight(320) > NAME_DRUM_CUT_H);

  for (const viewport of [320, 412]) {
    const layout = nameDrumLayout(viewport);
    assert.ok(Math.abs(layout.cut.right - layout.cut.left - 212) < 1e-6);
    assert.ok(Math.abs(layout.cut.bottom - layout.cut.top - 46) < 1e-6);
    assert.ok(layout.cut.left > 0);
    assert.ok(layout.cut.right < layout.plateW);
    assert.ok(layout.cut.top > 8);
    assert.ok(layout.cut.bottom < layout.tag.top);
    assert.ok(layout.tag.top - layout.cut.bottom > 3, `${viewport} tag gap`);
    assert.equal(nameDrumBoxesOverlap(layout.cut, layout.tag), false);
    assert.equal(nameDrumBoxesOverlap(layout.cut, layout.screwLeft), false);
    assert.equal(nameDrumBoxesOverlap(layout.cut, layout.screwRight), false);
    assert.ok(layout.cut.left - layout.screwLeft.right > 2, `${viewport} screw gap`);
  }
});

test("every metal keeps the B13 ink and copper stays a warm caught light", () => {
  assert.deepEqual(NAME_DRUM_METALS, METAL_CATALOG.map((metal) => metal.name));
  for (const name of NAME_DRUM_METALS) {
    const ink = nameDrumInk(name);
    assert.equal(ink.ink, NAME_DRUM_INK[name].ink);
    assert.equal(ink.shadow, NAME_DRUM_INK[name].shadow);
    assert.match(ink.ink, /^#[0-9a-f]{6}$/);
    assert.ok(NAME_DRUM_FLOURISH[name] > 0);
  }
  assert.equal(NAME_DRUM_INK.Gold.ink, "#f3cc5e");
  assert.equal(NAME_DRUM_INK.Silver.ink, "#e8eef4");
  assert.equal(NAME_DRUM_INK.Platinum.ink, "#f6fbff");
  assert.equal(NAME_DRUM_INK.Palladium.ink, "#d6d0c4");
  assert.equal(NAME_DRUM_INK.Copper.ink, "#e08a56");
  assert.match(NAME_DRUM_INK.Copper.shadow, /rgba\(224,110,48/);
  assert.match(NAME_DRUM_INK.Copper.shadow, /#5a2a10/);
  assert.equal(NAME_DRUM_FLOURISH.Copper, 32);
  assert.ok(NAME_DRUM_FLOURISH.Copper > NAME_DRUM_FLOURISH.Silver);
  assert.ok(NAME_DRUM_FLOURISH.Palladium < NAME_DRUM_FLOURISH.Platinum);
  assert.equal(nameDrumInk("Unobtainium").ink, NAME_DRUM_INK.Silver.ink);
});

test("the drum and the gears follow the reel position, including the settle", () => {
  assert.equal(nameDrumCellTop(0, 0), (1 - NAME_DRUM_FACE_SCALE) / 2);
  assert.equal(nameDrumCellTop(0, 0), -0.375);
  assert.equal(nameDrumCellTop(2, 2), -0.375);
  assert.equal(nameDrumCellTop(0, 1) - nameDrumCellTop(0, 0), -NAME_DRUM_FACE_SCALE);
  assert.deepEqual(nameDrumWindowIndices(1.2), [0, 1, 2, 3]);
  assert.ok(nameDrumWindowIndices(4.9).includes(5));
  assert.equal(nameDrumMod(-1, 5), 4);

  const count = NAME_DRUM_METALS.length;
  assert.equal(count, 5);
  assert.equal(nameDrumGearDegrees(0, count), 0);
  assert.ok(Math.abs(nameDrumGearDegrees(1, count) - -72) < 1e-9);
  assert.ok(Math.abs(nameDrumGearRadians(count, count) - -Math.PI * 2) < 1e-9);
  assert.equal(nameDrumGearDegrees(1.5, 0), 0);

  const resting = nameDrumGearSvg("l", 0);
  const rolled = nameDrumGearSvg("l", nameDrumGearRadians(0.5, count));
  const right = nameDrumGearSvg("r", 0);
  assert.notEqual(resting, rolled);
  assert.match(right, /scale\(-1 1\)/);
  assert.equal(resting.includes("scale(-1"), false);
  assert.match(resting, /viewBox="0 0 [\d.]+ 78"/);
  assert.ok(resting.split("<path").length > NAME_DRUM_GEAR_TEETH / 2);

  for (const name of NAME_DRUM_METALS) {
    const scroll = nameDrumScrollSvg(name);
    assert.match(scroll, /class="name-drum-etch"/);
    assert.match(scroll, new RegExp(`scale\\(${NAME_DRUM_FLOURISH[name] / 32}`));
    assert.equal(nameDrumScrollSvg(name), scroll);
  }
  assert.notEqual(nameDrumScrollSvg("Gold"), nameDrumScrollSvg("Palladium"));
});

test("a half-stop ticks once and an integer stop is left to the reel", () => {
  assert.equal(nameDrumHalfStopCrossed(0, 0), false);
  assert.equal(nameDrumHalfStopCrossed(0, 0.4), false);
  assert.equal(nameDrumHalfStopCrossed(0.4, 0.6), true);
  assert.equal(nameDrumHalfStopCrossed(0.6, 1.2), false);
  assert.equal(nameDrumHalfStopCrossed(0.4, 1.2), true);
  assert.equal(nameDrumHalfStopCrossed(1.6, 0.4), true);
  assert.equal(nameDrumHalfStopCrossed(-0.6, -0.4), true);
  assert.equal(nameDrumHalfStopCrossed(0.2, 0.2), false);

  resetNameDrumForTests();
  const played: number[] = [];
  noteNameDrumMotion(0, () => played.push(0));
  noteNameDrumMotion(0.4, () => played.push(0.4));
  noteNameDrumMotion(0.6, () => played.push(0.6));
  noteNameDrumMotion(1.1, () => played.push(1.1));
  noteNameDrumMotion(1.1, () => played.push(1.1));
  assert.deepEqual(played, [0.6]);
  resetNameDrumForTests();
  assert.doesNotThrow(() => noteNameDrumMotion(0.6));
  publishNameDrum(1.1, -2);
  assert.deepEqual(readNameDrum(), { position: 1.1, velocity: -2 });
  publishNameDrum(1.1, -2);
  assert.equal(readNameDrum().velocity, -2);
  resetNameDrumForTests();
});

test("the plate keeps a plain brass hole and the metal reel drives it live", () => {
  assert.match(css, /\.name-drum \{[^}]*width:\s*212px/);
  assert.match(css, /\.name-drum \{[^}]*height:\s*46px/);
  assert.match(css, /\.name-drum-cut \{[^}]*#fff6c8 0%/);
  assert.match(css, /\.name-drum-cut \{[^}]*#5a3c10 100%/);
  assert.match(css, /\.name-drum-cav::before \{[^}]*rgba\(0, 0, 0, 0\.82\)/);
  assert.match(css, /\.name-drum-cav::after \{[^}]*rgba\(0, 0, 0, 0\.4\)/);
  assert.match(css, /\.name-drum-cell \{[^}]*#6e5840 45%/);
  assert.match(css, /\.name-drum-cell \{[^}]*height:\s*calc\(175% \+ 2px\)/);
  assert.match(css, /\.name-drum-gear::after \{[^}]*rgba\(0, 0, 0, 0\.78\)/);
  assert.equal(css.includes("scaleX"), false);
  assert.equal(/name-drum[^}]*glass/i.test(css), false);
  assert.equal(drum.includes("glass"), false);
  assert.equal(drum.includes("phoenix"), false);
  assert.match(drum, /nameDrumGearSvg\("l"/);
  assert.match(drum, /nameDrumGearSvg\("r"/);
  assert.match(readout, /data-metal=\{metal\.name\}/);
  assert.match(readout, /<NameDrum names=\{metalNames\} \/>/);
  assert.equal(machine.match(/driveNameDrum/g)?.length, 1);
  assert.match(reel, /if \(!driveNameDrum\) return;/);
  assert.match(reel, /publishNameDrum\(shown, velocity\)/);
  assert.match(reel, /noteNameDrumMotion\(shown\)/);
  const tick = readFileSync(new URL("../lib/name-drum.ts", import.meta.url), "utf8");
  assert.equal(tick.includes("playReelClick"), false);
  assert.equal(tick.includes("haptic"), false);
  const drumUi = readFileSync(new URL("../components/name-drum.tsx", import.meta.url), "utf8");
  assert.equal(/onPointer|onTouch|onClick/.test(drumUi), false);
});

test("a metal drag keeps the name roller between stops, not only on commit", () => {
  const defer = reel.slice(reel.indexOf("deferKinetics:"), reel.indexOf("flushKinetics:"));
  assert.match(defer, /if \(driveNameDrum\)/);
  assert.match(defer, /dragFollowShown\(/);
  assert.match(defer, /publishNameDrum\(/);
  assert.match(defer, /noteNameDrumMotion\(/);
  assert.match(reel, /publishNameDrum\(shown, velocity\)/);

  resetNameDrumForTests();
  const view = {
    items: [{ mark: "Au", detail: "gold" }],
    bend: 0,
    stretching: false,
    guest: null,
    centerOverride: null,
  };
  const trace = [4, 4.22, 4.58, 4.91, 5.17];
  for (const position of trace) {
    const shown = dragFollowShown(position, view);
    publishNameDrum(shown, -1.4);
    noteNameDrumMotion(shown);
    assert.equal(readNameDrum().position, position, `roller left ${position}`);
    assert.equal(readNameDrum().velocity, -1.4);
  }
  assert.ok(Math.abs(readNameDrum().position - Math.round(readNameDrum().position)) > 0.1);
  const bent = dragFollowShown(4.4, { ...view, bend: 18 });
  publishNameDrum(bent, 0.2);
  assert.ok(Math.abs(bent - (4.4 - 1)) < 1e-9, `bend shift ${bent}`);
  assert.equal(readNameDrum().position, bent);
  resetNameDrumForTests();
});
