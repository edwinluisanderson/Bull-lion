import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { ReelTuneDock } from "@/components/reel-tune-panel";
import { BRAKE_PRESETS, REEL_SPEED_CAP, brakeDecel } from "@/lib/drum";
import {
  FINGER_BOOST_ACCEL,
  FINGER_BRAKE_HARD,
  FINGER_BRAKE_LIGHT,
  FINGER_BRAKE_OPPOSE,
  FINGER_BRAKE_STILL,
  FLICK_TOP_SPEED,
  fingerBrakeDecel,
  planFingerRelease,
  planFlickLanding,
  windFlickSpeed,
} from "@/lib/flick-physics";
import {
  REEL_TUNE_DEFAULTS,
  REEL_TUNE_FIELDS,
  REEL_TUNE_STORAGE_KEY,
  type TuneStorage,
  clampTuneValue,
  getReelTune,
  hydrateReelTune,
  readStoredTune,
  resetReelTune,
  serializeTune,
  setReelTune,
  toggleReelPanel,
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

test("tuning defaults are the round 6 constants", () => {
  resetReelTune(null);
  assert.equal(REEL_TUNE_DEFAULTS.flickDecel, BRAKE_PRESETS.light);
  assert.equal(REEL_TUNE_DEFAULTS.flickDecel, 8);
  assert.equal(REEL_TUNE_DEFAULTS.stack, 1);
  assert.equal(REEL_TUNE_DEFAULTS.topSpeed, FLICK_TOP_SPEED);
  assert.equal(REEL_TUNE_DEFAULTS.topSpeed, 30);
  assert.equal(REEL_TUNE_DEFAULTS.still, FINGER_BRAKE_STILL);
  assert.equal(REEL_TUNE_DEFAULTS.light, FINGER_BRAKE_LIGHT);
  assert.equal(REEL_TUNE_DEFAULTS.against, FINGER_BRAKE_HARD);
  assert.equal(REEL_TUNE_DEFAULTS.againstClimb, FINGER_BRAKE_OPPOSE);
  assert.equal(FINGER_BOOST_ACCEL, 48);
  assert.equal(REEL_SPEED_CAP, 20);
  assert.equal(brakeDecel(), 8);
  assert.equal(fingerBrakeDecel(12, 0), 8);
  assert.equal(fingerBrakeDecel(12, 1), 3);
  assert.equal(fingerBrakeDecel(12, -1), 11 + 22);
  assert.equal(windFlickSpeed(10, 4), 14);
  assert.equal(windFlickSpeed(0, 40), 30);
});

test("a tuned value changes the next flick and brake the same way on every reel", () => {
  const storage = memoryStorage();
  try {
    setReelTune({ flickDecel: 4, still: 16, stack: 0.5, topSpeed: 24 }, storage);
    const stops = [5, 16, 9].map(
      (count) =>
        planFlickLanding({
          position: 1,
          velocity: 4,
          decel: brakeDecel(),
          count,
          isEnabled: () => true,
        }).stop,
    );
    assert.equal(brakeDecel(), 4);
    assert.equal(stops[0], stops[1]);
    assert.equal(stops[1], stops[2]);
    const coast = planFlickLanding({
      position: 1,
      velocity: 4,
      decel: 8,
      count: 40,
      isEnabled: () => true,
    }).stop;
    assert.ok(Math.abs(stops[0] - 1) > Math.abs(coast - 1), "lower coast brake travels farther");
    const brakes = [5, 16, 9].map(() => fingerBrakeDecel(20, 0));
    assert.deepEqual(brakes, [16, 16, 16]);
    const stacked = [5, 16, 9].map(() => windFlickSpeed(10, 8));
    assert.deepEqual(stacked, [14, 14, 14]);
    assert.equal(windFlickSpeed(0, 80), 24);
  } finally {
    resetReelTune(storage);
  }
});

test("tuning clamps zero, negative, and runaway values", () => {
  assert.equal(clampTuneValue("flickDecel", 0), 1);
  assert.equal(clampTuneValue("flickDecel", -4), 1);
  assert.equal(clampTuneValue("still", -9), 1);
  assert.equal(clampTuneValue("light", 0), 1);
  assert.equal(clampTuneValue("against", -1), 1);
  assert.equal(clampTuneValue("againstClimb", -3), 0);
  assert.equal(clampTuneValue("topSpeed", 10000), 60);
  assert.equal(clampTuneValue("topSpeed", 0), 1);
  assert.equal(clampTuneValue("stack", 9), 2);
  assert.equal(clampTuneValue("flickDecel", "nope"), 8);
  const storage = memoryStorage();
  try {
    setReelTune({ still: -20, topSpeed: 400 }, storage);
    assert.equal(getReelTune().still, 1);
    assert.equal(getReelTune().topSpeed, 60);
    assert.equal(fingerBrakeDecel(10, 0), 1);
  } finally {
    resetReelTune(storage);
  }
});

test("tuning survives localStorage and ignores corrupt values", () => {
  const storage = memoryStorage();
  try {
    setReelTune({ still: 12, light: 5 }, storage);
    const again = hydrateReelTune(storage);
    assert.equal(again.still, 12);
    assert.equal(again.light, 5);
    assert.equal(again.flickDecel, 8);
    assert.equal(fingerBrakeDecel(10, 0), 12);
    storage.setItem(REEL_TUNE_STORAGE_KEY, "not json");
    assert.equal(hydrateReelTune(storage).still, 8);
    storage.setItem(REEL_TUNE_STORAGE_KEY, JSON.stringify({ v: 2, values: { still: 20 } }));
    assert.equal(readStoredTune(storage.dump()).still, 8);
    storage.setItem(
      REEL_TUNE_STORAGE_KEY,
      JSON.stringify({ v: 1, values: { still: -9, topSpeed: 500, flickDecel: "x", stack: 0.25 } }),
    );
    const clamped = hydrateReelTune(storage);
    assert.equal(clamped.still, 1);
    assert.equal(clamped.topSpeed, 60);
    assert.equal(clamped.flickDecel, 8);
    assert.equal(clamped.stack, 0.3);
    assert.equal(serializeTune(REEL_TUNE_DEFAULTS).includes('"v":1'), true);
  } finally {
    resetReelTune(storage);
  }
});

test("reset restores the built-in reel tune", () => {
  const storage = memoryStorage();
  try {
    setReelTune({ still: 14, flickDecel: 4, stack: 0.5 }, storage);
    assert.notEqual(storage.dump(), null);
    const restored = resetReelTune(storage);
    assert.equal(storage.dump(), null);
    assert.deepEqual(restored, REEL_TUNE_DEFAULTS);
    assert.equal(brakeDecel(), 8);
    assert.equal(fingerBrakeDecel(9, 0), FINGER_BRAKE_STILL);
    assert.equal(windFlickSpeed(10, 4), 14);
  } finally {
    resetReelTune(storage);
  }
});

test("the tune toggle opens and closes the panel", () => {
  assert.equal(toggleReelPanel(false), true);
  assert.equal(toggleReelPanel(true), false);
  const props = {
    tune: REEL_TUNE_DEFAULTS,
    onToggle() {},
    onTune() {},
    onReset() {},
  };
  const closed = renderToStaticMarkup(createElement(ReelTuneDock, { ...props, open: false }));
  assert.match(closed, /aria-expanded="false"/);
  assert.match(closed, />Tune</);
  assert.equal(closed.includes("Reset"), false);
  assert.equal(closed.includes("Flick distance"), false);
  const open = renderToStaticMarkup(createElement(ReelTuneDock, { ...props, open: true }));
  assert.match(open, /aria-expanded="true"/);
  assert.match(open, />Close</);
  assert.match(open, /Flick distance/);
  // Looks-pass mock: the open panel shows one setting at a time, with prev/next.
  assert.match(open, /aria-label="Previous setting"/);
  assert.match(open, /aria-label="Next setting"/);
  assert.equal(open.includes("Flick stacking"), false);
  assert.match(open, /Default 8/);
  assert.match(open, />Reset</);
  assert.match(open, /reel-tune-panel/);
  for (const [index, field] of REEL_TUNE_FIELDS.entries()) {
    const html = renderToStaticMarkup(createElement(ReelTuneDock, { ...props, open: true, index }));
    assert.match(html, new RegExp(field.label));
    assert.match(html, />Reset</);
    assert.match(html, />Close</);
    for (const other of REEL_TUNE_FIELDS) {
      if (other.key !== field.key) assert.equal(html.includes(other.label), false, other.label);
    }
  }
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.reel-tune-dock\[data-open="false"\]\s*\{[^}]*top:\s*212px/);
  assert.match(css, /min-height:\s*44px/);
});

test("a grabbed throw is capped at top speed and lands the same on every reel", () => {
  resetReelTune(null);
  const counts = [5, 16, 9];
  const landed = (finger: number, reelVelocity: number) => {
    const release = planFingerRelease({
      spinAtContact: reelVelocity,
      braking: false,
      reelVelocity,
      fingerVelocity: finger,
    });
    return counts.map((count) => {
      const plan = planFlickLanding({
        position: 2,
        velocity: release.velocity,
        decel: brakeDecel(),
        count,
        isEnabled: () => true,
      });
      return { velocity: release.velocity, stop: plan.stop, travel: plan.stop - 2 };
    });
  };
  try {
    const still = landed(-48, 0);
    const spinning = landed(-48, -6);
    assert.equal(still[0].velocity, -30);
    assert.deepEqual(spinning.map((run) => run.velocity), still.map((run) => run.velocity));
    assert.deepEqual(spinning.map((run) => run.travel), still.map((run) => run.travel));
    assert.equal(still[0].travel, still[1].travel);
    assert.equal(still[1].travel, still[2].travel);
    for (const run of still) assert.equal(run.stop, Math.round(run.stop));
    setReelTune({ topSpeed: 12 });
    const lowered = landed(-40, -3);
    assert.equal(lowered[0].velocity, -12);
    assert.equal(lowered[0].travel, lowered[1].travel);
    assert.equal(lowered[1].travel, lowered[2].travel);
    for (const run of lowered) assert.equal(run.stop, Math.round(run.stop));
  } finally {
    resetReelTune(null);
  }
});
