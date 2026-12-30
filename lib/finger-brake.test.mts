import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

import { createReelEngine, type StretchConfig, type StretchFrame } from "@/components/reel";
import { beginReelPointer, type ReelPointerEvent } from "@/lib/reel-pointer";
import { brakeDecel, nearestEnabledNotch, REEL_SPEED_CAP, stopsCrossed } from "@/lib/drum";
import {
  advanceFlickLanding,
  FINGER_BRAKE_HARD,
  FINGER_BRAKE_LIGHT,
  FINGER_BRAKE_OPPOSE,
  DIAL_IN_REST_MS,
  FINGER_BRAKE_STILL,
  FINGER_GRAB_SPEED,
  FINGER_REST_EMPTY_MS,
  FINGER_REST_MS,
  FINGER_STILL_SPEED,
  FLICK_REFERENCE_FACE_PX,
  FLICK_TOP_SPEED,
  fingerBrakeDecel,
  fingerBrakeKind,
  fingerStopsPerSecond,
  flickStopsPerSecond,
  coastReleaseMotion,
  FLICK_BOOST_MIN_SPEED,
  FLICK_LONG_RAW,
  FLICK_LONG_STROKE_PX,
  FLICK_SHORT_NUDGE,
  FLICK_SHORT_STROKE_PX,
  flickReleaseVelocity,
  flickSettleLine,
  releaseFlickSamples,
  firstFlickLaunch,
  planFingerRelease,
  shapeFlickSpeed,
  planFlickLanding,
  stepFingerBrake,
  windFlickSpeed,
} from "@/lib/flick-physics";
import { HAPTIC_DETENT_MS, HAPTIC_MIN_GAP_MS, HAPTIC_REEL_LANDING_MS, HAPTIC_STOP_MS, resetHapticQueue } from "@/lib/haptics";
import { advanceMeltWheels, createMeltWheelRun, layoutWheels, meltWheelMotion } from "@/lib/melt-wheels";
import { COUNTS, REEL_ITEM_HEIGHT, WEIGHTS } from "@/lib/metals";
import { FLICK_COAST_SPEED } from "@/lib/reel-landing";
import { REEL_TUNE_DEFAULTS, getReelTune, resetReelTune, setReelTune } from "@/lib/reel-tune";
import { STRETCH_HOLD_MS } from "@/lib/stretch";
import { pullDecelForSpeed, pullFrame, pullFreeSpinning, pullJitteredSpeed, randomLitFace } from "@/lib/pull-spin";
import { weightStretchBetween, weightStretchOrigin } from "@/lib/weight-stretch";

const allOn = () => true;

test("finger brake rates are named and ordered", () => {
  assert.equal(FLICK_REFERENCE_FACE_PX, 86);
  assert.equal(REEL_ITEM_HEIGHT, 86);
  assert.equal(FLICK_TOP_SPEED, 30);
  assert.ok(FINGER_BRAKE_LIGHT < FINGER_BRAKE_STILL);
  assert.ok(FINGER_BRAKE_STILL < FINGER_BRAKE_HARD);
  assert.ok(FINGER_BRAKE_OPPOSE > 0);
  assert.equal(readFileSync(new URL("./flick-physics.ts", import.meta.url), "utf8").includes("FINGER_BOOST_ACCEL"), false);
  assert.ok(FINGER_GRAB_SPEED > 0);
  assert.ok(FINGER_STILL_SPEED < FINGER_GRAB_SPEED);
  assert.ok(FLICK_TOP_SPEED > REEL_SPEED_CAP);
});

test("each finger-brake case uses the shared rates", () => {
  const dt = 1 / 60;
  const reel = 12;
  assert.equal(fingerBrakeKind(reel, 1.2), "light");
  assert.equal(fingerBrakeDecel(reel, 1.2), REEL_TUNE_DEFAULTS.light);
  assert.equal(fingerBrakeKind(reel, 0), "still");
  assert.equal(fingerBrakeDecel(reel, 0), REEL_TUNE_DEFAULTS.still);
  assert.equal(fingerBrakeKind(reel, -0.8), "oppose");
  assert.equal(fingerBrakeKind(reel, -6), "oppose");
  assert.equal(fingerBrakeDecel(reel, -6), fingerBrakeDecel(reel, -0.8));
  assert.equal(fingerBrakeDecel(reel, -6), REEL_TUNE_DEFAULTS.against);
  assert.equal(fingerBrakeKind(reel, 18), "boost");
  assert.equal(fingerBrakeDecel(reel, 18), 0);

  const light = stepFingerBrake({ position: 2, reelVelocity: reel, fingerVelocity: 1.2, dt });
  const still = stepFingerBrake({ position: 2, reelVelocity: reel, fingerVelocity: 0, dt });
  const opposeSlow = stepFingerBrake({ position: 2, reelVelocity: reel, fingerVelocity: -0.8, dt });
  const opposeFast = stepFingerBrake({ position: 2, reelVelocity: reel, fingerVelocity: -6, dt });
  const boost = stepFingerBrake({ position: 2, reelVelocity: reel, fingerVelocity: 18, dt });
  assert.ok(boost.velocity > reel, `boost ${boost.velocity}`);
  assert.ok(boost.velocity <= 18);
  assert.ok(light.velocity < reel, `light ${light.velocity}`);
  assert.equal(light.velocity, still.velocity);
  assert.ok(still.velocity > opposeSlow.velocity, `still ${still.velocity} oppose ${opposeSlow.velocity}`);
  assert.equal(opposeSlow.velocity, opposeFast.velocity);
  assert.equal(boost.velocity, 18);
  assert.equal(boost.grab, true);
  for (const step of [light, still, opposeSlow, opposeFast]) {
    assert.equal(step.grab, false);
    assert.ok(step.velocity > 0, `reversed to ${step.velocity}`);
  }

  const upward = stepFingerBrake({ position: 0, reelVelocity: -reel, fingerVelocity: -18, dt });
  assert.ok(upward.velocity < -reel);
  assert.ok(upward.velocity >= -18);
});

test("a reel grabs when it is barely moving relative to the finger and then does not drift", () => {
  const grabbed = stepFingerBrake({ position: 3.25, reelVelocity: 0.2, fingerVelocity: 0, dt: 1 / 60 });
  assert.equal(grabbed.grab, true);
  assert.equal(grabbed.position, 3.25);
  assert.equal(grabbed.velocity, 0);

  const matched = stepFingerBrake({ position: 4, reelVelocity: 6, fingerVelocity: 6.2, dt: 1 / 60 });
  assert.equal(matched.grab, true);
  assert.equal(matched.position, 4);
  assert.equal(matched.velocity, 6.2);
});

test("the three release cases keep their speeds", () => {
  const fromRest = planFingerRelease({
    spinAtContact: 0,
    braking: false,
    reelVelocity: 0,
    fingerVelocity: -48,
  });
  assert.equal(fromRest.kind, "flick");
  assert.equal(fromRest.velocity, -REEL_TUNE_DEFAULTS.firstFlick);

  const slow = planFingerRelease({
    spinAtContact: 0,
    braking: false,
    reelVelocity: 0,
    fingerVelocity: 0.1,
  });
  assert.equal(slow.kind, "nearest");
  assert.ok(Math.abs(slow.velocity) < FLICK_COAST_SPEED);

  const coast = planFingerRelease({
    spinAtContact: 16,
    braking: true,
    reelVelocity: 11.5,
    fingerVelocity: 0,
  });
  assert.equal(coast.kind, "coast");
  assert.equal(coast.velocity, 11.5);

  const added = planFingerRelease({
    spinAtContact: 16,
    braking: true,
    reelVelocity: 12,
    fingerVelocity: 8,
  });
  assert.equal(added.kind, "flick");
  assert.equal(added.velocity, windFlickSpeed(16, 8));
});

test("wind-up adds the flick and stops at the strobe cap", () => {
  setReelTune({ flickCurve: 1, flickStrength: 1 });
  try {
  assert.equal(windFlickSpeed(0, 10), 10);
  assert.equal(windFlickSpeed(0, -10), -10);
  assert.equal(windFlickSpeed(0, 50), getReelTune().maxSpeed);
  assert.equal(windFlickSpeed(0, -80), -getReelTune().maxSpeed);
  assert.equal(windFlickSpeed(10, 4), 14);
  assert.equal(windFlickSpeed(10, 8), 18);
  assert.notEqual(windFlickSpeed(10, 4) - 10, windFlickSpeed(10, 8) - 10);
  assert.equal(windFlickSpeed(10, -6), -6);
  assert.equal(windFlickSpeed(36, 10), getReelTune().maxSpeed);
  assert.equal(windFlickSpeed(-36, -10), -getReelTune().maxSpeed);
  assert.equal(windFlickSpeed(40, 10), getReelTune().maxSpeed);
  assert.equal(windFlickSpeed(-40, -5), -getReelTune().maxSpeed);
  assert.equal(fingerStopsPerSecond([
    { t: 0, y: 0 },
    { t: 1000, y: FLICK_REFERENCE_FACE_PX },
  ]), -1);
  } finally {
    resetReelTune(null);
  }
});

test("metal, weight, and count share one brake step", () => {
  const dt = 1 / 60;
  const finger = -1.5;
  const reels = [5, WEIGHTS.length, COUNTS.length];
  const steps = reels.map(() =>
    stepFingerBrake({ position: 4.2, reelVelocity: -9, fingerVelocity: finger, dt }),
  );
  for (const step of steps) {
    assert.equal(step.velocity, steps[0].velocity);
    assert.equal(step.position, steps[0].position);
    assert.equal(step.grab, steps[0].grab);
  }
  assert.equal(fingerBrakeKind(-9, finger), "light");
});

type Clocked = {
  engine: ReturnType<typeof createReelEngine>;
  read: () => { position: number; velocity: number };
  pump: (ms: number) => void;
  restore: () => void;
};

function clocked(count: number, extras?: {
  onStretchFrame?: (frame: StretchFrame | null) => void;
  getStretch?: () => StretchConfig | null;
  isEnabled?: (index: number) => boolean;
}): Clocked {
  const queued: { callback: FrameRequestCallback; id: number }[] = [];
  let nextId = 1;
  let now = 4_000;
  const realFrame = globalThis.requestAnimationFrame;
  const realCancel = globalThis.cancelAnimationFrame;
  const realNow = performance.now.bind(performance);
  globalThis.requestAnimationFrame = (callback: FrameRequestCallback) => {
    const id = nextId;
    nextId += 1;
    queued.push({ callback, id });
    return id;
  };
  globalThis.cancelAnimationFrame = (id: number) => {
    const index = queued.findIndex((entry) => entry.id === id);
    if (index >= 0) queued.splice(index, 1);
  };
  Object.defineProperty(performance, "now", { configurable: true, value: () => now });
  let position = 4;
  let velocity = 0;
  const engine = createReelEngine({
    initialIndex: 4,
    setKinetics(next, speed) {
      position = next;
      velocity = speed;
    },
    getCount: () => count,
    onIndex() {},
    onMotion() {},
    isReduced: () => false,
    isEnabled: extras?.isEnabled ?? allOn,
    getStretch: extras?.getStretch ?? (() => null),
    onPieces() {},
    onStretchFrame: extras?.onStretchFrame ?? (() => {}),
    onGuest() {},
    alternatePullStops: () => false,
    speedCap: REEL_SPEED_CAP,
    flickLookahead: true,
    pullRandom: () => 0,
  });
  return {
    engine,
    read: () => ({ position, velocity }),
    pump(ms: number) {
      const batch = queued.splice(0, queued.length);
      now += ms;
      for (const entry of batch) entry.callback(now);
    },
    restore() {
      engine.destroy();
      globalThis.requestAnimationFrame = realFrame;
      globalThis.cancelAnimationFrame = realCancel;
      Object.defineProperty(performance, "now", { configurable: true, value: realNow });
    },
  };
}

function samplesFor(pxPerSec: number, t0: number, y0: number) {
  const distance = Math.max(FLICK_LONG_STROKE_PX, Math.abs(pxPerSec) * 0.048);
  const ms = (distance / Math.max(1, Math.abs(pxPerSec))) * 1000;
  const steps = Math.max(2, Math.round(ms / 16));
  const dt = ms / steps;
  const dy = (pxPerSec * dt) / 1000;
  return Array.from({ length: steps + 1 }, (_, index) => ({ t: t0 + index * dt, y: y0 + index * dy }));
}

function throwFromRest(reel: Clocked, pxPerSec: number, t0 = 5_000) {
  const points = samplesFor(pxPerSec, t0, 400);
  reel.engine.pointerDown(points[0].y, points[0].t, 0, 258);
  for (const point of points.slice(1)) reel.engine.pointerMove(point.y, point.t);
  reel.engine.pointerUp();
  return flickReleaseVelocity(points);
}

test("a grabbed reel follows the finger 1:1 and does not drift", () => {
  const reel = clocked(COUNTS.length);
  try {
    throwFromRest(reel, 1032, 5_000);
    reel.pump(16);
    assert.ok(Math.abs(reel.read().velocity) > 2);
    reel.engine.pointerDown(400, 6_000, 0, 258);
    for (let frame = 0; frame < 180 && Math.abs(reel.read().velocity) > 0.001; frame += 1) reel.pump(16);
    assert.equal(reel.read().velocity, 0);
    const held = reel.read().position;
    for (let frame = 0; frame < 20; frame += 1) reel.pump(16);
    assert.equal(reel.read().position, held);
    assert.equal(reel.read().velocity, 0);
    reel.engine.pointerMove(400 + REEL_ITEM_HEIGHT, 9_000);
    assert.ok(Math.abs(reel.read().position - (held - 1)) < 1e-9);
    const followed = reel.read().position;
    for (let frame = 0; frame < 10; frame += 1) reel.pump(16);
    assert.equal(reel.read().position, followed);
    assert.equal(reel.read().velocity, 0);
  } finally {
    reel.restore();
  }
});

function coastTrace(reel: Clocked, frames = 240) {
  reel.pump(16);
  const positions: number[] = [reel.read().position];
  let previous = Math.abs(reel.read().velocity);
  assert.ok(previous > 0, `release did not publish a speed (${reel.read().velocity})`);
  for (let frame = 0; frame < frames; frame += 1) {
    reel.pump(16);
    const sample = reel.read();
    positions.push(sample.position);
    if (sample.velocity !== 0) {
      assert.ok(Math.abs(sample.velocity) <= previous + 1e-6, `speed rose ${previous} -> ${sample.velocity}`);
    }
    previous = Math.abs(sample.velocity);
    if (sample.velocity === 0 && frame > 1) break;
  }
  return positions;
}

function assertForward(positions: number[], forward: number) {
  let previous = positions[0] ?? 0;
  for (const position of positions.slice(1)) {
    const delta = position - previous;
    if (Math.abs(delta) > 4) break;
    if (Math.abs(delta) > 1e-5) assert.ok(delta * forward >= -1e-5, `reversed by ${delta}`);
    previous = position;
  }
}

test("a fast lift, a slow lift, and a brake release do not reverse", () => {
  const fast = clocked(COUNTS.length);
  try {
    const thrown = throwFromRest(fast, 1400, 5_000);
    const release = fast.read();
    assert.ok(Math.abs(thrown) > FLICK_COAST_SPEED);
    assert.ok(Math.abs(thrown) < FLICK_TOP_SPEED);
    const trace = coastTrace(fast, 800);
    assertForward([release.position, ...trace], Math.sign(thrown) || 1);
    assert.equal(fast.read().velocity, 0);
  } finally {
    fast.restore();
  }

  const slow = clocked(COUNTS.length);
  try {
    throwFromRest(slow, 1032, 7_000);
    slow.pump(16);
    slow.engine.pointerDown(300, 8_000, 0, 258);
    for (let frame = 0; frame < 180 && Math.abs(slow.read().velocity) > 0.001; frame += 1) slow.pump(16);
    assert.equal(slow.read().velocity, 0);
    const origin = slow.read().position;
    slow.engine.pointerMove(300 + 50, 10_000);
    const placed = slow.read().position;
    const count = COUNTS.length;
    const nearest = ((Math.round(placed) % count) + count) % count;
    slow.engine.pointerUp();
    for (
      let frame = 0;
      frame < 400 &&
      (slow.read().velocity !== 0 || Math.abs(slow.read().position - Math.round(slow.read().position)) > 1e-4);
      frame += 1
    ) {
      slow.pump(16);
    }
    const landed = slow.read();
    const forward = Math.sign(placed - origin) || -1;
    assert.equal(landed.velocity, 0);
    assert.equal(landed.position, nearest, `settled ${landed.position} from ${placed}`);
    assert.equal(Math.round(landed.position), landed.position);
    assert.ok((Math.round(placed) - placed) * forward >= -1e-6, `reversed ${placed} -> ${Math.round(placed)}`);
    assert.notEqual(nearest, ((Math.round(origin) % count) + count) % count);
  } finally {
    slow.restore();
  }

  const braking = clocked(COUNTS.length);
  try {
    throwFromRest(braking, 1200, 10_000);
    braking.pump(16);
    const spinning = braking.read().velocity;
    braking.engine.pointerDown(500, 11_000, 0, 258);
    braking.pump(16);
    braking.pump(16);
    assert.ok(Math.abs(braking.read().velocity) > FINGER_GRAB_SPEED);
    setReelTune({ coastBrake: 0 });
    const atRelease = braking.read();
    braking.engine.pointerUp();
    const shift = coastReleaseMotion(atRelease.velocity, getReelTune().coastTime, getReelTune().coastBrake);
    const plan = planFlickLanding({
      position: atRelease.position + shift.distance,
      velocity: shift.velocity,
      decel: brakeDecel(),
      count: COUNTS.length,
      isEnabled: allOn,
    });
    assert.equal(Math.sign(plan.velocity) || 0, Math.sign(spinning));
    const trace = coastTrace(braking);
    assertForward([atRelease.position, ...trace], Math.sign(spinning) || 1);
    assert.equal(braking.read().velocity, 0);
    assert.equal(braking.read().position, ((plan.stop % COUNTS.length) + COUNTS.length) % COUNTS.length);
  } finally {
    braking.restore();
  }
});

test("an extra flick adds its strength and a hard one stops at the top speed", () => {
  setReelTune({ flickCurve: 1, flickStrength: 1 });
  const added = clocked(COUNTS.length);
  try {
    throwFromRest(added, 12 * FLICK_REFERENCE_FACE_PX, 5_000);
    added.pump(16);
    const base = added.read().velocity;
    assert.ok(Math.abs(base) > 5 && Math.abs(base) < FLICK_TOP_SPEED);
    const points = samplesFor(8 * FLICK_REFERENCE_FACE_PX, 6_000, 200);
    added.engine.pointerDown(points[0].y, points[0].t, 0, 258);
    for (const point of points.slice(1)) added.engine.pointerMove(point.y, point.t);
    const finger = flickReleaseVelocity(points);
    const before = added.read();
    added.engine.pointerUp();
    const expected = windFlickSpeed(before.velocity, finger);
    assert.ok(Math.abs(expected) > Math.abs(before.velocity));
    assert.ok(Math.abs(expected) < FLICK_TOP_SPEED);
    added.pump(16);
    const after = added.read().velocity;
    assert.ok(Math.abs(after) > Math.abs(before.velocity), `${after} did not add to ${before.velocity}`);
    assert.ok(Math.abs(after) < FLICK_TOP_SPEED);
    assert.ok(Math.abs(after - expected) < Math.abs(after - before.velocity), `${after} vs ${expected}`);
  } finally {
    added.restore();
  }

  const capped = clocked(COUNTS.length);
  try {
    setReelTune({ maxSpeed: 12 });
    capped.engine.lever(0);
    capped.pump(16);
    const points = samplesFor(20 * FLICK_REFERENCE_FACE_PX, 9_000, 100);
    capped.engine.pointerDown(points[0].y, points[0].t, 0, 258);
    for (const point of points.slice(1)) capped.engine.pointerMove(point.y, point.t);
    const before = capped.read().velocity;
    assert.ok(Math.abs(before) > 8, `not spinning ${before}`);
    capped.engine.pointerUp();
    capped.pump(16);
    assert.ok(Math.abs(capped.read().velocity) > 11, `${capped.read().velocity}`);
    assert.ok(Math.abs(capped.read().velocity) <= 12);
  } finally {
    capped.restore();
    resetReelTune(null);
  }
});

test("the same brake lands on the same speed for metal, weight, and count", () => {
  const runs = [
    { name: "metal", count: 5 },
    { name: "weight", count: WEIGHTS.length },
    { name: "count", count: COUNTS.length },
  ].map((reel) => {
    const clock = clocked(reel.count);
    throwFromRest(clock, 1100, 5_000);
    clock.pump(16);
    clock.engine.pointerDown(400, 6_000, 0, 258);
    clock.pump(16);
    clock.pump(16);
    clock.pump(16);
    const sample = clock.read();
    clock.restore();
    return { name: reel.name, ...sample };
  });
  for (const run of runs) {
    assert.equal(run.velocity, runs[0].velocity, `${run.name} ${run.velocity}`);
    assert.ok(Math.abs(run.position - runs[0].position) < 1e-6, `${run.name} position`);
  }
  assert.ok(Math.abs(runs[0].velocity) > 1);
});

test("braking ticks once per stop and the ticks spread out as the reel slows", () => {
  resetHapticQueue();
  const buzzes: number[] = [];
  const nav = globalThis.navigator ?? ({} as Navigator);
  const previous = nav.vibrate;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: nav });
  nav.vibrate = ((pattern: VibratePattern) => {
    buzzes.push(typeof pattern === "number" ? pattern : pattern[0] ?? 0);
    return true;
  }) as Navigator["vibrate"];
  const reel = clocked(20);
  try {
    reel.engine.lever(0);
    reel.pump(16);
    assert.equal(reel.read().velocity, -REEL_SPEED_CAP);
    reel.engine.pointerDown(400, 7_000, 0, 258);
    buzzes.length = 0;
    const gaps: number[] = [];
    let lastTickAt = 0;
    let crossed = 0;
    let previous = Math.round(reel.read().position);
    for (let frame = 0; frame < 200 && Math.abs(reel.read().velocity) > 1; frame += 1) {
      const before = buzzes.length;
      reel.pump(50);
      const next = Math.round(reel.read().position);
      const passed = Math.abs(next - previous);
      crossed += passed;
      if (buzzes.length > before) {
        const at = 50 * (frame + 1);
        if (lastTickAt > 0) gaps.push(at - lastTickAt);
        lastTickAt = at;
      }
      previous = next;
    }
    assert.ok(buzzes.length >= 3, `ticks ${buzzes.length} crossed ${crossed}`);
    assert.ok(buzzes.length <= crossed, `ticks ${buzzes.length} crossed ${crossed}`);
    if (gaps.length >= 4) {
      const early = gaps.slice(0, 2).reduce((sum, gap) => sum + gap, 0) / 2;
      const late = gaps.slice(-2).reduce((sum, gap) => sum + gap, 0) / 2;
      assert.ok(late + 1e-6 >= early, `ticks sped up ${early} -> ${late}`);
    }
  } finally {
    reel.restore();
    nav.vibrate = previous;
    resetHapticQueue();
  }
});

test("touching one pull reel brakes it and leaves the others on pull-spin", () => {
  const queued: { callback: FrameRequestCallback; id: number }[] = [];
  let nextId = 1;
  let now = 12_000;
  const realFrame = globalThis.requestAnimationFrame;
  const realCancel = globalThis.cancelAnimationFrame;
  const realNow = performance.now.bind(performance);
  globalThis.requestAnimationFrame = (callback: FrameRequestCallback) => {
    const id = nextId;
    nextId += 1;
    queued.push({ callback, id });
    return id;
  };
  globalThis.cancelAnimationFrame = (id: number) => {
    const index = queued.findIndex((entry) => entry.id === id);
    if (index >= 0) queued.splice(index, 1);
  };
  Object.defineProperty(performance, "now", { configurable: true, value: () => now });
  const state = [0, 1, 2].map(() => ({ position: 0, velocity: 0 }));
  const engines = [0, 1, 2].map((order) =>
    createReelEngine({
      initialIndex: 0,
      setKinetics(position, velocity) {
        state[order] = { position, velocity };
      },
      getCount: () => 8,
      onIndex() {},
      onMotion() {},
      isReduced: () => false,
      isEnabled: allOn,
      getStretch: () => null,
      onPieces() {},
      onStretchFrame() {},
      onGuest() {},
      alternatePullStops: () => false,
      speedCap: REEL_SPEED_CAP,
      flickLookahead: true,
      pullRandom: () => 0,
    }),
  );
  const locked = [null, null, null] as (number | null)[];
  const started = [0, 0, 0];
  try {
    engines.forEach((engine, order) => engine.lever(order));
    const pump = (ms: number) => {
      const batch = queued.splice(0, queued.length);
      now += ms;
      for (const entry of batch) entry.callback(now);
    };
    for (let frame = 0; frame < 6; frame += 1) {
      pump(16);
      if (started[0] === 0) started.fill(now);
      for (const order of [0, 1, 2]) {
        const expected = pullFrame({
          origin: 0,
          order,
          elapsedS: (now - started[order]) / 1000,
          count: 8,
          isEnabled: allOn,
          locked: locked[order],
          launchSpeed: pullJitteredSpeed(0),
          targetFace: randomLitFace(8, allOn, 0),
        });
        locked[order] = expected.locked;
        assert.equal(state[order].position, expected.position, `order ${order} position`);
        assert.equal(state[order].velocity, expected.velocity, `order ${order} velocity`);
      }
    }
    const touchedSpeed = state[0].velocity;
    const touchedAt = state[0].position;
    engines[0].pointerDown(240, now + 30, 0, 258);
    assert.equal(engines[0].debugState().pullClock, false);
    assert.equal(engines[0].debugState().owner, "finger");
    assert.equal(state[0].position, touchedAt);
    for (let frame = 0; frame < 8; frame += 1) {
      pump(16);
      for (const order of [1, 2] as const) {
        const expected = pullFrame({
          origin: 0,
          order,
          elapsedS: (now - started[order]) / 1000,
          count: 8,
          isEnabled: allOn,
          locked: locked[order],
          launchSpeed: pullJitteredSpeed(0),
          targetFace: randomLitFace(8, allOn, 0),
        });
        locked[order] = expected.locked;
        assert.equal(state[order].position, expected.position, `untouched ${order} position`);
        assert.equal(state[order].velocity, expected.velocity, `untouched ${order} velocity`);
        assert.equal(engines[order].debugState().pullClock, true);
      }
    }
    assert.equal(engines[0].debugState().pullClock, false);
    assert.ok(Math.abs(state[0].velocity) < Math.abs(touchedSpeed) - 0.2);
    const parked = advanceMeltWheels(createMeltWheelRun("$190"), "free", "$190");
    const landed = advanceMeltWheels(parked, "idle", "$190");
    assert.deepEqual(landed.glyphs, layoutWheels("$190"));
    assert.deepEqual(landed.spinning, landed.glyphs.map(() => false));
    assert.equal(
      meltWheelMotion([
        { moving: true, cruising: false },
        { moving: true, cruising: true },
        { moving: true, cruising: true },
      ]),
      "free",
    );
  } finally {
    for (const engine of engines) engine.destroy();
    globalThis.requestAnimationFrame = realFrame;
    globalThis.cancelAnimationFrame = realCancel;
    Object.defineProperty(performance, "now", { configurable: true, value: realNow });
  }
});

test("a finger on a pull stops that reel sooner than the untouched reels", () => {
  const queued: { callback: FrameRequestCallback; id: number }[] = [];
  let nextId = 1;
  let now = 20_000;
  const realFrame = globalThis.requestAnimationFrame;
  const realCancel = globalThis.cancelAnimationFrame;
  const realNow = performance.now.bind(performance);
  globalThis.requestAnimationFrame = (callback: FrameRequestCallback) => {
    const id = nextId;
    nextId += 1;
    queued.push({ callback, id });
    return id;
  };
  globalThis.cancelAnimationFrame = () => {};
  Object.defineProperty(performance, "now", { configurable: true, value: () => now });
  const state = [0, 1, 2].map(() => ({ position: 0, velocity: 0 }));
  const engines = [0, 1, 2].map((order) =>
    createReelEngine({
      initialIndex: 0,
      setKinetics(position, velocity) {
        state[order] = { position, velocity };
      },
      getCount: () => 8,
      onIndex() {},
      onMotion() {},
      isReduced: () => false,
      isEnabled: allOn,
      getStretch: () => null,
      onPieces() {},
      onStretchFrame() {},
      onGuest() {},
      alternatePullStops: () => false,
      speedCap: REEL_SPEED_CAP,
      flickLookahead: true,
      pullRandom: () => 0,
    }),
  );
  const locked = [null, null, null] as (number | null)[];
  const started = [0, 0, 0];
  const stoppedAt = [-1, -1, -1];
  try {
    engines.forEach((engine, order) => engine.lever(order));
    const pump = () => {
      const batch = queued.splice(0, queued.length);
      now += 16;
      for (const entry of batch) entry.callback(now);
    };
    for (let frame = 0; frame < 120; frame += 1) {
      pump();
      if (started[0] === 0) started.fill(now);
    }
    const elapsed = (now - started[0]) / 1000;
    assert.ok(!pullFreeSpinning(elapsed), `still free spinning at ${elapsed}`);
    assert.ok(Math.abs(state[0].velocity) > 8, `brake had not started: ${state[0].velocity}`);
    engines[0].pointerDown(240, now, 0, 258);
    const finger = REEL_TUNE_DEFAULTS.still;
    const pull = pullDecelForSpeed(pullJitteredSpeed(0), 0);
    const before = Math.abs(state[0].velocity);
    pump();
    const drop = before - Math.abs(state[0].velocity);
    assert.ok(drop > (pull + finger) * 0.012, `added brake ${drop} vs pull ${pull}`);
    assert.ok(drop < (pull + finger) * 0.02, `replaced the pull ${drop}`);
    for (let frame = 0; frame < 400; frame += 1) {
      pump();
      for (const order of [1, 2] as const) {
        const expected = pullFrame({
          origin: 0,
          order,
          elapsedS: (now - started[order]) / 1000,
          count: 8,
          isEnabled: allOn,
          locked: locked[order],
          launchSpeed: pullJitteredSpeed(0),
          targetFace: randomLitFace(8, allOn, 0),
        });
        locked[order] = expected.locked;
        assert.equal(state[order].velocity, expected.velocity, `untouched ${order}`);
      }
      for (const order of [0, 1, 2]) {
        if (stoppedAt[order] < 0 && Math.abs(state[order].velocity) <= FINGER_GRAB_SPEED) stoppedAt[order] = frame;
      }
      if (stoppedAt.every((frame) => frame >= 0)) break;
    }
    assert.ok(stoppedAt[0] >= 0, "touched reel did not stop");
    assert.ok(stoppedAt[1] > stoppedAt[0], `touched ${stoppedAt[0]} metal ${stoppedAt[1]}`);
    assert.ok(stoppedAt[2] > stoppedAt[0], `touched ${stoppedAt[0]} count ${stoppedAt[2]}`);
    const parked = advanceMeltWheels(createMeltWheelRun("$190"), "free", "$190");
    const landed = advanceMeltWheels(parked, "idle", "$190");
    assert.deepEqual(landed.glyphs, layoutWheels("$190"));
  } finally {
    for (const engine of engines) engine.destroy();
    globalThis.requestAnimationFrame = realFrame;
    globalThis.cancelAnimationFrame = realCancel;
    Object.defineProperty(performance, "now", { configurable: true, value: realNow });
  }
});

test("holding still brakes at a constant 20, so a faster reel takes longer", () => {
  const dt = 1 / 60;
  const seconds = (speed: number) => {
    let velocity = speed;
    let elapsed = 0;
    for (let frame = 0; frame < 600 && Math.abs(velocity) > FINGER_GRAB_SPEED; frame += 1) {
      const step = stepFingerBrake({ position: 0, reelVelocity: velocity, fingerVelocity: 0, dt });
      velocity = step.velocity;
      elapsed += dt;
      if (step.grab) break;
    }
    return elapsed;
  };
  const medium = seconds(16);
  const top = seconds(FLICK_TOP_SPEED);
  const rate = REEL_TUNE_DEFAULTS.still;
  const expect = (speed: number) => (speed - FINGER_GRAB_SPEED) / rate;
  assert.ok(Math.abs(medium - expect(16)) < 0.04, `medium ${medium}`);
  assert.ok(Math.abs(top - expect(FLICK_TOP_SPEED)) < 0.04, `top ${top}`);
  assert.ok(medium > 0.7 && medium < 1.1, `medium flick ${medium}`);
  assert.ok(top > 1.4 && top < 1.9, `top speed ${top}`);
  assert.ok(top / medium > 1.7, `fixed-time stop ${top} vs ${medium}`);
  assert.equal(rate, 20);
  assert.equal(FINGER_BRAKE_STILL, 8);
  assert.equal(FINGER_BRAKE_LIGHT, 3);
  assert.equal(FINGER_BRAKE_HARD + FINGER_BRAKE_OPPOSE * 1, 33);
  assert.equal(fingerBrakeDecel(20, -1), 42);
});

test("a still finger looks ahead to the next lit stop, including a slow hold", () => {
  resetReelTune(null);
  const dt = 1 / 60;
  const rate = REEL_TUNE_DEFAULTS.still;
  const counts = [5, 16, 9];
  let maxGlide = 0;
  const run = (speed: number, count: number, isEnabled: (index: number) => boolean = () => true, start = 0.2) => {
    let position = start;
    let velocity = speed;
    let stop: number | null = null;
    const natural = position + (Math.sign(speed) || 1) * ((speed * speed) / (2 * rate));
    const dir = Math.sign(speed) || 1;
    const aimed: number[] = [];
    for (let frame = 0; frame < 8000; frame += 1) {
      const before = velocity;
      const previous = position;
      const step = stepFingerBrake({
        position,
        reelVelocity: velocity,
        fingerVelocity: 0,
        dt,
        count,
        isEnabled,
        holdStop: stop,
      });
      if (Math.abs(step.position - previous) > 1e-8) {
        assert.ok((step.position - previous) * dir >= -1e-8, `backed up to ${step.position}`);
      }
      assert.ok(step.velocity === 0 || step.velocity * dir > 0, `reversed ${step.velocity}`);
      assert.ok(Math.abs(step.velocity) <= Math.abs(before) + 1e-6, `sped up to ${step.velocity}`);
      if (step.stop != null) {
        aimed.push(step.stop);
        assert.equal(isEnabled(((step.stop % count) + count) % count), true, `gray target ${step.stop}`);
        assert.ok((step.stop - previous) * dir > 0, `target behind ${step.stop}`);
      }
      position = step.position;
      velocity = step.velocity;
      stop = step.stop;
      if (step.grab) break;
    }
    return { position, velocity, natural, aimed };
  };
  try {
    for (let speed = 0.5; speed <= 5.0001; speed += 0.1) {
      const lands = counts.map((count) => run(speed, count));
      for (const land of lands) {
        assert.equal(land.velocity, 0, `speed ${speed}`);
        assert.ok(Math.abs(land.position - Math.round(land.position)) < 1e-6, `off center ${land.position} at ${speed}`);
        assert.ok((land.position - 0.2) * Math.sign(speed) > 0, `not ahead ${land.position}`);
        maxGlide = Math.max(maxGlide, Math.abs(land.position - land.natural));
      }
      assert.equal(lands[0].position, lands[1].position);
      assert.equal(lands[1].position, lands[2].position);
    }
    assert.ok(maxGlide > 0.5 && maxGlide < 1, `extra glide ${maxGlide}`);

    const gray = (index: number) => ((index % 9) + 9) % 9 !== 3;
    for (let speed = 0.5; speed <= 5.0001; speed += 0.25) {
      const land = run(speed, 9, gray);
      assert.equal(land.velocity, 0);
      assert.notEqual(((Math.round(land.position) % 9) + 9) % 9, 3, `landed gray at ${speed}`);
      assert.ok(land.aimed.every((stop) => ((stop % 9) + 9) % 9 !== 3));
    }

    const allGray = () => false;
    let plain = 0.2;
    let plainSpeed = 3;
    for (let frame = 0; frame < 4000; frame += 1) {
      const step = stepFingerBrake({ position: plain, reelVelocity: plainSpeed, fingerVelocity: 0, dt });
      plain = step.position;
      plainSpeed = step.velocity;
      if (step.grab) break;
    }
    const blocked = run(3, 9, allGray);
    assert.equal(blocked.aimed.length, 0);
    assert.ok(Math.abs(blocked.position - plain) < 1e-6, `aimed on gray ${blocked.position} vs ${plain}`);
    assert.ok(Math.abs(blocked.position - Math.round(blocked.position)) > 0.05, `centered on gray ${blocked.position}`);

    let position = 0.2;
    let velocity = 12;
    let stop: number | null = null;
    for (let frame = 0; frame < 10; frame += 1) {
      const step = stepFingerBrake({
        position,
        reelVelocity: velocity,
        fingerVelocity: 4,
        dt,
        count: 9,
        isEnabled: () => true,
        holdStop: stop,
      });
      assert.equal(step.decel, REEL_TUNE_DEFAULTS.light);
      assert.equal(step.stop, null);
      assert.equal(step.grab, false);
      position = step.position;
      velocity = step.velocity;
      stop = step.stop;
    }
    assert.ok(velocity > 4, `reel already matched ${velocity}`);
    for (let frame = 0; frame < 8000; frame += 1) {
      const before = velocity;
      const step = stepFingerBrake({
        position,
        reelVelocity: velocity,
        fingerVelocity: 0,
        dt,
        count: 9,
        isEnabled: () => true,
        holdStop: stop,
      });
      assert.ok(step.velocity === 0 || step.velocity > 0, `handoff reversed ${step.velocity}`);
      assert.ok(Math.abs(step.velocity) <= Math.abs(before) + 1e-6);
      position = step.position;
      velocity = step.velocity;
      stop = step.stop;
      if (step.grab) break;
    }
    assert.equal(velocity, 0);
    assert.ok(Math.abs(position - Math.round(position)) < 1e-6, `handoff ${position}`);

    position = 0.2;
    velocity = 12;
    const againstNatural = position + (velocity * velocity) / (2 * REEL_TUNE_DEFAULTS.against);
    for (let frame = 0; frame < 4000; frame += 1) {
      const step = stepFingerBrake({
        position,
        reelVelocity: velocity,
        fingerVelocity: -2,
        dt,
        count: 9,
        isEnabled: () => true,
      });
      assert.equal(step.decel, REEL_TUNE_DEFAULTS.against);
      assert.equal(step.stop, null);
      position = step.position;
      velocity = step.velocity;
      if (step.grab) break;
    }
    assert.ok(Math.abs(position - Math.round(position)) > 0.05, `against snapped to ${position}`);
    assert.ok(Math.abs(position - againstNatural) < 0.02, `against ${position} vs ${againstNatural}`);
  } finally {
    resetReelTune(null);
  }
});

test("a same-way drag that stops in the hand lands on a lit center", () => {
  resetReelTune(null);
  setReelTune({ firstFlick: 40, maxSpeed: 40, flickStrength: 1, flickCurve: 1 });
  try {
    for (const count of [9, 16, 5]) {
      for (const pxPerSec of [100, 250]) {
        for (const frames of [6, 12, 24]) {
          const reel = clocked(count);
          try {
            throwFromRest(reel, 1400, 5_000);
            reel.pump(16);
            assert.ok(reel.read().velocity < -2, `spin ${reel.read().velocity}`);
            let y = 400;
            let time = 8_000;
            reel.engine.pointerDown(y, time, 0, 258);
            for (let step = 0; step < frames; step += 1) {
              time += 16;
              y += (pxPerSec * 16) / 1000;
              reel.engine.pointerMove(y, time);
              reel.pump(16);
            }
            const forward = Math.sign(reel.read().velocity) || -1;
            let previous = reel.read().position;
            for (
              let step = 0;
              step < 800 && (reel.read().velocity !== 0 || Math.abs(reel.read().position - Math.round(reel.read().position)) > 1e-4);
              step += 1
            ) {
              time += 16;
              reel.engine.pointerMove(y, time);
              reel.pump(16);
              const next = reel.read().position;
              if (Math.abs(next - previous) > 1e-8 && reel.read().velocity !== 0) {
                assert.ok((next - previous) * forward >= -1e-8, `reversed ${previous} -> ${next}`);
              }
              previous = next;
            }
            const landed = reel.read();
            assert.equal(landed.velocity, 0);
            assert.ok(Math.abs(landed.position - Math.round(landed.position)) < 1e-6, `off center ${landed.position}`);
          } finally {
            reel.restore();
          }
        }
      }
    }
  } finally {
    resetReelTune(null);
  }
});

test("a same-way hold with no pointer events, and a long drag, still land on center", () => {
  resetReelTune(null);
  setReelTune({ firstFlick: 40, maxSpeed: 40, flickStrength: 1, flickCurve: 1 });
  try {
    const centered = (reel: Clocked) => Math.abs(reel.read().position - Math.round(reel.read().position)) < 1e-6;
    const settle = (reel: Clocked, forward: number) => {
      let previous = reel.read().position;
      for (let step = 0; step < 800 && (reel.read().velocity !== 0 || !centered(reel)); step += 1) {
        reel.pump(16);
        const next = reel.read().position;
        if (Math.abs(next - previous) > 1e-8) {
          assert.ok((next - previous) * forward >= -1e-8, `reversed ${previous} -> ${next}`);
        }
        previous = next;
      }
      assert.equal(reel.read().velocity, 0);
      assert.ok(centered(reel), `off center ${reel.read().position}`);
    };
    for (const count of [9, 16, 5]) {
      const reel = clocked(count);
      const vibe = watchVibrate();
      try {
        throwFromRest(reel, 1400, 5_000);
        reel.pump(16);
        let y = 400;
        let time = 8_000;
        reel.engine.pointerDown(y, time, 0, 258);
        for (let step = 0; step < 12; step += 1) {
          time += 16;
          y += (100 * 16) / 1000;
          reel.engine.pointerMove(y, time);
          reel.pump(16);
        }
        vibe.patterns.length = 0;
        const forward = Math.sign(reel.read().velocity) || -1;
        settle(reel, forward);
        const landed = vibe.patterns.filter((ms) => ms === HAPTIC_REEL_LANDING_MS).length;
        assert.equal(landed, 1, `count ${count} landing buzzes ${vibe.patterns.join(",")}`);
        reel.engine.pointerUp(y, time + 500);
        reel.pump(16);
        assert.equal(vibe.patterns.filter((ms) => ms === HAPTIC_REEL_LANDING_MS).length, 1, "lift clicked again");
      } finally {
        reel.restore();
        vibe.restore();
      }

      const long = clocked(count);
      try {
        throwFromRest(long, 1400, 5_000);
        long.pump(16);
        let y = 400;
        let time = 8_000;
        long.engine.pointerDown(y, time, 0, 258);
        for (let step = 0; step < 24; step += 1) {
          time += 16;
          y += (250 * 16) / 1000;
          long.engine.pointerMove(y, time);
          long.pump(16);
        }
        const forward = Math.sign(long.read().velocity) || -1;
        settle(long, forward);
      } finally {
        long.restore();
      }
    }
  } finally {
    resetReelTune(null);
  }
});

test("a jittering same-way hold still lands on center", () => {
  resetReelTune(null);
  setReelTune({ firstFlick: 40, maxSpeed: 40, flickStrength: 1, flickCurve: 1 });
  try {
    const centered = (reel: Clocked) => Math.abs(reel.read().position - Math.round(reel.read().position)) < 1e-6;
    for (const count of [9, 16, 5]) {
      for (const moves of [8, 24]) {
        const reel = clocked(count);
        const vibe = watchVibrate();
        try {
          throwFromRest(reel, 1400, 5_000);
          reel.pump(16);
          let y = 400;
          let time = 8_000;
          reel.engine.pointerDown(y, time, 0, 258);
          const pxPerSec = moves >= 24 ? 250 : 100;
          for (let step = 0; step < moves; step += 1) {
            time += 16;
            y += (pxPerSec * 16) / 1000;
            reel.engine.pointerMove(y, time);
            reel.pump(16);
          }
          vibe.patterns.length = 0;
          const forward = Math.sign(reel.read().velocity) || -1;
          let previous = reel.read().position;
          let flip = 1;
          for (let step = 0; step < 800 && (reel.read().velocity !== 0 || !centered(reel)); step += 1) {
            flip = -flip;
            time += 16;
            reel.engine.pointerMove(y + flip * 2, time);
            reel.pump(16);
            const next = reel.read().position;
            if (Math.abs(next - previous) > 1e-8) {
              assert.ok((next - previous) * forward >= -1e-8, `reversed ${previous} -> ${next}`);
            }
            previous = next;
          }
          assert.equal(reel.read().velocity, 0, `count ${count} moves ${moves}`);
          assert.ok(centered(reel), `off center ${reel.read().position} count ${count} moves ${moves}`);
          const parked = reel.read().position;
          for (let step = 0; step < 12; step += 1) {
            flip = -flip;
            time += 16;
            reel.engine.pointerMove(y + flip * 2, time);
            reel.pump(16);
          }
          assert.equal(reel.read().position, parked, `wobble pulled ${reel.read().position}`);
          assert.equal(reel.read().velocity, 0);
          assert.equal(
            vibe.patterns.filter((ms) => ms === HAPTIC_REEL_LANDING_MS).length,
            1,
            `landing ${vibe.patterns.join(",")}`,
          );
          reel.engine.pointerUp(y, time + 400);
          reel.pump(16);
          assert.equal(vibe.patterns.filter((ms) => ms === HAPTIC_REEL_LANDING_MS).length, 1);
        } finally {
          reel.restore();
          vibe.restore();
        }
      }
    }
  } finally {
    resetReelTune(null);
  }
});

test("a slow steady drag from rest follows the finger", () => {
  const face = REEL_ITEM_HEIGHT;
  for (const count of [16, 5, 9]) {
    for (const pxPerSec of [30, 60]) {
      for (const dir of [1, -1]) {
        const reel = clocked(count);
        try {
          const start = reel.read().position;
          let y = 400;
          reel.engine.pointerDown(y, 8_000, 0, 258);
          for (let step = 0; step < 40; step += 1) {
            y += dir * (pxPerSec * 16) / 1000;
            reel.engine.pointerMove(y, 8_000 + (step + 1) * 16);
            reel.pump(16);
            const reelPx = (start - reel.read().position) * face;
            const fingerPx = y - 400;
            assert.ok(
              Math.abs(reelPx - fingerPx) < 0.5,
              `count ${count} ${pxPerSec} dir ${dir} step ${step} reel ${reelPx} finger ${fingerPx}`,
            );
          }
        } finally {
          reel.restore();
        }
      }
    }
  }
});

test("a slow drag that pauses lands on a lit center", () => {
  for (const count of [16, 5, 9]) {
    const reel = clocked(count);
    try {
      let y = 400;
      reel.engine.pointerDown(y, 8_000, 0, 258);
      for (let step = 0; step < 30; step += 1) {
        y += (60 * 16) / 1000;
        reel.engine.pointerMove(y, 8_000 + (step + 1) * 16);
        reel.pump(16);
      }
      const placed = reel.read().position;
      let time = 8_000 + 30 * 16;
      for (let step = 0; step < 24; step += 1) {
        time += 16;
        reel.engine.pointerMove(y, time);
        reel.pump(16);
        assert.ok(
          Math.abs(reel.read().position - placed) < 1e-3,
          `count ${count} moved while the finger was down, at ${reel.read().position}`,
        );
        assert.equal(reel.read().velocity, 0, `count ${count} tugged during the hold`);
      }
      reel.engine.pointerUp(y, time);
      for (
        let step = 0;
        step < 400 &&
        (reel.read().velocity !== 0 || Math.abs(reel.read().position - Math.round(reel.read().position)) > 1e-4);
        step += 1
      ) {
        reel.pump(16);
      }
      assert.equal(reel.read().velocity, 0);
      assert.ok(Math.abs(reel.read().position - Math.round(reel.read().position)) < 1e-6, `off center ${reel.read().position}`);
    } finally {
      reel.restore();
    }
  }
});

test("a drift past the rest anchor returns 1:1", () => {
  const reel = clocked(16);
  try {
    const start = reel.read().position;
    reel.engine.pointerDown(400, 8_000, 0, 258);
    for (let step = 0; step < 8; step += 1) reel.pump(16);
    reel.engine.pointerMove(403, 8_200);
    reel.pump(16);
    assert.equal(reel.read().position, start);
    reel.engine.pointerMove(406, 8_220);
    const followed = reel.read().position;
    const fingerPx = 6;
    const reelPx = (start - followed) * REEL_ITEM_HEIGHT;
    assert.ok(Math.abs(reelPx - fingerPx) < 0.5, `reel ${reelPx} finger ${fingerPx}`);
    assert.notEqual(followed, start);
  } finally {
    reel.restore();
  }
});

function faceOf(position: number, count: number): number {
  return ((Math.round(position) % count) + count) % count;
}

function settleLift(reel: Clocked, forward: number) {
  let previous = reel.read().position;
  for (
    let step = 0;
    step < 400 && (reel.read().velocity !== 0 || Math.abs(reel.read().position - Math.round(reel.read().position)) > 1e-4);
    step += 1
  ) {
    reel.pump(16);
    const next = reel.read().position;
    if (Math.abs(next - previous) > 1e-8 && reel.read().velocity !== 0) {
      assert.ok((next - previous) * forward >= -0.05, `backed up ${previous} -> ${next}`);
    }
    previous = next;
  }
}

test("a nudge from rest glides forward, and a touch stays put", () => {
  const distances = [3, 12, 45];
  const durations = [60, 200, 400];
  const pauses = [0, 100, 150, 300];
  const gaps = [8, 80];
  for (const count of [16, 5, 9]) {
    for (const gap of gaps) {
      for (const dir of [1, -1]) {
        for (const gray of [0, 1, 2]) {
          for (const distance of distances) {
            for (const duration of durations) {
              for (const pause of pauses) {
                const reelDir = -dir;
                const blocked = new Set<number>();
                for (let ahead = 1; ahead <= gray; ahead += 1) {
                  blocked.add(faceOf(4 + reelDir * ahead, count));
                }
                const reel = clocked(count, {
                  isEnabled: (index) => !blocked.has(faceOf(index, count)),
                });
                const vibe = watchVibrate();
                try {
                  let y = 400;
                  let time = 8_000;
                  reel.engine.pointerDown(y, time, 0, 258);
                  const steps = Math.max(1, Math.round(duration / gap));
                  for (let step = 0; step < steps; step += 1) {
                    y += (dir * distance) / steps;
                    time += gap;
                    reel.engine.pointerMove(y, time);
                    reel.pump(gap);
                  }
                  if (pause > 0) {
                    const frames = Math.ceil(pause / 16);
                    for (let frame = 0; frame < frames; frame += 1) reel.pump(16);
                    time += pause;
                  }
                  reel.engine.pointerUp(y, time);
                  if (pause === 300) {
                    for (
                      let frame = 0;
                      frame < 400 &&
                      (reel.read().velocity !== 0 || Math.abs(reel.read().position - Math.round(reel.read().position)) > 1e-4);
                      frame += 1
                    ) {
                      reel.pump(16);
                    }
                  } else {
                    settleLift(reel, reelDir);
                  }
                  const landed = reel.read();
                  assert.equal(landed.velocity, 0, `moving ${distance} ${duration} ${pause}`);
                  assert.ok(Math.abs(landed.position - Math.round(landed.position)) < 1e-4, `off ${landed.position}`);
                  const placed = 4 - (dir * distance) / REEL_ITEM_HEIGHT;
                  const expected =
                    pause === 300
                      ? faceOf(
                          nearestEnabledNotch(placed, count, (index) => !blocked.has(faceOf(index, count))),
                          count,
                        )
                      : faceOf(4 + reelDir * (gray + 1), count);
                  assert.equal(
                    faceOf(landed.position, count),
                    expected,
                    `count ${count} dir ${dir} gray ${gray} ${distance}px ${duration}ms pause ${pause} gap ${gap} pos ${landed.position}`,
                  );
                  if (!(pause === 300 && expected === 4)) {
                    assert.notEqual(faceOf(landed.position, count), 4);
                  }
                  assert.equal(vibe.patterns.filter((ms) => ms === HAPTIC_REEL_LANDING_MS).length, 1);
                } finally {
                  reel.restore();
                  vibe.restore();
                }
              }
            }
          }
        }
      }
    }
  }
  for (const count of [16, 5, 9]) {
    for (const gap of gaps) {
      for (const dir of [1, -1]) {
        for (const distance of [0, 1, 2]) {
          const reel = clocked(count);
          try {
            let y = 400;
            let time = 8_000;
            reel.engine.pointerDown(y, time, 0, 258);
            if (distance > 0) {
              y += dir * distance;
              time += gap;
              reel.engine.pointerMove(y, time);
              reel.pump(gap);
            }
            reel.engine.pointerUp(y, time + 40);
            settleLift(reel, -dir);
            assert.equal(reel.read().velocity, 0);
            assert.equal(faceOf(reel.read().position, count), 4, `left start ${distance}px`);
          } finally {
            reel.restore();
          }
        }
      }
    }
  }
});

test("gauge slow nudges and 30 px/s drags", () => {
  const nudges = [
    { px: 3, ms: 60, pause: 0 },
    { px: 3, ms: 400, pause: 0 },
    { px: 10, ms: 400, pause: 0 },
    { px: 30, ms: 300, pause: 0 },
    { px: 5, ms: 400, pause: 100 },
  ];
  const reels = [
    { name: "count", count: 16, stretch: true },
    { name: "metal", count: 5, stretch: false },
    { name: "weight", count: 9, stretch: true },
  ];
  const misses: string[] = [];
  for (const reelSpec of reels) {
    for (const dir of [1, -1]) {
      for (const nudge of nudges) {
        const stretch: StretchConfig | null = reelSpec.stretch
          ? { stops: Array.from({ length: reelSpec.count }, (_, index) => index), isValueEnabled: () => true }
          : null;
        const reel = clocked(reelSpec.count, { getStretch: () => stretch });
        try {
          let y = 400;
          let time = 8_000;
          reel.engine.pointerDown(y, time, 129, 258);
          const steps = Math.max(1, Math.round(nudge.ms / 75));
          for (let step = 0; step < steps; step += 1) {
            y += (dir * nudge.px) / steps;
            time += 75;
            reel.engine.pointerMove(y, time);
            reel.pump(75);
          }
          if (nudge.pause > 0) {
            const frames = Math.ceil(nudge.pause / 16);
            for (let frame = 0; frame < frames; frame += 1) reel.pump(16);
            time += nudge.pause;
          }
          reel.engine.pointerUp(y, time);
          settleLift(reel, -dir);
          const landed = reel.read();
          const expected = faceOf(4 + -dir * 1, reelSpec.count);
          const face = faceOf(landed.position, reelSpec.count);
          if (face !== expected) {
            misses.push(`${reelSpec.name} ${nudge.px}/${nudge.ms}/${nudge.pause} dir ${dir} face ${face} want ${expected}`);
          }
        } finally {
          reel.restore();
        }
      }
      const stretch: StretchConfig | null = reelSpec.stretch
        ? { stops: Array.from({ length: reelSpec.count }, (_, index) => index), isValueEnabled: () => true }
        : null;
      const reel = clocked(reelSpec.count, { getStretch: () => stretch });
      try {
        const start = reel.read().position;
        let y = 400;
        let time = 8_000;
        reel.engine.pointerDown(y, time, 129, 258);
        const distance = dir * 100;
        const steps = Math.max(2, Math.round((100 / 30) * 1000 / 75));
        let worst = 0;
        for (let step = 1; step <= steps; step += 1) {
          y = 400 + (distance * step) / steps;
          time += 75;
          reel.engine.pointerMove(y, time);
          reel.pump(75);
          const reelPx = (start - reel.read().position) * REEL_ITEM_HEIGHT;
          const fingerPx = y - 400;
          worst = Math.max(worst, Math.abs(reelPx - fingerPx));
        }
        if (worst >= 0.5) misses.push(`${reelSpec.name} 30px/s dir ${dir} lag ${worst.toFixed(2)}px`);
      } finally {
        reel.restore();
      }
    }
  }
  assert.deepEqual(misses, []);
});

test("a gentle nudge holds the min nudge speed on every reel", () => {
  const glide = (count: number, dir: number, distance: number, blocked?: Set<number>) => {
    const reel = clocked(count, {
      isEnabled: (index) => !blocked?.has(faceOf(index, count)),
    });
    const trace: { position: number; velocity: number }[] = [];
    try {
      let y = 400;
      let time = 8_000;
      reel.engine.pointerDown(y, time, 0, 258);
      const steps = Math.max(1, Math.round(200 / 75));
      for (let step = 0; step < steps; step += 1) {
        y += (dir * distance) / steps;
        time += 75;
        reel.engine.pointerMove(y, time);
        reel.pump(75);
      }
      reel.engine.pointerUp(y, time);
      const forward = -dir;
      let previous = reel.read().position;
      trace.push(reel.read());
      for (
        let frame = 0;
        frame < 400 && (reel.read().velocity !== 0 || Math.abs(reel.read().position - Math.round(reel.read().position)) > 1e-4);
        frame += 1
      ) {
        reel.pump(16);
        const next = reel.read();
        const delta = (next.position - previous) * forward;
        if (Math.abs(next.position - previous) > 1e-8 && Math.abs(next.position - previous) < 1) {
          assert.ok(delta >= -1e-9, `backed ${previous} -> ${next.position}`);
        }
        if (Math.abs(next.velocity) > 1e-6 && Math.abs(trace[trace.length - 1].velocity) > 1e-6) {
          assert.ok(Math.abs(next.velocity) <= Math.abs(trace[trace.length - 1].velocity) + 1e-6, "speed rose");
        }
        trace.push(next);
        previous = next.position;
      }
      return { landed: reel.read(), trace, forward };
    } finally {
      reel.restore();
    }
  };

  for (const count of [16, 5, 9]) {
    for (const dir of [1, -1]) {
      setReelTune({ nudgeSpeed: 3 });
      const held = glide(count, dir, 10);
      const face = faceOf(held.landed.position, count);
      assert.equal(face, faceOf(4 - dir, count), `count ${count} dir ${dir} face ${face}`);
      assert.ok(Math.abs(held.landed.position - Math.round(held.landed.position)) < 1e-4);
      const moving = held.trace.filter((sample) => Math.abs(sample.velocity) > 0.2);
      assert.ok(moving.length > 2, "the nudge did not travel");
      const cruise = moving.filter((sample) => Math.abs(Math.abs(sample.velocity) - 3) < 0.05);
      assert.ok(cruise.length >= 2, `count ${count} dir ${dir} did not hold 3 faces/s`);
      setReelTune({ nudgeSpeed: 0 });
      const plain = glide(count, dir, 10);
      assert.equal(faceOf(plain.landed.position, count), faceOf(4 - dir, count));
      const first = plain.trace.find((sample) => Math.abs(sample.velocity) > 1);
      assert.ok(first && Math.abs(first.velocity) > 4, `floor off launched at ${first?.velocity}`);
    }
  }

  setReelTune({ nudgeSpeed: 3 });
  const blocked = new Set<number>([3]);
  const skipped = glide(16, 1, 12, blocked);
  assert.equal(faceOf(skipped.landed.position, 16), 2, `gray stop was used ${skipped.landed.position}`);

  setReelTune({ nudgeSpeed: 3 });
  const reel = clocked(9);
  try {
    let y = 400;
    const time = 8_000;
    reel.engine.pointerDown(y, time, 0, 258);
    y += 2;
    reel.engine.pointerMove(y, time + 80);
    reel.pump(80);
    reel.engine.pointerUp(y, time + 160);
    for (let frame = 0; frame < 80; frame += 1) reel.pump(16);
    assert.equal(faceOf(reel.read().position, 9), 4);
    assert.ok(Math.abs(reel.read().position - 4) < 1e-4);
  } finally {
    reel.restore();
    resetReelTune(null);
  }
});

test("a medium push holds the min spin speed until the final ease", () => {
  setReelTune({ flickLine: 0.4 });
  const push = (count: number, dir: number, distance: number) => {
    const reel = clocked(count);
    try {
      let y = 400;
      let time = 8_000;
      reel.engine.pointerDown(y, time, 0, 258);
      const steps = 6;
      for (let step = 0; step < steps; step += 1) {
        y += (dir * distance) / steps;
        time += 50;
        reel.engine.pointerMove(y, time);
        reel.pump(50);
      }
      reel.engine.pointerUp(y, time + 16);
      const forward = -dir;
      let previous = reel.read().position;
      let slowWhileFar = false;
      let backward = 0;
      let landed = reel.read();
      for (
        let frame = 0;
        frame < 500 && (reel.read().velocity !== 0 || Math.abs(reel.read().position - Math.round(reel.read().position)) > 1e-4);
        frame += 1
      ) {
        reel.pump(16);
        const next = reel.read();
        const delta = next.position - previous;
        if (Math.abs(delta) > 1e-8 && Math.abs(delta) < 1 && delta * forward < -1e-6) {
          backward = Math.min(backward, delta * forward);
        }
        const fromFace = Math.abs(next.position - Math.round(next.position));
        if (fromFace > 0.45 && Math.abs(next.velocity) > 0 && Math.abs(next.velocity) < 2.9) slowWhileFar = true;
        previous = next.position;
        landed = next;
      }
      return { landed, slowWhileFar, backward };
    } finally {
      reel.restore();
    }
  };

  for (const count of [16, 5, 9]) {
    for (const dir of [1, -1]) {
      for (const distance of [60, 100, 150]) {
        setReelTune({ nudgeSpeed: 3 });
        const run = push(count, dir, distance);
        assert.equal(run.landed.velocity, 0, `count ${count} ${distance} still moving`);
        assert.ok(Math.abs(run.landed.position - Math.round(run.landed.position)) < 1e-4, `off center ${run.landed.position}`);
        assert.equal(run.slowWhileFar, false, `count ${count} dir ${dir} ${distance}px dropped under the floor`);
        assert.ok(run.backward >= -1e-6, `backed ${run.backward}`);
      }
    }
  }
  setReelTune({ nudgeSpeed: 0 });
  const open = push(16, 1, 60);
  assert.equal(open.slowWhileFar, true, "floor 0 still held 3 faces/s");
  resetReelTune(null);
});

test("a long frame eases a floored coast into the face without a re-kick", () => {
  resetReelTune(null);
  try {
    for (const count of [5, 9, 16]) {
      for (const dir of [1, -1]) {
        for (const distance of [60, 100, 150]) {
          const reel = clocked(count);
          try {
            let y = 400;
            let time = 8_000;
            reel.engine.pointerDown(y, time, 0, 258);
            for (let step = 0; step < 6; step += 1) {
              y += (dir * distance) / 6;
              time += 50;
              reel.engine.pointerMove(y, time);
              reel.pump(50);
            }
            reel.engine.pointerUp(y, time + 16);
            const forward = -dir;
            const speeds: number[] = [];
            let previous = reel.read().position;
            let backward = 0;
            for (
              let frame = 0;
              frame < 80 && (reel.read().velocity !== 0 || Math.abs(reel.read().position - Math.round(reel.read().position)) > 1e-4);
              frame += 1
            ) {
              reel.pump(100);
              const next = reel.read();
              const delta = (next.position - previous) * forward;
              if (delta < -1e-4 && delta > -1) backward = Math.min(backward, delta);
              previous = next.position;
              speeds.push(Math.abs(next.velocity));
            }
            const floor = REEL_TUNE_DEFAULTS.nudgeSpeed;
            let lastFast = 0;
            speeds.forEach((speed, index) => {
              if (speed >= floor - 0.1) lastFast = index;
            });
            let prior = speeds[lastFast] ?? 0;
            for (const speed of speeds.slice(lastFast + 1)) {
              assert.ok(
                speed <= prior + 0.05,
                `count ${count} ${distance}px dir ${dir} re-kicked ${prior} -> ${speed}`,
              );
              prior = speed;
            }
            assert.equal(reel.read().velocity, 0, `count ${count} ${distance}px still moving`);
            assert.ok(Math.abs(reel.read().position - Math.round(reel.read().position)) < 1e-4);
            assert.ok(backward >= -1e-4, `count ${count} ${distance}px backed ${backward}`);
          } finally {
            reel.restore();
          }
        }
      }
    }
  } finally {
    resetReelTune(null);
  }
});

test("a moving finger does not stretch, and a still press does", async () => {
  const watch = (count: number) => {
    let frame: StretchFrame | null = null;
    const reel = clocked(count, {
      getStretch: () => ({ stops: Array.from({ length: count }, (_, index) => index), isValueEnabled: () => true }),
      onStretchFrame(next) {
        frame = next;
      },
    });
    return {
      reel,
      stretched: () => frame != null,
    };
  };
  for (const count of [16, 9]) {
    const moving = watch(count);
    try {
      moving.reel.engine.pointerDown(400, 8_000, 129, 258);
      moving.reel.engine.pointerMove(401, 8_100);
      await new Promise((resolve) => setTimeout(resolve, STRETCH_HOLD_MS + 50));
      assert.equal(moving.stretched(), false, `count ${count} stretched while moving`);
      moving.reel.engine.pointerUp(401, 8_600);
    } finally {
      moving.reel.restore();
    }
    const still = watch(count);
    try {
      still.reel.engine.pointerDown(400, 12_000, 129, 258);
      await new Promise((resolve) => setTimeout(resolve, STRETCH_HOLD_MS + 50));
      assert.equal(still.stretched(), true, `count ${count} still press did not stretch`);
    } finally {
      still.reel.restore();
    }
  }
});

test("no reel moves backward after a lift", () => {
  const throws = [
    { name: "gentle", distance: 90, gap: 140 },
    { name: "fast", distance: 180, gap: 16 },
    { name: "fast2", distance: 280, gap: 12 },
  ];
  for (const count of [16, 5, 9]) {
    for (const dir of [1, -1]) {
      for (const flick of throws) {
        const reel = clocked(count);
        try {
          let y = 400;
          let time = 8_000;
          reel.engine.pointerDown(y, time, 0, 258);
          const steps = 4;
          for (let step = 0; step < steps; step += 1) {
            y += (dir * flick.distance) / steps;
            time += flick.gap;
            reel.engine.pointerMove(y, time);
            reel.pump(flick.gap);
          }
          reel.engine.pointerUp(y, time + 16);
          if (flick.name === "gentle") {
            const atLift = reel.read().position;
            for (
              let step = 0;
              step < 400 &&
              (reel.read().velocity !== 0 || Math.abs(reel.read().position - Math.round(reel.read().position)) > 1e-4);
              step += 1
            ) {
              reel.pump(16);
            }
            const landed = reel.read();
            const face = (value: number) => ((Math.round(value) % count) + count) % count;
            assert.equal(landed.velocity, 0, `count ${count} gentle dir ${dir} still moving`);
            assert.equal(
              face(landed.position),
              face(atLift),
              `count ${count} gentle dir ${dir} settled ${landed.position} from ${atLift}`,
            );
          } else {
            const forward = -dir;
            let previous = reel.read().position;
            let peak = previous;
            let backward = 0;
            for (let step = 0; step < 400 && (reel.read().velocity !== 0 || Math.abs(reel.read().position - Math.round(reel.read().position)) > 1e-6); step += 1) {
              reel.pump(16);
              const next = reel.read().position;
              if ((next - peak) * forward > 0) peak = next;
              const retreat = (next - peak) * forward;
              if (retreat < -1e-9 && retreat > -1) backward = Math.min(backward, retreat);
              const stepDelta = (next - previous) * forward;
              if (stepDelta < -1e-9 && stepDelta > -1) backward = Math.min(backward, stepDelta);
              previous = next;
            }
            assert.ok(backward >= -1e-9, `count ${count} ${flick.name} dir ${dir} backed ${backward}`);
            assert.ok(Math.abs(reel.read().position - Math.round(reel.read().position)) < 1e-4);
          }
        } finally {
          reel.restore();
        }
      }
    }
  }
});

test("a flick after lift never backs up", () => {
  for (const count of [16, 5, 9]) {
    for (const gap of [8, 80]) {
      for (const dir of [1, -1]) {
        for (const distance of [30, 60, 90, 180]) {
          const reel = clocked(count);
          const vibe = watchVibrate();
          try {
            let y = 400;
            let time = 8_000;
            reel.engine.pointerDown(y, time, 0, 258);
            const steps = distance >= 180 ? 4 : 2;
            for (let step = 0; step < steps; step += 1) {
              y += (dir * distance) / steps;
              time += gap;
              reel.engine.pointerMove(y, time);
              reel.pump(gap);
            }
            const atLift = reel.read().position;
            reel.engine.pointerUp(y, time + 16);
            const reelDir = -dir;
            let previous = atLift;
            let extreme = atLift;
            for (
              let step = 0;
              step < 400 && (reel.read().velocity !== 0 || Math.abs(reel.read().position - Math.round(reel.read().position)) > 1e-4);
              step += 1
            ) {
              reel.pump(16);
              const next = reel.read();
              if (next.velocity !== 0 && (next.position - previous) * reelDir < -1e-4) {
                assert.fail(`backed ${previous} -> ${next.position}`);
              }
              if ((next.position - extreme) * reelDir > 0) extreme = next.position;
              previous = next.position;
            }
            const landed = reel.read();
            assert.equal(landed.velocity, 0);
            assert.ok(Math.abs(landed.position - Math.round(landed.position)) < 1e-4, `off ${landed.position}`);
            assert.equal(faceOf(landed.position, count), faceOf(extreme, count), `wrapped back ${extreme} -> ${landed.position}`);
            assert.equal(vibe.patterns.filter((ms) => ms === HAPTIC_REEL_LANDING_MS).length, 1);
          } finally {
            reel.restore();
            vibe.restore();
          }
        }
      }
    }
  }
});

test("a slow drag with sparse events follows the finger", () => {
  for (const count of [16, 5, 9]) {
    for (const pxPerSec of [30, 60]) {
      for (const dir of [1, -1]) {
        for (const gap of [70, 80, 85]) {
          const reel = clocked(count);
          try {
            const start = reel.read().position;
            let y = 400;
            let time = 8_000;
            reel.engine.pointerDown(y, time, 0, 258);
            for (let step = 0; step < 12; step += 1) {
              y += dir * (pxPerSec * gap) / 1000;
              time += gap;
              reel.engine.pointerMove(y, time);
              reel.pump(gap);
              const reelPx = (start - reel.read().position) * REEL_ITEM_HEIGHT;
              const fingerPx = y - 400;
              assert.ok(
                Math.abs(reelPx - fingerPx) < 0.5,
                `count ${count} ${pxPerSec} gap ${gap} dir ${dir} reel ${reelPx} finger ${fingerPx}`,
              );
            }
          } finally {
            reel.restore();
          }
        }
      }
    }
  }
});

test("a drag that pauses then drags again does not run ahead", () => {
  for (const count of [16, 5, 9]) {
    for (const gap of [8, 80]) {
      const reel = clocked(count);
      try {
        const start = reel.read().position;
        let y = 400;
        let time = 8_000;
        reel.engine.pointerDown(y, time, 0, 258);
        const steps = Math.max(2, Math.round(280 / gap));
        for (let step = 0; step < steps; step += 1) {
          y += 36 / steps;
          time += gap;
          reel.engine.pointerMove(y, time);
          reel.pump(gap);
        }
        const dragged = reel.read().position;
        for (let frame = 0; frame < 25; frame += 1) reel.pump(16);
        time += 400;
        const landed = reel.read().position;
        assert.ok(Math.abs(landed - dragged) < 1e-3, `pause moved ${dragged} to ${landed}`);
        const landingOffsetPx = (dragged - landed) * REEL_ITEM_HEIGHT;
        const more = Math.max(2, Math.round(240 / gap));
        for (let step = 0; step < more; step += 1) {
          y += 28 / more;
          time += gap;
          reel.engine.pointerMove(y, time);
          reel.pump(gap);
        }
        const fingerNet = y - 400;
        const reelPx = (start - reel.read().position) * REEL_ITEM_HEIGHT;
        const expected = fingerNet + landingOffsetPx;
        assert.ok(Math.abs(reelPx - expected) < 0.5, `reel ${reelPx} expected ${expected} offset ${landingOffsetPx}`);
      } finally {
        reel.restore();
      }
    }
  }
});

test("a sparse hold lands on center with one click", () => {
  for (const count of [16, 5, 9]) {
    for (const gap of [70, 80, 85]) {
      for (const jitter of [false, true]) {
        const reel = clocked(count);
        const vibe = watchVibrate();
        try {
          throwFromRest(reel, 1400, 5_000);
          reel.pump(16);
          let y = 400;
          let time = 8_000;
          reel.engine.pointerDown(y, time, 0, 258);
          for (let step = 0; step < 8; step += 1) {
            time += gap;
            y += (100 * gap) / 1000;
            reel.engine.pointerMove(y, time);
            reel.pump(gap);
          }
          vibe.patterns.length = 0;
          let flip = 1;
          for (let step = 0; step < 800 && reel.read().velocity !== 0; step += 1) {
            if (jitter) {
              flip = -flip;
              time += gap;
              reel.engine.pointerMove(y + flip * 2, time);
            }
            reel.pump(jitter ? gap : 16);
          }
          assert.equal(reel.read().velocity, 0, `count ${count} gap ${gap} still braking`);
          reel.engine.pointerUp(y, time + 400);
          for (
            let step = 0;
            step < 400 &&
            (reel.read().velocity !== 0 || Math.abs(reel.read().position - Math.round(reel.read().position)) > 1e-4);
            step += 1
          ) {
            reel.pump(16);
          }
          assert.equal(reel.read().velocity, 0);
          assert.ok(Math.abs(reel.read().position - Math.round(reel.read().position)) < 1e-4, `off ${reel.read().position} gap ${gap}`);
          assert.equal(vibe.patterns.filter((ms) => ms === HAPTIC_REEL_LANDING_MS).length, 1);
          reel.pump(16);
          assert.equal(vibe.patterns.filter((ms) => ms === HAPTIC_REEL_LANDING_MS).length, 1);
        } finally {
          reel.restore();
          vibe.restore();
        }
      }
    }
  }
});

test("the axial play rattle is gone", () => {
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.equal(css.includes("axial-play"), false);
  assert.equal(css.includes(".reel-viewport.is-rolling .reel-cylinder"), false);
});

test("a reel held still publishes a stopped velocity", () => {
  const queued: { callback: FrameRequestCallback; id: number }[] = [];
  let nextId = 1;
  let now = 30_000;
  const realFrame = globalThis.requestAnimationFrame;
  const realCancel = globalThis.cancelAnimationFrame;
  const realNow = performance.now.bind(performance);
  globalThis.requestAnimationFrame = (callback: FrameRequestCallback) => {
    const id = nextId;
    nextId += 1;
    queued.push({ callback, id });
    return id;
  };
  globalThis.cancelAnimationFrame = () => {};
  Object.defineProperty(performance, "now", { configurable: true, value: () => now });
  let published = 40;
  let pending: number | null = null;
  const engine = createReelEngine({
    initialIndex: 2,
    setKinetics(_position, speed) {
      published = speed;
    },
    deferKinetics(_position, speed) {
      pending = speed;
    },
    flushKinetics() {
      if (pending !== null) published = pending;
      pending = null;
    },
    getCount: () => 8,
    onIndex() {},
    onMotion() {},
    isReduced: () => false,
    isEnabled: allOn,
    getStretch: () => null,
    onPieces() {},
    onStretchFrame() {},
    onGuest() {},
    alternatePullStops: () => false,
    speedCap: REEL_SPEED_CAP,
    flickLookahead: true,
  });
  try {
    const points = samplesFor(1200, 1_000, 300);
    engine.pointerDown(points[0].y, points[0].t, 0, 258);
    for (const point of points.slice(1)) engine.pointerMove(point.y, point.t);
    engine.pointerUp();
    const pump = () => {
      const batch = queued.splice(0, queued.length);
      now += 16;
      for (const entry of batch) entry.callback(now);
    };
    for (let frame = 0; frame < 30; frame += 1) pump();
    assert.ok(Math.abs(published) > 1.2, `not spinning ${published}`);
    engine.pointerDown(300, now, 0, 258);
    let held = false;
    for (let frame = 0; frame < 400; frame += 1) {
      pump();
      if (published === 0) {
        held = true;
        break;
      }
    }
    assert.equal(held, true);
    assert.ok(!(Math.abs(published) > 1.2));
    engine.pointerUp();
  } finally {
    engine.destroy();
    globalThis.requestAnimationFrame = realFrame;
    globalThis.cancelAnimationFrame = realCancel;
    Object.defineProperty(performance, "now", { configurable: true, value: realNow });
  }
});

test("a metal-switch roll still grabs on the finger's first move", () => {
  const queued: { callback: FrameRequestCallback; id: number }[] = [];
  const timers: { fn: () => void; id: number }[] = [];
  let nextFrame = 1;
  let nextTimer = 1;
  let now = 15_000;
  const realFrame = globalThis.requestAnimationFrame;
  const realCancel = globalThis.cancelAnimationFrame;
  const realTimeout = globalThis.setTimeout;
  const realClear = globalThis.clearTimeout;
  const realNow = performance.now.bind(performance);
  globalThis.requestAnimationFrame = (callback: FrameRequestCallback) => {
    const id = nextFrame;
    nextFrame += 1;
    queued.push({ callback, id });
    return id;
  };
  globalThis.cancelAnimationFrame = (id: number) => {
    const index = queued.findIndex((entry) => entry.id === id);
    if (index >= 0) queued.splice(index, 1);
  };
  globalThis.setTimeout = ((handler: TimerHandler) => {
    const id = nextTimer;
    nextTimer += 1;
    timers.push({
      fn: () => {
        if (typeof handler === "function") handler();
      },
      id,
    });
    return id;
  }) as unknown as typeof setTimeout;
  globalThis.clearTimeout = ((id: number) => {
    const index = timers.findIndex((entry) => entry.id === id);
    if (index >= 0) timers.splice(index, 1);
  }) as unknown as typeof clearTimeout;
  Object.defineProperty(performance, "now", { configurable: true, value: () => now });
  let position = 0;
  let velocity = 0;
  const engine = createReelEngine({
    initialIndex: 0,
    setKinetics(next, speed) {
      position = next;
      velocity = speed;
    },
    getCount: () => 5,
    onIndex() {},
    onMotion() {},
    isReduced: () => false,
    isEnabled: allOn,
    getStretch: () => null,
    onPieces() {},
    onStretchFrame() {},
    onGuest() {},
    alternatePullStops: () => false,
    speedCap: REEL_SPEED_CAP,
    flickLookahead: true,
  });
  const pump = (ms: number) => {
    const batch = queued.splice(0, queued.length);
    now += ms;
    for (const entry of batch) entry.callback(now);
  };
  try {
    engine.rollTo(3);
    timers.shift()?.fn();
    pump(16);
    pump(40);
    assert.ok(Math.abs(velocity) > 0.5, `roll was still ${velocity}`);
    const mid = position;
    engine.pointerDown(300, now, 40, 258);
    pump(200);
    assert.equal(position, mid);
    engine.pointerMove(300 - REEL_ITEM_HEIGHT, now + 20);
    assert.equal(velocity, 0);
    assert.ok(Math.abs(position - (mid + 1)) < 1e-9, `${mid} -> ${position}`);
  } finally {
    engine.destroy();
    globalThis.requestAnimationFrame = realFrame;
    globalThis.cancelAnimationFrame = realCancel;
    globalThis.setTimeout = realTimeout;
    globalThis.clearTimeout = realClear;
    Object.defineProperty(performance, "now", { configurable: true, value: realNow });
  }
});

test("holding a braked stop does not stretch until the next press", async () => {
  let frame: StretchFrame | null = null;
  const reel = clocked(COUNTS.length, {
    getStretch: () => ({ stops: [...COUNTS], isValueEnabled: () => true }),
    onStretchFrame(next) {
      frame = next;
    },
  });
  try {
    throwFromRest(reel, 900, 5_000);
    reel.pump(16);
    assert.ok(Math.abs(reel.read().velocity) > 2);
    reel.engine.pointerDown(400, 6_000, 120, 258);
    for (let step = 0; step < 200 && Math.abs(reel.read().velocity) > 0.001; step += 1) reel.pump(16);
    assert.equal(reel.read().velocity, 0);
    await new Promise((resolve) => setTimeout(resolve, STRETCH_HOLD_MS + 40));
    assert.equal(frame, null);
    reel.engine.pointerUp();
    for (let step = 0; step < 160 && reel.engine.debugState().owner !== "idle"; step += 1) reel.pump(16);
    assert.equal(reel.engine.debugState().owner, "idle");
    reel.engine.pointerDown(400, 12_000, 120, 258);
    await new Promise((resolve) => setTimeout(resolve, STRETCH_HOLD_MS + 40));
    assert.ok(frame, "a fresh press on the still reel did not stretch");
  } finally {
    reel.restore();
  }
});

test("a brake coast does not step backward", () => {
  const position = 6.2;
  const velocity = -7;
  const plan = planFlickLanding({
    position,
    velocity,
    decel: brakeDecel(),
    count: COUNTS.length,
    isEnabled: allOn,
  });
  let cursor = position;
  let speed = plan.velocity;
  const forward = Math.sign(velocity);
  for (let frame = 0; frame < 400 && speed !== 0; frame += 1) {
    const step = advanceFlickLanding({
      position: cursor,
      velocity: speed,
      dt: 1 / 60,
      stop: plan.stop,
      decel: plan.decel,
    });
    if (!step.done && Math.abs(step.position - cursor) > 1e-8) {
      assert.ok((step.position - cursor) * forward >= -1e-8);
    }
    cursor = step.position;
    speed = step.velocity;
    if (step.done) break;
  }
  assert.equal(speed, 0);
  assert.equal(cursor, plan.stop);
});

test("an opposing drag uses one flat brake", () => {
  for (const finger of [-0.6, -1.8]) {
    const expected = REEL_TUNE_DEFAULTS.against;
    assert.equal(fingerBrakeDecel(12, finger), expected);
    const dt = 1 / 60;
    const step = stepFingerBrake({ position: 3, reelVelocity: 12, fingerVelocity: finger, dt });
    assert.equal(step.grab, false);
    assert.equal(step.decel, expected);
    assert.ok(Math.abs(step.velocity - (12 - expected * dt)) < 1e-9, `${finger} -> ${step.velocity}`);
  }
  assert.equal(FINGER_BRAKE_HARD + FINGER_BRAKE_OPPOSE * 1, 33);
  assert.equal(REEL_TUNE_DEFAULTS.against, 42);
});

test("once grabbed, finger travel and reel travel are the same", () => {
  const reel = clocked(COUNTS.length);
  try {
    throwFromRest(reel, 1032, 5_000);
    reel.pump(16);
    reel.engine.pointerDown(400, 6_000, 0, 258);
    for (let frame = 0; frame < 180 && Math.abs(reel.read().velocity) > 0.001; frame += 1) reel.pump(16);
    assert.equal(reel.read().velocity, 0);
    const start = reel.read().position;
    const fingerStops = 0.88;
    const steps = 4;
    for (let step = 1; step <= steps; step += 1) {
      const y = 400 + (fingerStops * REEL_ITEM_HEIGHT * step) / steps;
      reel.engine.pointerMove(y, 8_000 + step * 30);
      const reelStops = start - reel.read().position;
      const moved = (fingerStops * step) / steps;
      assert.ok(Math.abs(reelStops / moved - 1) < 1e-9, `ratio ${reelStops / moved}`);
    }
  } finally {
    reel.restore();
  }
});

test("a reel braked to a stop does not drift while the finger stays down", () => {
  for (const count of [5, WEIGHTS.length, COUNTS.length]) {
    const reel = clocked(count);
    try {
      throwFromRest(reel, 1400, 5_000);
      reel.pump(16);
      assert.ok(reel.read().velocity < 0);
      let y = 500;
      let time = 6_000;
      reel.engine.pointerDown(y, time, 0, 258);
      for (let step = 0; step < 240 && Math.abs(reel.read().velocity) > 0.001; step += 1) {
        y -= 3;
        time += 40;
        reel.engine.pointerMove(y, time);
        reel.pump(16);
      }
      assert.equal(reel.read().velocity, 0, `count ${count} did not stop`);
      const held = reel.read().position;
      for (let frame = 0; frame < 40; frame += 1) reel.pump(16);
      assert.equal(reel.read().position, held, `count ${count} drifted`);
      assert.equal(reel.read().velocity, 0);
    } finally {
      reel.restore();
    }
  }
});

test("the same hard flick travels the same stops on metal, weight, and count", () => {
  const cabinets: { name: string; count: number; stretch: StretchConfig | null }[] = [
    { name: "metal", count: 5, stretch: null },
    {
      name: "weight",
      count: WEIGHTS.length,
      stretch: {
        stops: WEIGHTS.map((entry) => entry.grams),
        isValueEnabled: () => true,
        between: weightStretchBetween,
        origin: weightStretchOrigin,
      },
    },
    { name: "count", count: COUNTS.length, stretch: { stops: [...COUNTS], isValueEnabled: () => true } },
  ];
  for (const pxPerSec of [2200, 4500]) {
    const runs = cabinets.map((cabinet) => {
      const reel = clocked(cabinet.count, { getStretch: () => cabinet.stretch });
      try {
        const speed = throwFromRest(reel, pxPerSec, 5_000);
        const release = reel.read().position;
        let cursor = release;
        let travel = 0;
        let sawSpin = false;
        for (let frame = 0; frame < 8000; frame += 1) {
          const previous = cursor;
          reel.pump(16);
          const position = reel.read().position;
          if (Math.abs(reel.read().velocity) > 0) sawSpin = true;
          const delta = position - previous;
          if (sawSpin && reel.read().velocity === 0) break;
          if (Math.abs(delta) > 4) break;
          cursor = position;
          travel = position - release;
        }
        return { name: cabinet.name, speed, travel };
      } finally {
        reel.restore();
      }
    });
    for (const run of runs) {
      assert.equal(run.speed, runs[0].speed, `${pxPerSec} ${run.name} speed`);
      assert.ok(Math.abs(run.travel - runs[0].travel) < 1e-6, `${pxPerSec} ${run.name} travel ${run.travel}`);
    }
    assert.ok(Math.abs(runs[0].travel) > 12, `${pxPerSec} travel ${runs[0].travel}`);
  }
});

function watchVibrate() {
  resetHapticQueue();
  const patterns: number[] = [];
  const nav = globalThis.navigator ?? ({} as Navigator);
  const previous = nav.vibrate;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: nav });
  nav.vibrate = ((pattern: VibratePattern) => {
    patterns.push(typeof pattern === "number" ? pattern : pattern[0] ?? 0);
    return true;
  }) as Navigator["vibrate"];
  return {
    patterns,
    restore() {
      nav.vibrate = previous;
      resetHapticQueue();
    },
  };
}

test("a free spin has no per-stop ticks and one forced landing buzz", () => {
  for (const count of [5, WEIGHTS.length, COUNTS.length]) {
    const vibe = watchVibrate();
    const reel = clocked(count);
    try {
      throwFromRest(reel, 1600, 5_000);
      vibe.patterns.length = 0;
      for (let frame = 0; frame < 8000 && (reel.read().velocity !== 0 || frame < 2); frame += 1) {
        reel.pump(16);
        if (reel.read().velocity === 0 && frame > 2) break;
      }
      const ticks = vibe.patterns.filter((ms) => ms === HAPTIC_DETENT_MS);
      const landings = vibe.patterns.filter((ms) => ms === HAPTIC_REEL_LANDING_MS);
      assert.equal(ticks.length, 0, `count ${count} ticked ${ticks.length}`);
      assert.equal(landings.length, 1, `count ${count} landings ${landings.length}`);
    } finally {
      reel.restore();
      vibe.restore();
    }
  }
});

test("each handle-pull reel lands with one buzz and no per-stop ticks", () => {
  for (const order of [0, 1, 2]) {
    const vibe = watchVibrate();
    const reel = clocked(8);
    try {
      reel.engine.lever(order);
      vibe.patterns.length = 0;
      let sawSpin = false;
      for (let frame = 0; frame < 800; frame += 1) {
        reel.pump(16);
        if (Math.abs(reel.read().velocity) > 0) sawSpin = true;
        if (sawSpin && reel.read().velocity === 0) break;
      }
      assert.equal(sawSpin, true);
      assert.equal(reel.read().velocity, 0);
      const ticks = vibe.patterns.filter((ms) => ms === HAPTIC_DETENT_MS);
      const landings = vibe.patterns.filter((ms) => ms === HAPTIC_REEL_LANDING_MS);
      assert.equal(ticks.length, 0, `reel ${order} ticked`);
      assert.equal(landings.length, 1, `reel ${order} landings ${vibe.patterns.join(",")}`);
    } finally {
      reel.restore();
      vibe.restore();
    }
  }
});

test("touched-reel ticks use the 40ms gap and fill in as the reel slows", () => {
  assert.equal(HAPTIC_MIN_GAP_MS, 40);
  const vibe = watchVibrate();
  const reel = clocked(40);
  try {
    setReelTune({ firstFlick: 40, maxSpeed: 40, flickStrength: 1, flickCurve: 1, coastTime: 0, autoBrake: 8 });
    throwFromRest(reel, 40 * FLICK_REFERENCE_FACE_PX, 5_000);
    reel.pump(16);
    assert.ok(Math.abs(reel.read().velocity) > 25);
    reel.engine.pointerDown(400, 6_000, 0, 258);
    vibe.patterns.length = 0;
    let fastStops = 0;
    let fastTicks = 0;
    let previous = reel.read().position;
    for (let frame = 0; frame < 40 && Math.abs(reel.read().velocity) > 20; frame += 1) {
      const before = vibe.patterns.length;
      reel.pump(16);
      fastStops += stopsCrossed(previous, reel.read().position).length;
      if (vibe.patterns.length > before) fastTicks += 1;
      previous = reel.read().position;
    }
    assert.ok(fastStops >= 2, `fast stops ${fastStops}`);
    assert.ok(fastTicks < fastStops, `gap did not thin ${fastTicks} ticks for ${fastStops} stops`);
    let slowStops = 0;
    let slowTicks = 0;
    let rounded = Math.round(previous);
    const slowStart = vibe.patterns.length;
    for (let frame = 0; frame < 800 && reel.read().velocity !== 0; frame += 1) {
      if (Math.abs(reel.read().velocity) > 12) {
        reel.pump(16);
        previous = reel.read().position;
        rounded = Math.round(previous);
        continue;
      }
      const before = vibe.patterns.length;
      reel.pump(16);
      const nextRound = Math.round(reel.read().position);
      slowStops += Math.abs(nextRound - rounded);
      rounded = nextRound;
      slowTicks += vibe.patterns.slice(before).filter((ms) => ms === HAPTIC_DETENT_MS).length;
      previous = reel.read().position;
    }
    assert.ok(slowStops >= 2, `slow stops ${slowStops}`);
    assert.equal(slowTicks, slowStops, `slow ticks ${slowTicks} of ${slowStops}`);
    const tail = vibe.patterns.slice(slowStart);
    assert.ok(tail.every((ms) => ms === HAPTIC_DETENT_MS || ms === HAPTIC_REEL_LANDING_MS));
    assert.ok(tail.filter((ms) => ms === HAPTIC_REEL_LANDING_MS).length <= 1);
  } finally {
    reel.restore();
    vibe.restore();
    resetReelTune(null);
  }
});

test("sound calls on the reel are the same as v8.1", () => {
  const main = execSync("git show a6bc52d:components/reel.tsx", { encoding: "utf8" });
  const now = readFileSync(new URL("../components/reel.tsx", import.meta.url), "utf8");
  const calls = (source: string) =>
    [...source.matchAll(/\b(?:playReelClick|noteReelSpinning|playStretchPop|unlockReelClick|unlockStretchPops)\([^)]*\)/g)].map(
      (match) => match[0],
    );
  assert.deepEqual(calls(now), calls(main));
  assert.equal(HAPTIC_STOP_MS, 15);
  assert.equal(HAPTIC_REEL_LANDING_MS, 20);
  assert.equal(HAPTIC_DETENT_MS, 6);
});

const CABINETS: { name: string; count: number; stretch: StretchConfig | null }[] = [
  { name: "metal", count: 5, stretch: null },
  {
    name: "weight",
    count: WEIGHTS.length,
    stretch: {
      stops: WEIGHTS.map((entry) => entry.grams),
      isValueEnabled: () => true,
      between: weightStretchBetween,
      origin: weightStretchOrigin,
    },
  },
  { name: "count", count: COUNTS.length, stretch: { stops: [...COUNTS], isValueEnabled: () => true } },
];

function handlerReel(cabinet: (typeof CABINETS)[number]) {
  const queued: FrameRequestCallback[] = [];
  let now = 9_000;
  const realFrame = globalThis.requestAnimationFrame;
  const realCancel = globalThis.cancelAnimationFrame;
  const realNow = performance.now.bind(performance);
  globalThis.requestAnimationFrame = (cb) => {
    queued.push(cb);
    return queued.length;
  };
  globalThis.cancelAnimationFrame = () => {
    queued.length = 0;
  };
  Object.defineProperty(performance, "now", { configurable: true, value: () => now });
  let position = 4;
  let velocity = 0;
  const engine = createReelEngine({
    initialIndex: 4,
    setKinetics(next, speed) {
      position = next;
      velocity = speed;
    },
    getCount: () => cabinet.count,
    onIndex() {},
    onMotion() {},
    isReduced: () => false,
    isEnabled: () => true,
    getStretch: () => cabinet.stretch,
    onPieces() {},
    onStretchFrame() {},
    onGuest() {},
    alternatePullStops: () => cabinet.name === "weight",
    speedCap: REEL_SPEED_CAP,
    flickLookahead: true,
    deferKinetics(next, speed) {
      position = next;
      velocity = speed;
    },
  });
  const listeners = new Map<string, Set<(event: ReelPointerEvent) => void>>();
  const host = {
    focus() {},
    blur() {},
    getBoundingClientRect: () => ({ top: 0, height: 100000 }),
    setPointerCapture() {},
    releasePointerCapture() {},
    hasPointerCapture: () => true,
  };
  return {
    engine,
    host,
    add(type: string, listener: (event: ReelPointerEvent) => void) {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    remove(type: string, listener: (event: ReelPointerEvent) => void) {
      listeners.get(type)?.delete(listener);
    },
    fire(event: ReelPointerEvent) {
      for (const listener of [...(listeners.get(event.type ?? "") ?? [])]) listener(event);
    },
    read: () => ({ position, velocity }),
    pump(ms: number) {
      const batch = queued.splice(0, queued.length);
      now += ms;
      for (const callback of batch) callback(now);
    },
    restore() {
      engine.destroy();
      globalThis.requestAnimationFrame = realFrame;
      globalThis.cancelAnimationFrame = realCancel;
      Object.defineProperty(performance, "now", { configurable: true, value: realNow });
    },
  };
}

test("identical pointer events launch and land metal, weight, and count together", () => {
  const parent: { t: number; y: number }[] = [];
  let y = 220;
  let t = 4_000;
  parent.push({ y, t });
  for (let step = 0; step < 7; step += 1) {
    t += step % 2 === 0 ? 50 : 67;
    y += 80;
    parent.push({ y, t });
  }
  const runs = CABINETS.map((cabinet) => {
    const reel = handlerReel(cabinet);
    try {
      beginReelPointer({
        event: {
          type: "pointerdown",
          button: 0,
          pointerId: 4,
          clientY: parent[0].y,
          timeStamp: parent[0].t,
          cancelable: true,
          preventDefault() {},
        },
        host: reel.host,
        engine: reel.engine,
        add: reel.add,
        remove: reel.remove,
      });
      for (const point of parent.slice(1, -1)) {
        reel.fire({
          type: "pointermove",
          pointerId: 4,
          clientY: point.y,
          timeStamp: point.t,
          cancelable: true,
          preventDefault() {},
          getCoalescedEvents: () => [
            {
              type: "pointermove",
              pointerId: 4,
              clientY: point.y - 70,
              timeStamp: point.t - 12,
              cancelable: true,
            },
            {
              type: "pointermove",
              pointerId: 4,
              clientY: point.y - 2,
              timeStamp: point.t - 2,
              cancelable: true,
            },
          ],
        });
      }
      const last = parent[parent.length - 1];
      reel.fire({ type: "pointerup", pointerId: 4, clientY: last.y, timeStamp: last.t, cancelable: true });
      const release = reel.read().position;
      reel.pump(16);
      const launch = reel.read().velocity;
      let cursor = release;
      let travel = 0;
      let saw = false;
      for (let frame = 0; frame < 8000; frame += 1) {
        const previous = cursor;
        reel.pump(16);
        const position = reel.read().position;
        if (Math.abs(reel.read().velocity) > 0) saw = true;
        if (saw && reel.read().velocity === 0) break;
        if (Math.abs(position - previous) > 4) break;
        cursor = position;
        travel = position - release;
      }
      return { name: cabinet.name, launch, travel };
    } finally {
      reel.restore();
    }
  });
  for (const run of runs) {
    assert.ok(Math.abs(run.launch - runs[0].launch) < 1e-6, `${run.name} launch ${run.launch}`);
    assert.ok(Math.abs(run.travel - runs[0].travel) < 1e-6, `${run.name} stops ${run.travel}`);
  }
  assert.ok(Math.abs(runs[0].travel) > 2, `${runs[0].travel}`);
});

function lineSamples(times: number[], pxPerMs: number, y0 = 300) {
  return times.map((t) => ({ t, y: y0 + pxPerMs * t }));
}

function playDelivered(
  cabinet: (typeof CABINETS)[number],
  points: { t: number; y: number }[],
  coalescedFor?: (point: { t: number; y: number }, index: number) => ReelPointerEvent[],
) {
  const reel = handlerReel(cabinet);
  try {
    beginReelPointer({
      event: {
        type: "pointerdown",
        button: 0,
        pointerId: 8,
        clientY: points[0].y,
        timeStamp: points[0].t,
        cancelable: true,
        preventDefault() {},
      },
      host: reel.host,
      engine: reel.engine,
      add: reel.add,
      remove: reel.remove,
    });
    for (const [index, point] of points.slice(1, -1).entries()) {
      reel.fire({
        type: "pointermove",
        pointerId: 8,
        clientY: point.y,
        timeStamp: point.t,
        cancelable: true,
        preventDefault() {},
        getCoalescedEvents: coalescedFor ? () => coalescedFor(point, index + 1) : undefined,
      });
    }
    const last = points[points.length - 1];
    reel.fire({ type: "pointerup", pointerId: 8, clientY: last.y, timeStamp: last.t, cancelable: true });
    const release = reel.read().position;
    reel.pump(16);
    const launch = reel.read().velocity;
    let cursor = release;
    let travel = 0;
    let saw = false;
    for (let frame = 0; frame < 8000; frame += 1) {
      const previous = cursor;
      reel.pump(16);
      const position = reel.read().position;
      if (Math.abs(reel.read().velocity) > 0) saw = true;
      if (saw && reel.read().velocity === 0) break;
      if (Math.abs(position - previous) > 4) break;
      cursor = position;
      travel = position - release;
    }
    return { launch, travel };
  } finally {
    reel.restore();
  }
}

test("uneven delivery of one swipe stays within 5% on every reel", () => {
  setReelTune({ flickCurve: 1, flickStrength: 1 });
  const pxPerMs = 1.6;
  const even = lineSamples([0, 16, 32, 48, 64, 80, 96], pxPerMs);
  const bunched = lineSamples([0, 16, 18, 20, 70, 72, 96], pxPerMs);
  const gapped = lineSamples([0, 16, 83, 99], pxPerMs);
  const paint = lineSamples([0, 50, 100, 150], pxPerMs);
  const patterns = [even, bunched, gapped, paint];
  const speeds: number[] = [];
  for (const points of patterns) {
    const runs = CABINETS.map((cabinet) => playDelivered(cabinet, points));
    for (const run of runs) {
      assert.equal(run.launch, runs[0].launch, `launch ${run.launch}`);
      assert.equal(run.travel, runs[0].travel, `stops ${run.travel}`);
    }
    speeds.push(Math.abs(runs[0].launch));
  }
  const fits = patterns.map((points) => Math.abs(flickReleaseVelocity(points)));
  for (const fit of fits) assert.ok(Math.abs(fit - fits[0]) / fits[0] < 0.05, `${fit} vs ${fits[0]}`);
  const cap = Math.min(getReelTune().firstFlick, getReelTune().maxSpeed);
  for (let index = 0; index < speeds.length; index += 1) {
    const thrown = Math.min(fits[index], cap);
    assert.ok(Math.abs(speeds[index] - thrown) < 0.5, `${speeds[index]} vs ${thrown}`);
  }
  resetReelTune(null);
});

test("a fast lift still travels as far as the v8.1 flick", () => {
  resetReelTune(null);
  setReelTune({ autoBrake: 16 });
  try {
  const pxPerMs = 25;
  const samples = [0, 16, 32].map((t) => ({ t, y: 400 + pxPerMs * t }));
  const speed = flickReleaseVelocity(samples);
  const v81 = flickStopsPerSecond(pxPerMs * 1000);
  assert.equal(speed, -FLICK_LONG_RAW, `${speed} vs v8.1 ${v81}`);
  const plan = planFlickLanding({
    position: 4,
    velocity: speed,
    decel: brakeDecel(),
    count: 40,
    isEnabled: () => true,
  });
  const distance = Math.abs(plan.stop - 4);
  const kinematic = (speed * speed) / (2 * brakeDecel());
  assert.ok(Math.abs(distance - kinematic) <= 0.5, `distance ${distance} kinematic ${kinematic}`);
  assert.ok(distance > 20, `short throw ${distance}`);

  const y1 = 400 + pxPerMs * 32;
  const lateParent = [
    { t: 0, y: 400 },
    { t: 80, y: y1 },
    { t: 96, y: y1 },
  ];
  const coalesced = [
    { t: 16, y: 400 + pxPerMs * 16 },
    { t: 32, y: y1 },
  ];
  const runs = CABINETS.map((cabinet) =>
    playDelivered(cabinet, lateParent, (point) =>
      point.t === 80
        ? coalesced.map((sample) => ({
            type: "pointermove",
            pointerId: 8,
            clientY: sample.y,
            timeStamp: sample.t,
            cancelable: true,
          }))
        : [],
    ),
  );
  for (const run of runs) {
    assert.equal(run.launch, runs[0].launch);
    assert.equal(run.travel, runs[0].travel);
    assert.ok(Math.abs(Math.abs(run.launch) - Math.min(getReelTune().firstFlick, getReelTune().maxSpeed)) < 0.3, `${run.launch}`);
  }
  } finally {
    resetReelTune(null);
  }
});

/**
 * v8.1 main (a6bc52d) release speed: median of the step slopes, with a
 * four-frame gap read as three frames. Kept here so a flick on this branch
 * can be compared to that path on the same samples.
 */
function v81FlickRelease(samples: { t: number; y: number }[]): number {
  const frame = 1000 / 60;
  const finite = samples.filter((sample) => Number.isFinite(sample.t) && Number.isFinite(sample.y));
  if (finite.length < 2) return 0;
  const windowed = finite.slice(-16);
  const merged: { dt: number; dy: number }[] = [];
  for (let index = 1; index < windowed.length; index += 1) {
    const dt = windowed[index].t - windowed[index - 1].t;
    const dy = windowed[index].y - windowed[index - 1].y;
    if (!(dt > 0)) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.dt < 8) {
      prev.dt += dt;
      prev.dy += dy;
      continue;
    }
    merged.push({ dt, dy });
  }
  const tail = merged[merged.length - 1];
  if (tail && tail.dt < 8 && merged.length > 1) {
    const prior = merged[merged.length - 2];
    prior.dt += tail.dt;
    prior.dy += tail.dy;
    merged.pop();
  }
  if (merged.length === 0) return 0;
  const moving = merged.filter((interval) => Math.abs(interval.dy) >= 2);
  const pool = moving.length >= 2 ? moving : merged;
  const slopes = pool
    .map((interval) => {
      const frames = Math.round(interval.dt / frame);
      const dt = frames === 4 ? 3 * frame : interval.dt;
      return interval.dy / dt;
    })
    .sort((a, b) => a - b);
  const slope = slopes[Math.floor(slopes.length / 2)];
  if (slope === undefined) return 0;
  return flickStopsPerSecond(slope * 1000);
}

test("a fast flick matches v8.1 launch and stops on the same pointer sequence", () => {
  resetReelTune(null);
  setReelTune({ flickCurve: 1, flickStrength: 1, coastTime: 0 });
  const slow = 0.35;
  const fast = 2.4;
  let y = 400;
  const slowTimes = [0, 50, 117, 167];
  const delivered: { t: number; y: number }[] = [];
  for (const t of slowTimes) {
    y = 400 + slow * t;
    delivered.push({ t, y });
  }
  const burstStart = delivered[delivered.length - 1];
  const coalesced = [8, 16, 24, 32].map((dt) => ({
    t: burstStart.t + dt,
    y: burstStart.y + fast * dt,
  }));
  const parent = { t: burstStart.t + 67, y: coalesced[coalesced.length - 1].y };
  const pointerUp = { t: parent.t + 40, y: parent.y };
  const samples = [...delivered, ...coalesced, parent];
  const v81 = v81FlickRelease(samples);
  const speed = flickReleaseVelocity(samples);
  assert.ok(Math.abs(v81) > 20, `v8.1 speed ${v81}`);
  assert.ok(Math.abs(speed) > 2 && Math.abs(speed) < Math.abs(v81), `stroke ${speed} vs end burst ${v81}`);
  const withIdleUp = flickReleaseVelocity([...samples, pointerUp]);
  assert.ok(Math.abs(withIdleUp - speed) / Math.abs(speed) < 0.05, `pointerup diluted ${withIdleUp}`);

  const points = [...delivered, parent, pointerUp];
  const runs = CABINETS.map((cabinet) =>
    playDelivered(cabinet, points, (point) =>
      point.t === parent.t
        ? coalesced.map((sample) => ({
            type: "pointermove",
            pointerId: 8,
            clientY: sample.y,
            timeStamp: sample.t,
            cancelable: true,
          }))
        : [],
    ),
  );
  const cap = Math.min(getReelTune().firstFlick, getReelTune().maxSpeed);
  const launched = Math.sign(speed) * Math.min(Math.abs(speed), cap);
  const kinematic = (launched * launched) / (2 * brakeDecel());
  for (const run of runs) {
    assert.equal(run.launch, runs[0].launch, `launch ${run.launch}`);
    assert.equal(run.travel, runs[0].travel, `stops ${run.travel}`);
    assert.ok(Math.abs(run.launch - launched) / Math.abs(launched) < 0.05, `launch ${run.launch} vs ${launched}`);
    assert.ok(
      Math.abs(Math.abs(run.travel) - Math.abs(kinematic)) / Math.abs(kinematic) < 0.5,
      `stops ${run.travel} vs ${kinematic}`,
    );
  }
  resetReelTune(null);
});

test("a hard 360px down lands the same stops on every reel", () => {
  resetReelTune(null);
  setReelTune({ flickCurve: 1, flickStrength: 1, coastBrake: 0 });
  const pxPerMs = 1.9;
  const dense = lineSamples([0, 16, 32, 48, 64, 80, 96, 112, 128, 144, 160, 176], pxPerMs, 180);
  const end = dense[dense.length - 1];
  const denseUp = [...dense, { t: end.t + 48, y: end.y }];
  const countTimes = [0, 50, 117, 184];
  const countDelivered = lineSamples(countTimes, pxPerMs, 180);
  const countEnd = countDelivered[countDelivered.length - 1];
  const countFast = [168, 176, 184].filter((t) => t < countEnd.t).map((t) => ({ t, y: 180 + pxPerMs * t }));
  const countUp = [...countDelivered, { t: countEnd.t + 55, y: countEnd.y }];
  const countMoving = [...countDelivered, { t: countEnd.t + 16, y: countEnd.y + pxPerMs * 16 }];
  const coalesced = (point: { t: number }) =>
    point.t === countEnd.t
      ? countFast.map((sample) => ({
          type: "pointermove",
          pointerId: 8,
          clientY: sample.y,
          timeStamp: sample.t,
          cancelable: true,
        }))
      : [];
  const denseRuns = CABINETS.map((cabinet) => playDelivered(cabinet, dense));
  const countRuns = CABINETS.map((cabinet) => playDelivered(cabinet, countMoving, coalesced));
  for (const held of [denseUp, countUp]) {
    const runs = CABINETS.map((cabinet) => playDelivered(cabinet, held, held === countUp ? coalesced : undefined));
    for (const run of runs) {
      assert.equal(run.launch, runs[0].launch, `late lift ${run.launch}`);
      assert.ok(Math.abs(run.travel) > 1, `late lift settled ${run.travel}`);
    }
  }
  for (const run of denseRuns) {
    assert.equal(run.launch, denseRuns[0].launch, `dense launch ${run.launch}`);
    assert.equal(run.travel, denseRuns[0].travel, `dense stops ${run.travel}`);
  }
  for (const run of countRuns) {
    assert.equal(run.launch, countRuns[0].launch, `count launch ${run.launch}`);
    assert.equal(run.travel, countRuns[0].travel, `count stops ${run.travel}`);
    assert.ok(
      Math.abs(run.launch - denseRuns[0].launch) / Math.abs(denseRuns[0].launch) < 0.05,
      `count launch ${run.launch} vs ${denseRuns[0].launch}`,
    );
    assert.ok(
      Math.abs(run.travel - denseRuns[0].travel) / Math.abs(denseRuns[0].travel) < 0.05,
      `count launch ${run.launch} stops ${run.travel} vs dense ${denseRuns[0].launch} ${denseRuns[0].travel}`,
    );
  }
  const finger = Math.abs(end.y - dense[0].y);
  assert.ok(finger >= 330 && finger <= 390, `finger travel ${finger}`);
  assert.ok(Math.abs(denseRuns[0].travel) > 15, `short hard down ${denseRuns[0].travel}`);
  resetReelTune(null);
});

test("one short interval does not set the release speed", () => {
  setReelTune({ flickCurve: 1, flickStrength: 1, firstFlick: 40, maxSpeed: 40 });
  const pxPerMs = 1.6;
  const even = lineSamples([0, 16, 32, 48, 64, 80, 96], pxPerMs);
  const last = even[even.length - 1];
  const spiked = [...even, { t: last.t + 5, y: last.y + 70 }];
  const speed = flickReleaseVelocity(spiked);
  const base = flickReleaseVelocity(even);
  const spikeOnly = flickStopsPerSecond((70 / 5) * 1000);
  assert.ok(Math.abs(Math.abs(speed) - Math.abs(spikeOnly)) / Math.abs(spikeOnly) > 0.5, `${speed} vs spike ${spikeOnly}`);
  assert.ok(Math.abs(speed) > Math.abs(base), `${speed} vs ${base}`);
  const runs = CABINETS.map((cabinet) => playDelivered(cabinet, spiked));
  for (const run of runs) {
    assert.equal(run.launch, runs[0].launch);
    assert.ok(Math.abs(Math.abs(run.launch) - Math.abs(speed)) / Math.abs(speed) < 0.05, `${run.launch} vs ${speed}`);
  }
  resetReelTune(null);
});

test("count and weight oppose at the same rate as metal", () => {
  const finger = 0.7;
  const expected = REEL_TUNE_DEFAULTS.against;
  const realised: number[] = [];
  for (const cabinet of CABINETS) {
    const reel = clocked(cabinet.count, { getStretch: () => cabinet.stretch });
    try {
      reel.engine.lever(0);
      reel.pump(16);
      let y = 600;
      let time = 50_000;
      reel.engine.pointerDown(y, time, 40, 258);
      const pxPerSec = finger * REEL_ITEM_HEIGHT;
      for (let step = 1; step <= 6; step += 1) {
        time += 50;
        y -= (pxPerSec * 50) / 1000;
        reel.engine.pointerMove(y, time);
      }
      reel.pump(16);
      const start = Math.abs(reel.read().velocity);
      const frames = 6;
      for (let frame = 0; frame < frames; frame += 1) {
        time += 1000 / 60;
        y -= pxPerSec / 60;
        reel.engine.pointerMove(y, time);
        reel.pump(1000 / 60);
      }
      const finish = Math.abs(reel.read().velocity);
      const rate = (start - finish) / (frames / 60);
      realised.push(rate);
      assert.ok(Math.abs(rate - expected) / expected < 0.08, `${cabinet.name} ${rate} vs ${expected}`);
    } finally {
      reel.restore();
    }
  }
  for (const rate of realised) {
    assert.ok(Math.abs(rate - realised[0]) / realised[0] < 0.05, `${rate} vs metal ${realised[0]}`);
  }
});

test("the opposing brake in the frame loop is the flat against rate at 60 and 120 Hz", () => {
  const finger = 0.85;
  const expected = REEL_TUNE_DEFAULTS.against;
  for (const hz of [60, 120]) {
    const reel = clocked(12);
    try {
      reel.engine.lever(0);
      reel.pump(1000 / hz);
      assert.ok(reel.read().velocity < -10);
      let y = 600;
      let time = 30_000;
      reel.engine.pointerDown(y, time, 40, 258);
      const pxPerSec = finger * REEL_ITEM_HEIGHT;
      for (let step = 1; step <= 6; step += 1) {
        time += 50;
        y -= (pxPerSec * 50) / 1000;
        reel.engine.pointerMove(y, time);
      }
      reel.pump(1000 / hz);
      const start = Math.abs(reel.read().velocity);
      const frames = Math.round(0.1 * hz);
      const dt = 1 / hz;
      for (let frame = 0; frame < frames; frame += 1) {
        time += dt * 1000;
        y -= pxPerSec * dt;
        reel.engine.pointerMove(y, time);
        reel.pump(dt * 1000);
      }
      const finish = Math.abs(reel.read().velocity);
      const realised = (start - finish) / (frames * dt);
      assert.ok(Math.abs(realised - expected) / expected < 0.08, `${hz}Hz realised ${realised} expected ${expected}`);
    } finally {
      reel.restore();
    }
  }
});

test("a faster finger reaches the reel and grabs on the first frame", () => {
  const reel = clocked(COUNTS.length);
  try {
    reel.engine.lever(0);
    reel.pump(16);
    reel.engine.pointerDown(400, 40_000, 0, 258);
    for (let frame = 0; frame < 220 && Math.abs(reel.read().velocity) > 5; frame += 1) reel.pump(16);
    assert.ok(Math.abs(reel.read().velocity) > 3 && Math.abs(reel.read().velocity) < 6);
    let y = 400;
    let time = 42_000;
    const pxPerSec = 22 * REEL_ITEM_HEIGHT;
    for (let step = 1; step <= 3; step += 1) {
      time += 16;
      y += (pxPerSec * 16) / 1000;
      reel.engine.pointerMove(y, time);
    }
    time += 4;
    y += 1;
    reel.engine.pointerMove(y, time);
    reel.pump(16);
    assert.equal(reel.read().velocity, 0);
    const held = reel.read().position;
    time += 16;
    y += REEL_ITEM_HEIGHT;
    reel.engine.pointerMove(y, time);
    assert.ok(Math.abs(reel.read().position - (held - 1)) < 1e-6);
    assert.equal(reel.read().velocity, 0);
  } finally {
    reel.restore();
  }
});

test("max speed is the only cap on a flick, a stacked flick, a held throw, and the finger-down boost", () => {
  resetReelTune(null);
  try {
    const boost = stepFingerBrake({ position: 2, reelVelocity: 4, fingerVelocity: 80, dt: 1 / 60 });
    assert.equal(boost.velocity, REEL_TUNE_DEFAULTS.maxSpeed);
    const moved = boost.position - 2;
    assert.ok(moved < 0.5, `boost jumped ${moved} faces`);
    assert.ok(Math.abs(moved - ((4 + REEL_TUNE_DEFAULTS.maxSpeed) / 2) / 60) < 1e-9);
    setReelTune({ flickCurve: 1, flickStrength: 1 });
    assert.equal(windFlickSpeed(24, 2), 26);
    assert.equal(windFlickSpeed(35, 20), REEL_TUNE_DEFAULTS.maxSpeed);
    setReelTune({ flickBoost: 5, flickCurve: 1, flickStrength: 1 });
    assert.equal(windFlickSpeed(10, 4), 14);
    assert.equal(windFlickSpeed(10, 12), 15);
    resetReelTune(null);
    const held = planFingerRelease({
      spinAtContact: 0,
      braking: false,
      reelVelocity: 0,
      fingerVelocity: -80,
    });
    assert.equal(held.velocity, -REEL_TUNE_DEFAULTS.firstFlick);
    setReelTune({ maxSpeed: 10 });
    const limited = stepFingerBrake({ position: 0, reelVelocity: 3, fingerVelocity: 40, dt: 1 / 60 });
    assert.equal(limited.velocity, 10);
    assert.equal(windFlickSpeed(0, 40), 10);
    assert.equal(windFlickSpeed(8, 40), 10);
    assert.equal(
      planFingerRelease({ spinAtContact: 0, braking: false, reelVelocity: 4, fingerVelocity: 40 }).velocity,
      10,
    );
    setReelTune({ maxSpeed: 5, firstFlick: 20, flickCurve: 1, flickStrength: 1 });
    assert.equal(planFingerRelease({ spinAtContact: 0, braking: false, reelVelocity: 0, fingerVelocity: 40 }).velocity, 5);
    assert.equal(planFingerRelease({ spinAtContact: 0, braking: false, reelVelocity: 0, fingerVelocity: -3 }).velocity, -3);
  } finally {
    resetReelTune(null);
  }
});

test("coast time holds the release speed, then the auto brake, and lands the same face on every reel", () => {
  resetReelTune(null);
  const land = (count: number, coastTime: number) => {
    setReelTune({ coastTime, coastBrake: 0, autoBrake: 8, maxSpeed: 30 });
    const reel = clocked(count);
    try {
      const points = samplesFor(1200, 8_000, 400);
      const thrown = flickReleaseVelocity(points);
      const cap = Math.min(getReelTune().firstFlick, getReelTune().maxSpeed);
      const shaped = shapeFlickSpeed(thrown);
      const launched = Math.sign(shaped || thrown) * Math.min(Math.abs(shaped), cap);
      reel.engine.pointerDown(points[0].y, points[0].t, 0, 258);
      for (const point of points.slice(1)) reel.engine.pointerMove(point.y, point.t);
      const origin = reel.read().position;
      reel.engine.pointerUp();
      reel.pump(16);
      const release = reel.read();
      if (coastTime <= 0) {
        assert.ok(Math.abs(release.velocity) < Math.abs(launched) - 1e-3, `${release.velocity} vs ${launched}`);
      } else {
        assert.ok(Math.abs(release.velocity - launched) < 1e-4, `held ${release.velocity} vs ${launched}`);
        let held = 0.016;
        while (held + 0.016 <= coastTime + 1e-9) {
          reel.pump(16);
          held += 0.016;
          assert.ok(
            Math.abs(reel.read().velocity - launched) < 1e-6,
            `count ${count} speed ${reel.read().velocity} at ${held}`,
          );
        }
        reel.pump(16);
        assert.ok(Math.abs(reel.read().velocity) < Math.abs(launched) - 1e-3, `after coast ${reel.read().velocity}`);
      }
      let cursor = reel.read().position;
      let travel = cursor - origin;
      for (let frame = 0; frame < 4000; frame += 1) {
        const previous = cursor;
        reel.pump(16);
        const position = reel.read().position;
        if (reel.read().velocity === 0) break;
        if (Math.abs(position - previous) > 4) break;
        cursor = position;
        travel = position - origin;
      }
      assert.equal(reel.read().velocity, 0);
      assert.equal(reel.read().position, Math.round(reel.read().position));
      return { velocity: thrown, travel, stop: reel.read().position };
    } finally {
      reel.restore();
    }
  };
  try {
    const plain = [5, 16, 9].map((count) => land(count, 0));
    for (const run of plain) {
      assert.equal(run.velocity, plain[0].velocity);
      assert.ok(Math.abs(run.travel - plain[0].travel) < 1e-6, `${run.travel}`);
    }
    const coast = [5, 16, 9].map((count) => land(count, 0.2));
    for (const run of coast) {
      assert.equal(run.velocity, coast[0].velocity);
      assert.equal(run.stop, Math.round(run.stop));
      assert.ok(Math.abs(run.travel - coast[0].travel) < 1e-6, `${run.travel}`);
    }
    assert.ok(Math.abs(coast[0].travel) > Math.abs(plain[0].travel));
  } finally {
    resetReelTune(null);
  }
});

test("coast brake slows a flick coast, and zero brake matches an unbraked coast", () => {
  assert.equal(coastReleaseMotion(10, 0.5, 0).distance, 5);
  assert.equal(coastReleaseMotion(10, 0.5, 0).velocity, 10);
  assert.equal(coastReleaseMotion(-8, 1.5, 0).distance, -12);
  assert.equal(coastReleaseMotion(-8, 1.5, 0).velocity, -8);
  const eased = coastReleaseMotion(10, 0.5, 4);
  assert.ok(Math.abs(eased.distance - 4.5) < 1e-9);
  assert.ok(Math.abs(eased.velocity - 8) < 1e-9);
  const stopped = coastReleaseMotion(-8, 1.5, 20);
  assert.equal(stopped.velocity, 0);
  assert.ok(Math.abs(stopped.distance - -1.6) < 1e-9);

  const travelOf = (count: number) => {
    const reel = clocked(count);
    try {
      throwFromRest(reel, 10 * REEL_ITEM_HEIGHT, 5_000);
      let previous = reel.read().position;
      let moved = 0;
      for (let frame = 0; frame < 4000; frame += 1) {
        reel.pump(16);
        const position = reel.read().position;
        const step = position - previous;
        if (Math.abs(step) > 4) break;
        moved += step;
        previous = position;
        if (reel.read().velocity === 0 && frame > 2) break;
      }
      return moved;
    } finally {
      reel.restore();
    }
  };
  const tune = (coastBrake: number) => {
    setReelTune({
      coastTime: 0.5,
      coastBrake,
      autoBrake: 16,
      maxSpeed: 33,
      firstFlick: 30,
      flickStrength: 1,
      flickCurve: 1,
    });
  };
  resetReelTune(null);
  try {
    tune(0);
    const open = [5, WEIGHTS.length, COUNTS.length].map((count) => travelOf(count));
    tune(8);
    const braked = [5, WEIGHTS.length, COUNTS.length].map((count) => travelOf(count));
    for (const run of [open, braked]) {
      assert.ok(Math.abs(run[0] - run[1]) < 1e-6, run.join(","));
      assert.ok(Math.abs(run[1] - run[2]) < 1e-6, run.join(","));
    }
    assert.ok(Math.abs(braked[0]) < Math.abs(open[0]), `braked ${braked[0]} vs open ${open[0]}`);

    tune(0);
    const held = clocked(9);
    try {
      throwFromRest(held, 10 * REEL_ITEM_HEIGHT, 5_000);
      held.pump(16);
      const launched = held.read().velocity;
      let time = 0.016;
      while (time + 0.016 <= 0.5 + 1e-9) {
        held.pump(16);
        time += 0.016;
        assert.ok(Math.abs(held.read().velocity - launched) < 1e-6, `held ${held.read().velocity}`);
      }
      held.pump(16);
      assert.ok(Math.abs(held.read().velocity) < Math.abs(launched) - 1e-3);
    } finally {
      held.restore();
    }

    setReelTune({
      coastTime: 0.5,
      coastBrake: 4,
      autoBrake: 16,
      maxSpeed: 33,
      firstFlick: 30,
      flickStrength: 1,
      flickCurve: 1,
    });
    const handoff = clocked(9);
    try {
      throwFromRest(handoff, 10 * REEL_ITEM_HEIGHT, 5_000);
      handoff.pump(16);
      const launched = handoff.read().velocity;
      let frames = 1;
      while ((frames + 1) * 0.016 <= 0.5 + 1e-9) {
        handoff.pump(16);
        frames += 1;
      }
      const remain = coastReleaseMotion(launched, (frames - 1) * 0.016, 4).velocity;
      assert.ok(Math.abs(handoff.read().velocity - remain) < 0.05, `window ${handoff.read().velocity} vs ${remain}`);
      const atWindow = handoff.read().velocity;
      handoff.pump(16);
      const drop = Math.abs(atWindow) - Math.abs(handoff.read().velocity);
      assert.ok(drop > 4 * 0.016 + 0.05, `auto brake drop ${drop}`);
    } finally {
      handoff.restore();
    }

    setReelTune({
      coastTime: 1.5,
      coastBrake: 40,
      autoBrake: 16,
      maxSpeed: 33,
      firstFlick: 30,
      flickStrength: 1,
      flickCurve: 1,
    });
    const early = [5, WEIGHTS.length, COUNTS.length].map((count) => {
      const reel = clocked(count);
      try {
        throwFromRest(reel, 8 * REEL_ITEM_HEIGHT, 5_000);
        reel.pump(16);
        let frames = 1;
        for (; frames < 200 && reel.read().velocity !== 0; frames += 1) reel.pump(16);
        return { frames, position: reel.read().position, velocity: reel.read().velocity };
      } finally {
        reel.restore();
      }
    });
    for (const run of early) {
      assert.equal(run.velocity, 0);
      assert.ok(Math.abs(run.position - Math.round(run.position)) < 0.02, `face ${run.position}`);
      assert.ok(run.frames * 0.016 < 1.5, `stopped at ${run.frames * 0.016}s`);
      assert.ok(Math.abs(run.position - early[0].position) < 1e-6);
    }
  } finally {
    resetReelTune(null);
  }
});

test("a handle pull ignores coast brake", () => {
  const trace = (coastBrake: number) => {
    setReelTune({ coastBrake, coastTime: 1.5, autoBrake: 16 });
    const reel = clocked(COUNTS.length);
    try {
      reel.engine.lever(1);
      const positions: number[] = [];
      for (let frame = 0; frame < 40; frame += 1) {
        reel.pump(16);
        positions.push(reel.read().position);
      }
      return positions;
    } finally {
      reel.restore();
    }
  };
  resetReelTune(null);
  try {
    const plain = trace(0);
    const braked = trace(40);
    assert.ok(Math.abs(plain[plain.length - 1]) > 1, `pull did not move ${plain[plain.length - 1]}`);
    assert.deepEqual(braked, plain);
    assert.equal(REEL_SPEED_CAP, 20);
  } finally {
    resetReelTune(null);
  }
});

test("leaving the reel window keeps the finger in control", () => {
  const reel = handlerReel(CABINETS[0]);
  try {
    reel.host.getBoundingClientRect = () => ({ top: 100, height: 200 });
    beginReelPointer({
      event: {
        type: "pointerdown",
        button: 0,
        pointerId: 7,
        clientY: 180,
        timeStamp: 30_000,
        cancelable: true,
        preventDefault() {},
      },
      host: reel.host,
      engine: reel.engine,
      add: reel.add,
      remove: reel.remove,
    });
    reel.fire({ type: "pointermove", pointerId: 7, clientY: 40, timeStamp: 30_040, cancelable: true });
    const outside = reel.read().position;
    reel.fire({ type: "pointermove", pointerId: 7, clientY: 20, timeStamp: 30_080, cancelable: true });
    assert.notEqual(reel.read().position, outside);
    reel.fire({ type: "pointerup", pointerId: 7, clientY: 20, timeStamp: 30_200, cancelable: true });
  } finally {
    reel.restore();
  }
});

test("a source file no longer contains the edge stop", () => {
  const physics = readFileSync(new URL("./flick-physics.ts", import.meta.url), "utf8");
  const pointer = readFileSync(new URL("./reel-pointer.ts", import.meta.url), "utf8");
  const reel = readFileSync(new URL("../components/reel.tsx", import.meta.url), "utf8");
  const tune = readFileSync(new URL("./reel-tune.ts", import.meta.url), "utf8");
  for (const source of [physics, pointer, reel, tune]) {
    assert.equal(source.includes("planEdgeStop"), false);
    assert.equal(source.includes("beginEdgeStop"), false);
    assert.equal(source.includes("pointerLeave"), false);
    assert.equal(source.includes("edgeStop"), false);
  }
});

test("the min spin speed raises a slow forward throw to 3 faces per second", () => {
  resetReelTune(null);
  setReelTune({ nudgeSpeed: 3, coastTime: 0.05, coastBrake: 0, firstFlick: 15, maxSpeed: 30, flickCurve: 1, flickStrength: 1, flickLine: 0.4 });
  try {
    for (const count of [5, 16, 9]) {
      const reel = clocked(count);
      try {
        const points = samplesFor(86, 8_000, 400);
        reel.engine.pointerDown(points[0].y, points[0].t, 0, 258);
        for (const point of points.slice(1)) reel.engine.pointerMove(point.y, point.t);
        reel.engine.pointerUp();
        reel.pump(16);
        assert.ok(Math.abs(Math.abs(reel.read().velocity) - 3) < 1e-6, `count ${count} ${reel.read().velocity}`);
      } finally {
        reel.restore();
      }
    }
  } finally {
    resetReelTune(null);
  }
});

test("a quick swipe from a still reel launches at first flick, and a slow lift does not", () => {
  resetReelTune(null);
  setReelTune({ nudgeSpeed: 0, flickLine: 0.4 });
  const launch = (count: number, pxPerSec: number) => {
    const reel = clocked(count);
    try {
      const points = samplesFor(pxPerSec, 8_000, 400);
      reel.engine.pointerDown(points[0].y, points[0].t, 0, 258);
      for (const point of points.slice(1)) reel.engine.pointerMove(point.y, point.t);
      const origin = reel.read().position;
      reel.engine.pointerUp();
      reel.pump(16);
      return { velocity: reel.read().velocity, origin, position: reel.read().position };
    } finally {
      reel.restore();
    }
  };
  try {
    assert.equal(FLICK_COAST_SPEED, 0.4);
    setReelTune({ coastTime: 0.05, coastBrake: 0, firstFlick: 15, maxSpeed: 30, flickCurve: 1, flickStrength: 1 });
    const soft = [5, 16, 9].map((count) => launch(count, 86));
    const hard = [5, 16, 9].map((count) => launch(count, 4000));
    const nudge = [5, 16, 9].map((count) => launch(count, 43));
    for (const run of soft) assert.ok(Math.abs(run.velocity - soft[0].velocity) < 1e-6);
    for (const run of hard) assert.ok(Math.abs(run.velocity - hard[0].velocity) < 1e-6);
    for (const run of nudge) assert.ok(Math.abs(run.velocity - nudge[0].velocity) < 1e-6);
    assert.ok(Math.abs(soft[0].velocity) > FLICK_COAST_SPEED && Math.abs(soft[0].velocity) < 1, `soft ${soft[0].velocity}`);
    assert.equal(hard[0].velocity, -15);
    assert.ok(Math.abs(nudge[0].velocity) >= FLICK_COAST_SPEED && Math.abs(nudge[0].velocity) < 0.7, `nudge ${nudge[0].velocity}`);
    setReelTune({ coastTime: 0.05, firstFlick: 15, maxSpeed: 6 });
    const capped = launch(9, 4000);
    assert.equal(capped.velocity, -6);
    setReelTune({ coastTime: 0, firstFlick: 15, maxSpeed: 30 });
    const slow = launch(9, 10);
    assert.ok(Math.abs(slow.velocity) < 8, `slow launched at ${slow.velocity}`);
    assert.ok(Math.abs(slow.velocity) < 15);
    const settled = clocked(9);
    try {
      setReelTune({ firstFlick: 15, maxSpeed: 30 });
      const points = samplesFor(10, 9_000, 200);
      settled.engine.pointerDown(points[0].y, points[0].t, 0, 258);
      for (const point of points.slice(1)) settled.engine.pointerMove(point.y, point.t);
      const placed = settled.read().position;
      settled.engine.pointerUp();
      for (let frame = 0; frame < 400 && settled.read().velocity !== 0; frame += 1) settled.pump(16);
      assert.equal(settled.read().velocity, 0);
      assert.ok(Math.abs(settled.read().position - Math.round(settled.read().position)) < 0.02);
      assert.ok(Math.abs(settled.read().position - placed) < 1, `walked ${settled.read().position - placed}`);
    } finally {
      settled.restore();
    }
  } finally {
    resetReelTune(null);
  }
});

test("an extra same-way flick stacks the spin from contact, through the real grab", () => {
  const distance = (reel: Clocked) => {
    const origin = reel.read().position;
    let cursor = origin;
    let travel = 0;
    for (let frame = 0; frame < 8000; frame += 1) {
      const previous = cursor;
      reel.pump(16);
      const position = reel.read().position;
      if (reel.read().velocity === 0) break;
      if (Math.abs(position - previous) > 4) break;
      cursor = position;
      travel = position - origin;
    }
    return Math.abs(travel);
  };
  const sameWay = (count: number, facesPerSec = 16) => {
    const reel = clocked(count);
    try {
      throwFromRest(reel, 8 * REEL_ITEM_HEIGHT, 5_000);
      reel.pump(16);
      assert.ok(reel.read().velocity < -5);
      let y = 300;
      let time = 8_000;
      reel.engine.pointerDown(y, time, 40, 258);
      const pxPerSec = facesPerSec * REEL_ITEM_HEIGHT;
      for (let step = 1; step <= 4; step += 1) {
        time += 16;
        y += (pxPerSec * 16) / 1000;
        reel.engine.pointerMove(y, time);
      }
      reel.pump(16);
      assert.equal(reel.read().velocity, 0, `after grab ${reel.read().velocity}`);
      reel.engine.pointerUp();
      return distance(reel);
    } finally {
      reel.restore();
    }
  };
  const fromRest = (boost: number) => {
    setReelTune({ flickBoost: boost, maxSpeed: 30, firstFlick: 30, coastTime: 0, autoBrake: 8, flickCurve: 1, flickStrength: 1 });
    const reel = clocked(9);
    try {
      throwFromRest(reel, 16 * REEL_ITEM_HEIGHT, 5_000);
      return distance(reel);
    } finally {
      reel.restore();
    }
  };
  resetReelTune(null);
  try {
    const travels = [0, 8, 20].map((boost) => {
      setReelTune({ flickBoost: boost, maxSpeed: 30, firstFlick: 30, coastTime: 0, autoBrake: 8, flickCurve: 1, flickStrength: 1 });
      const runs = [5, 16, 9].map((count) => sameWay(count));
      for (const run of runs) assert.ok(Math.abs(run - runs[0]) < 1e-6, `${boost} ${run} vs ${runs[0]}`);
      return runs[0];
    });
    assert.ok(travels[0] < travels[1], `boost 0 ${travels[0]} vs 8 ${travels[1]}`);
    assert.ok(travels[1] < travels[2], `boost 8 ${travels[1]} vs 20 ${travels[2]}`);
    setReelTune({ flickBoost: 8, maxSpeed: 12, firstFlick: 30, coastTime: 0, autoBrake: 8 });
    const cappedLow = sameWay(9, 11);
    setReelTune({ flickBoost: 20, maxSpeed: 12, firstFlick: 30, coastTime: 0, autoBrake: 8 });
    const cappedHigh = sameWay(9, 11);
    assert.ok(Math.abs(cappedLow - cappedHigh) < 1e-6, `${cappedLow} vs ${cappedHigh}`);
    assert.ok(cappedHigh < travels[2]);
    const restLow = fromRest(0);
    const restHigh = fromRest(20);
    assert.ok(Math.abs(restLow - restHigh) < 1e-6, `rest ${restLow} vs ${restHigh}`);
    setReelTune({ flickBoost: 20, maxSpeed: 30, firstFlick: 30, coastTime: 0, autoBrake: 8 });
    const held = clocked(9);
    try {
      throwFromRest(held, 8 * REEL_ITEM_HEIGHT, 5_000);
      held.pump(16);
      held.engine.pointerDown(300, 8_000, 40, 258);
      for (let frame = 0; frame < 200 && held.read().velocity !== 0; frame += 1) held.pump(16);
      assert.equal(held.read().velocity, 0);
      let y = 300;
      let time = 12_000;
      const pxPerSec = 16 * REEL_ITEM_HEIGHT;
      for (let step = 1; step <= 12; step += 1) {
        time += 16;
        y += (pxPerSec * 16) / 1000;
        held.engine.pointerMove(y, time);
      }
      held.engine.pointerUp();
      const afterHold = distance(held);
      assert.ok(Math.abs(afterHold - restHigh) < 1, `held ${afterHold} vs rest ${restHigh}`);
      assert.ok(afterHold < travels[2]);
    } finally {
      held.restore();
    }
  } finally {
    resetReelTune(null);
  }
});

test("flick strength and curve shape the thrown speed, then the caps still apply", () => {
  resetReelTune(null);
  try {
    setReelTune({ flickCurve: 1, flickStrength: 1, maxSpeed: 30, firstFlick: 30, flickBoost: 30 });
    for (const speed of [0, 0.5, 8, 30, 48, -8]) {
      assert.equal(shapeFlickSpeed(speed), speed);
    }
    assert.equal(firstFlickLaunch(-48), -30);
    assert.equal(windFlickSpeed(16, 8), 24);
    assert.equal(windFlickSpeed(10, -6), -6);

    setReelTune({ flickCurve: 2, flickStrength: 1, maxSpeed: 30, firstFlick: 30, flickBoost: 30 });
    const slow = 30 * (8 / 30) ** 2;
    assert.ok(Math.abs(slow - 2.13) < 0.01);
    assert.ok(Math.abs(shapeFlickSpeed(8) - slow) < 1e-9);
    assert.equal(shapeFlickSpeed(30), 30);
    assert.ok(Math.abs(shapeFlickSpeed(-8) + slow) < 1e-9);
    assert.equal(firstFlickLaunch(8), shapeFlickSpeed(8));
    assert.equal(firstFlickLaunch(48), 30);
    assert.equal(windFlickSpeed(10, -6), -6);
    const boosted = windFlickSpeed(16, 8);
    assert.ok(Math.abs(boosted - (16 + slow)) < 1e-9);
    assert.equal(windFlickSpeed(28, 40), 30);

    setReelTune({ flickCurve: 2, flickStrength: 2, maxSpeed: 30 });
    assert.ok(Math.abs(shapeFlickSpeed(8) - slow * 2) < 1e-9);
    assert.ok(Math.abs(shapeFlickSpeed(-8) + slow * 2) < 1e-9);
  } finally {
    resetReelTune(null);
  }
});

test("a slower flick lands shorter at curve 2, and strength scales it, on every reel", () => {
  const travel = (count: number, pxPerSec: number) => {
    const reel = clocked(count);
    try {
      throwFromRest(reel, pxPerSec, 5_000);
      let previous = reel.read().position;
      let moved = 0;
      for (let frame = 0; frame < 4000; frame += 1) {
        reel.pump(16);
        const position = reel.read().position;
        const step = position - previous;
        if (Math.abs(step) > 4) break;
        moved += step;
        previous = position;
        if (reel.read().velocity === 0 && frame > 2) break;
      }
      return moved;
    } finally {
      reel.restore();
    }
  };
  const boostTravel = (count: number) => {
    const reel = clocked(count);
    try {
      throwFromRest(reel, 8 * REEL_ITEM_HEIGHT, 5_000);
      reel.pump(16);
      reel.engine.pointerDown(300, 8_000, 40, 258);
      let y = 300;
      let time = 8_000;
      const pxPerSec = 16 * REEL_ITEM_HEIGHT;
      for (let step = 1; step <= 4; step += 1) {
        time += 16;
        y += (pxPerSec * 16) / 1000;
        reel.engine.pointerMove(y, time);
      }
      reel.engine.pointerUp();
      let previous = reel.read().position;
      let moved = 0;
      for (let frame = 0; frame < 4000; frame += 1) {
        reel.pump(16);
        const position = reel.read().position;
        const step = position - previous;
        if (Math.abs(step) > 4) break;
        moved += step;
        previous = position;
        if (reel.read().velocity === 0 && frame > 2) break;
      }
      return moved;
    } finally {
      reel.restore();
    }
  };
  const launchSpeed = (count: number) => {
    const reel = clocked(count);
    try {
      throwFromRest(reel, 8 * REEL_ITEM_HEIGHT, 5_000);
      reel.pump(16);
      return reel.read().velocity;
    } finally {
      reel.restore();
    }
  };
  const boostSpeed = (count: number) => {
    const reel = clocked(count);
    try {
      throwFromRest(reel, 8 * REEL_ITEM_HEIGHT, 5_000);
      reel.pump(16);
      reel.engine.pointerDown(300, 8_000, 40, 258);
      let y = 300;
      let time = 8_000;
      const pxPerSec = 16 * REEL_ITEM_HEIGHT;
      for (let step = 1; step <= 4; step += 1) {
        time += 16;
        y += (pxPerSec * 16) / 1000;
        reel.engine.pointerMove(y, time);
      }
      reel.engine.pointerUp();
      reel.pump(16);
      return reel.read().velocity;
    } finally {
      reel.restore();
    }
  };
  const tune = (curve: number, strength: number, coastTime = 0) => {
    setReelTune({
      flickCurve: curve,
      flickStrength: strength,
      maxSpeed: 30,
      firstFlick: 30,
      flickBoost: 30,
      coastTime,
      autoBrake: 8,
      flickLine: 0.4,
    });
  };
  const counts = [5, WEIGHTS.length, COUNTS.length];
  const same = (run: number[]) => {
    assert.ok(Math.abs(run[0] - run[1]) < 1e-6, run.join(","));
    assert.ok(Math.abs(run[1] - run[2]) < 1e-6, run.join(","));
  };
  resetReelTune(null);
  try {
    tune(1, 1, 0.2);
    const straightSpeed = counts.map((count) => launchSpeed(count));
    tune(2, 1, 0.2);
    const curvedSpeed = counts.map((count) => launchSpeed(count));
    tune(2, 2, 0.2);
    const strongSpeed = counts.map((count) => launchSpeed(count));
    same(straightSpeed);
    same(curvedSpeed);
    same(strongSpeed);
    assert.ok(Math.abs(Math.abs(straightSpeed[0]) - 8) < 0.5, `curve 1 launch ${straightSpeed[0]}`);
    assert.ok(Math.abs(curvedSpeed[0]) < Math.abs(straightSpeed[0]), `curve 2 ${curvedSpeed[0]} vs ${straightSpeed[0]}`);
    assert.ok(Math.abs(strongSpeed[0]) > Math.abs(curvedSpeed[0]), `strength ${strongSpeed[0]} vs ${curvedSpeed[0]}`);

    tune(1, 1);
    const straight = counts.map((count) => travel(count, 8 * REEL_ITEM_HEIGHT));
    tune(2, 1);
    const curved = counts.map((count) => travel(count, 8 * REEL_ITEM_HEIGHT));
    tune(2, 3);
    const strong = counts.map((count) => travel(count, 8 * REEL_ITEM_HEIGHT));
    same(straight);
    same(curved);
    same(strong);
    assert.ok(Math.abs(curved[0]) < Math.abs(straight[0]), `curve 2 travel ${curved[0]} vs ${straight[0]}`);
    assert.ok(Math.abs(strong[0]) > Math.abs(curved[0]), `strength travel ${strong[0]} vs ${curved[0]}`);

    tune(1, 1, 0.2);
    const boostStraightSpeed = counts.map((count) => boostSpeed(count));
    tune(2, 1, 0.2);
    const boostCurvedSpeed = counts.map((count) => boostSpeed(count));
    tune(2, 2, 0.2);
    const boostStrongSpeed = counts.map((count) => boostSpeed(count));
    same(boostStraightSpeed);
    same(boostCurvedSpeed);
    same(boostStrongSpeed);
    assert.ok(Math.abs(boostCurvedSpeed[0]) < Math.abs(boostStraightSpeed[0]), `boost curve ${boostCurvedSpeed[0]} vs ${boostStraightSpeed[0]}`);
    assert.ok(Math.abs(boostStrongSpeed[0]) > Math.abs(boostCurvedSpeed[0]), `boost strength ${boostStrongSpeed[0]} vs ${boostCurvedSpeed[0]}`);

    tune(1, 1);
    const boostStraight = counts.map((count) => boostTravel(count));
    tune(2, 1);
    const boostCurved = counts.map((count) => boostTravel(count));
    tune(2, 3);
    const boostStrong = counts.map((count) => boostTravel(count));
    same(boostStraight);
    same(boostCurved);
    same(boostStrong);
    assert.ok(Math.abs(boostCurved[0]) < Math.abs(boostStraight[0]), `boost travel ${boostCurved[0]} vs ${boostStraight[0]}`);
    assert.ok(Math.abs(boostStrong[0]) > Math.abs(boostCurved[0]), `boost strength travel ${boostStrong[0]} vs ${boostCurved[0]}`);
  } finally {
    resetReelTune(null);
  }
});

test("a hard drag held still does not launch, and a moving lift still flicks", () => {
  const drag = [
    { t: 0, y: 0 },
    { t: 16, y: 80 },
    { t: 32, y: 160 },
  ];
  const heldSamples = releaseFlickSamples(drag, { t: 48, y: 160 });
  heldSamples.push({ t: 80, y: 161 }, { t: 332, y: 160 });
  assert.equal(flickReleaseVelocity(heldSamples), 0);
  assert.ok(Math.abs(flickReleaseVelocity(releaseFlickSamples(drag, { t: 48, y: 240 }))) > 2);

  const play = (holdMs: number) => {
    const reel = clocked(9);
    try {
      let y = 280;
      let time = 5_000;
      reel.engine.pointerDown(y, time, 0, 258);
      for (let step = 1; step <= 6; step += 1) {
        time += 16;
        y += 48;
        reel.engine.pointerMove(y, time);
      }
      const placed = reel.read().position;
      if (holdMs > 0) {
        const spots = Math.max(1, Math.round(holdMs / 16));
        for (let step = 1; step <= spots; step += 1) {
          reel.engine.pointerMove(y + (step % 2 === 0 ? 1 : 0), time + (holdMs * step) / spots);
        }
      }
      reel.engine.pointerUp(y, time + holdMs);
      reel.pump(16);
      const launched = reel.read().velocity;
      for (let frame = 0; frame < 800 && reel.read().velocity !== 0; frame += 1) reel.pump(16);
      return { placed, launched, settled: reel.read().position, velocity: reel.read().velocity };
    } finally {
      reel.restore();
    }
  };
  resetReelTune(null);
  try {
    const held = play(250);
    const flicked = play(0);
    assert.equal(held.velocity, 0);
    assert.ok(Math.abs(held.settled - Math.round(held.settled)) < 0.02, `face ${held.settled}`);
    assert.ok(Math.abs(held.settled - held.placed) < 1, `held launched ${held.settled - held.placed}`);
    assert.ok(Math.abs(flicked.launched) > 2, `moving lift ${flicked.launched}`);
  } finally {
    resetReelTune(null);
  }
});

test("a slow same-way catch does not restore the old spin, and a real throw still boosts", () => {
  resetReelTune(null);
  try {
    const slowFinger = flickStopsPerSecond(80);
    const slow = planFingerRelease({
      spinAtContact: -9.4,
      braking: false,
      reelVelocity: 0,
      fingerVelocity: slowFinger,
    });
    assert.ok(Math.abs(slowFinger) > 60 / FLICK_REFERENCE_FACE_PX);
    assert.ok(Math.abs(slow.velocity) < 2, `slow catch ${slow.velocity}`);
    const thrown = planFingerRelease({
      spinAtContact: -9.4,
      braking: false,
      reelVelocity: 0,
      fingerVelocity: -16,
    });
    assert.ok(Math.abs(thrown.velocity) > Math.abs(-9.4), `boost ${thrown.velocity}`);

    setReelTune({ coastTime: 0, coastBrake: 0 });
    const reel = clocked(9);
    try {
      throwFromRest(reel, (9.4 / REEL_TUNE_DEFAULTS.flickStrength) * REEL_ITEM_HEIGHT, 5_000);
      reel.pump(16);
      const spin = reel.read().velocity;
      assert.ok(spin < -8, `spin ${spin}`);
      let y = 360;
      let time = 8_000;
      reel.engine.pointerDown(y, time, 40, 258);
      const pxPerSec = 80;
      for (let step = 1; step <= 16; step += 1) {
        time += 16;
        y += (pxPerSec * 16) / 1000;
        reel.engine.pointerMove(y, time);
        reel.pump(16);
      }
      for (let frame = 0; frame < 240 && Math.abs(reel.read().velocity) > 1; frame += 1) reel.pump(16);
      reel.engine.pointerUp(y, time + 40);
      reel.pump(16);
      const launched = Math.abs(reel.read().velocity);
      assert.ok(launched < Math.abs(spin) * 0.5, `relaunched ${reel.read().velocity} from ${spin}`);
      assert.ok(launched < 4, `relaunched ${reel.read().velocity} from ${spin}`);
    } finally {
      reel.restore();
    }
  } finally {
    resetReelTune(null);
  }
});

function strokeSamples(px: number, ms: number, y0 = 0, t0 = 0) {
  const steps = Math.max(2, Math.round(ms / 16));
  return Array.from({ length: steps + 1 }, (_, index) => ({
    t: t0 + (ms * index) / steps,
    y: y0 + (px * index) / steps,
  }));
}

test("a finger flick is the last stroke, ramped by its average and its length", () => {
  assert.equal(FLICK_SHORT_STROKE_PX, 43);
  assert.equal(FLICK_LONG_STROKE_PX, 172);
  assert.equal(FLICK_SHORT_NUDGE, 2);
  assert.equal(FLICK_LONG_RAW, 30);
  resetReelTune(null);
  try {
    setReelTune({ flickLine: 0.4 });
    assert.equal(flickReleaseVelocity(strokeSamples(86, 3000)), 0, "slow stroke");

    const nudge = Math.abs(flickReleaseVelocity(strokeSamples(30, 40)));
    assert.ok(nudge > FLICK_COAST_SPEED && nudge <= FLICK_SHORT_NUDGE + 1e-9, `nudge ${nudge}`);

    const medium = Math.abs(flickReleaseVelocity(strokeSamples(86, 80)));
    const strong = Math.abs(flickReleaseVelocity(strokeSamples(200, 80)));
    assert.ok(medium > nudge, `medium ${medium} nudge ${nudge}`);
    assert.ok(strong > medium, `strong ${strong} medium ${medium}`);
    assert.ok(strong <= FLICK_LONG_RAW + 1e-9, `strong ${strong}`);
    assert.equal(Math.abs(firstFlickLaunch(-strong)), Math.min(REEL_TUNE_DEFAULTS.firstFlick, REEL_TUNE_DEFAULTS.maxSpeed));

    const up = strokeSamples(-140, 90);
    const top = up[up.length - 1];
    const down = strokeSamples(200, 80, top.y, top.t);
    const reversed = flickReleaseVelocity([...up, ...down.slice(1)]);
    const onlyDown = flickReleaseVelocity(down);
    assert.ok(Math.abs(reversed - onlyDown) < Math.abs(onlyDown) * 0.02, `reversed ${reversed} vs ${onlyDown}`);

    const atSlow = Math.abs(flickReleaseVelocity(strokeSamples(200, (200 / (0.4 * FLICK_REFERENCE_FACE_PX)) * 1000)));
    const justOver = Math.abs(flickReleaseVelocity(strokeSamples(200, (200 / (0.5 * FLICK_REFERENCE_FACE_PX)) * 1000)));
    assert.equal(atSlow, 0);
    assert.ok(justOver > 0.35 && justOver < 0.5, `left the slow line at ${justOver}`);
    let previous = 0;
    for (let faces = 0.4; faces <= 3.0001; faces += 0.1) {
      const ms = (200 / (faces * FLICK_REFERENCE_FACE_PX)) * 1000;
      const speed = Math.abs(flickReleaseVelocity(strokeSamples(200, ms)));
      assert.ok(speed + 1e-9 >= previous, `fell ${speed} after ${previous}`);
      assert.ok(speed - previous < 1.4, `jump ${speed - previous} at ${faces.toFixed(1)}`);
      previous = speed;
    }
    assert.ok(Math.abs(previous - 3) < 0.05, `knee ${previous}`);

    const moving = strokeSamples(200, 80);
    const end = moving[moving.length - 1];
    const plain = flickReleaseVelocity(moving);
    for (const gap of [50, 70, 90, 110, 140]) {
      const late = flickReleaseVelocity([...moving, { t: end.t + gap, y: end.y }]);
      assert.ok(Math.abs(late - plain) < 1e-6, `late ${gap} ${late} vs ${plain}`);
    }
    const dwell = [
      ...moving,
      { t: end.t + 16, y: end.y },
      { t: end.t + 34, y: end.y + 1 },
      { t: end.t + 50, y: end.y },
    ];
    assert.equal(flickReleaseVelocity(dwell), 0);
    const hold = (ms: number) => [
      ...moving,
      { t: end.t + ms / 3, y: end.y },
      { t: end.t + (2 * ms) / 3, y: end.y + 1 },
      { t: end.t + ms, y: end.y },
    ];
    assert.equal(flickReleaseVelocity(hold(100)), 0);
    assert.equal(flickReleaseVelocity(hold(300)), 0);
  } finally {
    resetReelTune(null);
  }
});

test("flick line, short stroke, and long stroke change the throw and stay ordered", () => {
  resetReelTune(null);
  try {
    setReelTune({ flickLine: 0.4 });
    const at = (facesPerSec: number, px: number) =>
      Math.abs(flickReleaseVelocity(strokeSamples(px, (px / (facesPerSec * FLICK_REFERENCE_FACE_PX)) * 1000)));
    const slow = at(0.6, 200);
    assert.ok(slow > 0 && slow < 1, `default slow throw ${slow}`);
    setReelTune({ flickLine: 1 });
    assert.equal(flickSettleLine(), 1);
    assert.equal(at(0.6, 200), 0, "a higher flick line settles the slow stroke");
    const atKnee = at(5, 200);
    assert.ok(Math.abs(atKnee - 5) < 0.05, `knee followed the line at ${atKnee}`);

    resetReelTune(null);
    setReelTune({ flickLine: 0.4 });
    const longer = Math.abs(flickReleaseVelocity(strokeSamples(80, 40)));
    assert.ok(longer > FLICK_SHORT_NUDGE, `default 80px ${longer}`);
    setReelTune({ shortStroke: 1.2 });
    const capped = Math.abs(flickReleaseVelocity(strokeSamples(80, 40)));
    assert.ok(Math.abs(capped - FLICK_SHORT_NUDGE) < 1e-9, `short stroke capped ${capped}`);

    resetReelTune(null);
    setReelTune({ flickLine: 0.4 });
    const oneFace = FLICK_REFERENCE_FACE_PX;
    const before = Math.abs(firstFlickLaunch(flickReleaseVelocity(strokeSamples(oneFace, 40))));
    assert.ok(before < REEL_TUNE_DEFAULTS.firstFlick, `default one-face launch ${before}`);
    setReelTune({ longStroke: 1 });
    const after = Math.abs(firstFlickLaunch(flickReleaseVelocity(strokeSamples(oneFace, 40))));
    assert.equal(after, REEL_TUNE_DEFAULTS.firstFlick);

    setReelTune({ shortStroke: 1.5, longStroke: 0.5 });
    assert.equal(getReelTune().shortStroke, 1.5);
    assert.equal(getReelTune().longStroke, 1.6);
    const between = Math.abs(flickReleaseVelocity(strokeSamples(133, 40)));
    assert.ok(between < FLICK_LONG_RAW, `clamped long kept the ceiling at ${between}`);
  } finally {
    resetReelTune(null);
  }
});

test("a 50ms still pause does not launch on any reel, and a late moving lift still flicks", () => {
  const drag = strokeSamples(192, 96);
  const end = drag[drag.length - 1];
  const paused = [...drag, { t: end.t + 16, y: end.y }, { t: end.t + 34, y: end.y + 1 }, { t: end.t + 50, y: end.y }];
  assert.equal(flickReleaseVelocity(paused), 0);
  for (const gap of [50, 90, 110, 140]) {
    const late = flickReleaseVelocity([...drag, { t: end.t + gap, y: end.y }]);
    assert.ok(Math.abs(late) > 2, `late ${gap} ${late}`);
  }

  const play = (count: number, pause: boolean) => {
    const reel = clocked(count);
    try {
      let y = 240;
      let time = 5_000;
      reel.engine.pointerDown(y, time, 0, 258);
      for (let step = 1; step <= 8; step += 1) {
        time += 16;
        y += 24;
        reel.engine.pointerMove(y, time);
      }
      const placed = reel.read().position;
      if (pause) {
        reel.engine.pointerMove(y, time + 16);
        reel.engine.pointerMove(y + 1, time + 34);
        reel.engine.pointerUp(y, time + 50);
      } else {
        reel.engine.pointerUp(y, time + 65);
      }
      reel.pump(16);
      const launched = reel.read().velocity;
      for (let frame = 0; frame < 800 && reel.read().velocity !== 0; frame += 1) reel.pump(16);
      return { placed, launched, settled: reel.read().position, velocity: reel.read().velocity };
    } finally {
      reel.restore();
    }
  };
  resetReelTune(null);
  try {
    for (const count of [5, 16, 9]) {
      const held = play(count, true);
      assert.equal(held.velocity, 0, `count ${count} still moving`);
      assert.equal(held.settled, Math.round(held.placed), `count ${count} settled ${held.settled} from ${held.placed}`);
      assert.ok(Math.abs(held.settled - held.placed) <= 0.5, `count ${count} launched ${held.settled - held.placed}`);
      const flicked = play(count, false);
      assert.ok(Math.abs(flicked.launched) > 2, `count ${count} late lift ${flicked.launched}`);
    }
  } finally {
    resetReelTune(null);
  }
});

test("a 150px/s same-way catch does not restore the old spin, and a fast throw still boosts", () => {
  resetReelTune(null);
  setReelTune({ nudgeSpeed: 0 });
  try {
    const medium = flickStopsPerSecond(150);
    assert.ok(Math.abs(medium) > 60 / FLICK_REFERENCE_FACE_PX);
    assert.ok(Math.abs(medium) < FLICK_BOOST_MIN_SPEED, `medium ${medium}`);
    const caught = planFingerRelease({
      spinAtContact: -9.42,
      braking: false,
      reelVelocity: 0,
      fingerVelocity: medium,
    });
    assert.ok(Math.abs(caught.velocity) < 2, `relaunched ${caught.velocity}`);
    const thrown = planFingerRelease({
      spinAtContact: -9.42,
      braking: false,
      reelVelocity: 0,
      fingerVelocity: -16,
    });
    assert.ok(Math.abs(thrown.velocity) > 9.42, `boost ${thrown.velocity}`);

    const catchReel = (count: number, pxPerSec: number) => {
      const reel = clocked(count);
      try {
        throwFromRest(reel, (9.42 / REEL_TUNE_DEFAULTS.flickStrength) * REEL_ITEM_HEIGHT, 5_000);
        reel.pump(16);
        const spin = reel.read().velocity;
        let y = 360;
        let time = 8_000;
        reel.engine.pointerDown(y, time, 40, 258);
        for (let step = 1; step <= 12; step += 1) {
          time += 16;
          y += (pxPerSec * 16) / 1000;
          reel.engine.pointerMove(y, time);
          reel.pump(16);
        }
        for (let frame = 0; frame < 240 && Math.abs(reel.read().velocity) > 1; frame += 1) reel.pump(16);
        reel.engine.pointerUp(y, time + 16);
        reel.pump(16);
        return { spin, launched: reel.read().velocity };
      } finally {
        reel.restore();
      }
    };
    setReelTune({ coastTime: 0, coastBrake: 0 });
    for (const count of [5, 16, 9]) {
      const run = catchReel(count, 150);
      assert.ok(run.spin < -8, `count ${count} spin ${run.spin}`);
      assert.ok(Math.abs(run.launched) < 2, `count ${count} relaunched ${run.launched} from ${run.spin}`);
    }
  } finally {
    resetReelTune(null);
  }
});

test("the default flick line settles at 2 faces per second and throws just above it", () => {
  resetReelTune(null);
  try {
    assert.equal(getReelTune().flickLine, 2.2);
    assert.equal(flickSettleLine(), 2.2);
    const at = (facesPerSec: number) =>
      Math.abs(
        flickReleaseVelocity(strokeSamples(200, (200 / (facesPerSec * FLICK_REFERENCE_FACE_PX)) * 1000)),
      );
    assert.equal(at(1), 0, "a 1 face/sec stroke should settle");
    assert.equal(at(2), 0, "a 2 face/sec stroke should settle");
    const justOver = at(2.5);
    assert.ok(justOver > 0, `just above 2 was ${justOver}`);

    const play = (facesPerSec: number) => {
      const reel = clocked(9);
      try {
        const points = samplesFor(facesPerSec * FLICK_REFERENCE_FACE_PX, 8_000, 400);
        reel.engine.pointerDown(points[0].y, points[0].t, 0, 258);
        for (const point of points.slice(1)) reel.engine.pointerMove(point.y, point.t);
        const placed = reel.read().position;
        const end = points[points.length - 1];
        reel.engine.pointerUp(end.y, end.t);
        reel.pump(16);
        const launched = reel.read().velocity;
        for (
          let frame = 0;
          frame < 800 &&
          (reel.read().velocity !== 0 || Math.abs(reel.read().position - Math.round(reel.read().position)) > 1e-4);
          frame += 1
        ) {
          reel.pump(16);
        }
        return { placed, launched, settled: reel.read().position, velocity: reel.read().velocity };
      } finally {
        reel.restore();
      }
    };
    const settled = play(2);
    assert.equal(settled.velocity, 0, "the 2 face/sec stroke was still moving");
    assert.ok(Math.abs(settled.settled - Math.round(settled.settled)) < 1e-4, `mid-face ${settled.settled}`);
    assert.ok(Math.abs(settled.settled - settled.placed) <= 0.5, `coasted ${settled.settled - settled.placed}`);
    const thrown = play(2.5);
    assert.ok(Math.abs(thrown.launched) > 0, `did not throw ${thrown.launched}`);
  } finally {
    resetReelTune(null);
  }
});

test("a brief still hold settles on the nearest enabled stop instead of coasting", () => {
  resetReelTune(null);
  try {
    const drag = (holdMs: number, blocked?: number) => {
      const reel = clocked(9, {
        isEnabled: blocked == null ? undefined : (index) => faceOf(index, 9) !== blocked,
      });
      try {
        let y = 400;
        let time = 5_000;
        reel.engine.pointerDown(y, time, 0, 258);
        for (let step = 1; step <= 8; step += 1) {
          time += 16;
          y += 30;
          reel.engine.pointerMove(y, time);
        }
        const placed = reel.read().position;
        reel.engine.pointerUp(y, time + holdMs);
        const atLift = reel.read();
        reel.pump(16);
        const launched = holdMs >= 80 ? atLift.velocity : reel.read().velocity;
        for (
          let frame = 0;
          frame < 800 &&
          (reel.read().velocity !== 0 || Math.abs(reel.read().position - Math.round(reel.read().position)) > 1e-4);
          frame += 1
        ) {
          reel.pump(16);
        }
        return { placed, launched, settled: reel.read().position, velocity: reel.read().velocity };
      } finally {
        reel.restore();
      }
    };
    for (const holdMs of [85, 90]) {
      const held = drag(holdMs);
      assert.equal(held.launched, 0, `${holdMs}ms hold launched at ${held.launched}`);
      assert.equal(held.velocity, 0, `${holdMs}ms hold was still moving`);
      assert.ok(Math.abs(held.settled - Math.round(held.settled)) < 1e-4, `${holdMs}ms mid-face ${held.settled}`);
      assert.equal(held.settled, Math.round(held.placed), `${holdMs}ms settled ${held.settled} from ${held.placed}`);
    }
    const placed = drag(88).placed;
    const blocked = faceOf(Math.round(placed), 9);
    const skipped = drag(88, blocked);
    assert.equal(skipped.velocity, 0);
    assert.equal(skipped.launched, 0, `disabled stop launched at ${skipped.launched}`);
    assert.notEqual(faceOf(skipped.settled, 9), blocked, `stopped on the disabled face ${skipped.settled}`);
    assert.ok(Math.abs(skipped.settled - Math.round(skipped.settled)) < 1e-4, `mid-face ${skipped.settled}`);
    assert.ok(
      Math.abs(skipped.settled - skipped.placed) < 1.5,
      `coasted past the nearest enabled stop ${skipped.settled} from ${skipped.placed}`,
    );
    const flicked = drag(55);
    assert.ok(Math.abs(flicked.launched) > 2, `55ms late lift ${flicked.launched}`);
  } finally {
    resetReelTune(null);
  }
});

test("a slow placement past the start centers on the nearest stop, even with a small lift nudge", () => {
  resetReelTune(null);
  try {
    for (const count of [5, 9, 16]) {
      const reel = clocked(count);
      try {
        let y = 400;
        let time = 6_000;
        reel.engine.pointerDown(y, time, 0, 258);
        // Just past face 3, so the nearest stop is behind the finger.
        const travelPx = (4 - 2.9) * REEL_ITEM_HEIGHT;
        const steps = 10;
        for (let step = 1; step <= steps; step += 1) {
          time += 80;
          y += travelPx / steps;
          reel.engine.pointerMove(y, time);
        }
        const linedUp = reel.read().position;
        assert.ok(linedUp < 3 && linedUp > 2.5, `count ${count} lined up at ${linedUp}`);
        reel.engine.pointerUp(y + 5, time + 80);
        for (
          let frame = 0;
          frame < 400 &&
          (reel.read().velocity !== 0 || Math.abs(reel.read().position - Math.round(reel.read().position)) > 1e-4);
          frame += 1
        ) {
          reel.pump(16);
        }
        const landed = reel.read();
        assert.equal(landed.velocity, 0, `count ${count} still moving`);
        assert.ok(Math.abs(landed.position - 3) < 1e-4, `count ${count} settled ${landed.position}`);
        assert.ok(landed.position > linedUp, `count ${count} did not ease back from ${linedUp}`);
      } finally {
        reel.restore();
      }
    }
  } finally {
    resetReelTune(null);
  }
});

test("a slow release after rocking centers on the nearest stop", () => {
  resetReelTune(null);
  try {
    for (const count of [5, 9, 16]) {
      const reel = clocked(count);
      try {
        let y = 400;
        let time = 7_000;
        reel.engine.pointerDown(y, time, 0, 258);
        for (let step = 1; step <= 8; step += 1) {
          time += 70;
          y += 7.5;
          reel.engine.pointerMove(y, time);
        }
        for (let step = 1; step <= 6; step += 1) {
          time += 70;
          y -= 7.5;
          reel.engine.pointerMove(y, time);
        }
        const linedUp = reel.read().position;
        assert.ok(Math.abs(linedUp - 4) > 0.05 && Math.abs(linedUp - 4) < 0.5, `count ${count} at ${linedUp}`);
        reel.engine.pointerUp(y, time + 16);
        for (
          let frame = 0;
          frame < 400 &&
          (reel.read().velocity !== 0 || Math.abs(reel.read().position - Math.round(reel.read().position)) > 1e-4);
          frame += 1
        ) {
          reel.pump(16);
        }
        const landed = reel.read();
        assert.equal(landed.velocity, 0, `count ${count} still moving`);
        assert.ok(Math.abs(landed.position - 4) < 1e-4, `count ${count} nudged away to ${landed.position}`);
      } finally {
        reel.restore();
      }
    }
  } finally {
    resetReelTune(null);
  }
});

test("a short one-way nudge from the start still advances to the next enabled stop", () => {
  resetReelTune(null);
  try {
    const nudge = (count: number, blocked: number | null) => {
      const reel = clocked(count, {
        isEnabled: blocked == null ? undefined : (index) => faceOf(index, count) !== blocked,
      });
      try {
        let y = 400;
        let time = 8_000;
        reel.engine.pointerDown(y, time, 0, 258);
        for (let step = 1; step <= 8; step += 1) {
          time += 80;
          y += 2.5;
          reel.engine.pointerMove(y, time);
        }
        reel.engine.pointerUp(y, time + 16);
        for (
          let frame = 0;
          frame < 800 &&
          (reel.read().velocity !== 0 || Math.abs(reel.read().position - Math.round(reel.read().position)) > 1e-4);
          frame += 1
        ) {
          reel.pump(16);
        }
        return reel.read();
      } finally {
        reel.restore();
      }
    };
    for (const count of [5, 9, 16]) {
      const open = nudge(count, null);
      assert.equal(open.velocity, 0, `count ${count} still moving`);
      assert.equal(faceOf(open.position, count), faceOf(3, count), `count ${count} stayed at ${open.position}`);
      const skipped = nudge(count, 3);
      assert.equal(skipped.velocity, 0, `count ${count} gray still moving`);
      assert.equal(faceOf(skipped.position, count), faceOf(2, count), `count ${count} used the gray face ${skipped.position}`);
    }
  } finally {
    resetReelTune(null);
  }
});

test("a dial-in hold snaps to the nearest lit stop at 300ms, and a spinning brake does not wait", () => {
  assert.equal(FINGER_REST_MS, 60);
  assert.equal(FINGER_REST_EMPTY_MS, 120);
  assert.equal(DIAL_IN_REST_MS, 300);
  resetReelTune(null);
  try {
    for (const count of [5, 9, 16]) {
      for (const fraction of [0.3, 0.7]) {
        const reel = clocked(count);
        try {
          let y = 400;
          let time = 8_000;
          reel.engine.pointerDown(y, time, 0, 258);
          const distance = REEL_ITEM_HEIGHT * fraction;
          for (let step = 1; step <= 8; step += 1) {
            y += distance / 8;
            time += 16;
            reel.engine.pointerMove(y, time);
            reel.pump(16);
          }
          const placed = reel.read().position;
          const nearest = nearestEnabledNotch(placed, count, () => true);
          assert.ok(Math.abs(nearest - placed) < 0.5 + 1e-6, `nearest ${nearest} from ${placed}`);
          if (fraction < 0.5) assert.ok(nearest > placed, `backward nearest ${nearest} from ${placed}`);
          const hold = (ms: number) => {
            const frames = Math.round(ms / 16);
            for (let frame = 0; frame < frames; frame += 1) {
              time += 16;
              reel.engine.pointerMove(y, time);
              reel.pump(16);
            }
          };
          hold(240);
          assert.ok(
            Math.abs(reel.read().position - placed) < 1e-3,
            `count ${count} fraction ${fraction} snapped early to ${reel.read().position}`,
          );
          hold(160);
          assert.ok(
            Math.abs(reel.read().position - placed) < 1e-3,
            `count ${count} fraction ${fraction} snapped while the finger was down, at ${reel.read().position}`,
          );
          assert.equal(reel.read().velocity, 0);
        } finally {
          reel.restore();
        }
      }
    }

    const spinning = clocked(9);
    try {
      throwFromRest(spinning, 1400, 5_000);
      spinning.pump(16);
      const speed = Math.abs(spinning.read().velocity);
      assert.ok(speed > 2, `not spinning ${speed}`);
      spinning.engine.pointerDown(400, 8_000, 0, 258);
      spinning.pump(16);
      spinning.pump(16);
      assert.ok(Math.abs(spinning.read().velocity) < speed, "brake waited for the dial-in pause");
      let frames = 2;
      for (; frames < 400 && spinning.read().velocity !== 0; frames += 1) spinning.pump(16);
      assert.equal(spinning.read().velocity, 0);
      assert.ok(frames * 16 < 1200, `brake took ${frames * 16}ms`);
    } finally {
      spinning.restore();
    }
  } finally {
    resetReelTune(null);
  }
});

test("a 0.3-face drag held 300ms lifts on the start stop, and a quick nudge still advances", () => {
  resetReelTune(null);
  try {
    for (const count of [16, 5, 9]) {
      for (const dir of [1, -1]) {
        const held = clocked(count);
        try {
          let y = 400;
          let time = 8_000;
          held.engine.pointerDown(y, time, 0, 258);
          const distance = REEL_ITEM_HEIGHT * 0.3;
          for (let step = 1; step <= 8; step += 1) {
            y += (dir * distance) / 8;
            time += 16;
            held.engine.pointerMove(y, time);
            held.pump(16);
          }
          const dragged = held.read().position;
          for (let frame = 0; frame < Math.ceil(320 / 16); frame += 1) {
            time += 16;
            held.engine.pointerMove(y, time);
            held.pump(16);
          }
          assert.ok(
            Math.abs(held.read().position - dragged) < 1e-3,
            `count ${count} dir ${dir} moved while held, at ${held.read().position}`,
          );
          held.engine.pointerUp(y, time);
          for (let frame = 0; frame < 40; frame += 1) held.pump(16);
          const landed = held.read();
          assert.equal(landed.velocity, 0);
          assert.ok(
            Math.abs(landed.position - 4) < 1e-4,
            `count ${count} dir ${dir} left the start stop at ${landed.position}`,
          );
        } finally {
          held.restore();
        }

        const quick = clocked(count);
        try {
          let y = 400;
          let time = 8_000;
          quick.engine.pointerDown(y, time, 0, 258);
          const distance = REEL_ITEM_HEIGHT * 0.3;
          for (let step = 1; step <= 8; step += 1) {
            y += (dir * distance) / 8;
            time += 16;
            quick.engine.pointerMove(y, time);
            quick.pump(16);
          }
          quick.engine.pointerUp(y, time + 16);
          for (let frame = 0; frame < 40; frame += 1) quick.pump(16);
          const landed = quick.read();
          assert.equal(landed.velocity, 0, `quick count ${count} dir ${dir}`);
          assert.equal(
            faceOf(landed.position, count),
            faceOf(4 - dir, count),
            `quick nudge count ${count} dir ${dir} stayed at ${landed.position}`,
          );
        } finally {
          quick.restore();
        }
      }
    }
  } finally {
    resetReelTune(null);
  }
});
