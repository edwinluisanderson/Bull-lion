import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { stackReachFloor } from "@/lib/page-floor";
import {
  PURITY_CROSSFADE_MS,
  PURITY_FACE_HOLD_MS,
  easeInCubic,
  easeOutCubic,
  purityCrossfadeOpacities,
  purityDialSteps,
  purityFaceAlternates,
  purityPercentLabel,
} from "@/lib/purity-haggle";
import { APP_PREVIEW_VERSION, APP_VERSION, PREVIEW_ROUND, appVersionBadge } from "@/lib/version";

const controls = readFileSync(new URL("../components/melt-controls.tsx", import.meta.url), "utf8");
const floor = readFileSync(new URL("../components/page-floor.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const header = readFileSync(new URL("../components/header-nameplate.tsx", import.meta.url), "utf8");
const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");

test("v8.15 preview badge uses round 2", () => {
  assert.equal(APP_VERSION, "v8.15");
  assert.equal(PREVIEW_ROUND, 2);
  assert.equal(APP_PREVIEW_VERSION, "v8.15-2");
  assert.equal(appVersionBadge("preview"), "v8.15-2");
  assert.equal(appVersionBadge("production"), "v8.15");
  assert.equal(appVersionBadge(""), "v8.15");
});

test("purity warm-overlap crossfade uses the 1s ease pair and 6s hold", () => {
  assert.equal(PURITY_CROSSFADE_MS, 1000);
  assert.equal(PURITY_FACE_HOLD_MS, 6000);
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.equal(easeInCubic(0), 0);
  assert.equal(easeInCubic(1), 1);
  const start = purityCrossfadeOpacities(0);
  const mid = purityCrossfadeOpacities(0.5);
  const end = purityCrossfadeOpacities(1);
  assert.equal(start.inOpacity, 0);
  assert.equal(start.outOpacity, 1);
  assert.ok(mid.inOpacity > 0.5 && mid.outOpacity > 0.2);
  assert.equal(end.inOpacity, 1);
  assert.ok(end.outOpacity < 1e-9);
  assert.equal(purityPercentLabel("XAG", 0.9), "90%");
  assert.equal(purityPercentLabel("XAG", 0.8), "80%");
  assert.equal(purityPercentLabel("XAG", 0.4), "40%");
  assert.equal(purityPercentLabel("XAG", 0.925), null);
  assert.equal(purityPercentLabel("HG", 0.95), "95%");
  assert.equal(purityPercentLabel("XPT", 0.95), null);
  assert.equal(purityFaceAlternates("XAU", 1), true);
  assert.equal(purityFaceAlternates("XPD", 1), false);
  assert.match(controls, /purityCrossfadeOpacities/);
  assert.match(controls, /PURITY_FACE_HOLD_MS/);
  assert.match(css, /\.mk-pane\.is-crossfade/);
});

test("purity dial steps from the dial center and stands still on the face", () => {
  assert.equal(purityDialSteps(0, 24), 0);
  assert.equal(purityDialSteps(24, 24), 0);
  assert.equal(purityDialSteps(-24, 24), 0);
  assert.equal(purityDialSteps(25, 24), -1);
  assert.equal(purityDialSteps(-25, 24), 1);
  assert.equal(purityDialSteps(58, 24), -2);
  assert.equal(purityDialSteps(-58, 24), 2);
  assert.equal(purityDialSteps(50, 24), -1);
  assert.match(controls, /purityDialSteps\(state\.dy, state\.deadZone\)/);
  assert.match(controls, /\[data-arc="purity"\]/);
});

test("My Stack top stays reachable and un-popped dials pass page scrolls through", () => {
  assert.equal(stackReachFloor(900, 900), 900);
  assert.equal(stackReachFloor(900, 1100), 1100);
  assert.match(floor, /stackReachFloor/);
  assert.match(controls, /lockDialPageScroll\(\)/);
  assert.match(controls, /finishHold\(\)/);
  assert.match(css, /\.mk-knob-well \{[^}]*touch-action:\s*pan-y/);
  assert.match(css, /\.mk-knob-well:has\(\.mk-knob\.is-popped\) \{[^}]*touch-action:\s*none/);
  assert.match(header, /coinScrollBlocked/);
  assert.match(table, /downloadScroll\.current\.dragged/);
  assert.match(css, /\.stack-download \{[^}]*touch-action:\s*pan-y/);
  assert.match(css, /\.hp-coin \{[^}]*touch-action:\s*pan-y/);
});
