import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { pageReachHeight } from "@/lib/page-floor";
import {
  PURITY_CROSSFADE_MS,
  PURITY_FACE_HOLD_MS,
  PURITY_RELEASE_BEAT_MS,
  purityTurnShowsPercent,
} from "@/lib/purity-haggle";
import { APP_PREVIEW_VERSION, APP_VERSION, PREVIEW_ROUND, appVersionBadge } from "@/lib/version";

const controls = readFileSync(new URL("../components/melt-controls.tsx", import.meta.url), "utf8");
const floor = readFileSync(new URL("../components/page-floor.tsx", import.meta.url), "utf8");
const header = readFileSync(new URL("../components/header-nameplate.tsx", import.meta.url), "utf8");
const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("v8.15 preview badge uses round 3", () => {
  assert.equal(APP_VERSION, "v8.15");
  assert.equal(PREVIEW_ROUND, 3);
  assert.equal(APP_PREVIEW_VERSION, "v8.15-3");
  assert.equal(appVersionBadge("preview"), "v8.15-3");
  assert.equal(appVersionBadge("production"), "v8.15");
  assert.equal(appVersionBadge(""), "v8.15");
});

test("purity release waits 750ms, turns on the nickname, and keeps the LED out of the crossfade", () => {
  assert.equal(PURITY_RELEASE_BEAT_MS, 750);
  assert.equal(PURITY_CROSSFADE_MS, 1000);
  assert.equal(PURITY_FACE_HOLD_MS, 6000);
  assert.equal(purityTurnShowsPercent("XAU", 0.75), false);
  assert.equal(purityTurnShowsPercent("XAG", 0.9), true);
  assert.equal(purityTurnShowsPercent("XAG", 0.925), false);
  assert.equal(purityTurnShowsPercent("HG", 0.95), true);
  assert.equal(purityTurnShowsPercent("XPT", 0.95), false);
  assert.match(controls, /PURITY_RELEASE_BEAT_MS/);
  assert.match(controls, /purityReleased\.current \? PURITY_RELEASE_BEAT_MS : 0/);
  assert.match(controls, /purityTurnShowsPercent/);
  assert.match(controls, /\{leds\.map\(\(l\) =>/);
  assert.match(controls, /<PaneBody cells=\{cells\} \/>/);
  assert.match(css, /\.mk-bezel > \.mk-led\[data-pos="tl"\]/);
});

test("coin scrolls cancel the press and short stacks size the floor to the tallest viewport", () => {
  assert.equal(pageReachHeight([839, 915, 800]), 915);
  assert.match(header, /event\.pointerType === "touch"/);
  assert.match(header, /coinScroll\.current\.dragged = true/);
  assert.match(table, /downloadScroll\.current\.dragged = true/);
  assert.match(floor, /pageReachHeight/);
  assert.match(floor, /100lvh/);
  assert.match(css, /\.hp-coin \{[^}]*touch-action:\s*pan-y/);
  assert.match(css, /\.stack-download \{[^}]*touch-action:\s*pan-y/);
});
