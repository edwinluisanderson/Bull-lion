import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { REST_STOP_PX, stopsPassed, stopsPassedLeaving } from "@/lib/page-snap";
import {
  STEAM_HINT_CLEAR_MS,
  STEAM_HINT_KEY,
  dismissSteamHint,
  hydrateSteamHint,
  resetSteamHint,
  resetSteamHintRuntime,
  steamHintPhase,
} from "@/lib/steam-hint";
import { buildFogField, fogAlpha, fogThreshold } from "@/lib/steam-fog-field";
import { APP_PREVIEW_VERSION, APP_VERSION, PREVIEW_ROUND, appVersionBadge } from "@/lib/version";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
const hint = readFileSync(new URL("../components/steam-hint.tsx", import.meta.url), "utf8");
const art = readFileSync(new URL("../lib/steam-hint-art.ts", import.meta.url), "utf8");
const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
const wheels = readFileSync(new URL("../components/wheel-readout.tsx", import.meta.url), "utf8");
const snap = readFileSync(new URL("../components/page-snap.tsx", import.meta.url), "utf8");

test("v8.10 preview badge uses round 7", () => {
  assert.match(APP_VERSION, /^v\d+\.\d+(\.\d+)?$/);
  assert.equal(Number.isInteger(PREVIEW_ROUND) && PREVIEW_ROUND >= 1, true);
  assert.equal(APP_PREVIEW_VERSION, `${APP_VERSION}-${PREVIEW_ROUND}`);
  assert.equal(appVersionBadge("preview"), `${APP_VERSION}-${PREVIEW_ROUND}`);
  assert.equal(appVersionBadge("production"), APP_VERSION);
  assert.equal(appVersionBadge(""), APP_VERSION);
});

test("Finger Paint loads as a CSS variable for the steam hint lettering", () => {
  assert.match(layout, /Finger_Paint/);
  assert.match(layout, /weight:\s*"400"/);
  assert.match(layout, /variable:\s*"--font-finger-paint"/);
  assert.match(layout, /fingerPaint\.variable/);
  assert.match(hint, /var\(--font-finger-paint\), "Finger Paint", cursive, sans-serif/);
});

test("both glass windows carry the locked-in frost, lettering, and filigree", () => {
  assert.match(css, /\.steam-fog \{[^}]*pointer-events:\s*none/);
  assert.match(css, /\.steam-fog \{[^}]*backdrop-filter:\s*blur\(4px\) saturate\(0\.55\) brightness\(1\.12\)/);
  assert.match(css, /\.steam-fog \{[^}]*-webkit-backdrop-filter:\s*blur\(4px\) saturate\(0\.55\) brightness\(1\.12\)/);
  assert.match(css, /radial-gradient\(ellipse 85% 65% at 32% 30%, rgba\(212, 224, 228, 0\.70\)/);
  assert.match(css, /radial-gradient\(ellipse 70% 60% at 72% 72%, rgba\(224, 232, 234, 0\.50\)/);
  assert.match(css, /linear-gradient\(180deg, rgba\(196, 208, 212, 0\.40\)/);
  assert.match(css, /inset 0 0 22px rgba\(255, 255, 255, 0\.28\), inset 0 0 8px rgba\(10, 32, 36, 0\.18\)/);
  assert.match(css, /border:\s*1px solid rgba\(255, 255, 255, 0\.30\)/);
  assert.match(css, /\.steam-fog-melt \{[^}]*border-radius:\s*8px/);
  assert.match(css, /\.steam-fog-reels \{[^}]*border-radius:\s*10px/);
  assert.match(css, /\.reel-grid \{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /\.reel-column \{[^}]*min-width:\s*0/);
  assert.match(css, /\.reel-grid > \.pull-debug \{[^}]*position:\s*absolute/);
  assert.match(hint, /328\.8/);
  assert.match(hint, /xMidYMid meet/);
  assert.match(hint, /requestAnimationFrame/);
  assert.match(hint, /document\.fonts\.ready/);
  assert.match(hint, /steam-fog-canvas/);
  assert.match(hint, /data-fog-state/);
  assert.match(hint, /start there/);
  assert.match(hint, /spin these/);
  assert.match(hint, /pull that/);
  assert.match(art, /lineWidth = 5\.1/);
  assert.match(art, /lineWidth = 2\.5/);
  assert.match(art, /letterSpacing = "0.04em"/);
  assert.match(art, /lineJoin = "round"/);
  assert.match(art, /M 78\.00 429\.00 C 108\.00 444\.00 190\.00 437\.00 265\.00 435\.00/);
  assert.match(art, /M 319\.13 484\.08 C 313\.12 487\.89, 308\.23 491\.53, 304\.28 495\.49/);
  assert.match(art, /M 77\.18 663\.76 C 76\.16 710\.79 78\.20 756\.80 77\.18 802\.81/);
  assert.match(art, /M 279\.61 830\.41 C 318\.46 840\.63 345\.04 805\.87 336\.86 752\.71/);
  assert.match(art, /196 - MELT_ORIGIN\.x, 484 - MELT_ORIGIN\.y/);
  assert.equal(art.includes("tendril"), false);
  assert.match(css, /\.gear-panel-nixie-live \{[^}]*z-index:\s*8/);
  assert.match(css, /\.melt-figure > \.melt-price-tag \{[^}]*z-index:\s*9/);
  assert.match(wheels, /<SteamMeltFog \/>/);
  assert.match(machine, /<SteamReelFog \/>/);
  const stage = machine.slice(machine.indexOf('className="reel-stage"'), machine.indexOf("<PullBall"));
  assert.ok(stage.indexOf('className="glass"') < stage.indexOf("<SteamReelFog"));
  assert.ok(machine.indexOf("<SteamReelFog") < machine.indexOf("<PullBall"));
});

test("the hint is first-visit only, touch-transparent, and restored from the scrap plate", () => {
  assert.equal(STEAM_HINT_KEY, "bull-lion:steam-hint-dismissed");
  assert.equal(STEAM_HINT_CLEAR_MS, 2500);
  assert.equal(machine.includes("localStorage"), false);
  assert.equal(machine.includes("<SteamHintReset />"), false);
  const tray = readFileSync(new URL("../components/settings-tray.tsx", import.meta.url), "utf8");
  assert.match(tray, /FOG RESET/);
  assert.match(tray, /resetSteamHint/);
  assert.match(tray, /scrollPageTo\(0, 480\)/);
  assert.match(hint, /scrollPageTo\(0, 480\)/);
  assert.match(css, /\.settings-fog \{[^}]*height:\s*78px/);
  assert.match(css, /\.settings-fog \{[^}]*width:\s*118px/);
  assert.match(css, /\.steam-fog-canvas/);
  assert.match(css, /\.steam-fog-art/);
  assert.equal(css.includes("@property --steam-t"), false);
  assert.equal(css.includes("steam-mask-melt"), false);
  assert.equal(/\.steam-fog-melt \{[^}]*mask:/.test(css), false);
  assert.equal(/\.steam-fog-reels \{[^}]*mask:/.test(css), false);
});

test("fog distance field starts at the origin lines and lingers on the metal rim", () => {
  const melt = buildFogField(80, 40, "melt");
  const reels = buildFogField(90, 60, "reels");
  const meltCenter = melt.cost[20 * 80 + 40]!;
  const meltRim = melt.cost[0]!;
  const reelOnLine = reels.cost[30 * 90 + 15]!;
  const reelBetween = reels.cost[8 * 90 + 30]!;
  const reelCorner = reels.cost[0]!;
  assert.ok(meltCenter < meltRim);
  assert.ok(reelOnLine < reelBetween);
  assert.ok(reelOnLine < reelCorner);
  assert.equal(fogAlpha(0, -2, 1), 1);
  assert.ok(fogThreshold(melt, 600, 2500) < melt.midCost);
  assert.ok(fogThreshold(melt, 1200, 2500) >= melt.midCost - 0.01);
  assert.ok(fogThreshold(melt, 2000, 2500) < melt.maxCost);
  assert.ok(fogThreshold(melt, 2500, 2500) > melt.maxCost);
});

test("steam hint runtime hydrates from storage and evaporates together", () => {
  const store = new Map<string, string>();
  const previous = globalThis.localStorage;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    },
  });
  try {
    resetSteamHintRuntime();
    hydrateSteamHint();
    assert.equal(steamHintPhase(), "fogged");
    dismissSteamHint();
    assert.equal(steamHintPhase(), "clearing");
    assert.equal(store.get(STEAM_HINT_KEY), "1");
    resetSteamHintRuntime();
    hydrateSteamHint();
    assert.equal(steamHintPhase(), "gone");
    resetSteamHint();
    assert.equal(steamHintPhase(), "fogged");
    assert.equal(store.has(STEAM_HINT_KEY), false);
  } finally {
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: previous });
    resetSteamHintRuntime();
  }
});

test("leaving a soft-close stop does not fire a pass cue", () => {
  assert.equal(REST_STOP_PX, 2);
  assert.deepEqual(stopsPassed(189.6, 191, [190.2]), [190.2]);
  assert.deepEqual(stopsPassedLeaving(189.6, 191, [190.2], 190.2), []);
  assert.deepEqual(stopsPassedLeaving(190, 191, [190], 190), []);
  assert.deepEqual(stopsPassedLeaving(100, 200, [190.2], null), [190.2]);
  assert.deepEqual(stopsPassedLeaving(100, 600, [190, 538], 190), [538]);
  assert.match(snap, /stopsPassedLeaving\(lastDrag, y, stops, departingStop\)/);
  assert.match(snap, /function landCue\(\): void \{\n  hapticSoftStop\(\);\n  pageLandClick\(\);\n\}/);
  assert.match(snap, /if \(next\.landed\) \{\n        markScrollCue\("land"\);\n        landCue\(\);\n      \}/);
});
