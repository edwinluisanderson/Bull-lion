import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  GLASS_OVERLAP_PX,
  NAME_TAG_FONT_PX,
  NAME_TAG_HEIGHT_PX,
  NAME_TAG_PAD_LEFT_PX,
  NAME_TAG_PAD_RIGHT_PX,
  NAME_TAG_SCREW_PX,
  NAME_TAG_TRACK_EM,
  NAME_TAGS,
  meltTagTopPx,
  screwOuterInsetPx,
  screwSlotDeg,
} from "@/lib/name-tag";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const readout = readFileSync(new URL("../components/readout.tsx", import.meta.url), "utf8");
const plate = readFileSync(new URL("../components/gauge-nameplate.tsx", import.meta.url), "utf8");
const tag = readFileSync(new URL("../components/silver-name-tag.tsx", import.meta.url), "utf8");
const weight = readFileSync(new URL("../components/weight-dial.tsx", import.meta.url), "utf8");
const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");

const shared = css.slice(css.indexOf(".gauge-unit .gauge-nameplate,\n.melt-price-tag {"));

test("the four tags share one antique-silver stepped plate", () => {
  assert.match(shared, /\.gauge-unit \.gauge-nameplate,\s*\.melt-price-tag \{[^}]*height:\s*20px/);
  assert.match(shared, /\.gauge-unit \.gauge-nameplate,\s*\.melt-price-tag \{[^}]*font-size:\s*13px/);
  assert.match(shared, /\.gauge-unit \.gauge-nameplate,\s*\.melt-price-tag \{[^}]*font-weight:\s*700/);
  assert.match(shared, /\.gauge-unit \.gauge-nameplate,\s*\.melt-price-tag \{[^}]*letter-spacing:\s*0\.06em/);
  assert.match(shared, /\.gauge-unit \.gauge-nameplate,\s*\.melt-price-tag \{[^}]*font-family:\s*var\(--font-display\)/);
  assert.match(shared, /\.gauge-unit \.gauge-nameplate,\s*\.melt-price-tag \{[^}]*padding:\s*0 6px 0 calc\(7px \+ 0\.06em\)/);
  assert.match(shared, /\.gauge-unit \.gauge-nameplate,\s*\.melt-price-tag \{[^}]*#d8d2c6/);
  assert.match(shared, /\.gauge-unit \.gauge-nameplate,\s*\.melt-price-tag \{[^}]*repeating-linear-gradient/);
  assert.equal(shared.includes("linear-gradient(180deg, #f8e7b8"), false);
  assert.match(shared, /--tag-step:\s*polygon\(/);
  assert.match(css, /\.name-tag-etch \{[^}]*inset:\s*1px/);
  assert.match(css, /\.name-tag-face \{[^}]*inset:\s*1px/);
  assert.match(css, /\.name-tag-metal \{[^}]*inset 0 1px 0/);
  assert.match(css, /\.name-tag-metal \{[^}]*filter:\s*drop-shadow\(0 0\.5px 0\.35px/);
  assert.match(css, /html\[data-compact="3"\] \.gauge-row \.gauge-unit \.gauge-nameplate,\s*html\[data-compact="3"\] \.melt-price-tag \{[^}]*height:\s*20px/);
  assert.match(css, /html\[data-compact="3"\] \.gauge-row \.gauge-unit \.gauge-nameplate,\s*html\[data-compact="3"\] \.melt-price-tag \{[^}]*letter-spacing:\s*0\.06em/);
  assert.match(css, /html\[data-compact="3"\] \.gauge-row \.gauge-unit \.gauge-nameplate,\s*html\[data-compact="3"\] \.melt-price-tag \{[^}]*padding:\s*0 6px 0 calc\(7px \+ 0\.06em\)/);
  assert.match(css, /\.gauge-unit \.gauge-nameplate \{[^}]*margin-top:\s*-10px/);
  assert.match(plate, /data-snap="names"|snap="names"/);
  assert.match(readout, /className="melt-price-tag"/);
  assert.match(readout, /label="Melt Price"/);
  assert.match(tag, /className="gauge-nameplate-cut"/);
  assert.match(machine, /label="METAL"/);
  assert.match(machine, /label="STACK"/);
  assert.match(weight, /label="WEIGHT"/);
});

test("each tag has two 4px slotted screws, 1px inside the etched line, with a full-width slot", () => {
  assert.equal(screwOuterInsetPx(), 3);
  assert.equal(NAME_TAG_SCREW_PX, 4);
  assert.match(css, /\.name-tag-screw \{[^}]*width:\s*4px/);
  assert.match(css, /\.name-tag-screw \{[^}]*height:\s*4px/);
  assert.match(css, /\.name-tag-screw \{[^}]*border-radius:\s*50%/);
  assert.match(css, /\.name-tag-screw\.is-left \{[^}]*left:\s*3px/);
  assert.match(css, /\.name-tag-screw\.is-right \{[^}]*right:\s*3px/);
  assert.match(css, /\.name-tag-screw i \{[^}]*left:\s*0/);
  assert.match(css, /\.name-tag-screw i \{[^}]*right:\s*0/);
  assert.match(css, /\.name-tag-screw i \{[^}]*transform:\s*rotate\(var\(--slot\)\)/);
  assert.match(css, /\.name-tag-screw \{[^}]*overflow:\s*hidden/);
  assert.match(tag, /className="name-tag-screw is-left"/);
  assert.match(tag, /className="name-tag-screw is-right"/);
  const angles = NAME_TAGS.flatMap((label) => [screwSlotDeg(label, "left"), screwSlotDeg(label, "right")]);
  assert.equal(new Set(angles).size, 8);
  assert.deepEqual(angles, NAME_TAGS.flatMap((label) => [screwSlotDeg(label, "left"), screwSlotDeg(label, "right")]));
  for (const angle of angles) assert.ok(angle > -90 && angle < 90 && angle !== 0);
});

test("Melt Price stays centered on the glass overlap while the gauge tags sit 5px lower", () => {
  assert.equal(meltTagTopPx(), -2);
  assert.equal(GLASS_OVERLAP_PX, 16);
  assert.equal(NAME_TAG_HEIGHT_PX - GLASS_OVERLAP_PX, 4);
  assert.match(css, /\.melt-figure \{[^}]*--nixie-glass-overlap:\s*16px/);
  assert.match(css, /\.melt-figure > \.melt-price-tag \{[^}]*position:\s*absolute/);
  assert.match(css, /\.melt-figure > \.melt-price-tag \{[^}]*top:\s*calc\(var\(--nixie-glass-overlap\) \/ 2\)/);
  assert.match(css, /\.melt-figure > \.melt-price-tag \{[^}]*transform:\s*translate\(-50%, -50%\)/);
  assert.match(readout, /className="melt-figure"/);
  const figure = readout.slice(readout.indexOf('className="melt-figure"'), readout.indexOf('data-testid="price-source"'));
  assert.ok(figure.indexOf("<WheelReadout") < figure.indexOf('className="melt-price-tag"'));
  assert.equal(figure.includes("melt-overflow"), false);
  assert.match(figure, /RoundedLight/);
  assert.match(css, /html\[data-compact="3"\] \.gauge-row \.gauge-unit \.gauge-nameplate \{[^}]*margin-top:\s*-5px/);
  assert.match(css, /html\[data-compact="3"\] \.playfield \{[^}]*margin-top:\s*-15px/);
  assert.match(css, /html\[data-compact="3"\]\[data-plate\] \.playfield \{[^}]*margin-top:\s*-18px/);
  assert.match(css, /\.melt-figure > \.melt-price-tag \{[^}]*margin:\s*0;/);
});

test("0.06em tracking and the 7px/6px padding stay inside the old 0.1em plate", () => {
  assert.equal(NAME_TAG_TRACK_EM, 0.06);
  assert.equal(NAME_TAG_FONT_PX, 13);
  assert.equal(NAME_TAG_PAD_LEFT_PX, 7);
  assert.equal(NAME_TAG_PAD_RIGHT_PX, 6);
  const track = NAME_TAG_TRACK_EM * NAME_TAG_FONT_PX;
  assert.ok(NAME_TAG_PAD_LEFT_PX + track > screwOuterInsetPx() + NAME_TAG_SCREW_PX);
  // Live v6.4 widths at 0.1em, measured in the app: Melt Price, Metal, Weight, Stack.
  const live = [104.77, 63.28, 75.08, 61.69];
  // Measured in the app at 320px with this padding. Each one is narrower.
  const next = [102.05, 63.14, 74.44, 61.56];
  next.forEach((width, index) => assert.ok(width <= live[index], `${NAME_TAGS[index]} ${width} wider than ${live[index]}`));
});
