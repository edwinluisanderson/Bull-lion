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
const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
const wheels = readFileSync(new URL("../components/wheel-readout.tsx", import.meta.url), "utf8");
const snap = readFileSync(new URL("../components/page-snap.tsx", import.meta.url), "utf8");

test("v8.10 preview badge uses round 5", () => {
  assert.equal(APP_VERSION, "v8.10");
  assert.equal(PREVIEW_ROUND, 5);
  assert.equal(APP_PREVIEW_VERSION, "v8.10-5");
  assert.equal(appVersionBadge("preview"), "v8.10-5");
  assert.equal(appVersionBadge("production"), "v8.10");
  assert.equal(appVersionBadge(""), "v8.10");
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
  assert.match(hint, /0 0 296 76/);
  assert.match(hint, /0 0 304 240/);
  assert.match(hint, /xMidYMid meet/);
  assert.match(hint, /requestAnimationFrame/);
  assert.match(hint, /document\.fonts\.ready/);
  assert.match(hint, /steam-fog-canvas/);
  assert.match(hint, /data-fog-state/);
  assert.match(hint, /start there/);
  assert.match(hint, /spin these/);
  assert.match(hint, /pull that/);
  assert.match(hint, /lineWidth = 5\.1/);
  assert.match(hint, /lineWidth = 2\.5/);
  assert.match(hint, /letterSpacing = "0.04em"/);
  assert.match(hint, /lineJoin = "round"/);
  assert.match(hint, /M 26 29 C 18 50, 33 72, 26 88 C 19 110, 33 134, 26 156 C 19 174, 34 194, 26 215/);
  assert.match(hint, /M 235 29 C 243 49, 228 63, 235 75 C 242 87, 227 101, 235 121/);
  assert.match(hint, /M 224 192 C 262 202, 288 168, 280 116 C 272 68, 278 44, 292 28/);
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
  assert.match(machine, /<SteamHintReset \/>/);
  assert.match(hint, /scrollPageTo\(0, 480\)/);
  assert.match(css, /\.scrap-reset \{[^}]*min-height:\s*44px/);
  assert.match(css, /\.scrap-reset \{[^}]*min-width:\s*44px/);
  assert.match(css, /\.steam-fog-canvas/);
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
  const reelCross = reels.cost[30 * 90 + 45]!;
  const reelCorner = reels.cost[0]!;
  assert.ok(meltCenter < meltRim);
  assert.ok(reelCross < reelCorner);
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
