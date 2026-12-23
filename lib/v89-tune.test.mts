import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { ReelTuneDock, tuneCopySummary } from "@/components/reel-tune-panel";
import { HALO_TUNE_DEFAULTS } from "@/lib/halo-fade";
import { REEL_TUNE_DEFAULTS } from "@/lib/reel-tune";
import {
  MIXER_DEFAULTS,
  MIXER_GROUPS,
  mixerSliderDb,
  sliderToGainMultiplier,
} from "@/lib/sound-mixer";
import { APP_PREVIEW_VERSION, APP_VERSION, PREVIEW_ROUND, appVersionBadge } from "@/lib/version";
import { coastToneFrequency } from "@/lib/coast-tone";
import { ratchetToneActive } from "@/lib/ratchet-tone";

test("v8.9 preview badge uses round 2", () => {
  assert.match(APP_VERSION, /^v\d+\.\d+(\.\d+)?$/);
  assert.equal(Number.isInteger(PREVIEW_ROUND) && PREVIEW_ROUND >= 1, true);
  assert.equal(APP_PREVIEW_VERSION, `${APP_VERSION}-${PREVIEW_ROUND}`);
  assert.equal(appVersionBadge("preview"), `${APP_VERSION}-${PREVIEW_ROUND}`);
  assert.equal(appVersionBadge("production"), APP_VERSION);
});

test("absolute mixer defaults keep v8.8 loudness and reach mute or full scale", () => {
  assert.equal(mixerSliderDb(1), -60);
  assert.equal(mixerSliderDb(100), -6);
  assert.equal(sliderToGainMultiplier(0, 46), 0);
  assert.equal(sliderToGainMultiplier(46, 46), 1);
  assert.equal(sliderToGainMultiplier(13, 13), 1);
  assert.equal(sliderToGainMultiplier(100, 100), 1);
  assert.ok(sliderToGainMultiplier(100, 13) > 1);
  assert.equal(MIXER_DEFAULTS.deleteClunk, 94);
  assert.equal(MIXER_DEFAULTS.boardLiftPop, 75);
  assert.equal(MIXER_DEFAULTS.pageScrollClicks, 21);
  assert.equal(MIXER_GROUPS.length, 4);
  assert.equal(MIXER_GROUPS.reduce((count, group) => count + group.rows.length, 0), 19);
});

test("ratchet low-pass stays bypassed at 0% and uses the freewheel curve", () => {
  assert.equal(ratchetToneActive(0), false);
  assert.equal(ratchetToneActive(5), true);
  assert.equal(coastToneFrequency(0), 19000);
  assert.equal(coastToneFrequency(40), 3000);
  assert.equal(coastToneFrequency(100), 850);
});

test("Tune drawers start closed and Copy marks changed settings", () => {
  const html = renderToStaticMarkup(
    createElement(ReelTuneDock, {
      open: true,
      tune: REEL_TUNE_DEFAULTS,
      onToggle() {},
      onTune() {},
      onReset() {},
    }),
  );
  assert.match(html, />Tune</);
  assert.match(html, />Copy</);
  assert.match(html, />Reset</);
  assert.match(html, />Close</);
  assert.match(html, /aria-controls="reel-tune-physics"/);
  assert.match(html, /aria-controls="reel-tune-sounds"/);
  assert.match(html, /aria-label="Master"/);
  assert.match(html, /reel-tune-master-bar/);
  assert.equal(html.includes("Max speed (faces/sec)"), false);
  assert.equal(html.includes("Sound volume"), false);
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.reel-tune-sounds\s*\{[^}]*touch-action:\s*pan-y/);
  assert.match(css, /\.reel-tune-sounds\s*\{[^}]*overscroll-behavior:\s*contain/);
  assert.match(css, /\.reel-tune-sounds\s*\{[^}]*-webkit-overflow-scrolling:\s*touch/);
  assert.match(css, /\.reel-tune-topbar-actions \.reel-tune-reset,[\s\S]*?width:\s*auto/);
  const snap = readFileSync(new URL("../components/page-snap.tsx", import.meta.url), "utf8");
  assert.match(snap, /HANDLED_DRAG =[\s\S]*\.reel-tune-sounds/);
  assert.match(snap, /HANDLED_DRAG =[\s\S]*\.reel-tune-panel/);

  const summary = tuneCopySummary(REEL_TUNE_DEFAULTS, HALO_TUNE_DEFAULTS, MIXER_DEFAULTS, "v8.9");
  assert.match(summary, /Bull-lion Tune v8.9/);
  assert.match(summary, /Changed from defaults\nNone/);
  const changed = tuneCopySummary(
    { ...REEL_TUNE_DEFAULTS, autoBrake: 18 },
    HALO_TUNE_DEFAULTS,
    { ...MIXER_DEFAULTS, master: 80, ratchetLowPass: 10 },
    "v8.9",
  );
  assert.match(changed, /Auto brake \(faces\/sec lost per sec\): 18 \(changed\)/);
  assert.match(changed, /Master: 80 \(changed\)/);
  assert.match(changed, /Ratchet low-pass filter: 10% \(changed\)/);
});

test("reelSnap stays the v8.8 haptic click", () => {
  const click = readFileSync(new URL("./reel-click.ts", import.meta.url), "utf8");
  assert.match(click, /export function reelSnap\(\): void \{\n  hapticStageSnap\(\);\n  playReelClick\(false, false, true\);\n\}/);
});
