import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { STRETCH_POP_FRACTIONS, stretchPopCount } from "@/lib/stretch-pops";
import { STRETCH_RIM_FLOOR, activeStretchRim, stretchRim } from "@/lib/stretch";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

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

test("the stretch glow is pack ice and falls off the pin edge", () => {
  const rim = css.slice(css.indexOf(".stretch-rim {"), css.indexOf(".reel-nudge {"));
  assert.match(rim, /height:\s*96px/);
  assert.match(rim, /filter:\s*blur\(5px\)/);
  assert.match(rim, /mix-blend-mode:\s*screen/);
  assert.doesNotMatch(rim, /rgba\(198,\s*236,\s*255/);
  assert.doesNotMatch(rim, /rgba\(47,\s*91,\s*255/);
  assert.match(rim, /\.stretch-rim\[data-edge="bottom"\][^}]*top:\s*calc\(100% - 8px\)/);
  assert.match(rim, /\.stretch-rim\[data-edge="top"\][^}]*bottom:\s*calc\(100% - 8px\)/);
  assert.match(rim, /radial-gradient\(92% 100% at 50% 0%[^;]*rgba\(110,\s*187,\s*232,\s*0\) 100%\)/);
  assert.match(rim, /radial-gradient\(92% 100% at 50% 100%[^;]*rgba\(110,\s*187,\s*232,\s*0\) 100%\)/);
  assert.match(rim, /rgba\(110,\s*187,\s*232,\s*0\.95\)/);
});

test("reduced motion does not remove the pack-ice stretch rim", () => {
  const rim = css.slice(css.indexOf(".stretch-rim {"), css.indexOf(".reel-nudge {"));
  assert.match(rim, /#6ebbe8|rgba\(110,\s*187,\s*232/);
  const reduced = css.split("@media (prefers-reduced-motion: reduce)").slice(1).join("\n");
  assert.doesNotMatch(reduced, /\.stretch-rim[^{]*\{[^}]*display:\s*none/);
  assert.doesNotMatch(reduced, /\.stretch-rim[^{]*\{[^}]*opacity:\s*0\s*;/);
  assert.doesNotMatch(reduced, /rgba\(47,\s*91,\s*255/);
});

test("stretch pops keep their original timing", () => {
  assert.deepEqual(STRETCH_POP_FRACTIONS, [0.25, 0.5, 0.75, 1]);
  assert.equal(stretchPopCount(HEIGHT * 0.25, HEIGHT, 3), 1);
  assert.equal(stretchPopCount(HEIGHT, HEIGHT, 3), 4);
  assert.equal(stretchPopCount(HEIGHT, HEIGHT, 0), 0);
});
