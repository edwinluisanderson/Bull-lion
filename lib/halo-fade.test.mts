import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { ReelTuneDock } from "@/components/reel-tune-panel";
import {
  HALO_FADE_POWER,
  HALO_FADE_START,
  HALO_FULLY_GONE,
  HALO_GOLD,
  HALO_TUNE_DEFAULTS,
  HALO_TUNE_FIELDS,
  clampHaloTune,
  clampHaloValue,
  haloCenterPulse,
  haloColor,
  haloGapUnit,
  haloPulseAtStops,
  haloSpeedFactor,
  reelHaloPaint,
  stepHaloTune,
} from "@/lib/halo-fade";
import {
  REEL_TUNE_DEFAULTS,
  REEL_TUNE_FIELDS,
  REEL_TUNE_STORAGE_KEY,
  type TuneStorage,
  getHaloTune,
  getReelTune,
  hydrateReelTune,
  readStoredHalo,
  readStoredTune,
  resetReelTune,
  setHaloTune,
  setReelTune,
} from "@/lib/reel-tune";

function memoryStorage(): TuneStorage & { dump(): string | null } {
  let raw: string | null = null;
  return {
    getItem(key: string) {
      return key === REEL_TUNE_STORAGE_KEY ? raw : null;
    },
    setItem(key: string, value: string) {
      if (key === REEL_TUNE_STORAGE_KEY) raw = value;
    },
    removeItem(key: string) {
      if (key === REEL_TUNE_STORAGE_KEY) raw = null;
    },
    dump() {
      return raw;
    },
  };
}

/** The locked ease-out. t is 0 at fade start and 1 when the halo is gone. */
function easeOutPower(speed: number): number {
  const t = (speed - HALO_FADE_START) / (HALO_FULLY_GONE - HALO_FADE_START);
  return (1 - t) ** HALO_FADE_POWER;
}

test("a lit stop is full on center, the gap dips to 35%, and a disabled stop is off", () => {
  assert.equal(haloGapUnit(35), 0.35);
  assert.equal(haloCenterPulse(0, true, true, 0.35), 1);
  assert.equal(haloCenterPulse(0.5, true, true, 0.35), 0.35);
  assert.equal(haloCenterPulse(1, true, true, 0.35), 1);
  assert.equal(haloCenterPulse(0, false, true, 0.35), 0);
  assert.equal(haloCenterPulse(1, true, false, 0.35), 0);
  assert.equal(haloCenterPulse(0, false, false, 0.35), 0);
  assert.equal(haloCenterPulse(0.5, false, false, 0.35), 0);
  assert.equal(haloCenterPulse(1, false, false, 0.35), 0);

  const crossing = haloCenterPulse(0.5, true, false, 0.35);
  assert.ok(crossing > 0 && crossing < 0.35, `lit into disabled halfway ${crossing}`);
  let previous = haloCenterPulse(0, true, false, 0.35);
  for (let step = 1; step <= 8; step += 1) {
    const next = haloCenterPulse(step / 8, true, false, 0.35);
    assert.ok(next <= previous + 1e-12, `pulse rose at ${step / 8}: ${previous} -> ${next}`);
    assert.equal(Number.isFinite(next), true);
    previous = next;
  }
  assert.equal(previous, 0);

  assert.equal(haloCenterPulse(0.5, true, true, 0), 0);
  assert.equal(haloCenterPulse(0, true, true, 0), 1);
  assert.equal(haloCenterPulse(0.5, true, true, 1), 1);
  assert.equal(haloCenterPulse(Number.NaN, true, true, 0.35), 1);
});

test("stretch rows pulse from the payline the same way the cylinder does", () => {
  const height = 86;
  const centered = haloPulseAtStops([{ offset: 0, lit: true }, { offset: 1, lit: true }], 0.35);
  assert.equal(centered, 1);
  const gap = haloPulseAtStops([{ offset: -0.5, lit: true }, { offset: 0.5, lit: true }], 0.35);
  assert.equal(gap, 0.35);
  const gray = haloPulseAtStops([{ offset: 0, lit: false }, { offset: 1, lit: true }], 0.35);
  assert.equal(gray, 0);
  const painted = reelHaloPaint({
    reel: "weight",
    shown: 0,
    items: [],
    velocity: 0,
    gapDimPercent: 35,
    itemHeight: height,
    stretchRows: [
      { screenTop: height * 0.5, value: 1 },
      { screenTop: height * 1.5, value: 2 },
    ],
    stretchLit: (value) => value !== 2,
  });
  assert.equal(painted.color, HALO_GOLD);
  assert.ok(painted.opacity > 0 && painted.opacity < 0.35, `stretch gap ${painted.opacity}`);
  const off = reelHaloPaint({
    reel: "count",
    shown: 4,
    items: [{ disabled: true }],
    velocity: 3,
    itemHeight: height,
    stretchRows: [{ screenTop: height, value: 500 }],
    stretchLit: () => false,
  });
  assert.equal(off.opacity, 0);
  assert.equal(off.color, HALO_GOLD);
});

test("the speed fade holds through 2.5 faces/sec and eases out to 0 at 15", () => {
  assert.equal(HALO_FADE_POWER, 1.4);
  assert.equal(haloSpeedFactor(0), 1);
  assert.equal(haloSpeedFactor(2.5), 1);
  assert.equal(haloSpeedFactor(-2.5), 1);
  assert.equal(haloSpeedFactor(2.49), 1);
  for (const speed of [5, 8.75, 12.5]) {
    assert.ok(Math.abs(haloSpeedFactor(speed) - easeOutPower(speed)) < 1e-12, `speed ${speed}`);
    assert.equal(haloSpeedFactor(-speed), haloSpeedFactor(speed));
  }
  assert.ok(haloSpeedFactor(5) < 1, "the fade has begun by 5 faces/sec");
  assert.ok(haloSpeedFactor(5) > haloSpeedFactor(8.75));
  assert.ok(haloSpeedFactor(8.75) > haloSpeedFactor(12.5));
  assert.ok(haloSpeedFactor(12.5) > 0);
  const earlyDrop = 1 - haloSpeedFactor(5);
  const lateDrop = haloSpeedFactor(12.5) - haloSpeedFactor(15);
  assert.ok(earlyDrop > lateDrop, "the curve drops sooner than it finishes");
  assert.equal(haloSpeedFactor(15), 0);
  assert.equal(haloSpeedFactor(15.01), 0);
  assert.equal(haloSpeedFactor(40), 0);
  assert.equal(haloSpeedFactor(Number.POSITIVE_INFINITY), 0);
  assert.equal(haloSpeedFactor(Number.NaN), 0);

  assert.equal(haloSpeedFactor(0, 12, 4), 1);
  assert.equal(haloSpeedFactor(12, 12, 4), 1);
  assert.equal(haloSpeedFactor(12.5, 12, 4), 0);
  assert.equal(Number.isNaN(haloSpeedFactor(8, 12, 4)), false);
  assert.equal(haloSpeedFactor(5, 5, 5), 1);
  assert.equal(haloSpeedFactor(5.5, 5, 5), 0);
  assert.equal(Number.isNaN(haloSpeedFactor(8, Number.NaN, 0)), false);
});

test("metal takes the centered tint and weight and count stay pale gold", () => {
  assert.equal(HALO_GOLD, "#f0d78c");
  const metals = [{ tint: "#f0c14a" }, { tint: "#e08a56", disabled: true }, { tint: "#d9e2ea" }];
  const gold = reelHaloPaint({ reel: "metal", shown: 0, items: metals, velocity: 0 });
  assert.equal(gold.color, "#f0c14a");
  assert.equal(gold.opacity, 1);
  const copper = reelHaloPaint({ reel: "metal", shown: 1, items: metals, velocity: 0 });
  assert.equal(copper.color, "#e08a56");
  assert.equal(copper.opacity, 0);
  const silver = reelHaloPaint({ reel: "metal", shown: 2, items: metals, velocity: 0 });
  assert.equal(silver.color, "#d9e2ea");
  assert.equal(haloColor("weight", "#e08a56"), HALO_GOLD);
  assert.equal(haloColor("count", "var(--melt-digit)"), HALO_GOLD);
  assert.equal(haloColor("metal", "  #d9e2ea  "), "#d9e2ea");
  assert.equal(haloColor("metal", ""), HALO_GOLD);
  assert.equal(haloColor("metal", null), HALO_GOLD);
  const weight = reelHaloPaint({
    reel: "weight",
    shown: 0.5,
    items: [{ tint: "#e08a56" }, { tint: "#e08a56" }],
    velocity: 0,
    gapDimPercent: 35,
  });
  assert.equal(weight.color, HALO_GOLD);
  assert.equal(weight.opacity, 0.35);
  const spinning = reelHaloPaint({
    reel: "count",
    shown: 3,
    items: [{}, {}, {}, {}],
    velocity: 15,
    gapDimPercent: 35,
  });
  assert.equal(spinning.opacity, 0);
  assert.equal(spinning.color, HALO_GOLD);
  const fading = reelHaloPaint({
    reel: "count",
    shown: 3,
    items: [{}, {}, {}, {}],
    velocity: 5,
  });
  assert.ok(Math.abs(fading.opacity - easeOutPower(5)) < 1e-12);
});

test("halo tune defaults, clamps, and a saved v4 tune without the new fields", () => {
  assert.equal(REEL_TUNE_STORAGE_KEY, "bull-lion.reel-tune.v4");
  assert.equal(REEL_TUNE_FIELDS.length, 15);
  assert.deepEqual(
    REEL_TUNE_FIELDS.map((field) => field.fallback),
    [42, 3, 3, 22, 1, 1, 16, 10, 20, 20, 42, 2.2, 0.5, 2, 4],
  );
  assert.equal(HALO_TUNE_FIELDS.length, 3);
  assert.equal(HALO_TUNE_DEFAULTS.haloFadeStart, 2.5);
  assert.equal(HALO_TUNE_DEFAULTS.haloFullyGone, 15);
  assert.equal(HALO_TUNE_DEFAULTS.haloGapDim, 35);
  for (const field of HALO_TUNE_FIELDS) {
    assert.equal(field.fallback, HALO_TUNE_DEFAULTS[field.key]);
    assert.ok(field.fallback >= field.min && field.fallback <= field.max, field.key);
  }
  assert.equal(clampHaloValue("haloFadeStart", 0), 0.5);
  assert.equal(clampHaloValue("haloFadeStart", -3), 0.5);
  assert.equal(clampHaloValue("haloFadeStart", 20), 12);
  assert.equal(clampHaloValue("haloFadeStart", 2.24), 2);
  assert.equal(clampHaloValue("haloFadeStart", 2.25), 2.5);
  assert.equal(clampHaloValue("haloFadeStart", "nope"), 2.5);
  assert.equal(clampHaloValue("haloFullyGone", 3), 4);
  assert.equal(clampHaloValue("haloFullyGone", 31), 30);
  assert.equal(clampHaloValue("haloFullyGone", 15.24), 15);
  assert.equal(clampHaloValue("haloFullyGone", 15.26), 15.5);
  assert.equal(clampHaloValue("haloGapDim", -10), 0);
  assert.equal(clampHaloValue("haloGapDim", 140), 100);
  assert.equal(clampHaloValue("haloGapDim", 32), 30);
  assert.equal(clampHaloValue("haloGapDim", 33), 35);
  assert.equal(clampHaloValue("haloGapDim", "nope"), 35);
  assert.equal(stepHaloTune(HALO_TUNE_DEFAULTS, "haloFadeStart", 1).haloFadeStart, 3);
  assert.equal(stepHaloTune(HALO_TUNE_DEFAULTS, "haloFadeStart", -1).haloFadeStart, 2);
  assert.equal(stepHaloTune(HALO_TUNE_DEFAULTS, "haloFullyGone", 1).haloFullyGone, 15.5);
  assert.equal(stepHaloTune({ ...HALO_TUNE_DEFAULTS, haloFullyGone: 4 }, "haloFullyGone", -1).haloFullyGone, 4);
  assert.equal(stepHaloTune({ ...HALO_TUNE_DEFAULTS, haloFullyGone: 30 }, "haloFullyGone", 1).haloFullyGone, 30);
  assert.equal(stepHaloTune(HALO_TUNE_DEFAULTS, "haloGapDim", 1).haloGapDim, 40);
  assert.equal(stepHaloTune(HALO_TUNE_DEFAULTS, "haloGapDim", -1).haloGapDim, 30);
  assert.equal(stepHaloTune({ ...HALO_TUNE_DEFAULTS, haloGapDim: 0 }, "haloGapDim", -1).haloGapDim, 0);
  assert.equal(stepHaloTune({ ...HALO_TUNE_DEFAULTS, haloGapDim: 100 }, "haloGapDim", 1).haloGapDim, 100);
  assert.deepEqual(clampHaloTune(null), HALO_TUNE_DEFAULTS);
  assert.equal(clampHaloTune({ haloFadeStart: 12, haloFullyGone: 4 }).haloFullyGone, 4);
  assert.equal(clampHaloTune({ haloFadeStart: 12, haloFullyGone: 4 }).haloFadeStart, 12);

  const omitted = JSON.stringify({ v: 4, values: { still: 14, maxSpeed: 33 } });
  const halo = readStoredHalo(omitted);
  assert.equal(halo.haloFadeStart, 2.5);
  assert.equal(halo.haloFullyGone, 15);
  assert.equal(halo.haloGapDim, 35);
  assert.equal(readStoredTune(omitted).still, 14);
  assert.equal(readStoredTune(omitted).maxSpeed, 33);
  assert.equal(readStoredTune(omitted).nudgeSpeed, 4);
  assert.equal(readStoredTune(omitted).autoBrake, 22);
  assert.deepEqual(readStoredHalo("not json"), HALO_TUNE_DEFAULTS);
  assert.deepEqual(readStoredHalo(JSON.stringify({ v: 3, values: { haloFadeStart: 8 } })), HALO_TUNE_DEFAULTS);
  assert.equal(readStoredHalo(JSON.stringify({ v: 4, values: { haloGapDim: 140, haloFadeStart: "x" } })).haloGapDim, 100);
  assert.equal(readStoredHalo(JSON.stringify({ v: 4, values: { haloGapDim: 0, haloFadeStart: 0.5 } })).haloGapDim, 0);
  assert.equal(readStoredHalo(JSON.stringify({ v: 4, values: { haloGapDim: 0, haloFadeStart: 0.5 } })).haloFadeStart, 0.5);
  assert.equal(readStoredHalo(JSON.stringify({ v: 4, values: { haloGapDim: 140, haloFadeStart: "x" } })).haloFadeStart, 2.5);

  const storage = memoryStorage();
  try {
    setHaloTune({ haloFadeStart: 4, haloFullyGone: 20, haloGapDim: 50 }, storage);
    setReelTune({ still: 12 }, storage);
    assert.equal(getReelTune().still, 12);
    assert.equal(getReelTune().maxSpeed, REEL_TUNE_DEFAULTS.maxSpeed);
    assert.equal(getHaloTune().haloFadeStart, 4);
    assert.equal(getHaloTune().haloFullyGone, 20);
    assert.equal(getHaloTune().haloGapDim, 50);
    const again = hydrateReelTune(storage);
    assert.equal(again.still, 12);
    assert.equal(again.nudgeSpeed, 4);
    assert.equal(getHaloTune().haloFadeStart, 4);
    assert.equal(getHaloTune().haloGapDim, 50);
    const restored = resetReelTune(storage);
    assert.equal(storage.dump(), null);
    assert.deepEqual(restored, REEL_TUNE_DEFAULTS);
    assert.deepEqual(getHaloTune(), HALO_TUNE_DEFAULTS);
    assert.equal(getReelTune().nudgeSpeed, 4);
  } finally {
    resetReelTune(storage);
  }
});

test("the tune dock keeps the 15 physics rows and adds the three halo sliders after them", () => {
  const props = {
    tune: REEL_TUNE_DEFAULTS,
    onToggle() {},
    onTune() {},
    onReset() {},
  };
  const first = renderToStaticMarkup(createElement(ReelTuneDock, { ...props, open: true, index: 0, drawer: "physics" }));
  assert.match(first, /Max speed \(faces\/sec\)/);
  assert.equal(first.includes("Halo fade start"), false);
  for (const [offset, field] of HALO_TUNE_FIELDS.entries()) {
    const html = renderToStaticMarkup(
      createElement(ReelTuneDock, { ...props, open: true, index: REEL_TUNE_FIELDS.length + offset, drawer: "physics" }),
    );
    assert.equal(html.includes(field.label), true, field.label);
    assert.match(html, new RegExp(`Default ${field.fallback}`));
    assert.match(html, />Reset</);
    assert.equal(html.includes("Max speed (faces/sec)"), false, field.label);
  }
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const halo = css.match(/\.reel-halo\s*\{[^}]*\}/)?.[0] ?? "";
  assert.match(halo, /pointer-events:\s*none/);
  assert.match(halo, /top:\s*50%/);
  assert.match(halo, /transform:\s*translateY\(-50%\)/);
  assert.match(halo, /left:\s*4px/);
  assert.match(halo, /right:\s*4px/);
  const active = css.match(/\.symbol-plate\.is-active\s*\{[^}]*\}/)?.[0] ?? "";
  assert.equal(active.includes("radial-gradient"), false);
  assert.match(active, /opacity:\s*1/);
  const reel = readFileSync(new URL("../components/reel.tsx", import.meta.url), "utf8");
  assert.match(reel, /className="reel-halo"/);
  assert.match(reel, /pointerEvents:\s*"none"/);
  assert.equal(reel.includes("inset 0 0 0 1px ${row.tint}"), false);
  assert.equal(reel.includes("var(--melt-digit-glow)"), false);
  assert.match(reel, /dragFollowShown\(/);
  assert.match(reel, /publishNameDrum\(shown, velocity\)/);
});
