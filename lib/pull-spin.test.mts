import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  COAST_SETTLE_SPEED,
  brakeDecel,
  flywheelAdvance,
  grayGlidePlan,
  modStop,
  nearestEnabledNotch,
  REEL_SPEED_CAP,
} from "@/lib/drum";
import {
  PULL_FREE_SPIN_S,
  PULL_LAUNCH_JITTER,
  PULL_LIGHT_STOP_S,
  PULL_STAGGER_S,
  fitLaunchSpeeds,
  pullBrakeSeconds,
  pullDecel,
  pullDecelForSpeed,
  pullJitteredSpeed,
  randomLitFace,
  pullFrame,
  pullFreeSpinning,
  pullLaunchSpeeds,
  pullLaunchVelocity,
  pullPose,
  pullStopSeconds,
  samePullNotch,
  stillAtMs,
  TEMP_PULL_SAME,
} from "@/lib/pull-spin";

test("every reel launches at the cap", () => {
  const speeds = [0, 1, 2].map((order) => pullLaunchVelocity({ order }));
  assert.deepEqual(speeds, [-REEL_SPEED_CAP, -REEL_SPEED_CAP, -REEL_SPEED_CAP]);
  assert.deepEqual(pullLaunchSpeeds(), [REEL_SPEED_CAP, REEL_SPEED_CAP, REEL_SPEED_CAP]);
});

test("the light brakes stop the reels left to right about 0.4s apart", () => {
  const times = [0, 1, 2].map((order) => pullStopSeconds(order));
  assert.deepEqual(times, [...PULL_LIGHT_STOP_S]);
  const decels = [0, 1, 2].map((order) => pullDecel(order));
  const brakes = [0, 1, 2].map((order) => pullBrakeSeconds(order));
  assert.ok(Math.abs(brakes[0] - 1) < 1e-9);
  assert.ok(Math.abs(brakes[1] - 1.4) < 1e-9);
  assert.ok(Math.abs(brakes[2] - 1.8) < 1e-9);
  assert.ok(Math.abs(decels[0] - REEL_SPEED_CAP / 1) < 1e-9);
  assert.ok(Math.abs(decels[1] - REEL_SPEED_CAP / 1.4) < 1e-9);
  assert.ok(Math.abs(decels[2] - REEL_SPEED_CAP / 1.8) < 1e-9);
  assert.ok(decels[0] > decels[1] && decels[1] > decels[2]);
  assert.equal(stillAtMs(1) - stillAtMs(0), Math.round(PULL_STAGGER_S * 1000));
  assert.equal(stillAtMs(2) - stillAtMs(1), Math.round(PULL_STAGGER_S * 1000));
});

test("launch jitter scales down from the cap and still stops on time", () => {
  assert.equal(PULL_LAUNCH_JITTER, 0.04);
  assert.equal(pullJitteredSpeed(0), REEL_SPEED_CAP);
  assert.equal(pullJitteredSpeed(1), REEL_SPEED_CAP * (1 - PULL_LAUNCH_JITTER));
  assert.ok(pullJitteredSpeed(0.5) < pullJitteredSpeed(0));
  assert.ok(pullJitteredSpeed(1.4) <= REEL_SPEED_CAP);
  for (const order of [0, 1, 2] as const) {
    const speed = pullJitteredSpeed(order / 2);
    const decel = pullDecelForSpeed(speed, order);
    assert.ok(Math.abs(decel - speed / (PULL_LIGHT_STOP_S[order] - PULL_FREE_SPIN_S)) < 1e-9);
    const moving = pullPose(0, order, PULL_FREE_SPIN_S - 0.01, speed);
    assert.equal(moving.velocity, -speed);
    const rest = pullPose(0, order, PULL_LIGHT_STOP_S[order], speed);
    assert.equal(rest.velocity, 0);
    const frame = pullFrame({
      origin: 0,
      order,
      elapsedS: PULL_LIGHT_STOP_S[order],
      count: 8,
      isEnabled: () => true,
      locked: null,
      launchSpeed: speed,
    });
    assert.equal(frame.resting, true);
    assert.equal(frame.velocity, 0);
    assert.equal(frame.position, Math.round(pullPose(0, order, PULL_LIGHT_STOP_S[order], speed).position));
  }
});

test("pulls and flicks stay on the light brake", () => {
  assert.equal(brakeDecel(), 22);
  assert.equal(PULL_FREE_SPIN_S, 1.5);
  assert.deepEqual(
    [0, 1, 2].map((order) => pullDecel(order)),
    [0, 1, 2].map((order) => REEL_SPEED_CAP / (PULL_LIGHT_STOP_S[order] - PULL_FREE_SPIN_S)),
  );
  const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const reel = readFileSync(new URL("../components/reel.tsx", import.meta.url), "utf8");
  assert.equal(machine.includes("BrakeSwitch"), false);
  assert.equal(machine.includes('get("brake")'), false);
  assert.equal(css.includes("brake-switch"), false);
  assert.equal(reel.includes("pullFrame("), true);
  assert.equal(reel.includes("pullOrigin = position"), true);
  assert.equal(reel.includes("freeSpin ? 0 : pullSpin ? pullDecel(pullOrder) : brakeDecel()"), false);
  assert.equal(reel.includes("const decel = brakeDecel();"), true);
  assert.equal(reel.includes("flywheelAdvance("), true);
});

/** Where a full-speed free spin plus the pull brake comes to rest. */
function pullRest(order: number): number {
  const speed = REEL_SPEED_CAP;
  const coast = speed * PULL_FREE_SPIN_S;
  const brake = (speed * speed) / (2 * pullDecel(order));
  return -(coast + brake);
}

function coastPull(order: number, isEnabled: (index: number) => boolean, count: number) {
  const dt = 1 / 60;
  let position = 0;
  let velocity = pullLaunchVelocity({ order });
  const direction = Math.sign(velocity);
  let glideTarget: number | null = null;
  let chosen: number | null = null;
  let elapsed = 0;
  let settleAt = 0;
  let stoppedAt = 0;
  let brakeEntry = false;
  let furthest = 0;
  while (elapsed < 4 && velocity !== 0) {
    const free = pullFreeSpinning(elapsed);
    const decel = free ? 0 : pullDecel(order);
    const before = velocity;
    const glide = grayGlidePlan({
      position,
      velocity,
      decel,
      count,
      isEnabled,
      locked: glideTarget,
    });
    if (chosen === null && glide.target !== null) chosen = glide.target;
    glideTarget = glide.fallback ? null : glide.target;
    const applied = glide.fallback ? decel : glide.decel;
    const step = flywheelAdvance(position, velocity, dt, applied);
    if (free) {
      assert.equal(glideTarget, null);
      assert.ok(Math.abs(step.velocity - before) < 1e-9);
      assert.ok(Math.abs(Math.abs(step.velocity) - REEL_SPEED_CAP) < 1e-9);
      assert.ok(Math.abs(step.position - (position + before * dt)) < 1e-9);
    }
    if (!free && pullFreeSpinning(elapsed - dt)) {
      const drop = Math.abs(before) - Math.abs(step.velocity);
      assert.ok(Math.abs(Math.abs(before) - REEL_SPEED_CAP) < 1e-9);
      assert.ok(Math.abs(drop - applied * dt) < 1e-6);
      brakeEntry = true;
    }
    assert.ok(step.velocity === 0 || Math.sign(step.velocity) === direction);
    assert.ok(Math.abs(step.velocity) <= Math.abs(before) + 1e-9);
    if ((step.position - furthest) * direction > 0) furthest = step.position;
    position = step.position;
    velocity = step.velocity;
    elapsed += dt;
    if (settleAt === 0 && Math.abs(velocity) < COAST_SETTLE_SPEED) settleAt = elapsed;
    stoppedAt = elapsed;
  }
  return { position, velocity, settleAt, stoppedAt, glideTarget, chosen, brakeEntry, furthest, direction };
}

test("a pull free-spins at the cap for 1.5s, then brakes onto its stop", () => {
  assert.equal(pullFreeSpinning(1.5 - 1e-9), true);
  assert.equal(pullFreeSpinning(PULL_FREE_SPIN_S), false);
  const count = 120;
  for (const order of [0, 1, 2] as const) {
    const run = coastPull(order, () => true, count);
    const rest = pullRest(order);
    assert.equal(run.brakeEntry, true);
    assert.ok(Math.abs(run.settleAt - PULL_LIGHT_STOP_S[order]) < 0.05, `reel ${order} settled at ${run.settleAt}`);
    assert.ok(Math.abs(run.stoppedAt - PULL_LIGHT_STOP_S[order]) < 0.05, `reel ${order} stopped at ${run.stoppedAt}`);
    assert.equal(run.velocity, 0);
    const frame = REEL_SPEED_CAP / 60;
    assert.ok(Math.abs(run.position - rest) <= frame + 1e-6, `reel ${order} rested at ${run.position}, expected ${rest}`);
    const land = nearestEnabledNotch(run.position, count, () => true);
    assert.equal(land, Math.round(rest));
    assert.ok((rest - run.furthest) * run.direction >= -(REEL_SPEED_CAP / 60) - 1e-6);
  }
});

test("a gray pull still lands on the lit face inside the brake, without passing it", () => {
  const count = 120;
  for (const order of [0, 1, 2] as const) {
    const rest = Math.round(pullRest(order));
    const blocked = new Set([rest - 1, rest, rest + 1].map((index) => modStop(index, count)));
    const enabled = (index: number) => !blocked.has(modStop(index, count));
    const run = coastPull(order, enabled, count);
    assert.equal(run.brakeEntry, true);
    assert.ok(run.chosen !== null);
    const target = run.chosen ?? rest;
    assert.equal(enabled(target), true);
    assert.ok((target - run.furthest) * run.direction >= -1e-6);
    const land = nearestEnabledNotch(run.position, count, enabled);
    assert.equal(land, target);
    assert.ok(Math.abs(run.position - land) < 0.5);
    assert.equal(run.velocity, 0);

    let elapsed = 0;
    let cursor = 0;
    let locked: number | null = null;
    let restingAt = -1;
    let crossing = 0;
    const frames = [16.7, 25, 90, 22];
    let pose = { position: 0, velocity: pullLaunchVelocity({ order }), resting: false };
    while (elapsed < 6 && !pose.resting) {
      const dt = frames[cursor % frames.length] / 1000;
      cursor += 1;
      elapsed += dt;
      const frame = pullFrame({ origin: 0, order, elapsedS: elapsed, count, isEnabled: enabled, locked });
      locked = frame.locked;
      assert.equal(frame.resting, elapsed >= PULL_LIGHT_STOP_S[order]);
      assert.ok(frame.velocity === 0 || frame.velocity < 0);
      if (locked !== null) {
        const overshoot = (frame.position - locked) * Math.sign(pullLaunchVelocity({ order }));
        assert.ok(overshoot <= 0.07 + 1e-6);
      }
      if (frame.resting) {
        restingAt = elapsed;
        crossing = dt;
      }
      pose = frame;
    }
    assert.ok(locked !== null);
    assert.equal(pose.resting, true);
    assert.equal(pose.position, locked);
    assert.equal(pose.velocity, 0);
    assert.ok(restingAt + 1e-9 >= PULL_LIGHT_STOP_S[order]);
    assert.ok(restingAt - PULL_LIGHT_STOP_S[order] <= Math.max(0.05, crossing) + 1e-9);
  }
});

test("uneven frames still stop a pull at 2.5, 2.9, and 3.3", () => {
  const frames = [16.7, 25, 16.7, 90, 25, 22, 16.7, 25];
  for (const order of [0, 1, 2] as const) {
    let elapsed = 0;
    let cursor = 0;
    let locked: number | null = null;
    let stoppedAt = -1;
    let previousSpeed = REEL_SPEED_CAP;
    let crossedHandoff = false;
    while (elapsed < 4) {
      const dt = frames[cursor % frames.length] / 1000;
      cursor += 1;
      const before = elapsed;
      elapsed += dt;
      const frame = pullFrame({
        origin: 0,
        order,
        elapsedS: elapsed,
        count: 120,
        isEnabled: () => true,
        locked,
      });
      locked = frame.locked;
      const pose = pullPose(0, order, Math.min(elapsed, PULL_LIGHT_STOP_S[order]));
      const notch = Math.round(pullRest(order));
      if (frame.resting) {
        assert.equal(frame.velocity, 0);
        assert.equal(frame.position, notch);
      } else {
        assert.equal(frame.resting, false);
        assert.ok(elapsed < PULL_LIGHT_STOP_S[order]);
        assert.ok(Math.abs(frame.position - pose.position) < 1e-6);
        assert.ok(Math.abs(frame.velocity - pose.velocity) < 1e-6);
      }
      if (pullFreeSpinning(elapsed)) {
        assert.ok(Math.abs(Math.abs(frame.velocity) - REEL_SPEED_CAP) < 1e-9);
        assert.ok(Math.abs(frame.position - -REEL_SPEED_CAP * elapsed) < 1e-9);
      }
      if (!pullFreeSpinning(elapsed) && pullFreeSpinning(before)) {
        const intoBrake = elapsed - PULL_FREE_SPIN_S;
        const expected = Math.max(0, REEL_SPEED_CAP - pullDecel(order) * intoBrake);
        assert.ok(Math.abs(Math.abs(frame.velocity) - expected) < 1e-6);
        crossedHandoff = true;
      }
      assert.ok(frame.velocity === 0 || frame.velocity < 0);
      assert.ok(Math.abs(frame.velocity) <= previousSpeed + 1e-6);
      previousSpeed = Math.abs(frame.velocity);
      if (frame.resting) {
        stoppedAt = elapsed;
        const slack = Math.max(0.05, dt);
        assert.ok(stoppedAt + 1e-9 >= PULL_LIGHT_STOP_S[order]);
        assert.ok(stoppedAt - PULL_LIGHT_STOP_S[order] <= slack + 1e-9);
        break;
      }
    }
    assert.equal(crossedHandoff, true);
    assert.ok(
      Math.abs(stoppedAt - PULL_LIGHT_STOP_S[order]) <= 0.05,
      `reel ${order} stopped at ${stoppedAt}`,
    );
    assert.ok(Math.abs(pullPose(0, order, PULL_LIGHT_STOP_S[order]).velocity) < 1e-9);
    assert.ok(Math.abs(pullPose(0, order, stoppedAt).position - pullRest(order)) < 1e-6);
  }
  const hitch = pullPose(0, 0, 0.09);
  assert.ok(Math.abs(hitch.position - -REEL_SPEED_CAP * 0.09) < 1e-9);
  assert.ok(Math.abs(hitch.position) > REEL_SPEED_CAP / 60 + 0.5);
});

test("a pull is still braking 40ms before the stop, then rests on its face", () => {
  const count = 120;
  for (const order of [0, 1, 2] as const) {
    const stop = PULL_LIGHT_STOP_S[order];
    const notch = Math.round(pullRest(order));
    const early = pullFrame({
      origin: 0,
      order,
      elapsedS: stop - 0.04,
      count,
      isEnabled: () => true,
      locked: null,
    });
    assert.equal(early.resting, false);
    assert.ok(Math.abs(early.velocity) > 0.2);
    const rest = pullFrame({
      origin: 0,
      order,
      elapsedS: stop,
      count,
      isEnabled: () => true,
      locked: null,
    });
    assert.equal(rest.resting, true);
    assert.equal(rest.velocity, 0);
    assert.equal(rest.position, notch);
  }
});

test("throttled frames still rest within one frame and never stall", () => {
  const patterns = [
    [16.7, 25, 24, 45, 90, 121],
    [55, 80, 120, 180, 262],
  ];
  const count = 120;
  for (const frames of patterns) {
    for (const order of [0, 1, 2] as const) {
      let elapsed = 0;
      let cursor = 0;
      let locked: number | null = null;
      let previous: { position: number; velocity: number; resting: boolean } | null = null;
      let restingAt = -1;
      let crossing = 0;
      while (elapsed < 8) {
        const dt = frames[cursor % frames.length] / 1000;
        cursor += 1;
        elapsed += dt;
        const frame = pullFrame({
          origin: 0,
          order,
          elapsedS: elapsed,
          count,
          isEnabled: () => true,
          locked,
        });
        locked = frame.locked;
        if (previous && !previous.resting && !frame.resting && Math.abs(previous.velocity) > 0.05) {
          assert.ok(Math.abs(frame.position - previous.position) > 1e-4);
        }
        assert.ok(frame.velocity === 0 || frame.velocity < 0);
        assert.ok(!frame.resting || elapsed + 1e-9 >= PULL_LIGHT_STOP_S[order]);
        previous = frame;
        if (frame.resting) {
          restingAt = elapsed;
          crossing = dt;
          break;
        }
      }
      const notch = Math.round(pullRest(order));
      assert.equal(previous?.position, notch);
      assert.equal(previous?.velocity, 0);
      assert.ok(restingAt + 1e-9 >= PULL_LIGHT_STOP_S[order]);
      assert.ok(restingAt - PULL_LIGHT_STOP_S[order] <= Math.max(0.05, crossing) + 1e-9);
    }
  }
});

test("an over-cap launch lowers every reel by the same overshoot", () => {
  const speeds = fitLaunchSpeeds([16, 19.2, 24.4], [20, 20, 20]);
  assert.ok(Math.abs(speeds[0] - 11.6) < 1e-9);
  assert.ok(Math.abs(speeds[1] - 14.8) < 1e-9);
  assert.equal(speeds[2], 20);
  assert.ok(Math.abs(speeds[1] - speeds[0] - 3.2) < 1e-9);
  assert.ok(Math.abs(speeds[2] - speeds[1] - 5.2) < 1e-9);
});

test("Same lands on the start face across the jitter range, including a gray face", () => {
  const counts = [5, 8, 16];
  const origins = [0, 3, 3.4, 7.8];
  for (const count of counts) {
    for (const origin of origins) {
      for (const order of [0, 1, 2] as const) {
        for (const unit of [0, 0.5, 1]) {
          const speed = pullJitteredSpeed(unit);
          const face = modStop(Math.round(origin), count);
          const gray = (index: number) => modStop(index, count) !== face;
          for (const isEnabled of [() => true, gray]) {
            let previous: { position: number; elapsed: number } | null = null;
            let rested = false;
            const dt = 1 / 60;
            for (let step = 0; step <= Math.ceil((PULL_LIGHT_STOP_S[order] + 0.05) / dt); step += 1) {
              const elapsed = Math.min(PULL_LIGHT_STOP_S[order], step * dt);
              const frame = pullFrame({
                origin,
                order,
                elapsedS: elapsed,
                count,
                isEnabled,
                locked: null,
                launchSpeed: speed,
                targetFace: face,
              });
              if (elapsed + 1e-9 < PULL_FREE_SPIN_S) {
                const pose = pullPose(origin, order, elapsed, speed);
                assert.ok(Math.abs(frame.position - pose.position) < 1e-6, `free spin drifted at ${elapsed}`);
                assert.ok(Math.abs(frame.velocity - pose.velocity) < 1e-6);
              }
              if (previous) {
                const stepDt = elapsed - previous.elapsed;
                assert.ok(frame.position <= previous.position + 1e-4);
                assert.ok(
                  previous.position - frame.position <= speed * stepDt + 0.2,
                  `same pull jumped ${previous.position - frame.position} at ${elapsed} count ${count} order ${order}`,
                );
              }
              assert.ok(frame.velocity === 0 || frame.velocity < 0);
              if (frame.resting || elapsed >= PULL_LIGHT_STOP_S[order] - 1e-9) {
                assert.equal(frame.resting, true);
                assert.equal(frame.velocity, 0);
                assert.equal(modStop(frame.position, count), face);
                assert.equal(frame.position, samePullNotch({ origin, order, count, launchSpeed: speed, face }));
                rested = true;
                break;
              }
              previous = { position: frame.position, elapsed };
            }
            assert.equal(rested, true);
          }
        }
      }
    }
  }
});

test("Same rests at 2.5, 2.9, and 3.3s across the jitter range", () => {
  const starts = [
    { name: "Au", origin: 0, count: 5, order: 0 as const, gray: false },
    { name: "1oz", origin: 12, count: 16, order: 1 as const, gray: false },
    { name: "x1", origin: 0, count: 8, order: 2 as const, gray: false },
    { name: "x20", origin: 4, count: 8, order: 2 as const, gray: true },
  ];
  for (const start of starts) {
    for (const unit of [0, 0.5, 1]) {
      const speed = pullJitteredSpeed(unit);
      const face = modStop(Math.round(start.origin), start.count);
      const isEnabled = (index: number) => !start.gray || modStop(index, start.count) !== face;
      const stop = PULL_LIGHT_STOP_S[start.order];
      let rollEnd: number | null = null;
      let restAt: number | null = null;
      let topSpeed = 0;
      const dt = 1 / 120;
      let previous: { position: number; elapsed: number } | null = null;
      for (let elapsed = 0; elapsed <= stop + dt; elapsed += dt) {
        const frame = pullFrame({
          origin: start.origin,
          order: start.order,
          elapsedS: elapsed,
          count: start.count,
          isEnabled,
          locked: null,
          launchSpeed: speed,
          targetFace: face,
        });
        topSpeed = Math.max(topSpeed, Math.abs(frame.velocity));
        if (elapsed + 1e-9 < PULL_FREE_SPIN_S) {
          const pose = pullPose(start.origin, start.order, elapsed, speed);
          assert.ok(Math.abs(frame.position - pose.position) < 1e-6);
          assert.ok(Math.abs(frame.velocity - pose.velocity) < 1e-6);
        }
        if (rollEnd === null && elapsed > PULL_FREE_SPIN_S && Math.abs(frame.velocity) <= 1.2) rollEnd = elapsed;
        if (previous) {
          assert.ok(frame.position <= previous.position + 1e-4);
          assert.ok(previous.position - frame.position <= speed * (elapsed - previous.elapsed) + 0.05);
        }
        assert.ok(frame.velocity <= 1e-6);
        if (frame.resting && restAt === null) {
          restAt = elapsed;
          assert.equal(frame.velocity, 0);
          assert.equal(modStop(frame.position, start.count), face);
        }
        previous = { position: frame.position, elapsed };
      }
      assert.ok(restAt !== null, `${start.name} never rested`);
      assert.ok(
        Math.abs((restAt ?? 0) - stop) <= 0.02,
        `${start.name} rested at ${restAt}, expected ${stop}`,
      );
      assert.ok(rollEnd !== null, `${start.name} never left the roll`);
      assert.ok(
        stop - (rollEnd ?? 0) <= 0.13,
        `${start.name} stopped rolling at ${rollEnd}, stop is ${stop}`,
      );
      assert.ok(topSpeed <= speed + 0.05, `${start.name} sped up to ${topSpeed}`);
    }
  }
});

test("Random still lets the brake and the jitter choose the face, and a gray stop rolls to a lit one", () => {
  for (const order of [0, 1, 2] as const) {
    for (const unit of [0, 1]) {
      const speed = pullJitteredSpeed(unit);
      const natural = Math.round(pullPose(0, order, PULL_LIGHT_STOP_S[order], speed).position);
      const open = pullFrame({
        origin: 0,
        order,
        elapsedS: PULL_LIGHT_STOP_S[order],
        count: 16,
        isEnabled: () => true,
        locked: null,
        launchSpeed: speed,
      });
      assert.equal(open.position, natural);
      assert.equal(open.velocity, 0);
      const blocked = new Set([natural - 1, natural, natural + 1].map((index) => modStop(index, 16)));
      const enabled = (index: number) => !blocked.has(modStop(index, 16));
      const gray = pullFrame({
        origin: 0,
        order,
        elapsedS: PULL_LIGHT_STOP_S[order],
        count: 16,
        isEnabled: enabled,
        locked: null,
        launchSpeed: speed,
      });
      assert.equal(gray.resting, true);
      assert.equal(enabled(gray.position), true);
      assert.notEqual(modStop(gray.position, 16), modStop(natural, 16));
    }
  }
});

test("the Same toggle starts on every full load and is not stored", () => {
  assert.equal(TEMP_PULL_SAME, true);
  const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const reel = readFileSync(new URL("../components/reel.tsx", import.meta.url), "utf8");
  assert.match(machine, /const \[pullSame, setPullSame\] = useState\(true\)/);
  assert.match(machine, /TEMP_PULL_SAME && pullSame/);
  assert.match(machine, /className="scrap-same"/);
  assert.match(machine, /pullSame \? "Pull lever: Keep same" : "Pull lever: Random"/);
  const dock = machine.slice(machine.indexOf('className="scrap-dock"'), machine.indexOf("<AssayDialog"));
  assert.ok(dock.indexOf('className="scrap-clear"') < dock.indexOf('className="scrap-same"'));
  assert.equal(machine.includes("localStorage"), false);
  assert.equal(machine.includes("sessionStorage"), false);
  const visible = machine.slice(machine.indexOf("visibilitychange"), machine.indexOf("visibilitychange") + 500);
  assert.equal(visible.includes("pullSame"), false);
  assert.match(css, /\.scrap-clear,\s*\.scrap-same \{[^}]*font-size:\s*12px/);
  assert.match(reel, /pullTargetFace = \(pullHoldGuest \|\| options\.pullSame\?\.\(\)\)/);
  assert.match(reel, /targetFace: pullTargetFace/);
  assert.match(reel, /randomLitFace\(core, options\.isEnabled, roll\(\)\)/);
  assert.equal(reel.includes("pointerUp"), true);
  const finger = reel.slice(reel.indexOf("pointerUp("), reel.indexOf("step(direction)"));
  assert.equal(finger.includes("pullSame"), false);
  assert.equal(finger.includes("targetFace"), false);
  const atLever = reel.indexOf("lever(order)");
  const lever = reel.slice(atLever, reel.indexOf("hapticClick()", atLever));
  assert.equal(lever.includes("guest"), false);
});

test("a random lever target is uniform over the lit faces", () => {
  function mulberry32(seed: number) {
    let state = seed;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let mix = Math.imul(state ^ (state >>> 15), 1 | state);
      mix = (mix + Math.imul(mix ^ (mix >>> 7), 61 | mix)) ^ mix;
      return ((mix ^ (mix >>> 14)) >>> 0) / 4294967296;
    };
  }
  const reels = [
    { count: 5, gray: new Set<number>() },
    { count: 16, gray: new Set<number>([1, 4]) },
    { count: 8, gray: new Set<number>([3, 7]) },
  ];
  for (const reel of reels) {
    const enabled = (index: number) => !reel.gray.has(index);
    const lit = Array.from({ length: reel.count }, (_, index) => index).filter(enabled);
    const hits = new Map<number, number>();
    const random = mulberry32(0x5eed + reel.count);
    const pulls = 4000;
    for (let pull = 0; pull < pulls; pull += 1) {
      const face = randomLitFace(reel.count, enabled, random());
      assert.equal(reel.gray.has(face), false);
      assert.equal(lit.includes(face), true);
      hits.set(face, (hits.get(face) ?? 0) + 1);
    }
    const expected = pulls / lit.length;
    for (const face of lit) {
      const count = hits.get(face) ?? 0;
      assert.ok(
        Math.abs(count - expected) <= expected * 0.2,
        `face ${face} of ${reel.count} landed ${count} times, expected about ${expected}`,
      );
    }
    for (const face of reel.gray) assert.equal(hits.get(face) ?? 0, 0);
  }
});

test("different caps scale the set by the largest overshoot ratio", () => {
  const speeds = fitLaunchSpeeds([12, 15.2, 18.4], [10, 20, 22]);
  assert.ok(Math.abs(speeds[0] - 10) < 1e-9);
  assert.ok(speeds[1] <= 20 && speeds[2] <= 22);
  const gap = speeds[1] - speeds[0];
  assert.ok(Math.abs(speeds[2] - speeds[1] - gap) < 1e-9);
  assert.ok(gap > 0);
});
