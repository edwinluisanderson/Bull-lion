import assert from "node:assert/strict";
import test from "node:test";

import { createReelEngine } from "@/components/reel";
import { REEL_SPEED_CAP } from "@/lib/drum";
import {
  FLICK_REFERENCE_FACE_PX,
  flickReleaseVelocity,
  flickSettleLine,
  slowDragThumbRoll,
} from "@/lib/flick-physics";
import { REEL_ITEM_HEIGHT } from "@/lib/metals";
import { resetReelTune } from "@/lib/reel-tune";

/** Metal, Weight, and Count. The gesture must not depend on which reel it is. */
const REELS = [
  { name: "metal", count: 5 },
  { name: "weight", count: 9 },
  { name: "count", count: 16 },
] as const;

type Clocked = {
  engine: ReturnType<typeof createReelEngine>;
  read: () => { position: number; velocity: number };
  pump: (ms: number) => void;
  restore: () => void;
};

function clocked(count: number, isEnabled?: (index: number) => boolean): Clocked {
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
    isEnabled: isEnabled ?? (() => true),
    getStretch: () => null,
    onPieces() {},
    onStretchFrame() {},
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

function faceOf(position: number, count: number): number {
  return ((Math.round(position) % count) + count) % count;
}

/** Slow one-way drag. `px` over `stepMs` stays under the flick line. */
function dragBy(reel: Clocked, px: number, stepMs: number, steps: number, time: number, y: number) {
  for (let step = 1; step <= steps; step += 1) {
    time += stepMs;
    y += px / steps;
    reel.engine.pointerMove(y, time);
    reel.pump(stepMs);
  }
  return { time, y };
}

function untilStill(reel: Clocked, frames = 400) {
  const trace: { position: number; velocity: number }[] = [];
  for (
    let frame = 0;
    frame < frames &&
    (reel.read().velocity !== 0 || Math.abs(reel.read().position - Math.round(reel.read().position)) > 1e-4);
    frame += 1
  ) {
    reel.pump(16);
    trace.push(reel.read());
  }
  return trace;
}

test("a thumb roll is a short fast tail after a slow body, and a real flick is not", () => {
  resetReelTune(null);
  assert.equal(flickSettleLine(), 2.2);
  const slow = (extra: { t: number; y: number }[] = []) => {
    const samples: { t: number; y: number }[] = [{ t: 0, y: 0 }];
    for (let step = 1; step <= 12; step += 1) samples.push({ t: step * 50, y: step * 6 });
    return samples.concat(extra);
  };
  const rolled = slow([{ t: 12 * 50 + 16, y: 12 * 6 + (2.3 * 86 * 16) / 1000 }]);
  assert.ok(Math.abs(flickReleaseVelocity(rolled)) < flickSettleLine(), "the short stroke settles and does not clear the flick line");
  assert.equal(slowDragThumbRoll(rolled), false);

  const heldShort = slow([
    { t: 12 * 50 + 16, y: 12 * 6 + 12 },
    { t: 12 * 50 + 16 + 70, y: 12 * 6 + 12 },
  ]);
  assert.ok(Math.abs(flickReleaseVelocity(heldShort)) < flickSettleLine(), "a 70ms pause on a short stroke settles");
  assert.equal(slowDragThumbRoll(heldShort), false, "heldFor just under 80ms is still a roll");

  const flick = Array.from({ length: 6 }, (_, index) => ({ t: index * 16, y: index * 40 }));
  assert.ok(Math.abs(flickReleaseVelocity(flick)) > 2);
  assert.equal(slowDragThumbRoll(flick), false, "a long fast stroke is a flick");

  const flickThenRoll = [
    ...flick,
    { t: flick[flick.length - 1].t + 8, y: flick[flick.length - 1].y + 8 },
  ];
  assert.equal(slowDragThumbRoll(flickThenRoll), false, "a flick that ends with a few extra pixels still flicks");

  const lateLift = [...flick, { t: flick[flick.length - 1].t + 55, y: flick[flick.length - 1].y }];
  assert.equal(slowDragThumbRoll(lateLift), false, "a 55ms late lift of a real flick still flicks");

  const onlyTail = [
    { t: 0, y: 0 },
    { t: 16, y: 15 },
    { t: 32, y: 30 },
  ];
  assert.equal(slowDragThumbRoll(onlyTail), false, "a gesture that is only the tail is a short flick");

  const longTail = slow([{ t: 12 * 50 + 16, y: 12 * 6 + FLICK_REFERENCE_FACE_PX * 0.7 }]);
  assert.equal(slowDragThumbRoll(longTail), false, "a tail longer than a short stroke is a flick");
  assert.equal(slowDragThumbRoll([]), false);
  assert.equal(slowDragThumbRoll(slow()), false, "a slow drag with no fast tail does not roll");
});

test("a finger held past 300ms stays where it was dragged on every reel", () => {
  resetReelTune(null);
  for (const reelSpec of REELS) {
    for (const dir of [1, -1] as const) {
      const reel = clocked(reelSpec.count);
      try {
        let y = 400;
        let time = 8_000;
        reel.engine.pointerDown(y, time, 0, 258);
        const moved = dragBy(reel, dir * 120, 50, 24, time, y);
        time = moved.time;
        y = moved.y;
        const placed = reel.read().position;
        assert.ok(Math.abs(Math.abs(4 - placed) - 120 / REEL_ITEM_HEIGHT) < 0.02, `${reelSpec.name} follow ${placed}`);
        assert.ok(Math.abs(placed - Math.round(placed)) > 0.2, `${reelSpec.name} already centered at ${placed}`);
        for (let frame = 0; frame < 32; frame += 1) {
          time += 16;
          reel.engine.pointerMove(y, time);
          reel.pump(16);
          assert.ok(
            Math.abs(reel.read().position - placed) < 1e-3,
            `${reelSpec.name} dir ${dir} snapped while the finger was down, at ${reel.read().position}`,
          );
          assert.equal(reel.read().velocity, 0, `${reelSpec.name} tugged while held`);
        }
      } finally {
        reel.restore();
      }
    }
  }
});

test("a slow lineup glides to the nearest stop over several frames and never jumps", () => {
  resetReelTune(null);
  const traces: number[][] = [];
  for (const reelSpec of REELS) {
    const reel = clocked(reelSpec.count);
    try {
      const y = 400;
      const time = 8_000;
      reel.engine.pointerDown(y, time, 0, 258);
      const moved = dragBy(reel, 120, 50, 24, time, y);
      const placed = reel.read().position;
      const notch = 3;
      assert.ok(placed > 2.5 && placed < 2.75, `${reelSpec.name} lined up at ${placed}`);
      reel.engine.pointerUp(moved.y, moved.time + 16);
      const atLift = reel.read();
      assert.ok(Math.abs(atLift.position - placed) < 1e-6, `${reelSpec.name} teleported on the lift`);
      assert.ok(Math.abs(atLift.position - notch) > 0.2, `${reelSpec.name} was already on the stop`);
      reel.pump(16);
      const trace = [reel.read(), ...untilStill(reel)];
      assert.ok(trace.length >= 3, `${reelSpec.name} arrived in ${trace.length} frames`);
      const first = trace[0];
      assert.ok(first.position > placed && first.position < notch, `${reelSpec.name} first frame jumped to ${first.position}`);
      assert.ok(Math.abs(first.position - placed) < 0.2, `${reelSpec.name} first step was ${first.position - placed}`);
      let previous = placed;
      for (const frame of trace) {
        assert.ok(frame.position + 1e-6 >= previous, `${reelSpec.name} left the ease ${previous} -> ${frame.position}`);
        assert.ok(frame.position <= notch + 1e-4, `${reelSpec.name} passed the stop at ${frame.position}`);
        previous = frame.position;
      }
      const landed = reel.read();
      assert.equal(landed.velocity, 0, `${reelSpec.name} still moving`);
      assert.ok(Math.abs(landed.position - notch) < 1e-4, `${reelSpec.name} settled ${landed.position}`);
      traces.push(trace.map((frame) => frame.position));
    } finally {
      reel.restore();
    }
  }
  assert.deepEqual(traces[1], traces[0], "weight glide differed from metal");
  assert.deepEqual(traces[2], traces[0], "count glide differed from metal");
});

test("a slow placement eases back onto the nearer stop instead of sticking off center", () => {
  resetReelTune(null);
  for (const reelSpec of REELS) {
    const reel = clocked(reelSpec.count);
    try {
      const y = 400;
      const time = 9_000;
      reel.engine.pointerDown(y, time, 0, 258);
      const travel = (4 - 2.9) * REEL_ITEM_HEIGHT;
      const moved = dragBy(reel, travel, 80, 10, time, y);
      const placed = reel.read().position;
      assert.ok(placed > 2.85 && placed < 3, `${reelSpec.name} at ${placed}`);
      reel.engine.pointerUp(moved.y, moved.time + 16);
      const atLift = reel.read();
      assert.ok(Math.abs(atLift.position - placed) < 1e-6, `${reelSpec.name} snapped on lift`);
      reel.pump(16);
      const trace = [reel.read(), ...untilStill(reel)];
      assert.ok(trace[0].velocity > 0, `${reelSpec.name} did not ease back`);
      assert.ok(trace.length >= 2, `${reelSpec.name} one-frame snap`);
      assert.ok(trace[0].position < 3 - 1e-3, `${reelSpec.name} arrived on the first frame at ${trace[0].position}`);
      const landed = reel.read();
      assert.equal(landed.velocity, 0);
      assert.ok(Math.abs(landed.position - 3) < 1e-4, `${reelSpec.name} stuck at ${landed.position}`);
    } finally {
      reel.restore();
    }
  }
});

test("a release that is already centered does not twitch", () => {
  resetReelTune(null);
  for (const reelSpec of REELS) {
    const reel = clocked(reelSpec.count);
    try {
      const y = 400;
      const time = 10_000;
      reel.engine.pointerDown(y, time, 0, 258);
      const moved = dragBy(reel, REEL_ITEM_HEIGHT, 50, 20, time, y);
      const placed = reel.read().position;
      assert.ok(Math.abs(placed - 3) < 1e-6, `${reelSpec.name} not centered at ${placed}`);
      reel.engine.pointerUp(moved.y, moved.time + 16);
      assert.equal(reel.read().velocity, 0, `${reelSpec.name} eased off a centered stop`);
      assert.ok(Math.abs(reel.read().position - 3) < 1e-6);
      reel.pump(16);
      reel.pump(16);
      assert.equal(reel.read().velocity, 0);
      assert.ok(Math.abs(reel.read().position - 3) < 1e-6);
    } finally {
      reel.restore();
    }
  }
});

test("a gray face is not the center a slow release glides onto", () => {
  resetReelTune(null);
  for (const reelSpec of REELS) {
    const reel = clocked(reelSpec.count, (index) => index !== 3);
    try {
      const y = 400;
      const time = 11_000;
      reel.engine.pointerDown(y, time, 0, 258);
      const moved = dragBy(reel, 120, 50, 24, time, y);
      const placed = reel.read().position;
      assert.ok(placed > 2.5 && placed < 2.75, `${reelSpec.name} at ${placed}`);
      reel.engine.pointerUp(moved.y, moved.time + 16);
      untilStill(reel);
      const landed = reel.read();
      assert.equal(landed.velocity, 0);
      assert.equal(faceOf(landed.position, reelSpec.count), 2, `${reelSpec.name} used the gray face ${landed.position}`);
      assert.ok(Math.abs(landed.position - placed) < 1, `${reelSpec.name} coasted to ${landed.position}`);
    } finally {
      reel.restore();
    }
  }
});

test("a lift-off thumb roll and a sub-80ms pause settle on the nearest stop", () => {
  resetReelTune(null);
  for (const reelSpec of REELS) {
    const roll = clocked(reelSpec.count);
    try {
      let y = 400;
      let time = 12_000;
      roll.engine.pointerDown(y, time, 0, 258);
      const moved = dragBy(roll, 120, 50, 24, time, y);
      time = moved.time + 8;
      y = moved.y + 10;
      const before = roll.read().position;
      roll.engine.pointerUp(y, time);
      const atLift = roll.read();
      assert.ok(Math.abs(atLift.velocity) < 8, `${reelSpec.name} roll launched at ${atLift.velocity}`);
      const trace = untilStill(roll);
      let furthest = before;
      for (const frame of [atLift, ...trace]) {
        if (frame.position < furthest) furthest = frame.position;
      }
      const landed = roll.read();
      assert.equal(landed.velocity, 0, `${reelSpec.name} roll still moving`);
      assert.ok(Math.abs(landed.position - Math.round(landed.position)) < 1e-4, `${reelSpec.name} off center ${landed.position}`);
      assert.ok(Math.abs(landed.position - atLift.position) < 1, `${reelSpec.name} shot to ${landed.position} from ${atLift.position}`);
      assert.ok(furthest > atLift.position - 1, `${reelSpec.name} dipped to ${furthest}`);
      assert.equal(faceOf(landed.position, reelSpec.count), faceOf(Math.round(atLift.position), reelSpec.count));
    } finally {
      roll.restore();
    }

    const paused = clocked(reelSpec.count);
    try {
      let y = 400;
      let time = 14_000;
      paused.engine.pointerDown(y, time, 0, 258);
      const moved = dragBy(paused, 120, 50, 24, time, y);
      time = moved.time + 16;
      y = moved.y + 12;
      paused.engine.pointerMove(y, time);
      paused.engine.pointerUp(y, time + 70);
      const atLift = paused.read();
      untilStill(paused);
      const landed = paused.read();
      assert.equal(landed.velocity, 0, `${reelSpec.name} pause still moving`);
      assert.ok(
        Math.abs(landed.position - Math.round(landed.position)) < 1e-4,
        `${reelSpec.name} pause off center ${landed.position}`,
      );
      assert.ok(
        Math.abs(landed.position - atLift.position) < 1,
        `${reelSpec.name} pause shot to ${landed.position} from ${atLift.position}`,
      );
    } finally {
      paused.restore();
    }
  }
});

test("a genuine flick still coasts and a short one-way nudge still advances one stop", () => {
  resetReelTune(null);
  for (const reelSpec of REELS) {
    const flicked = clocked(reelSpec.count);
    try {
      let y = 400;
      let time = 16_000;
      flicked.engine.pointerDown(y, time, 0, 258);
      for (let step = 1; step <= 5; step += 1) {
        time += 16;
        y += 36;
        flicked.engine.pointerMove(y, time);
      }
      const placed = flicked.read().position;
      flicked.engine.pointerUp(y, time + 16);
      assert.ok(Math.abs(flicked.read().position - placed) < 1e-6, `${reelSpec.name} flick snapped on lift`);
      flicked.pump(16);
      const launched = flicked.read().velocity;
      assert.ok(launched < -2, `${reelSpec.name} flick ${launched}`);
      let furthest = flicked.read().position;
      for (
        let frame = 0;
        frame < 800 &&
        (flicked.read().velocity !== 0 || Math.abs(flicked.read().position - Math.round(flicked.read().position)) > 1e-4);
        frame += 1
      ) {
        flicked.pump(16);
        if (flicked.read().position < furthest) furthest = flicked.read().position;
      }
      assert.equal(flicked.read().velocity, 0);
      assert.ok(furthest < placed - 0.5, `${reelSpec.name} flick only reached ${furthest} from ${placed}`);
    } finally {
      flicked.restore();
    }

    const nudge = clocked(reelSpec.count);
    try {
      const y = 400;
      const time = 18_000;
      nudge.engine.pointerDown(y, time, 0, 258);
      const moved = dragBy(nudge, 20, 40, 8, time, y);
      for (let frame = 0; frame < 25; frame += 1) {
        nudge.engine.pointerMove(moved.y, moved.time + (frame + 1) * 16);
        nudge.pump(16);
      }
      const held = nudge.read().position;
      assert.ok(Math.abs(held - (4 - 20 / REEL_ITEM_HEIGHT)) < 0.02, `${reelSpec.name} hold locked at ${held}`);
      nudge.engine.pointerUp(moved.y, moved.time + 400);
      untilStill(nudge, 800);
      const landed = nudge.read();
      assert.equal(landed.velocity, 0, `${reelSpec.name} hold release still moving`);
      assert.equal(faceOf(landed.position, reelSpec.count), 4, `${reelSpec.name} hold left ${landed.position}`);

      const quick = clocked(reelSpec.count);
      try {
        let qy = 400;
        let qtime = 19_000;
        quick.engine.pointerDown(qy, qtime, 0, 258);
        const stepped = dragBy(quick, 20, 40, 8, qtime, qy);
        qy = stepped.y;
        qtime = stepped.time;
        quick.engine.pointerUp(qy, qtime + 16);
        untilStill(quick, 800);
        const advanced = quick.read();
        assert.equal(advanced.velocity, 0, `${reelSpec.name} quick nudge still moving`);
        assert.equal(faceOf(advanced.position, reelSpec.count), faceOf(3, reelSpec.count), `${reelSpec.name} quick stayed at ${advanced.position}`);
      } finally {
        quick.restore();
      }
    } finally {
      nudge.restore();
    }

    const fastTail = clocked(reelSpec.count);
    try {
      let y = 400;
      let time = 20_000;
      fastTail.engine.pointerDown(y, time, 0, 258);
      const moved = dragBy(fastTail, 100, 50, 20, time, y);
      time = moved.time + 16;
      y = moved.y + 70;
      fastTail.engine.pointerMove(y, time);
      const placed = fastTail.read().position;
      fastTail.engine.pointerUp(y, time + 16);
      fastTail.pump(16);
      const launched = fastTail.read().velocity;
      assert.ok(launched < -2, `${reelSpec.name} long tail ${launched}`);
      let furthest = fastTail.read().position;
      for (
        let frame = 0;
        frame < 800 &&
        (fastTail.read().velocity !== 0 || Math.abs(fastTail.read().position - Math.round(fastTail.read().position)) > 1e-4);
        frame += 1
      ) {
        fastTail.pump(16);
        if (fastTail.read().position < furthest) furthest = fastTail.read().position;
      }
      assert.ok(furthest < placed - 0.5, `${reelSpec.name} long tail only reached ${furthest} from ${placed}`);
    } finally {
      fastTail.restore();
    }
  }
});

test("grabbing a spinning reel still brakes onto a center while the finger is down", () => {
  resetReelTune(null);
  for (const reelSpec of REELS) {
    const reel = clocked(reelSpec.count);
    try {
      let y = 400;
      let time = 5_000;
      reel.engine.pointerDown(y, time, 0, 258);
      for (let step = 1; step <= 6; step += 1) {
        time += 16;
        y += 48;
        reel.engine.pointerMove(y, time);
      }
      reel.engine.pointerUp(y, time);
      reel.pump(16);
      assert.ok(Math.abs(reel.read().velocity) > 2, `${reelSpec.name} did not flick`);
      reel.engine.pointerDown(300, 8_000, 0, 258);
      for (
        let frame = 0;
        frame < 800 &&
        (reel.read().velocity !== 0 || Math.abs(reel.read().position - Math.round(reel.read().position)) > 1e-4);
        frame += 1
      ) {
        reel.pump(16);
      }
      const landed = reel.read();
      assert.equal(landed.velocity, 0, `${reelSpec.name} brake did not stop`);
      assert.ok(Math.abs(landed.position - Math.round(landed.position)) < 1e-4, `${reelSpec.name} brake off center ${landed.position}`);
    } finally {
      reel.restore();
    }
  }
});
