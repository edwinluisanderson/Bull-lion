import assert from "node:assert/strict";
import test from "node:test";

import { createReelEngine } from "@/components/reel";
import { METAL_ROLL_GRAY_MS, metalRollDurationMs } from "@/lib/count-roll";
import { REEL_SPEED_CAP } from "@/lib/drum";
import { REEL_ITEM_HEIGHT } from "@/lib/metals";

type Clock = {
  engine: ReturnType<typeof createReelEngine>;
  positions: number[];
  timers: { fn: () => void; id: number }[];
  pump: (ms: number) => void;
  now: () => number;
  restore: () => void;
};

function clock(isEnabled: (index: number) => boolean): Clock {
  const positions: number[] = [];
  const queued: { callback: FrameRequestCallback; id: number }[] = [];
  const timers: { fn: () => void; id: number }[] = [];
  let nextFrame = 1;
  let nextTimer = 1;
  let now = 20_000;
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

  const engine = createReelEngine({
    initialIndex: 0,
    setKinetics(position) {
      positions.push(position);
    },
    getCount: () => 9,
    onIndex() {},
    onMotion() {},
    isReduced: () => false,
    isEnabled,
    getStretch: () => null,
    onPieces() {},
    onStretchFrame() {},
    onGuest() {},
    alternatePullStops: () => false,
    speedCap: REEL_SPEED_CAP,
  });

  return {
    engine,
    positions,
    timers,
    pump(ms: number) {
      now += ms;
      const batch = queued.splice(0, queued.length);
      for (const entry of batch) entry.callback(now);
    },
    now: () => now,
    restore() {
      engine.destroy();
      globalThis.requestAnimationFrame = realFrame;
      globalThis.cancelAnimationFrame = realCancel;
      globalThis.setTimeout = realTimeout;
      globalThis.clearTimeout = realClear;
      Object.defineProperty(performance, "now", { configurable: true, value: realNow });
    },
  };
}

test("a metal-switch roll holds the gray face, then travels through the cards", () => {
  assert.ok(METAL_ROLL_GRAY_MS >= 120);
  assert.ok(metalRollDurationMs(4) > metalRollDurationMs(1));
  const run = clock((index) => index === 4);
  try {
    run.engine.rollTo(4);
    assert.equal(run.timers.length, 1);
    assert.equal(run.positions.length, 0);
    run.pump(METAL_ROLL_GRAY_MS);
    assert.equal(run.positions.length, 0);
    const start = run.timers[0];
    assert.ok(start);
    start.fn();
    run.pump(16);
    run.pump(40);
    run.pump(80);
    const passing = run.positions.filter((position) => position > 0.05 && position < 3.9);
    assert.ok(passing.length > 0, `never passed a card: ${run.positions.join(",")}`);
    assert.ok(run.positions.every((position) => position < 4), `jumped to the target: ${run.positions.join(",")}`);
    assert.ok(run.positions[0]! < 1, `first step skipped the cards: ${run.positions[0]}`);
  } finally {
    run.restore();
  }
});

test("a touch during the gray hold cancels the roll before it moves", () => {
  const run = clock((index) => index === 4);
  try {
    run.engine.rollTo(4);
    run.engine.pointerDown(400, run.now(), 40, 258);
    assert.equal(run.timers.length, 0);
    run.pump(800);
    assert.equal(run.positions.length, 0);
  } finally {
    run.restore();
  }
});

test("a touch mid-roll stops the cylinder and hands it to the finger", () => {
  const run = clock((index) => index === 4);
  try {
    run.engine.rollTo(4);
    const start = run.timers[0];
    assert.ok(start);
    start.fn();
    run.pump(16);
    run.pump(50);
    run.pump(50);
    const mid = run.positions.at(-1) ?? 0;
    assert.ok(mid > 0.05 && mid < 3.9, `expected to be mid-roll, at ${mid}`);
    run.engine.pointerDown(400, run.now(), 40, 258);
    const held = run.positions.at(-1) ?? 0;
    run.pump(400);
    run.pump(400);
    for (const timer of run.timers.splice(0)) timer.fn();
    run.pump(400);
    const after = run.positions.at(-1) ?? 0;
    assert.ok(Math.abs(after - held) < 0.001, `rolled on after the touch: ${held} -> ${after}`);
    assert.ok(after > 0.05, "snapped back to the start");
    assert.ok(after < 3.9, "snapped to the target");
    run.engine.pointerMove(400 - REEL_ITEM_HEIGHT, run.now() + 30);
    const dragged = run.positions.at(-1) ?? 0;
    assert.ok(
      Math.abs(dragged - (held + 1)) < 0.02,
      `finger did not take the reel: ${held} -> ${dragged}`,
    );
  } finally {
    run.restore();
  }
});
