import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";

import { createReelEngine, type StretchFrame } from "@/components/reel";
import { REEL_SPEED_CAP } from "@/lib/drum";
import { COUNTS, REEL_ITEM_HEIGHT, WEIGHTS } from "@/lib/metals";
import {
  PLACE_RUN_LIMIT,
  STRETCH_ACCEL_FIRST_MS,
  STRETCH_ACCEL_MIN_MS,
  STRETCH_HOLD_MS,
  guestWindow,
  holdAccelDelay,
  holdAccelSteps,
  placeSequence,
  stretchSequence,
  stretchStep,
  type GuestCount,
} from "@/lib/stretch";
import { meltValue, TROY_OUNCE_GRAMS } from "@/lib/value";
import { weightStretchBetween, weightStretchLabel } from "@/lib/weight-stretch";

const queued: FrameRequestCallback[] = [];

function installFrame() {
  globalThis.requestAnimationFrame = (callback: FrameRequestCallback) => {
    queued.push(callback);
    return queued.length;
  };
  globalThis.cancelAnimationFrame = () => {};
}

function settle(frames = 80) {
  let now = performance.now();
  for (let frame = 0; frame < frames && queued.length > 0; frame += 1) {
    const batch = queued.splice(0, queued.length);
    now += 16;
    for (const callback of batch) callback(now);
  }
}

afterEach(() => {
  mock.timers.reset();
});

function harness(start = COUNTS.indexOf(100)) {
  let position = start;
  let guest: GuestCount | null = null;
  let frame: StretchFrame | null = null;
  const engine = createReelEngine({
    initialIndex: start,
    setKinetics(next) {
      position = next;
    },
    getCount: () => COUNTS.length,
    onIndex() {},
    onMotion() {},
    isReduced: () => false,
    isEnabled: () => true,
    getStretch: () => ({ stops: COUNTS, isValueEnabled: () => true }),
    onPieces() {},
    onStretchFrame(next) {
      frame = next;
    },
    onGuest(next) {
      guest = next;
    },
    alternatePullStops: () => false,
    speedCap: REEL_SPEED_CAP,
    pullSame: () => false,
    pullRandom: () => 0,
  });
  return {
    engine,
    read: () => ({ position, guest, frame }),
  };
}

function holdStretch(
  engine: ReturnType<typeof createReelEngine>,
  y: number,
  time: number,
  deltaY: number,
) {
  engine.pointerDown(y, time, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  if (deltaY !== 0) engine.pointerMove(y + deltaY, time + STRETCH_HOLD_MS + 30);
}

test("place steps are ones, tens, hundreds, and thousands", () => {
  assert.equal(stretchStep(7), 1);
  assert.equal(stretchStep(9), 1);
  assert.equal(stretchStep(10), 10);
  assert.equal(stretchStep(40), 10);
  assert.equal(stretchStep(99), 10);
  assert.equal(stretchStep(100), 100);
  assert.equal(stretchStep(300), 100);
  assert.equal(stretchStep(999), 100);
  assert.equal(stretchStep(1000), 1000);
  assert.equal(stretchStep(2000), 1000);
  assert.deepEqual(placeSequence(5, "up").slice(0, 6), [6, 7, 8, 9, 10, 20]);
  assert.deepEqual(placeSequence(5, "down"), [4, 3, 2, 1]);
  assert.deepEqual(placeSequence(40, "up").slice(0, 4), [50, 60, 70, 80]);
  assert.deepEqual(placeSequence(40, "down").slice(0, 3), [30, 20, 10]);
  assert.deepEqual(placeSequence(100, "up").slice(0, 12), [
    200, 300, 400, 500, 600, 700, 800, 900, 1000, 2000, 3000, 4000,
  ]);
  assert.deepEqual(placeSequence(100, "down"), []);
  assert.equal(placeSequence(100, "up").includes(1), false);
  assert.equal(placeSequence(1, "down").length, 0);
});

test("a re-grab steps one place finer, down to ones", () => {
  assert.equal(stretchStep(100, 1), 10);
  assert.equal(stretchStep(300, 1), 10);
  assert.equal(stretchStep(330, 2), 1);
  assert.equal(stretchStep(40, 1), 1);
  assert.deepEqual(placeSequence(100, "up", 0).slice(0, 2), [200, 300]);
  assert.deepEqual(placeSequence(300, "up", 1).slice(0, 3), [310, 320, 330]);
  assert.deepEqual(placeSequence(330, "up", 2).slice(0, 4), [331, 332, 333, 334]);
  assert.deepEqual(placeSequence(40, "up", 1).slice(0, 3), [41, 42, 43]);
  assert.deepEqual(placeSequence(40, "down", 1).slice(0, 3), [39, 38, 37]);
  assert.deepEqual(placeSequence(100, "down", 1).slice(0, 3), [90, 89, 88]);
});

test("neither reel wraps when the stretch runs past the top", () => {
  const counts = stretchSequence(COUNTS, COUNTS.indexOf(100), "up");
  assert.deepEqual(counts.slice(0, 3), [200, 300, 400]);
  assert.equal(counts.includes(1), false);
  assert.equal(counts.includes(2), false);
  const grams = WEIGHTS.map((weight) => weight.grams);
  const top = grams[grams.length - 1] ?? 0;
  const fromHundred = weightStretchBetween(100, top, "up");
  assert.deepEqual(fromHundred.slice(0, 10), [200, 300, 400, 500, 600, 700, 800, 900, 1000, 2000]);
  assert.equal(fromHundred.includes(1), false);
  assert.equal(fromHundred.includes(grams[0] ?? 1), false);
  const fromKilo = weightStretchBetween(1000, top, "up");
  assert.equal(weightStretchLabel(fromKilo[0] ?? 0).mark, "2 kg");
  assert.equal(fromKilo.includes(1), false);
  assert.ok((fromKilo.at(-1) ?? 0) > 10000);
});

test("weight place steps keep gram and kilogram labels and the melt math", () => {
  const ladder = weightStretchBetween(100, 1000, "up").slice(0, 11);
  assert.deepEqual(
    ladder.map((grams) => weightStretchLabel(grams).mark),
    ["200 g", "300 g", "400 g", "500 g", "600 g", "700 g", "800 g", "900 g", "1 kg", "2 kg", "3 kg"],
  );
  assert.equal(weightStretchLabel(900).detail, "grams");
  assert.equal(weightStretchLabel(1000).detail, "kilogram");
  assert.equal(weightStretchLabel(2000).detail, "kilograms");
  const spot = 3100;
  assert.ok(Math.abs(meltValue(spot, 200, 5) - meltValue(spot, 1000, 1)) < 1e-6);
  assert.ok(Math.abs(meltValue(spot, 1000, 2) - meltValue(spot, 2000, 1)) < 1e-6);
  assert.ok(Math.abs(meltValue(spot, 900, 1) - spot * (900 / TROY_OUNCE_GRAMS)) < 1e-6);
  assert.ok(Math.abs(meltValue(spot, 2000, 1) - spot * (2000 / TROY_OUNCE_GRAMS)) < 1e-6);
});

test("hold acceleration starts at 280 ms and speeds up to an 80 ms floor", () => {
  assert.equal(holdAccelDelay(0), STRETCH_ACCEL_FIRST_MS);
  assert.equal(holdAccelDelay(0), 280);
  assert.equal(holdAccelDelay(1), 210);
  assert.equal(holdAccelDelay(2), 160);
  assert.equal(holdAccelDelay(3), 120);
  assert.equal(holdAccelDelay(4), 90);
  assert.equal(holdAccelDelay(5), STRETCH_ACCEL_MIN_MS);
  assert.equal(holdAccelDelay(8), 80);
  assert.equal(holdAccelSteps(279), 0);
  assert.equal(holdAccelSteps(280), 1);
  assert.equal(holdAccelSteps(280 + 210), 2);
  assert.equal(holdAccelSteps(280 + 210 + 160 + 120 + 90), 5);
  assert.equal(holdAccelSteps(280 + 210 + 160 + 120 + 90 + 80), 6);
  assert.equal(holdAccelSteps(60_000), PLACE_RUN_LIMIT);
});

test("releasing past 100 keeps that custom until a spin, and does not wrap to 1", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const { engine, read } = harness(COUNTS.indexOf(100));
  const y = 400;
  holdStretch(engine, y, 1_000, -REEL_ITEM_HEIGHT);
  assert.equal(read().frame?.centered, 200);
  const shown = read().frame?.rows.map((row) => row.value) ?? [];
  assert.equal(shown.includes(1), false);
  engine.pointerUp();
  settle();
  const guest = read().guest;
  assert.equal(guest?.value, 200);
  assert.deepEqual(guest?.run, [200]);
  const window = guestWindow(COUNTS, read().position, guest!);
  assert.deepEqual(window, [100, 200]);
  assert.equal(window.includes(1), false);
  engine.pointerDown(y, 5_000, 40, 258);
  engine.pointerMove(y + REEL_ITEM_HEIGHT * 3, 5_200);
  engine.pointerUp();
  settle();
  assert.equal(read().guest?.value, 200);
  engine.lever(2);
  settle();
  assert.equal(read().guest, null);
  engine.destroy();
});

test("re-grabbing the custom walks hundreds, then tens, then ones", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const { engine, read } = harness(COUNTS.indexOf(100));
  const y = 400;
  holdStretch(engine, y, 2_000, -2 * REEL_ITEM_HEIGHT);
  assert.equal(read().frame?.centered, 300);
  engine.pointerUp();
  settle();
  assert.equal(read().guest?.value, 300);

  holdStretch(engine, y, 6_000, -3 * REEL_ITEM_HEIGHT);
  assert.equal(read().frame?.centered, 330);
  engine.pointerUp();
  settle();
  assert.equal(read().guest?.value, 330);

  holdStretch(engine, y, 10_000, -4 * REEL_ITEM_HEIGHT);
  assert.equal(read().frame?.centered, 334);
  engine.pointerUp();
  settle();
  assert.equal(read().guest?.value, 334);
  assert.equal(guestWindow(COUNTS, read().position, read().guest!).includes(1), false);
  engine.destroy();
});

test("a re-grab at 40 steps by one, and a spin returns to coarse steps", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const { engine, read } = harness(COUNTS.indexOf(40));
  const y = 400;
  holdStretch(engine, y, 3_000, 0);
  engine.pointerUp();
  settle();
  assert.equal(read().guest, null);

  holdStretch(engine, y, 7_000, -REEL_ITEM_HEIGHT);
  assert.equal(read().frame?.centered, 41);
  engine.pointerUp();
  settle();
  assert.equal(read().guest?.value, 41);

  engine.lever(2);
  settle(500);
  assert.equal(read().guest, null);
  const spun = ((Math.round(read().position) % COUNTS.length) + COUNTS.length) % COUNTS.length;
  const landed = COUNTS[spun] ?? 1;
  holdStretch(engine, y, 12_000, -REEL_ITEM_HEIGHT);
  assert.equal(read().frame?.centered, placeSequence(landed, "up")[0]);
  engine.pointerUp();
  settle();
  engine.destroy();
});

test("holding after the direction is chosen accelerates the count stretch", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const { engine, read } = harness(COUNTS.indexOf(100));
  const y = 400;
  engine.pointerDown(y, 4_000, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  engine.pointerMove(y - 4, 4_000 + STRETCH_HOLD_MS + 10);
  assert.equal(read().frame?.centered, 100);
  mock.timers.tick(holdAccelDelay(0));
  assert.equal(read().frame?.centered, 200);
  mock.timers.tick(holdAccelDelay(1));
  assert.equal(read().frame?.centered, 300);
  mock.timers.tick(holdAccelDelay(2));
  assert.equal(read().frame?.centered, 400);
  engine.pointerUp();
  settle();
  assert.equal(read().guest?.value, 400);
  engine.destroy();
});
