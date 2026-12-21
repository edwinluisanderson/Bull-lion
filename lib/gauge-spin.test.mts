import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { createReelEngine } from "@/components/reel";
import { REEL_SPEED_CAP } from "@/lib/drum";
import { METAL_CATALOG } from "@/lib/metals";
import { WEIGHT_DIAL_MIN_DEG } from "@/lib/weight-dial";
import {
  freeSpinDisplayAngle,
  freeSpinNeedleAngle,
  gaugeFaceAngle,
  reelNeedleFreeSpin,
  type GaugeFace,
  type ReelSpinFrame,
} from "@/lib/gauge-spin";

const GAUGES: { name: string; face: GaugeFace; count: number }[] = [
  { name: "metal", face: "segment", count: METAL_CATALOG.length },
  { name: "weight", face: "index", count: 16 },
  { name: "stack", face: "index", count: 9 },
];

test("numbers getting bigger turn every gauge clockwise, and smaller numbers turn it back", () => {
  for (const gauge of GAUGES) {
    const rising = [1.1, 1.45, 1.9, 2.4, 2.85];
    let previous = freeSpinNeedleAngle(rising[0]!, gauge.count, gauge.face);
    for (const position of rising.slice(1)) {
      const angle = freeSpinNeedleAngle(position, gauge.count, gauge.face);
      assert.ok(angle > previous, `${gauge.name} clockwise ${previous} then ${angle}`);
      previous = angle;
    }
    const falling = [4.8, 4.35, 3.9, 3.4, 2.9];
    previous = freeSpinNeedleAngle(falling[0]!, gauge.count, gauge.face);
    for (const position of falling.slice(1)) {
      const angle = freeSpinNeedleAngle(position, gauge.count, gauge.face);
      assert.ok(angle < previous, `${gauge.name} counterclockwise ${previous} then ${angle}`);
      previous = angle;
    }
  }
});

test("a free spin eases onto the landing stop on every gauge", () => {
  for (const gauge of GAUGES) {
    const landing = 3;
    const stop = gaugeFaceAngle(landing, gauge.count, gauge.face);
    const fromAbove = [3.8, 3.55, 3.25, 3.08, 3];
    let previous = freeSpinNeedleAngle(fromAbove[0]!, gauge.count, gauge.face);
    for (const position of fromAbove.slice(1)) {
      const angle = freeSpinNeedleAngle(position, gauge.count, gauge.face);
      assert.ok(angle < previous && angle >= stop - 1e-6, `${gauge.name} settle down ${angle}`);
      previous = angle;
    }
    assert.ok(Math.abs(freeSpinDisplayAngle(landing, gauge.count, gauge.face) - stop) < 1e-6);

    const fromBelow = [2.15, 2.4, 2.7, 2.92, 3];
    previous = freeSpinNeedleAngle(fromBelow[0]!, gauge.count, gauge.face);
    for (const position of fromBelow.slice(1)) {
      const angle = freeSpinNeedleAngle(position, gauge.count, gauge.face);
      assert.ok(angle > previous && angle <= stop + 1e-6, `${gauge.name} settle up ${angle}`);
      previous = angle;
    }
    assert.ok(Math.abs(previous - stop) < 1e-6);

    const shown = freeSpinDisplayAngle(landing + gauge.count, gauge.count, gauge.face);
    assert.ok(Math.abs(shown - stop) < 1e-6, `${gauge.name} a later revolution lands on the same stop`);
    assert.ok(shown >= WEIGHT_DIAL_MIN_DEG && shown < WEIGHT_DIAL_MIN_DEG + 360);
  }
});

test("only a flick, a finger brake, or a handle pull frees the needle", () => {
  assert.equal(reelNeedleFreeSpin({ phase: "coast", braking: false }), true);
  assert.equal(reelNeedleFreeSpin({ phase: "drag", braking: true }), true);
  assert.equal(reelNeedleFreeSpin({ phase: "drag", braking: false }), false);
  assert.equal(reelNeedleFreeSpin({ phase: "idle", braking: false }), false);
  assert.equal(reelNeedleFreeSpin({ phase: "snap", braking: false }), false);
  assert.equal(reelNeedleFreeSpin({ phase: "script", braking: false }), false);

  const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
  const reel = readFileSync(new URL("../components/reel.tsx", import.meta.url), "utf8");
  assert.match(reel, /reelNeedleFreeSpin\(\{ phase, braking: fingerBraking \}\)/);
  assert.match(machine, /spin=\{reelSpin\[0\]\}/);
  assert.match(machine, /spin=\{reelSpin\[1\]\}/);
  assert.match(machine, /spin=\{reelSpin\[2\]\}/);
  assert.match(machine, /onFreeSpin=\{onMetalSpin\}/);
  assert.match(machine, /onFreeSpin=\{onWeightSpin\}/);
  assert.match(machine, /onFreeSpin=\{onCountSpin\}/);
  assert.match(machine, /index=\{metalIndex\}/);
  assert.match(machine, /index=\{countIndex\}/);
});

test("a flick and a lever free-spin the needle, and a slow drag does not", () => {
  const queued: FrameRequestCallback[] = [];
  const realFrame = globalThis.requestAnimationFrame;
  const realCancel = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = (callback: FrameRequestCallback) => {
    queued.push(callback);
    return queued.length;
  };
  globalThis.cancelAnimationFrame = () => {
    queued.length = 0;
  };
  const flush = (frames: number) => {
    let now = 5_000;
    for (let frame = 0; frame < frames; frame += 1) {
      const batch = queued.splice(0, queued.length);
      now += 16;
      for (const callback of batch) callback(now);
    }
  };
  try {
    const slow: ReelSpinFrame[] = [];
    const dragged = createReelEngine({
      initialIndex: 2,
      setKinetics() {},
      getCount: () => 9,
      onIndex() {},
      onMotion() {},
      onFreeSpin(frame) {
        slow.push(frame);
      },
      isReduced: () => false,
      isEnabled: () => true,
      getStretch: () => null,
      onPieces() {},
      onStretchFrame() {},
      onGuest() {},
      alternatePullStops: () => false,
      speedCap: REEL_SPEED_CAP,
    });
    dragged.pointerDown(400, 1_000);
    for (let step = 1; step <= 6; step += 1) {
      dragged.pointerMove(400 + step * 8, 1_000 + step * 80);
    }
    assert.equal(
      slow.some((frame) => frame.active),
      false,
      "a slow drag keeps the needle on the stops",
    );
    dragged.destroy();

    const flick: ReelSpinFrame[] = [];
    const flung = createReelEngine({
      initialIndex: 2,
      setKinetics() {},
      getCount: () => 9,
      onIndex() {},
      onMotion() {},
      onFreeSpin(frame) {
        flick.push(frame);
      },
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
    flung.pointerDown(200, 2_000);
    flung.pointerMove(80, 2_030);
    flung.pointerUp(80, 2_050);
    flush(6);
    const moving = flick.filter((frame) => frame.active);
    assert.ok(moving.length >= 2, "a flick reports a free spin");
    assert.ok(moving[moving.length - 1]!.position > moving[0]!.position, "finger up makes the numbers bigger");
    const clockwise = moving.map((frame) => freeSpinNeedleAngle(frame.position, frame.count, "index"));
    for (let index = 1; index < clockwise.length; index += 1) {
      assert.ok(clockwise[index]! >= clockwise[index - 1]! - 1e-6);
    }
    flung.destroy();

    const pull: ReelSpinFrame[] = [];
    const lever = createReelEngine({
      initialIndex: 4,
      setKinetics() {},
      getCount: () => 9,
      onIndex() {},
      onMotion() {},
      onFreeSpin(frame) {
        pull.push(frame);
      },
      isReduced: () => false,
      isEnabled: () => true,
      getStretch: () => null,
      onPieces() {},
      onStretchFrame() {},
      onGuest() {},
      alternatePullStops: () => false,
      speedCap: REEL_SPEED_CAP,
      pullRandom: () => 0,
    });
    lever.lever(1);
    flush(6);
    const spun = pull.filter((frame) => frame.active);
    assert.ok(spun.length >= 2, "a handle pull free-spins the needle");
    assert.ok(spun[spun.length - 1]!.position < spun[0]!.position, "the handle pulls the reel toward smaller numbers");
    const counter = spun.map((frame) => freeSpinNeedleAngle(frame.position, frame.count, "segment"));
    for (let index = 1; index < counter.length; index += 1) {
      assert.ok(counter[index]! <= counter[index - 1]! + 1e-6);
    }
    lever.destroy();
    assert.equal(pull.at(-1)?.active, false);
  } finally {
    globalThis.requestAnimationFrame = realFrame;
    globalThis.cancelAnimationFrame = realCancel;
  }
});
