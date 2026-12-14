import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { STRETCH_POP_FRACTIONS, stretchPopCount } from "@/lib/stretch-pops";
import { COUNTS, WEIGHTS } from "@/lib/metals";
import { weightStretchBetween } from "@/lib/weight-stretch";
import {
  STRETCH_GLOW_FADE_MS,
  STRETCH_RIM_FLOOR,
  activeStretchRim,
  clearStretchGlowMemory,
  closeStretchGlow,
  createStretchGlowMemory,
  noteStretchGlow,
  originFor,
  sequenceFrom,
  stepStretchGlow,
  stretchCountGlow,
  stretchRim,
  type StretchDirection,
  type StretchGlowMemory,
} from "@/lib/stretch";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const reel = readFileSync(new URL("../components/reel.tsx", import.meta.url), "utf8");

function showCount(
  memory: StretchGlowMemory,
  input: {
    direction: StretchDirection;
    travel: number;
    centered: number;
    stops: readonly number[];
    sequence: readonly number[];
  },
) {
  return noteStretchGlow(memory, { ...input, itemHeight: HEIGHT });
}

const HEIGHT = 86;

test("a long press with no movement has no stretch rim", () => {
  assert.equal(stretchRim("down", 0, HEIGHT).opacity, 0);
  assert.equal(stretchRim("up", 0, HEIGHT).opacity, 0);
  assert.equal(activeStretchRim(true, "down", 0, HEIGHT), null);
  assert.equal(activeStretchRim(true, "up", 0, HEIGHT), null);
});

test("the stretch rim appears on the first movement", () => {
  const down = stretchRim("down", 1, HEIGHT);
  const up = stretchRim("up", 1, HEIGHT);
  assert.equal(down.edge, "bottom");
  assert.equal(up.edge, "top");
  assert.ok(down.opacity > 0.95);
  assert.ok(up.opacity > 0.95);
  assert.equal(activeStretchRim(true, "down", 1, HEIGHT)?.edge, "bottom");
  assert.equal(activeStretchRim(true, "up", 1, HEIGHT)?.edge, "top");
});

test("the stretch rim sits on the edge the next count leaves", () => {
  assert.equal(stretchRim("down", 10, HEIGHT).edge, "bottom");
  assert.equal(stretchRim("up", 10, HEIGHT).edge, "top");
});

test("the stretch glow never reaches zero after the first movement", () => {
  assert.ok(STRETCH_RIM_FLOOR >= 0.15 && STRETCH_RIM_FLOOR <= 0.2);
  const halfway = stretchRim("down", HEIGHT / 2, HEIGHT).opacity;
  const full = stretchRim("down", HEIGHT, HEIGHT).opacity;
  assert.ok(halfway < 0.7 && halfway > STRETCH_RIM_FLOOR);
  assert.equal(full, STRETCH_RIM_FLOOR);
  assert.equal(activeStretchRim(true, "down", HEIGHT, HEIGHT)?.opacity, STRETCH_RIM_FLOOR);
  assert.ok(stretchRim("up", HEIGHT + 1, HEIGHT).opacity > 0.95);
  for (let travel = 1; travel <= HEIGHT * 3; travel += 1) {
    const opacity = stretchRim("down", travel, HEIGHT).opacity;
    assert.ok(opacity >= STRETCH_RIM_FLOOR, `travel ${travel}`);
  }
});

test("the stretch rim is gone once the gesture is released", () => {
  assert.equal(activeStretchRim(false, "down", HEIGHT / 2, HEIGHT), null);
  assert.equal(activeStretchRim(false, "down", 0, HEIGHT), null);
  assert.equal(activeStretchRim(false, "up", 1, HEIGHT), null);
  assert.equal(activeStretchRim(true, "down", HEIGHT / 2, HEIGHT)?.edge, "bottom");
});

test("a new in-between count keeps the pack-ice glow", () => {
  const stops = [1, 2, 5, 10, 20];
  const glow = stretchCountGlow({
    direction: "up",
    travel: HEIGHT / 2,
    itemHeight: HEIGHT,
    centered: 15,
    stops,
  });
  assert.equal(glow.edge, "top");
  assert.equal(glow.opacity, stretchRim("up", HEIGHT / 2, HEIGHT).opacity);
  assert.ok(glow.opacity > STRETCH_RIM_FLOOR);
});

test("a regular stop reached by stretching has no glow", () => {
  const stops = [1, 2, 5, 10, 20];
  const landed = stretchCountGlow({
    direction: "up",
    travel: HEIGHT,
    itemHeight: HEIGHT,
    centered: 20,
    stops,
  });
  assert.equal(landed.opacity, 0);
  const home = stretchCountGlow({
    direction: "down",
    travel: 8,
    itemHeight: HEIGHT,
    centered: 10,
    stops,
  });
  assert.equal(home.opacity, 0);
  assert.equal(home.edge, "bottom");
});

test("settling back on a regular stop fades the glow off", () => {
  const from = stretchRim("down", HEIGHT / 2, HEIGHT).opacity;
  const start = stepStretchGlow({ shown: from, target: 0, fade: null, now: 1_000 });
  assert.equal(start.opacity, from);
  assert.ok(start.fade);
  const mid = stepStretchGlow({
    shown: from,
    target: 0,
    fade: start.fade,
    now: 1_000 + STRETCH_GLOW_FADE_MS / 2,
  });
  assert.ok(mid.opacity < from && mid.opacity > 0);
  const end = stepStretchGlow({
    shown: from,
    target: 0,
    fade: start.fade,
    now: 1_000 + STRETCH_GLOW_FADE_MS,
  });
  assert.equal(end.opacity, 0);
  assert.equal(end.fade, null);
  const cold = stepStretchGlow({ shown: 0, target: 0, fade: null, now: 1_000 });
  assert.equal(cold.opacity, 0);
  const live = stepStretchGlow({ shown: 0.2, target: from, fade: start.fade, now: 1_000 });
  assert.equal(live.opacity, from);
  assert.equal(live.fade, null);
});

test("the stretch glow is pack ice and falls off the pin edge", () => {
  const rim = css.slice(css.indexOf(".stretch-rim {"), css.indexOf(".reel-nudge {"));
  assert.match(rim, /height:\s*96px/);
  assert.match(rim, /filter:\s*blur\(5px\)/);
  assert.match(rim, /mix-blend-mode:\s*screen/);
  assert.doesNotMatch(rim, /rgba\(47,\s*91,\s*255/);
  assert.doesNotMatch(rim, /rgba\(176,\s*196,\s*255/);
  assert.doesNotMatch(rim, /rgba\(198,\s*236,\s*255/);
  assert.match(rim, /\.stretch-rim\[data-edge="bottom"\][^}]*top:\s*calc\(100% - 8px\)/);
  assert.match(rim, /\.stretch-rim\[data-edge="top"\][^}]*bottom:\s*calc\(100% - 8px\)/);
  assert.match(rim, /rgba\(214,\s*236,\s*248,\s*0\.98\)/);
  assert.match(rim, /rgba\(110,\s*187,\s*232,\s*0\.95\)/);
  assert.match(rim, /rgba\(110,\s*187,\s*232,\s*0\.7\)/);
  assert.match(rim, /rgba\(110,\s*187,\s*232,\s*0\.36\)/);
  assert.match(rim, /rgba\(110,\s*187,\s*232,\s*0\.12\)/);
  assert.match(rim, /radial-gradient\(92% 100% at 50% 0%[^;]*rgba\(110,\s*187,\s*232,\s*0\) 100%\)/);
  assert.match(rim, /radial-gradient\(92% 100% at 50% 100%[^;]*rgba\(110,\s*187,\s*232,\s*0\) 100%\)/);
});

test("81 does not glow once it has already been pulled out between 80 and 82", () => {
  const stops = COUNTS;
  const down = sequenceFrom(originFor(stops, 100), "down");
  assert.deepEqual(down.slice(0, 2), [90, 80]);
  let memory = createStretchGlowMemory();
  let step = showCount(memory, { direction: "down", travel: HEIGHT, centered: 90, stops, sequence: down });
  assert.ok(step.rim.opacity > 0);
  step = showCount(step.memory, { direction: "down", travel: HEIGHT * 2, centered: 80, stops, sequence: down });
  assert.ok(step.rim.opacity > 0);
  memory = closeStretchGlow(step.memory, stops);

  const up = sequenceFrom(
    { anchor: 80, anchorIndex: null, lower: 50, upper: 90, lowerIndex: 0, upperIndex: 1, slot: null },
    "up",
  );
  assert.equal(up[0], 81);
  assert.equal(up[1], 82);
  step = showCount(memory, { direction: "up", travel: HEIGHT, centered: 81, stops, sequence: up });
  assert.ok(step.rim.opacity > 0, "81 glows the first time it is pulled out");
  step = showCount(step.memory, { direction: "up", travel: HEIGHT * 2, centered: 82, stops, sequence: up });
  assert.ok(step.rim.opacity > 0);
  memory = closeStretchGlow(step.memory, stops);

  const back = sequenceFrom(
    { anchor: 82, anchorIndex: null, lower: 80, upper: 90, lowerIndex: 0, upperIndex: 1, slot: null },
    "down",
  );
  assert.equal(back[0], 81);
  step = showCount(memory, { direction: "down", travel: HEIGHT, centered: 81, stops, sequence: back });
  assert.equal(step.rim.opacity, 0);

  const fresh = showCount(memory, { direction: "up", travel: HEIGHT, centered: 83, stops, sequence: [83, 84] });
  assert.ok(fresh.rim.opacity > 0);

  const skipped = showCount(closeStretchGlow(fresh.memory, stops), {
    direction: "up",
    travel: HEIGHT * 2,
    centered: 86,
    stops,
    sequence: [85, 86],
  });
  assert.ok(skipped.memory.seen.includes(85));
  assert.ok(skipped.rim.opacity > 0);
  const returned = showCount(closeStretchGlow(skipped.memory, stops), {
    direction: "down",
    travel: HEIGHT,
    centered: 85,
    stops,
    sequence: [85],
  });
  assert.equal(returned.rim.opacity, 0);

  const again = showCount(clearStretchGlowMemory(), {
    direction: "down",
    travel: HEIGHT,
    centered: 81,
    stops,
    sequence: [81],
  });
  assert.ok(again.rim.opacity > 0);
  const body = reel.slice(reel.indexOf("function retireExpandedGuest"), reel.indexOf("function forgetPulledCounts"));
  assert.match(body, /clearStretchGlowMemory\(\)/);
});

test("a weight already pulled out does not glow the next time", () => {
  const stops = WEIGHTS.map((weight) => weight.grams);
  const down = weightStretchBetween(100, 50, "down");
  assert.deepEqual(down.slice(0, 2), [90, 80]);
  let step = showCount(createStretchGlowMemory(), {
    direction: "down",
    travel: HEIGHT * 2,
    centered: 80,
    stops,
    sequence: down,
  });
  assert.ok(step.rim.opacity > 0);
  assert.ok(step.memory.seen.includes(90));
  let memory = closeStretchGlow(step.memory, stops);
  const up = weightStretchBetween(80, 90, "up");
  assert.equal(up[0], 81);
  assert.equal(up[1], 82);
  step = showCount(memory, { direction: "up", travel: HEIGHT * 2, centered: 82, stops, sequence: up });
  assert.ok(step.rim.opacity > 0);
  assert.ok(step.memory.seen.includes(81));
  memory = closeStretchGlow(step.memory, stops);
  step = showCount(memory, { direction: "down", travel: HEIGHT, centered: 81, stops, sequence: [81] });
  assert.equal(step.rim.opacity, 0);
});

test("stretch pops keep their original timing", () => {
  assert.deepEqual(STRETCH_POP_FRACTIONS, [0.25, 0.5, 0.75, 1]);
  assert.equal(stretchPopCount(HEIGHT * 0.25, HEIGHT, 3), 1);
  assert.equal(stretchPopCount(HEIGHT, HEIGHT, 3), 4);
  assert.equal(stretchPopCount(HEIGHT, HEIGHT, 0), 0);
});
