import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { ReelTuneDock } from "@/components/reel-tune-panel";
import { BRAKE_PRESETS, REEL_SPEED_CAP, brakeDecel } from "@/lib/drum";
import {
  FINGER_BRAKE_HARD,
  FINGER_BRAKE_LIGHT,
  FINGER_BRAKE_OPPOSE,
  FINGER_BRAKE_STILL,
  FLICK_REFERENCE_FACE_PX,
  FLICK_TOP_SPEED,
  fingerBrakeDecel,
  planFingerRelease,
  planFlickLanding,
  shapeFlickSpeed,
  windFlickSpeed,
} from "@/lib/flick-physics";
import {
  MEDIUM_AGAINST_FACES_PER_SEC,
  MEDIUM_FLICK_FACES_PER_SEC,
  MEDIUM_FLICK_PX_PER_SEC,
  REEL_TUNE_DEFAULTS,
  REEL_TUNE_FIELDS,
  REEL_TUNE_STORAGE_KEY,
  type TuneStorage,
  clampTuneValue,
  getReelTune,
  hydrateReelTune,
  readStoredTune,
  rectsOverlap,
  resetReelTune,
  serializeTune,
  setReelTune,
  stepReelTune,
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

test("tuning defaults are the plain-unit rates", () => {
  resetReelTune(null);
  assert.equal(REEL_TUNE_STORAGE_KEY, "bull-lion.reel-tune.v4");
  assert.equal(REEL_TUNE_FIELDS.length, 15);
  assert.equal(REEL_TUNE_FIELDS.map((field) => field.label).some((label) => label.startsWith("Edge")), false);
  assert.equal(
    REEL_TUNE_FIELDS.findIndex((field) => field.key === "flickStrength"),
    REEL_TUNE_FIELDS.findIndex((field) => field.key === "firstFlick") - 2,
  );
  assert.equal(
    REEL_TUNE_FIELDS.findIndex((field) => field.key === "flickCurve"),
    REEL_TUNE_FIELDS.findIndex((field) => field.key === "firstFlick") - 1,
  );
  assert.equal(BRAKE_PRESETS.light, 8);
  assert.equal(REEL_TUNE_DEFAULTS.autoBrake, 22);
  assert.equal(REEL_TUNE_DEFAULTS.firstFlick, 16);
  assert.equal(FLICK_TOP_SPEED, 30);
  assert.equal(REEL_TUNE_DEFAULTS.maxSpeed, 42);
  assert.equal(REEL_TUNE_DEFAULTS.coastTime, 3);
  assert.equal(REEL_TUNE_DEFAULTS.coastBrake, 3);
  assert.equal(
    REEL_TUNE_FIELDS.findIndex((field) => field.key === "coastBrake"),
    REEL_TUNE_FIELDS.findIndex((field) => field.key === "coastTime") + 1,
  );
  assert.equal(
    REEL_TUNE_FIELDS.findIndex((field) => field.key === "autoBrake"),
    REEL_TUNE_FIELDS.findIndex((field) => field.key === "coastBrake") + 1,
  );
  assert.equal(MEDIUM_FLICK_PX_PER_SEC, 700);
  assert.equal(Math.round(MEDIUM_FLICK_PX_PER_SEC / FLICK_REFERENCE_FACE_PX), MEDIUM_FLICK_FACES_PER_SEC);
  assert.equal(REEL_TUNE_DEFAULTS.flickStrength, 1);
  assert.equal(REEL_TUNE_DEFAULTS.flickCurve, 1);
  assert.equal(REEL_TUNE_DEFAULTS.flickBoost, 10);
  assert.equal(FINGER_BRAKE_STILL, 8);
  assert.equal(FINGER_BRAKE_LIGHT, 3);
  assert.equal(REEL_TUNE_DEFAULTS.still, 20);
  assert.equal(REEL_TUNE_DEFAULTS.light, 20);
  assert.equal(MEDIUM_AGAINST_FACES_PER_SEC, 1);
  assert.equal(FINGER_BRAKE_HARD + FINGER_BRAKE_OPPOSE * MEDIUM_AGAINST_FACES_PER_SEC, 33);
  assert.equal(REEL_TUNE_DEFAULTS.against, 42);
  assert.equal(REEL_TUNE_DEFAULTS.flickLine, 2.2);
  assert.equal(REEL_TUNE_DEFAULTS.shortStroke, 0.5);
  assert.equal(REEL_TUNE_DEFAULTS.longStroke, 2);
  assert.equal(
    REEL_TUNE_FIELDS.findIndex((field) => field.key === "flickLine"),
    REEL_TUNE_FIELDS.findIndex((field) => field.key === "against") + 1,
  );
  assert.equal(
    REEL_TUNE_FIELDS.findIndex((field) => field.key === "shortStroke"),
    REEL_TUNE_FIELDS.findIndex((field) => field.key === "flickLine") + 1,
  );
  assert.equal(
    REEL_TUNE_FIELDS.findIndex((field) => field.key === "longStroke"),
    REEL_TUNE_FIELDS.findIndex((field) => field.key === "shortStroke") + 1,
  );
  assert.equal(REEL_SPEED_CAP, 20);
  assert.equal(brakeDecel(), 22);
  assert.equal(fingerBrakeDecel(12, 0), 20);
  assert.equal(fingerBrakeDecel(12, 1), 20);
  assert.equal(fingerBrakeDecel(12, -1), 42);
  assert.equal(fingerBrakeDecel(12, -6), fingerBrakeDecel(12, -0.4));
  assert.equal(shapeFlickSpeed(8), 8);
  assert.equal(shapeFlickSpeed(30), 30);
  assert.equal(windFlickSpeed(0, 50), 42);
  for (const field of REEL_TUNE_FIELDS) {
    if (field.label.includes("(")) {
      assert.match(field.label, /\((faces\/sec²|faces\/sec lost per sec|faces\/sec|sec|faces)\)/);
    }
    assert.equal(field.fallback, REEL_TUNE_DEFAULTS[field.key]);
  }
});

test("a tuned value changes the next flick and brake the same way on every reel", () => {
  const storage = memoryStorage();
  try {
    setReelTune({ autoBrake: 4, still: 16, flickBoost: 4, maxSpeed: 24, flickCurve: 1, flickStrength: 1 }, storage);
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
  assert.equal(clampTuneValue("autoBrake", 0), 1);
  assert.equal(clampTuneValue("autoBrake", -4), 1);
  assert.equal(clampTuneValue("autoBrake", 100), 40);
  assert.equal(clampTuneValue("autoBrake", 8.2), 8);
  assert.equal(clampTuneValue("still", -9), 1);
  assert.equal(clampTuneValue("light", 0), 1);
  assert.equal(clampTuneValue("against", -1), 1);
  assert.equal(clampTuneValue("against", 90), 80);
  assert.equal(clampTuneValue("flickStrength", 0.1), 0.25);
  assert.equal(clampTuneValue("flickStrength", 4), 3);
  assert.equal(clampTuneValue("flickStrength", 1.02), 1);
  assert.equal(stepReelTune(REEL_TUNE_DEFAULTS, "flickStrength", 1).flickStrength, 1.05);
  assert.equal(clampTuneValue("flickCurve", 0.2), 0.5);
  assert.equal(clampTuneValue("flickCurve", 5), 4);
  assert.equal(stepReelTune(REEL_TUNE_DEFAULTS, "flickCurve", -1).flickCurve, 0.9);
  assert.equal(clampTuneValue("firstFlick", 0), 1);
  assert.equal(clampTuneValue("firstFlick", 80), 60);
  assert.equal(clampTuneValue("maxSpeed", 10000), 60);
  assert.equal(clampTuneValue("maxSpeed", 0), 1);
  assert.equal(clampTuneValue("flickBoost", -1), 0);
  assert.equal(clampTuneValue("flickBoost", 40), 40);
  assert.equal(clampTuneValue("flickBoost", 80), 60);
  assert.equal(clampTuneValue("coastTime", -1), 0);
  assert.equal(clampTuneValue("coastTime", 9), 5);
  assert.equal(clampTuneValue("coastTime", 0.24), 0.2);
  assert.equal(clampTuneValue("coastBrake", -1), 0);
  assert.equal(clampTuneValue("coastBrake", 50), 40);
  assert.equal(stepReelTune(REEL_TUNE_DEFAULTS, "coastBrake", 1).coastBrake, 3.5);
  assert.equal(stepReelTune(REEL_TUNE_DEFAULTS, "coastBrake", -1).coastBrake, 2.5);
  assert.equal(clampTuneValue("autoBrake", "nope"), 22);
  const storage = memoryStorage();
  try {
    setReelTune({ still: -20, maxSpeed: 400 }, storage);
    assert.equal(getReelTune().still, 1);
    assert.equal(getReelTune().maxSpeed, 60);
    assert.equal(fingerBrakeDecel(10, 0), 1);
    const stepped = stepReelTune(REEL_TUNE_DEFAULTS, "firstFlick", -1);
    assert.equal(stepped.firstFlick, 15);
    assert.equal(stepReelTune(REEL_TUNE_DEFAULTS, "coastTime", 1).coastTime, 3.1);
    assert.equal(stepReelTune(REEL_TUNE_DEFAULTS, "autoBrake", -1).autoBrake, 21.5);
    assert.equal(stepReelTune({ ...REEL_TUNE_DEFAULTS, coastTime: 0 }, "coastTime", -1).coastTime, 0);
    assert.equal(stepReelTune(REEL_TUNE_DEFAULTS, "flickLine", 1).flickLine, 2.3);
    assert.equal(stepReelTune(REEL_TUNE_DEFAULTS, "shortStroke", -1).shortStroke, 0.4);
    assert.equal(stepReelTune(REEL_TUNE_DEFAULTS, "longStroke", 1).longStroke, 2.1);
    assert.equal(REEL_TUNE_DEFAULTS.nudgeSpeed, 4);
    assert.equal(clampTuneValue("nudgeSpeed", -1), 0);
    assert.equal(clampTuneValue("nudgeSpeed", 21), 20);
    assert.equal(clampTuneValue("nudgeSpeed", "nope"), 4);
    assert.equal(stepReelTune(REEL_TUNE_DEFAULTS, "nudgeSpeed", -1).nudgeSpeed, 3);
    assert.equal(stepReelTune({ ...REEL_TUNE_DEFAULTS, nudgeSpeed: 0 }, "nudgeSpeed", -1).nudgeSpeed, 0);
    assert.equal(stepReelTune({ ...REEL_TUNE_DEFAULTS, nudgeSpeed: 20 }, "nudgeSpeed", 1).nudgeSpeed, 20);
    assert.equal(
      REEL_TUNE_FIELDS.findIndex((field) => field.key === "nudgeSpeed"),
      REEL_TUNE_FIELDS.findIndex((field) => field.key === "longStroke") + 1,
    );
    const crossed = stepReelTune({ ...REEL_TUNE_DEFAULTS, shortStroke: 1.5, longStroke: 1.6 }, "shortStroke", 1);
    assert.equal(crossed.shortStroke, 1.6);
    assert.equal(crossed.longStroke, 1.7);
    const held = stepReelTune({ ...REEL_TUNE_DEFAULTS, shortStroke: 1.5, longStroke: 1.6 }, "longStroke", -1);
    assert.equal(held.shortStroke, 1.5);
    assert.equal(held.longStroke, 1.6);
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
    assert.equal(again.autoBrake, 22);
    assert.equal(fingerBrakeDecel(10, 0), 12);
    storage.setItem(REEL_TUNE_STORAGE_KEY, "not json");
    assert.equal(hydrateReelTune(storage).still, 20);
    storage.setItem(REEL_TUNE_STORAGE_KEY, JSON.stringify({ v: 1, values: { still: 12, maxSpeed: 12 } }));
    assert.equal(readStoredTune(storage.dump()).still, 20);
    assert.equal(readStoredTune(storage.dump()).maxSpeed, 42);
    assert.equal(readStoredTune(JSON.stringify({ v: 1, values: { still: 20 } })).still, REEL_TUNE_DEFAULTS.still);
    assert.equal(readStoredTune(JSON.stringify({ v: 2, values: { still: 14, firstFlick: 12 } })).still, REEL_TUNE_DEFAULTS.still);
    assert.equal(readStoredTune(JSON.stringify({ v: 3, values: { still: 14, flickCurve: 1 } })).still, REEL_TUNE_DEFAULTS.still);
    assert.equal(readStoredTune(JSON.stringify({ v: 3, values: { still: 14, flickCurve: 1 } })).flickCurve, REEL_TUNE_DEFAULTS.flickCurve);
    storage.setItem(
      REEL_TUNE_STORAGE_KEY,
      JSON.stringify({ v: 4, values: { still: -9, maxSpeed: 500, autoBrake: "x", flickBoost: 4 } }),
    );
    const clamped = hydrateReelTune(storage);
    assert.equal(clamped.still, 1);
    assert.equal(clamped.maxSpeed, 60);
    assert.equal(clamped.autoBrake, 22);
    assert.equal(clamped.flickBoost, 4);
    assert.equal(clamped.firstFlick, REEL_TUNE_DEFAULTS.firstFlick);
    const without = readStoredTune(JSON.stringify({ v: 4, values: { still: 14 } }));
    assert.equal(without.still, 14);
    assert.equal(without.firstFlick, REEL_TUNE_DEFAULTS.firstFlick);
    assert.equal(without.flickStrength, 1);
    assert.equal(without.light, 20);
    assert.equal(without.against, 42);
    assert.equal(without.flickCurve, 1);
    assert.equal(without.coastBrake, 3);
    assert.equal(without.flickLine, 2.2);
    assert.equal(without.shortStroke, 0.5);
    assert.equal(without.longStroke, 2);
    assert.equal(without.nudgeSpeed, 4);
    const saved = readStoredTune(JSON.stringify({
      v: 4,
      values: {
        maxSpeed: 33,
        coastTime: 1.5,
        autoBrake: 16,
        flickStrength: 0.4,
        flickCurve: 1,
        firstFlick: 10,
        flickBoost: 10,
        still: 18,
        light: 18,
        against: 33,
      },
    }));
    assert.equal(saved.coastBrake, 3);
    assert.equal(saved.maxSpeed, 33);
    assert.equal(saved.coastTime, 1.5);
    assert.equal(saved.autoBrake, 16);
    assert.equal(saved.flickStrength, 0.4);
    assert.equal(saved.flickCurve, 1);
    assert.equal(saved.firstFlick, 10);
    assert.equal(saved.flickBoost, 10);
    assert.equal(saved.still, 18);
    assert.equal(saved.light, 18);
    assert.equal(saved.against, 33);
    assert.equal(saved.flickLine, 2.2);
    assert.equal(saved.shortStroke, 0.5);
    assert.equal(saved.longStroke, 2);
    assert.equal(saved.nudgeSpeed, 4);
    const tuned = readStoredTune(JSON.stringify({
      v: 4,
      values: { flickLine: 1.2, shortStroke: 1, longStroke: 3, still: 14 },
    }));
    assert.equal(tuned.flickLine, 1.2);
    assert.equal(tuned.shortStroke, 1);
    assert.equal(tuned.longStroke, 3);
    assert.equal(tuned.still, 14);
    assert.equal(tuned.maxSpeed, 42);
    const inverted = readStoredTune(JSON.stringify({ v: 4, values: { shortStroke: 2, longStroke: 0.5 } }));
    assert.equal(inverted.shortStroke, 2);
    assert.equal(inverted.longStroke, 2.1);
    assert.equal(serializeTune(REEL_TUNE_DEFAULTS).includes('"v":4'), true);
    assert.equal(serializeTune(REEL_TUNE_DEFAULTS).includes('"v":3'), false);
  } finally {
    resetReelTune(storage);
  }
});

test("the settled defaults and Reset are Edwin's tune", () => {
  const settled: typeof REEL_TUNE_DEFAULTS = {
    maxSpeed: 42,
    coastTime: 3,
    coastBrake: 3,
    autoBrake: 22,
    flickStrength: 1,
    flickCurve: 1,
    firstFlick: 16,
    flickBoost: 10,
    still: 20,
    light: 20,
    against: 42,
    flickLine: 2.2,
    shortStroke: 0.5,
    longStroke: 2,
    nudgeSpeed: 4,
  };
  const storage = memoryStorage();
  try {
    assert.deepEqual(REEL_TUNE_DEFAULTS, settled);
    for (const field of REEL_TUNE_FIELDS) {
      assert.equal(field.fallback, settled[field.key]);
      assert.ok(settled[field.key] >= field.min && settled[field.key] <= field.max, field.key);
    }
    setReelTune({ maxSpeed: 10, coastTime: 0, autoBrake: 4, flickStrength: 2, flickCurve: 3, firstFlick: 20, flickBoost: 4, still: 4, light: 4, against: 10 }, storage);
    assert.deepEqual(resetReelTune(storage), settled);
    assert.deepEqual(getReelTune(), settled);
  } finally {
    resetReelTune(storage);
  }
});

test("reset restores the built-in reel tune", () => {
  const storage = memoryStorage();
  try {
    setReelTune({ still: 14, autoBrake: 4, flickBoost: 4, firstFlick: 12 }, storage);
    assert.notEqual(storage.dump(), null);
    const restored = resetReelTune(storage);
    assert.equal(storage.dump(), null);
    assert.deepEqual(restored, REEL_TUNE_DEFAULTS);
    assert.equal(brakeDecel(), 22);
    assert.equal(fingerBrakeDecel(9, 0), 20);
    assert.equal(restored.flickStrength, 1);
    assert.equal(restored.flickCurve, 1);
    assert.equal(shapeFlickSpeed(8), 8);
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
  const open = renderToStaticMarkup(createElement(ReelTuneDock, { ...props, open: true, drawer: "physics" }));
  assert.match(open, /aria-expanded="true"/);
  assert.match(open, />Close</);
  assert.match(open, /Max speed \(faces\/sec\)/);
  assert.match(open, /aria-label="Previous setting"/);
  assert.match(open, /aria-label="Next setting"/);
  assert.equal(open.includes("Flick stacking"), false);
  assert.equal(open.includes("Against climb"), false);
  assert.match(open, /Default 42/);
  assert.match(open, />Reset</);
  assert.match(open, /reel-tune-panel/);
  for (const [index, field] of REEL_TUNE_FIELDS.entries()) {
    const html = renderToStaticMarkup(createElement(ReelTuneDock, { ...props, open: true, index, drawer: "physics" }));
    assert.equal(html.includes(field.label), true, field.label);
    assert.match(html, />Reset</);
    assert.match(html, />Close</);
    assert.match(html, new RegExp(`Default ${field.fallback}`));
    for (const other of REEL_TUNE_FIELDS) {
      if (other.key !== field.key) assert.equal(html.includes(other.label), false, other.label);
    }
  }
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const parked = css.match(/\.reel-tune-dock\[data-open="false"\]\s*\{[^}]*\}/)?.[0] ?? "";
  assert.match(parked, /left:\s*8px/);
  assert.match(parked, /bottom:\s*calc\(8px \+ env\(safe-area-inset-bottom\)\)/);
  assert.equal(parked.includes("top: 212px"), false);
  const knob = css.match(/\.reel-tune-dock\[data-open="false"\] \.reel-tune-toggle\s*\{[^}]*\}/)?.[0] ?? "";
  assert.match(knob, /width:\s*44px/);
  assert.match(knob, /height:\s*44px/);
  assert.match(knob, /border-radius:\s*50%/);
  assert.match(css, /\.reel-tune-dock\[data-open="false"\]\[data-clear="false"\]\s*\{[^}]*visibility:\s*hidden/);
  assert.match(css, /min-height:\s*44px/);
  const wide = css.slice(css.indexOf("@media (min-width: 380px)"));
  assert.match(wide, /grid-template-columns:\s*minmax\(0,\s*1fr\)\s*auto/);
  assert.match(wide, /\.reel-tune-adjust\s*\{[^}]*gap:\s*6px/);
  assert.match(wide, /\.reel-tune-adjust \.reel-tune-step\s*\{[^}]*width:\s*46px/);
  assert.match(wide, /\.reel-tune-adjust \.reel-tune-default\s*\{[^}]*margin-left:\s*0/);
  assert.match(readFileSync(new URL("../components/reel-tune-panel.tsx", import.meta.url), "utf8"), /\.window-frame/);
  const button = { left: 8, top: 588, right: 52, bottom: 632 };
  const reel = { left: 40, top: 539, right: 120, bottom: 797 };
  assert.equal(rectsOverlap(button, reel), true);
  const clear = { left: 8, top: 200, right: 52, bottom: 244 };
  assert.equal(rectsOverlap(clear, reel), false);
});

test("a grabbed throw is capped at top speed and lands the same on every reel", () => {
  resetReelTune(null);
  setReelTune({ flickCurve: 1, flickStrength: 1 });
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
    const soft = landed(-2, 0);
    const spinning = landed(-48, -6);
    assert.equal(still[0].velocity, -REEL_TUNE_DEFAULTS.firstFlick);
    assert.equal(soft[0].velocity, -2);
    const stacked = -6 - REEL_TUNE_DEFAULTS.flickBoost;
    assert.deepEqual(spinning.map((run) => run.velocity), [stacked, stacked, stacked]);
    assert.equal(spinning[0].travel, spinning[1].travel);
    assert.equal(spinning[1].travel, spinning[2].travel);
    assert.equal(still[0].travel, still[1].travel);
    assert.equal(still[1].travel, still[2].travel);
    for (const run of still) assert.equal(run.stop, Math.round(run.stop));
    setReelTune({ maxSpeed: 5 });
    const lowered = landed(-40, -3);
    assert.equal(lowered[0].velocity, -5);
    assert.equal(lowered[0].travel, lowered[1].travel);
    assert.equal(lowered[1].travel, lowered[2].travel);
    for (const run of lowered) assert.equal(run.stop, Math.round(run.stop));
  } finally {
    resetReelTune(null);
  }
});
