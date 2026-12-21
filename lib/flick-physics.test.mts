import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { createReelEngine } from "@/components/reel";
import {
  brakeDecel,
  coastRestPosition,
  flingVelocity,
  PAYLINE_STOP_PX,
  REEL_SPEED_CAP,
} from "@/lib/drum";
import {
  advanceFlickLanding,
  coastReleaseMotion,
  FLICK_LONG_RAW,
  FLICK_SHORT_NUDGE,
  FLICK_REFERENCE_FACE_PX,
  flickReleaseVelocity,
  flickStopsPerSecond,
  planFlickLanding,
} from "@/lib/flick-physics";
import { COUNTS, REEL_ITEM_HEIGHT, WEIGHTS } from "@/lib/metals";
import { canonicalNotch } from "@/lib/stretch";
import { weightStretchBetween, weightStretchOrigin } from "@/lib/weight-stretch";
import { FLICK_COAST_SPEED } from "@/lib/reel-landing";
import { getReelTune, resetReelTune, setReelTune } from "@/lib/reel-tune";
import { METAL_ROLL_GRAY_MS, metalRollDurationMs } from "@/lib/count-roll";
import { pullFrame, pullJitteredSpeed } from "@/lib/pull-spin";

const allOn = () => true;

function settle(input: {
  position: number;
  velocity: number;
  count: number;
  isEnabled?: (index: number) => boolean;
  nearest?: boolean;
}) {
  const isEnabled = input.isEnabled ?? allOn;
  const plan = planFlickLanding({
    position: input.position,
    velocity: input.velocity,
    decel: brakeDecel(),
    count: input.count,
    isEnabled,
    nearest: input.nearest,
  });
  let position = input.position;
  let velocity = plan.velocity;
  const dir = Math.sign(plan.stop - position) || Math.sign(velocity) || 1;
  let previousSpeed = Math.abs(velocity);
  let frames = 0;
  for (; frames < 20000; frames += 1) {
    const before = position;
    const step = advanceFlickLanding({
      position,
      velocity,
      dt: 1 / 60,
      stop: plan.stop,
      decel: plan.decel,
    });
    if (step.done) {
      assert.ok(
        Math.abs(plan.stop - before) <= Math.abs(velocity) * (1 / 60) + 0.02,
        `snap into ${plan.stop} from ${before}`,
      );
    } else {
      assert.ok(Math.abs(step.velocity) <= previousSpeed + 1e-6, "speed rose during the ease");
      assert.ok(step.velocity === 0 || Math.sign(step.velocity) === dir, "velocity reversed");
      assert.ok((plan.stop - step.position) * dir >= -1e-6, "passed the stop");
      assert.ok((step.position - before) * dir >= -1e-9, "step moved away from the stop");
    }
    previousSpeed = Math.abs(step.velocity);
    position = step.position;
    velocity = step.velocity;
    if (step.done) break;
  }
  assert.ok(frames < 20000, "ease did not finish");
  assert.equal(position, plan.stop);
  assert.equal(velocity, 0);
  return plan;
}

test("the flick brake is the settled auto brake", () => {
  assert.equal(brakeDecel(), 22);
});

test("a flick release keeps the thrown speed and the old helper still clamps", () => {
  const flung = [
    { t: 0, y: 0 },
    { t: 16, y: 800 },
  ];
  const thrown = -50000 / 86;
  assert.equal(flickReleaseVelocity(flung), -FLICK_LONG_RAW);
  assert.ok(Math.abs(thrown) > Math.abs(flickReleaseVelocity(flung)));
  assert.ok(Math.abs(thrown) > REEL_SPEED_CAP * 20);
  assert.equal(flingVelocity(flung, 86), -REEL_SPEED_CAP);
  assert.equal(Math.abs(flingVelocity(flung, 86, REEL_SPEED_CAP)), REEL_SPEED_CAP);
});

test("a very fast flick is not clamped while it is still moving", () => {
  const velocity = 160;
  const plan = planFlickLanding({
    position: 2.25,
    velocity,
    decel: brakeDecel(),
    count: COUNTS.length,
    isEnabled: allOn,
  });
  const natural = (velocity * velocity) / (2 * brakeDecel());
  assert.ok(Math.abs(plan.velocity - velocity) < 1e-9);
  assert.ok(Math.abs(Math.abs(plan.stop - 2.25) - natural) <= 0.5);
  assert.ok(Math.abs(plan.stop - 2.25) > (REEL_SPEED_CAP * REEL_SPEED_CAP) / (2 * brakeDecel()) + 10);
  const step = advanceFlickLanding({
    position: 2.25,
    velocity: plan.velocity,
    dt: 1 / 60,
    stop: plan.stop,
    decel: plan.decel,
  });
  assert.equal(step.done, false);
  assert.ok(Math.abs(step.velocity) > REEL_SPEED_CAP);
  assert.ok(Math.abs(step.velocity) < Math.abs(plan.velocity));
  assert.ok(step.position > 2.25);
  assert.ok(step.position < plan.stop);
});

test("predicted stops match the ease for a range of release speeds in both directions", () => {
  const speeds = [0.5, 1, 2, 3.5, 6, 12, 20, 40, 80, 160];
  const origins = [0, 0.25, 3.1, 7.49, 7.51, 8.05, 8.92, -2.4];
  for (const sign of [1, -1]) {
    for (const speed of speeds) {
      for (const origin of origins) {
        const velocity = sign * speed;
        const plan = settle({ position: origin, velocity, count: COUNTS.length });
        const rest = coastRestPosition(origin, velocity, brakeDecel());
        const natural = Math.abs(rest - origin);
        const traveled = Math.abs(plan.stop - origin);
        assert.ok((plan.stop - origin) * sign >= -1e-6, `reversed at v=${velocity} from ${origin}`);
        assert.ok(
          Math.abs(traveled - natural) <= 1 + 1e-6,
          `travel ${traveled} left the brake basin ${natural} at v=${velocity} from ${origin}`,
        );
        if ((plan.stop - origin) * sign > 1e-6) assert.equal(Math.sign(plan.velocity), sign);
        if (Math.abs(rest - Math.round(rest)) < 1e-9) {
          assert.ok(Math.abs(plan.decel - brakeDecel()) < 1e-6);
        }
      }
    }
  }
});

test("an exact brake landing keeps today's deceleration", () => {
  resetReelTune(null);
  setReelTune({ autoBrake: 16 });
  try {
    const base = brakeDecel();
    const velocity = 8;
    const plan = settle({ position: 1, velocity, count: 40 });
    assert.equal(plan.stop, 3);
    assert.ok(Math.abs(plan.decel - base) < 1e-9);
    assert.ok(Math.abs(plan.velocity - velocity) < 1e-9);
    const back = settle({ position: 5, velocity: -velocity, count: 40 });
    assert.equal(back.stop, 3);
    assert.ok(Math.abs(back.decel - base) < 1e-9);
  } finally {
    resetReelTune(null);
  }
});

test("slow flicks land on the nearest enabled stop", () => {
  const count = COUNTS.length;
  const cases = [
    { position: 3.2, velocity: 0.15, stop: 4 },
    { position: 3.8, velocity: 0.15, stop: 4 },
    { position: 3.2, velocity: -0.2, stop: 3 },
    { position: 5.5, velocity: 0.05, stop: 6 },
    { position: 5.5, velocity: -0.05, stop: 5 },
    { position: 8.1, velocity: 0.1, stop: 9 },
  ];
  for (const item of cases) {
    const plan = settle({ ...item, count, nearest: true });
    assert.equal(plan.stop, item.stop);
    assert.equal(plan.decel, brakeDecel());
  }
  const skipFour = (index: number) => ((index % count) + count) % count !== 4;
  const gray = settle({ position: 4.1, velocity: 0.1, count, isEnabled: skipFour, nearest: true });
  assert.notEqual(((gray.stop % count) + count) % count, 4);
  assert.equal(gray.stop, 5);
});

test("flicks that end near a stretch seam land on a printed stop", () => {
  const count = COUNTS.length;
  const betweenHundredAndFiveHundred = [
    { position: 7.15, velocity: Math.sqrt(2 * brakeDecel() * 0.2) },
    { position: 7.15, velocity: Math.sqrt(2 * brakeDecel() * 0.7) },
    { position: 7.85, velocity: -Math.sqrt(2 * brakeDecel() * 0.2) },
    { position: 7.85, velocity: -Math.sqrt(2 * brakeDecel() * 0.5) },
  ];
  for (const item of betweenHundredAndFiveHundred) {
    const plan = settle({ ...item, count });
    assert.ok(plan.stop === 7 || plan.stop === 8, `seam stop ${plan.stop}`);
    const face = COUNTS[canonicalNotch(plan.stop, count)];
    assert.ok(face === 100 || face === 500);
    assert.notEqual(face, 200);
    assert.notEqual(face, 400);
  }

  const wrapBefore = settle({
    position: 8.2,
    velocity: -Math.sqrt(2 * brakeDecel() * 0.1),
    count,
  });
  assert.equal(wrapBefore.stop, 8);
  assert.equal(COUNTS[canonicalNotch(wrapBefore.stop, count)], 500);

  const wrapAcross = settle({
    position: 8.85,
    velocity: Math.sqrt(2 * brakeDecel() * 0.1),
    count,
  });
  assert.equal(wrapAcross.stop, 9);
  assert.equal(canonicalNotch(wrapAcross.stop, count), 0);
  assert.equal(COUNTS[canonicalNotch(wrapAcross.stop, count)], 1);
  assert.notEqual(canonicalNotch(wrapAcross.stop, count), 2);

  const weights = WEIGHTS.length;
  const gramTroy = [
    { position: 8.2, velocity: Math.sqrt(2 * brakeDecel() * 0.22) },
    { position: 8.2, velocity: Math.sqrt(2 * brakeDecel() * 0.55) },
  ];
  for (const item of gramTroy) {
    const plan = settle({ ...item, count: weights });
    assert.ok(plan.stop === 8 || plan.stop === 9, `weight seam ${plan.stop}`);
    const face = WEIGHTS[canonicalNotch(plan.stop, weights)];
    assert.ok(face.id === "1kg" || face.id === "1/10");
    assert.notEqual(face.detail, "stretch");
  }
});

test("count and weight flicks use the look-ahead and the handle pull does not", () => {
  const reel = readFileSync(new URL("../components/reel.tsx", import.meta.url), "utf8");
  const pullSpin = readFileSync(new URL("../lib/pull-spin.ts", import.meta.url), "utf8");
  assert.match(reel, /flickLookahead: true/);
  assert.equal(pullSpin.includes("planFlickLanding"), false);
  assert.equal(pullSpin.includes("advanceFlickLanding"), false);
  assert.equal(pullSpin.includes("flickReleaseVelocity"), false);

  const coast = reel.slice(reel.indexOf('if (phase === "coast")'), reel.indexOf('if (phase === "snap"'));
  const pullBranch = coast.slice(coast.indexOf("if (pullClock"), coast.indexOf("} else if (options.flickLookahead)"));
  assert.match(pullBranch, /pullFrame\(\{/);
  assert.match(pullBranch, /launchSpeed: pullSpeed/);
  assert.equal(pullBranch.includes("planFlickLanding"), false);
  assert.equal(pullBranch.includes("advanceFlickLanding"), false);
  assert.equal(pullBranch.includes("flickReleaseVelocity"), false);

  const metal = coast.slice(coast.indexOf("} else {"));
  assert.match(metal, /const decel = brakeDecel\(\);/);
  assert.match(metal, /flywheelAdvance\(/);
  assert.match(metal, /options\.speedCap/);

  const leverAt = reel.indexOf("lever(order)");
  const lever = reel.slice(leverAt, reel.indexOf("debugState()"));
  assert.equal(lever.includes("planFlickLanding"), false);
  assert.equal(lever.includes("advanceFlickLanding"), false);
  assert.equal(lever.includes("flickReleaseVelocity"), false);
  assert.match(lever, /pullJitteredSpeed\(roll\(\), options\.speedCap\)/);
  assert.match(lever, /velocity = -pullSpeed/);

  const rollAt = reel.indexOf("rollTo(index)");
  const roll = reel.slice(rollAt, reel.indexOf("cancelRoll()"));
  assert.equal(roll.includes("planFlickLanding"), false);
  assert.equal(roll.includes("advanceFlickLanding"), false);
  assert.equal(roll.includes("flickReleaseVelocity"), false);
  assert.match(roll, /setTimeout\(begin, METAL_ROLL_GRAY_MS\)/);
  assert.match(roll, /metalRollDurationMs\(delta\)/);
  assert.match(reel, /drag\.originPos - \(y - drag\.originY\) \/ REEL_ITEM_HEIGHT/);
  assert.match(reel, /return flickReleaseVelocity\(samples\)/);

  assert.equal(typeof pullFrame, "function");
  assert.equal(pullJitteredSpeed(0), REEL_SPEED_CAP);
});

function flickHarness(lookahead: boolean, count = COUNTS.length, initialIndex = 4) {
  const queued: { callback: FrameRequestCallback; id: number }[] = [];
  let nextId = 1;
  const realFrame = globalThis.requestAnimationFrame;
  const realCancel = globalThis.cancelAnimationFrame;
  const realNow = performance.now.bind(performance);
  let now = 5_000;
  Object.defineProperty(performance, "now", { configurable: true, value: () => now });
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
  let position = initialIndex;
  let velocity = 0;
  const indexes: number[] = [];
  const engine = createReelEngine({
    initialIndex,
    setKinetics(next, speed) {
      position = next;
      velocity = speed;
    },
    getCount: () => count,
    onIndex(index) {
      indexes.push(index);
    },
    onMotion() {},
    isReduced: () => false,
    isEnabled: () => true,
    getStretch: () => null,
    onPieces() {},
    onStretchFrame() {},
    onGuest() {},
    alternatePullStops: () => false,
    speedCap: REEL_SPEED_CAP,
    flickLookahead: lookahead,
  });
  const pump = (ms: number) => {
    const batch = queued.splice(0, queued.length);
    now += ms;
    for (const entry of batch) entry.callback(now);
  };
  const restore = () => {
    engine.destroy();
    globalThis.requestAnimationFrame = realFrame;
    globalThis.cancelAnimationFrame = realCancel;
    Object.defineProperty(performance, "now", { configurable: true, value: realNow });
  };
  return {
    engine,
    pump,
    restore,
    queued,
    read: () => ({ position, velocity, indexes }),
  };
}

function throwReel(engine: ReturnType<typeof createReelEngine>, direction: 1 | -1) {
  const startY = direction < 0 ? 0 : 900;
  const endY = direction < 0 ? 900 : 0;
  engine.pointerDown(startY, 1000, 0, 258);
  engine.pointerMove(startY + (endY - startY) / 2, 1016);
  engine.pointerMove(endY, 1032);
  engine.pointerUp();
}

test("the count reel keeps a fast flick's release speed and lands on the prediction", () => {
  setReelTune({ firstFlick: 40, maxSpeed: 40, flickCurve: 1, flickStrength: 1 });
  const samples = [
    { t: 1000, y: 0 },
    { t: 1016, y: 450 },
    { t: 1032, y: 900 },
  ];
  const thrownSpeed = flickReleaseVelocity(samples);
  assert.ok(Math.abs(thrownSpeed) > REEL_SPEED_CAP);
  const held = flickHarness(false);
  let cappedSpeed = 0;
  try {
    throwReel(held.engine, -1);
    held.pump(16);
    cappedSpeed = held.read().velocity;
  } finally {
    held.restore();
  }
  const open = flickHarness(true);
  try {
    throwReel(open.engine, -1);
    const releasePosition = open.read().position;
    open.pump(16);
    const first = open.read();
    assert.ok(Math.abs(first.velocity) > REEL_SPEED_CAP, `open frame ${first.velocity}`);
    assert.ok(Math.abs(cappedSpeed) <= REEL_SPEED_CAP + 1e-9, `capped frame ${cappedSpeed}`);
    assert.equal(Math.sign(first.velocity), Math.sign(thrownSpeed));
    const launch = thrownSpeed;
    const shift = coastReleaseMotion(launch, getReelTune().coastTime, getReelTune().coastBrake);
    const plan = planFlickLanding({
      position: releasePosition + shift.distance,
      velocity: shift.velocity,
      decel: brakeDecel(),
      count: COUNTS.length,
      isEnabled: allOn,
    });
    assert.equal(Math.sign(plan.velocity), Math.sign(launch));
    let previous = Math.abs(first.velocity);
    for (let frame = 0; frame < 8000 && open.queued.length > 0; frame += 1) {
      open.pump(16);
      const after = open.read();
      if (after.velocity !== 0) {
        assert.ok(Math.abs(after.velocity) <= previous + 1e-6);
        assert.equal(Math.sign(after.velocity), Math.sign(thrownSpeed));
      }
      previous = Math.abs(after.velocity);
      if (after.velocity === 0 && frame > 2) break;
    }
    const landed = open.read();
    assert.equal(landed.velocity, 0);
    assert.equal(landed.position, canonicalNotch(plan.stop, COUNTS.length));
    assert.equal(landed.indexes.at(-1), canonicalNotch(plan.stop, COUNTS.length));
    assert.ok(Math.abs(plan.stop - releasePosition) > (REEL_SPEED_CAP * REEL_SPEED_CAP) / (2 * brakeDecel()));
  } finally {
    open.restore();
    resetReelTune(null);
  }
});

test("a weight-reel flick near the gram and ounce seam eases onto a printed face", () => {
  const reel = flickHarness(true, WEIGHTS.length, 8);
  try {
    const y = 400;
    const samples = [
      { t: 2000, y },
      { t: 2200, y: y - 2 },
      { t: 2400, y: y - 4 },
    ];
    reel.engine.pointerDown(y, 2000, 0, 258);
    reel.engine.pointerMove(y - 2, 2200);
    reel.engine.pointerMove(y - 4, 2400);
    reel.engine.pointerUp();
    const released = reel.read();
    const speed = flickReleaseVelocity(samples);
    const plan = planFlickLanding({
      position: released.position,
      velocity: speed,
      decel: brakeDecel(),
      count: WEIGHTS.length,
      isEnabled: allOn,
      nearest: Math.abs(speed) < 0.4,
    });
    reel.pump(16);
    let previous = Math.abs(reel.read().velocity);
    for (let frame = 0; frame < 4000 && reel.queued.length > 0; frame += 1) {
      reel.pump(16);
      const after = reel.read();
      if (after.velocity !== 0) assert.ok(Math.abs(after.velocity) <= previous + 1e-6);
      previous = Math.abs(after.velocity);
      if (after.velocity === 0 && frame > 1) break;
    }
    const landed = reel.read();
    assert.equal(landed.velocity, 0);
    const face = canonicalNotch(plan.stop, WEIGHTS.length);
    assert.equal(landed.position, face);
    assert.ok(face === 8 || face === 9, `left the seam for ${face}`);
    assert.ok(WEIGHTS[face].id === "1kg" || WEIGHTS[face].id === "1/10");
  } finally {
    reel.restore();
  }
});

const CABINET_REELS = [
  { name: "metal", count: 5 },
  { name: "weight", count: WEIGHTS.length },
  { name: "count", count: COUNTS.length },
] as const;

function swipeSamples(pxPerSec: number) {
  const distance = Math.max(172, Math.abs(pxPerSec) * 0.048);
  const ms = (distance / Math.max(1, Math.abs(pxPerSec))) * 1000;
  const steps = Math.max(2, Math.round(ms / 16));
  const dt = ms / steps;
  const dy = (pxPerSec * dt) / 1000;
  return Array.from({ length: steps + 1 }, (_, index) => ({ t: index * dt, y: index * dy }));
}

test("a release does not reverse on either side of zero", () => {
  for (const position of [10.6047, -1.3953]) {
    const plan = planFlickLanding({
      position,
      velocity: -1.12,
      decel: brakeDecel(),
      count: 16,
      isEnabled: () => true,
    });
    assert.ok(plan.velocity <= 0, `${position} reversed to ${plan.velocity}`);
    assert.ok(plan.stop <= position + 1e-6, `${position} stop ${plan.stop}`);
    const trace = settle({ position, velocity: -1.12, count: 16 });
    assert.ok(trace.stop <= position + 1e-6);
  }
  const above = planFlickLanding({
    position: 10.6047,
    velocity: -1.12,
    decel: brakeDecel(),
    count: 16,
    isEnabled: () => true,
  });
  const below = planFlickLanding({
    position: -1.3953,
    velocity: -1.12,
    decel: brakeDecel(),
    count: 16,
    isEnabled: () => true,
  });
  assert.ok(Math.abs(above.stop - 10.6047 - (below.stop - -1.3953)) < 1e-6);
});

test("a sample just outside 100ms still counts", () => {
  const speed = flickReleaseVelocity([
    { t: 0, y: 0 },
    { t: 100.4, y: 86 },
  ]);
  assert.ok(Math.abs(speed) > 5, `edge sample was dropped: ${speed}`);
});

test("a paint hitch and a one-frame spike do not change the flick", () => {
  const moving = [0, 16, 32, 48, 64, 80].map((t, index) => ({ t, y: index * 24 }));
  const plain = flickReleaseVelocity(moving);
  const end = moving[moving.length - 1];
  const late = flickReleaseVelocity([...moving, { t: 80 + 70, y: end.y }]);
  assert.ok(Math.abs(plain) > 1, `moving speed ${plain}`);
  assert.ok(Math.abs(late - plain) / Math.abs(plain) < 0.05, `late lift ${late} vs ${plain}`);
  const spiked = [
    { t: 0, y: 0 },
    { t: 16, y: 40 },
    { t: 32, y: 200 },
    { t: 48, y: 80 },
    { t: 64, y: 100 },
    { t: 80, y: 120 },
  ];
  const clean = flickReleaseVelocity(spiked.filter((_, index) => index !== 2));
  const messy = flickReleaseVelocity(spiked);
  assert.ok(Math.abs(messy) < Math.abs(clean), `last stroke after the reversal ${messy} vs ${clean}`);
  assert.ok(Math.abs(messy) <= FLICK_SHORT_NUDGE + 1e-9, `recovery ${messy}`);
});

test("one missed frame does not make one reel a faster flick", () => {
  const step = 24;
  const onTime = Array.from({ length: 8 }, (_, index) => ({ t: index * 50, y: index * step }));
  const missed = onTime.filter((_, index) => index !== 3);
  const a = flickReleaseVelocity(onTime);
  const b = flickReleaseVelocity(missed);
  assert.ok(Math.abs(a - b) / Math.abs(a) < 1e-9, `${a} vs ${b}`);
});

test("a slow release 0.062 stops past a face never moves backward", () => {
  for (const direction of [1, -1]) {
    const dy = (1 + 0.062) * FLICK_REFERENCE_FACE_PX;
    const steps = 24;
    const points = Array.from({ length: steps + 1 }, (_, index) => ({
      t: index * 140,
      y: (direction * dy * index) / steps,
    }));
    for (const reel of CABINET_REELS) {
      const run = driveReel(reel, { points });
      assert.ok(Math.abs(run.speed) < FLICK_COAST_SPEED, `${reel.name} not slow: ${run.speed}`);
      assert.ok(Math.abs(run.finalStop - run.release) <= 0.5, `${reel.name} ${direction} left the finger by ${run.finalStop - run.release}`);
      assert.equal(Math.round(run.finalStop), run.finalStop);
    }
  }
});

test("the same pointer sequence settles metal, weight, and count together", () => {
  setReelTune({ coastBrake: 0 });
  try {
  const sequences = [
    { name: "slow", dy: 120, steps: 18, gap: 22 },
    { name: "medium-down", dy: 240, steps: 12, gap: 16 },
    { name: "medium-up", dy: -240, steps: 12, gap: 16 },
    { name: "hard-down", dy: 360, steps: 10, gap: 16 },
    { name: "hard-up", dy: -360, steps: 10, gap: 16 },
    {
      name: "gapped",
      points: [
        { t: 0, y: 0 },
        { t: 16, y: 30 },
        { t: 32, y: 60 },
        { t: 120, y: 240 },
      ],
    },
  ];
  for (const sequence of sequences) {
    const runs = CABINET_REELS.map((reel) => driveReel(reel, sequence));
    for (const run of runs) {
      assert.equal(run.speed, runs[0].speed, `${sequence.name} ${run.name} speed ${run.speed} vs ${runs[0].speed}`);
      assert.ok(Math.abs(run.travel - runs[0].travel) < 1e-6, `${sequence.name} ${run.name} travel`);
      assert.equal(run.ms, runs[0].ms, `${sequence.name} ${run.name} settle`);
      const finger = sequence.dy ?? 240;
      const forward = -Math.sign(finger);
      let previous = run.release;
      for (const position of run.coast) {
        const delta = position - previous;
        if (Math.abs(delta) > 4) break;
        if (Math.abs(delta) > 1e-5) {
          assert.ok(delta * forward >= -1e-5, `${sequence.name} ${run.name} moved backward ${delta}`);
        }
        previous = position;
      }
    }
    if (sequence.name === "gapped") assert.ok(Math.abs(runs[0].speed) > FLICK_COAST_SPEED);
  }
  } finally {
    resetReelTune(null);
  }
});

function driveReel(
  reel: { name: string; count: number },
  sequence: { dy?: number; steps?: number; gap?: number; points?: { t: number; y: number }[] },
) {
  const queued: FrameRequestCallback[] = [];
  let now = 8_000;
  const realFrame = globalThis.requestAnimationFrame;
  const realCancel = globalThis.cancelAnimationFrame;
  const realNow = performance.now.bind(performance);
  globalThis.requestAnimationFrame = (cb) => {
    queued.push(cb);
    return queued.length;
  };
  globalThis.cancelAnimationFrame = () => {};
  Object.defineProperty(performance, "now", { configurable: true, value: () => now });
  const positions: number[] = [];
  let velocity = 0;
  const stretch =
    reel.name === "metal"
      ? null
      : reel.name === "weight"
        ? {
            stops: WEIGHTS.map((entry) => entry.grams),
            isValueEnabled: () => true,
            between: weightStretchBetween,
            origin: weightStretchOrigin,
          }
        : { stops: [...COUNTS], isValueEnabled: () => true };
  const engine = createReelEngine({
    initialIndex: 4,
    setKinetics(position, speed) {
      positions.push(position);
      velocity = speed;
    },
    getCount: () => reel.count,
    onIndex() {},
    onMotion() {},
    isReduced: () => false,
    isEnabled: () => true,
    getStretch: () => stretch,
    onPieces() {},
    onStretchFrame() {},
    onGuest() {},
    alternatePullStops: () => reel.name === "weight",
    speedCap: REEL_SPEED_CAP,
    flickLookahead: true,
  });
  const y0 = 500;
  const t0 = 3_000;
  const points =
    sequence.points ??
    Array.from({ length: (sequence.steps ?? 1) + 1 }, (_, index) => ({
      t: index * (sequence.gap ?? 16),
      y: ((sequence.dy ?? 0) * index) / (sequence.steps ?? 1),
    }));
  engine.pointerDown(y0 + points[0].y, t0 + points[0].t, 129, 258);
  for (const point of points.slice(1)) engine.pointerMove(y0 + point.y, t0 + point.t);
  const release = positions.at(-1) ?? 4;
  const speed = flickReleaseVelocity(points.map((point) => ({ t: t0 + point.t, y: y0 + point.y })));
  engine.pointerUp();
  let frames = 0;
  const coast: number[] = [];
  for (; frames < 5000 && queued.length > 0; frames += 1) {
    const batch = queued.splice(0, queued.length);
    now += 16;
    for (const cb of batch) cb(now);
    coast.push(positions.at(-1) ?? release);
    if (velocity === 0 && frames > 2) break;
  }
  let travel = 0;
  let prev = positions[0] ?? release;
  let cursor = release;
  for (const position of positions) {
    if (Math.abs(position - prev) > 4 && Math.abs(position) < reel.count + 1) break;
    cursor = position;
    travel = position - release;
    prev = position;
  }
  engine.destroy();
  globalThis.requestAnimationFrame = realFrame;
  globalThis.cancelAnimationFrame = realCancel;
  Object.defineProperty(performance, "now", { configurable: true, value: realNow });
  return { name: reel.name, speed, travel, ms: frames * 16, release, finalStop: cursor, coast };
}

test("the same swipe travels the same stops on metal, weight, and count", () => {
  resetReelTune(null);
  setReelTune({ flickLine: 0.4 });
  try {
  assert.equal(FLICK_REFERENCE_FACE_PX, 86);
  assert.equal(PAYLINE_STOP_PX, FLICK_REFERENCE_FACE_PX);
  assert.equal(REEL_ITEM_HEIGHT, FLICK_REFERENCE_FACE_PX);
  const taller = flingVelocity(swipeSamples(700), 100, Number.POSITIVE_INFINITY);
  const shorter = flingVelocity(swipeSamples(700), 70, Number.POSITIVE_INFINITY);
  assert.notEqual(taller, shorter);
  assert.ok(
    Math.abs(flickReleaseVelocity(swipeSamples(700)) - flickStopsPerSecond(700)) < 1e-6,
  );

  const origin = 1.35;
  for (const swipe of [
    { name: "slow", pxPerSec: 30 },
    { name: "medium", pxPerSec: 700 },
    { name: "hard", pxPerSec: 4500 },
  ]) {
    const samples = swipeSamples(swipe.pxPerSec);
    const runs = CABINET_REELS.map((reel) => {
      const speed = flickReleaseVelocity(samples);
      const nearest = Math.abs(speed) < FLICK_COAST_SPEED;
      const plan = settle({ position: origin, velocity: speed, count: reel.count, nearest });
      return {
        name: reel.name,
        speed,
        travel: plan.stop - origin,
        seconds: Math.abs(plan.velocity) / plan.decel,
        stop: plan.stop,
      };
    });
    for (const run of runs) {
      assert.equal(run.speed, runs[0].speed, `${swipe.name} ${run.name} speed`);
      assert.equal(run.travel, runs[0].travel, `${swipe.name} ${run.name} travel`);
      assert.equal(run.seconds, runs[0].seconds, `${swipe.name} ${run.name} settle time`);
      assert.equal(run.stop, Math.round(run.stop), `${swipe.name} ${run.name} off center`);
    }
    const raw = flickStopsPerSecond(swipe.pxPerSec);
    const expected = Math.abs(raw) <= FLICK_COAST_SPEED ? 0 : Math.sign(raw) * Math.min(Math.abs(raw), FLICK_LONG_RAW);
    assert.ok(Math.abs(runs[0].speed - expected) < 1e-6, `${swipe.name} ${runs[0].speed} vs ${expected}`);
    if (swipe.name === "hard") {
      assert.ok(Math.abs(runs[0].speed) > REEL_SPEED_CAP);
      assert.equal(Math.abs(flingVelocity(samples, FLICK_REFERENCE_FACE_PX)), REEL_SPEED_CAP);
      assert.ok(Math.abs(runs[0].travel) > (REEL_SPEED_CAP * REEL_SPEED_CAP) / (2 * brakeDecel()) + 5);
    }
  }
  } finally {
    resetReelTune(null);
  }
});

test("the metal-switch roll stays scripted when flicks look ahead", () => {
  const queued: { callback: FrameRequestCallback; id: number }[] = [];
  const timers: { fn: () => void; delay: number; id: number }[] = [];
  let nextFrame = 1;
  let nextTimer = 1;
  let now = 30_000;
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
  globalThis.setTimeout = ((handler: TimerHandler, delay?: number) => {
    const id = nextTimer;
    nextTimer += 1;
    timers.push({
      fn: () => {
        if (typeof handler === "function") handler();
      },
      delay: Number(delay),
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
    isEnabled: () => true,
    getStretch: () => null,
    onPieces() {},
    onStretchFrame() {},
    onGuest() {},
    alternatePullStops: () => false,
    speedCap: REEL_SPEED_CAP,
    flickLookahead: true,
  });
  try {
    engine.rollTo(2);
    assert.equal(position, 0);
    assert.equal(velocity, 0);
    assert.equal(queued.length, 0);
    assert.equal(timers.length, 1);
    assert.equal(timers[0].delay, METAL_ROLL_GRAY_MS);
    timers.shift()?.fn();
    assert.ok(queued.length > 0);
    let peak = 0;
    for (let frame = 0; frame < 80 && queued.length > 0; frame += 1) {
      const batch = queued.splice(0, queued.length);
      now += 16;
      for (const entry of batch) entry.callback(now);
      peak = Math.max(peak, Math.abs(velocity));
    }
    assert.equal(position, 2);
    assert.equal(velocity, 0);
    assert.equal(metalRollDurationMs(2), 440);
    assert.ok(peak > 0);
    assert.ok(peak <= REEL_SPEED_CAP + 1e-6);
  } finally {
    engine.destroy();
    globalThis.requestAnimationFrame = realFrame;
    globalThis.cancelAnimationFrame = realCancel;
    globalThis.setTimeout = realTimeout;
    globalThis.clearTimeout = realClear;
    Object.defineProperty(performance, "now", { configurable: true, value: realNow });
  }
});
