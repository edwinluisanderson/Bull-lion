import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { createReelEngine } from "@/components/reel";
import { REEL_SPEED_CAP } from "@/lib/drum";
import { REEL_ITEM_HEIGHT } from "@/lib/metals";
import { beginReelPointer, type ReelPointerEvent } from "@/lib/reel-pointer";

function landCountReel(): {
  engine: ReturnType<typeof createReelEngine>;
  read: () => { position: number; velocity: number };
} {
  const queued: { callback: FrameRequestCallback; id: number }[] = [];
  let nextId = 1;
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
  let position = 0;
  let velocity = 0;
  let now = 4_000;
  Object.defineProperty(performance, "now", { configurable: true, value: () => now });
  const engine = createReelEngine({
    initialIndex: 0,
    setKinetics(next, speed) {
      position = next;
      velocity = speed;
    },
    getCount: () => 8,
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
    pullRandom: () => 0,
  });
  engine.lever(2);
  for (let step = 0; step < 800 && queued.length > 0; step += 1) {
    const batch = queued.splice(0, queued.length);
    now += 16;
    for (const entry of batch) entry.callback(now);
    if (velocity === 0 && step > 10) break;
  }
  assert.equal(velocity, 0);
  return { engine, read: () => ({ position, velocity }) };
}

test("pointer events still drag a reel after it lands, even if capture is lost while arming", () => {
  const realFrame = globalThis.requestAnimationFrame;
  const realCancel = globalThis.cancelAnimationFrame;
  const realNow = performance.now.bind(performance);
  const listeners = new Map<string, Set<(event: ReelPointerEvent) => void>>();
  const add = (type: string, listener: (event: ReelPointerEvent) => void) => {
    const set = listeners.get(type) ?? new Set();
    set.add(listener);
    listeners.set(type, set);
  };
  const remove = (type: string, listener: (event: ReelPointerEvent) => void) => {
    listeners.get(type)?.delete(listener);
  };
  const fire = (type: string, event: ReelPointerEvent) => {
    for (const listener of [...(listeners.get(type) ?? [])]) listener(event);
  };
  let captured = false;
  const types: string[] = [];
  try {
    const { engine, read } = landCountReel();
    const face = read().position;
    const host = {
      focus() {},
      blur() {},
      getBoundingClientRect: () => ({ top: 100, height: 258 }),
      setPointerCapture() {
        captured = true;
        fire("lostpointercapture", { type: "lostpointercapture", pointerId: 7, clientY: 400, timeStamp: 50_000 });
      },
      releasePointerCapture() {
        captured = false;
      },
      hasPointerCapture: () => captured,
    };
    beginReelPointer({
      event: { type: "pointerdown", button: 0, pointerId: 7, clientY: 400, timeStamp: 50_000, cancelable: true, preventDefault() {} },
      host,
      engine,
      add,
      remove,
      onType: (type) => types.push(type),
    });
    assert.equal(types[0], "pointerdown");
    assert.equal(types.includes("lostpointercapture"), false);
    fire("pointermove", { type: "pointermove", pointerId: 7, clientY: 400 + REEL_ITEM_HEIGHT * 2, timeStamp: 50_040, cancelable: true });
    assert.ok(Math.abs(read().position - face) > 0.5, "drag after landing did not move the reel");
    const dragged = read().position;
    fire("pointercancel", { type: "pointercancel", pointerId: 7, clientY: 400 + REEL_ITEM_HEIGHT * 2, timeStamp: 50_080 });
    assert.equal(types.includes("pointercancel"), true);
    assert.equal(read().position, dragged, "pointercancel ended the flick");
    let prevented = false;
    fire("touchmove", {
      type: "touchmove",
      timeStamp: 50_100,
      cancelable: true,
      preventDefault() {
        prevented = true;
      },
      touches: [{ clientY: 400 + REEL_ITEM_HEIGHT * 3 }],
    });
    assert.equal(prevented, true, "touchmove did not keep the page from panning");
    assert.ok(Math.abs(read().position - dragged) > 0.4, "touchmove after pointercancel did not follow the finger");
    fire("pointermove", {
      type: "pointermove",
      pointerId: 7,
      clientY: 400 + REEL_ITEM_HEIGHT * 4,
      timeStamp: 50_108,
      cancelable: true,
    });
    const afterTouch = read().position;
    fire("lostpointercapture", { type: "lostpointercapture", pointerId: 7, clientY: afterTouch, timeStamp: 50_110 });
    assert.equal(read().position, afterTouch, "lostpointercapture ended the flick");
    fire("touchend", {
      type: "touchend",
      timeStamp: 50_120,
      changedTouches: [{ clientY: 400 + REEL_ITEM_HEIGHT * 3 }],
    });
    fire("pointerup", { type: "pointerup", pointerId: 7, clientY: 400, timeStamp: 50_121 });
    const lifted = read().position;
    fire("touchmove", {
      type: "touchmove",
      timeStamp: 50_140,
      cancelable: true,
      touches: [{ clientY: 200 }],
    });
    assert.equal(read().position, lifted, "a listener survived the lift");
    beginReelPointer({
      event: { type: "pointerdown", button: 0, pointerId: 8, clientY: 420, timeStamp: 51_000, cancelable: true, preventDefault() {} },
      host,
      engine,
      add,
      remove,
    });
    fire("pointermove", { type: "pointermove", pointerId: 8, clientY: 420 + REEL_ITEM_HEIGHT * 2, timeStamp: 51_040, cancelable: true });
    assert.ok(Math.abs(read().position - lifted) > 0.5, "a second drag after the lift did not move the reel");
  } finally {
    globalThis.requestAnimationFrame = realFrame;
    globalThis.cancelAnimationFrame = realCancel;
    Object.defineProperty(performance, "now", { configurable: true, value: realNow });
  }
});

test("Chrome's pointerup does not end a touch flick, and a second finger cannot take it", () => {
  const queued: FrameRequestCallback[] = [];
  const realFrame = globalThis.requestAnimationFrame;
  const realCancel = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = (callback: FrameRequestCallback) => {
    queued.push(callback);
    return queued.length;
  };
  globalThis.cancelAnimationFrame = () => {};
  const coast = () => {
    let now = 2_000;
    for (let frame = 0; frame < 400 && queued.length > 0; frame += 1) {
      const batch = queued.splice(0, queued.length);
      now += 16;
      for (const callback of batch) callback(now);
    }
  };
  const listeners = new Map<string, Set<(event: ReelPointerEvent) => void>>();
  const add = (type: string, listener: (event: ReelPointerEvent) => void) => {
    const set = listeners.get(type) ?? new Set();
    set.add(listener);
    listeners.set(type, set);
  };
  const remove = (type: string, listener: (event: ReelPointerEvent) => void) => {
    listeners.get(type)?.delete(listener);
  };
  const fire = (type: string, event: ReelPointerEvent) => {
    for (const listener of [...(listeners.get(type) ?? [])]) listener(event);
  };
  const touchList = (...points: { clientY: number; identifier?: number }[]) => {
    const list: {
      length: number;
      item(index: number): { clientY: number; identifier?: number } | null;
      [index: number]: { clientY: number; identifier?: number };
    } = {
      length: points.length,
      item(index: number) {
        return points[index] ?? null;
      },
    };
    for (let index = 0; index < points.length; index += 1) {
      const point = points[index];
      if (point) list[index] = point;
    }
    assert.equal(typeof (list as { filter?: unknown }).filter, "undefined");
    assert.equal(typeof (list as { find?: unknown }).find, "undefined");
    assert.equal(typeof (list as { map?: unknown }).map, "undefined");
    return list;
  };
  const host = {
    focus() {},
    blur() {},
    getBoundingClientRect: () => ({ top: 80, height: 258 }),
  };
  let position = 1;
  let velocity = 0;
  let lifts = 0;
  const engine = createReelEngine({
    initialIndex: position,
    setKinetics(next, speed) {
      position = next;
      velocity = speed;
    },
    getCount: () => 12,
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
    pullRandom: () => 0,
  });
  const wrapped = {
    pointerDown(y: number, time: number, localY?: number, height?: number) {
      engine.pointerDown(y, time, localY, height);
    },
    pointerMove(y: number, time: number) {
      engine.pointerMove(y, time);
    },
    pointerUp(y?: number, time?: number) {
      lifts += 1;
      engine.pointerUp(y, time);
    },
  };
  try {
    const origin = position;
    beginReelPointer({
      event: { type: "pointerdown", button: 0, pointerId: 11, pointerType: "touch", clientY: 400, timeStamp: 100, cancelable: true },
      host,
      engine: wrapped,
      add,
      remove,
    });
    fire("touchstart", {
      type: "touchstart",
      timeStamp: 110,
      touches: touchList({ identifier: 1, clientY: 400 }, { identifier: 2, clientY: 430 }),
      changedTouches: touchList({ identifier: 2, clientY: 430 }),
    });
    const beforeSteal = position;
    fire("touchmove", {
      type: "touchmove",
      timeStamp: 140,
      cancelable: true,
      touches: touchList({ identifier: 2, clientY: 460 }),
    });
    assert.equal(position, beforeSteal, "finger 2 steered the reel before finger 1 moved");
    fire("touchend", {
      type: "touchend",
      timeStamp: 160,
      touches: touchList({ identifier: 1, clientY: 400 }),
      changedTouches: touchList({ identifier: 2, clientY: 460 }),
    });
    assert.equal(lifts, 0, "finger 2 ended the drag before finger 1 moved");
    fire("touchmove", {
      type: "touchmove",
      timeStamp: 190,
      cancelable: true,
      touches: touchList({ identifier: 1, clientY: 370 }, { identifier: 2, clientY: 460 }),
    });
    assert.ok(Math.abs(position - beforeSteal) > 0.2, "finger 1 could not drag after finger 2");
    fire("touchend", {
      type: "touchend",
      timeStamp: 220,
      touches: touchList(),
      changedTouches: touchList({ identifier: 1, clientY: 360 }),
    });
    assert.equal(lifts, 1);
    coast();
    assert.ok(position - origin > 2, "finger 1's flick did not free-spin");
    lifts = 0;

    beginReelPointer({
      event: { type: "pointerdown", button: 0, pointerId: 4, pointerType: "touch", clientY: 400, timeStamp: 1_000, cancelable: true },
      host,
      engine: wrapped,
      add,
      remove,
    });
    fire("touchstart", {
      type: "touchstart",
      timeStamp: 1_000,
      changedTouches: touchList({ identifier: 4, clientY: 400 }),
    });
    fire("touchmove", {
      type: "touchmove",
      timeStamp: 1_030,
      cancelable: true,
      preventDefault() {},
      touches: touchList({ identifier: 4, clientY: 364 }),
    });
    const dragged = position;
    fire("touchstart", {
      type: "touchstart",
      timeStamp: 1_032,
      touches: touchList({ identifier: 4, clientY: 364 }, { identifier: 9, clientY: 500 }),
      changedTouches: touchList({ identifier: 9, clientY: 500 }),
    });
    fire("touchmove", {
      type: "touchmove",
      timeStamp: 1_036,
      cancelable: true,
      touches: touchList({ identifier: 4, clientY: 364 }, { identifier: 9, clientY: 530 }),
    });
    assert.equal(position, dragged, "finger 2's 30px move steered the reel");
    fire("touchend", {
      type: "touchend",
      timeStamp: 1_037,
      touches: touchList({ identifier: 4, clientY: 364 }),
      changedTouches: touchList({ identifier: 9, clientY: 530 }),
    });
    assert.equal(lifts, 0, "lifting finger 2 ended finger 1");
    assert.equal(position, dragged);
    fire("pointerup", { type: "pointerup", pointerId: 4, pointerType: "touch", clientY: 400, timeStamp: 1_030 });
    fire("pointerup", { type: "pointerup", pointerId: 4, pointerType: "touch", clientY: 12, timeStamp: 1_036 });
    assert.equal(lifts, 0, "pointerup ended the touch");
    assert.equal(position, dragged, "a stale pointerup moved the reel");
    fire("touchmove", {
      type: "touchmove",
      timeStamp: 1_038,
      cancelable: true,
      touches: touchList({ identifier: 9, clientY: 100 }),
    });
    assert.equal(position, dragged, "the other finger dragged the reel");
    fire("touchmove", {
      type: "touchmove",
      timeStamp: 1_040,
      cancelable: true,
      touches: touchList({ identifier: 4, clientY: 360 }, { identifier: 9, clientY: 180 }),
    });
    const followed = position;
    fire("touchend", { type: "touchend", timeStamp: 1_044, changedTouches: touchList({ identifier: 9, clientY: 180 }) });
    assert.equal(lifts, 0, "the other finger ended the flick");
    assert.ok(Math.abs(position - followed) < 0.05, "the other finger moved the reel");
    fire("touchend", {
      type: "touchend",
      timeStamp: 1_070,
      changedTouches: touchList({ identifier: 4, clientY: 360.6 }),
    });
    assert.equal(lifts, 1);
    coast();
    assert.ok(position - origin > 2, `touchend did not free-spin: ${position - origin}`);
    assert.equal(velocity, 0);

    lifts = 0;
    const mouseAt = position;
    beginReelPointer({
      event: { type: "pointerdown", button: 0, pointerId: 5, pointerType: "mouse", clientY: 300, timeStamp: 3_000, cancelable: true },
      host,
      engine: wrapped,
      add,
      remove,
    });
    fire("pointermove", { type: "pointermove", pointerId: 5, pointerType: "mouse", clientY: 260, timeStamp: 3_030 });
    fire("pointerup", { type: "pointerup", pointerId: 5, pointerType: "mouse", clientY: 260, timeStamp: 3_050 });
    assert.equal(lifts, 1, "a mouse lift waited for a touch");
    coast();
    assert.ok(position - mouseAt > 2, "a mouse flick did not spin");

    lifts = 0;
    const cancelAt = position;
    beginReelPointer({
      event: { type: "pointerdown", button: 0, pointerId: 6, pointerType: "touch", clientY: 420, timeStamp: 5_000, cancelable: true },
      host,
      engine: wrapped,
      add,
      remove,
    });
    fire("touchstart", {
      type: "touchstart",
      timeStamp: 5_000,
      changedTouches: touchList({ identifier: 6, clientY: 420 }),
    });
    fire("touchmove", {
      type: "touchmove",
      timeStamp: 5_028,
      cancelable: true,
      touches: touchList({ identifier: 6, clientY: 380 }),
    });
    fire("pointerup", { type: "pointerup", pointerId: 6, pointerType: "touch", clientY: 420, timeStamp: 5_028 });
    assert.equal(lifts, 0, "pointerup ended the flick before touchcancel");
    fire("touchcancel", {
      type: "touchcancel",
      timeStamp: 5_060,
      changedTouches: touchList({ identifier: 6, clientY: 379.5 }),
    });
    assert.equal(lifts, 1, "touchcancel did not lift");
    coast();
    assert.ok(position - cancelAt > 2, "touchcancel did not free-spin");
  } finally {
    engine.destroy();
    globalThis.requestAnimationFrame = realFrame;
    globalThis.cancelAnimationFrame = realCancel;
  }
});

test("unmount drops the window listeners without inventing a lift", () => {
  const listeners = new Map<string, Set<(event: ReelPointerEvent) => void>>();
  const add = (type: string, listener: (event: ReelPointerEvent) => void) => {
    const set = listeners.get(type) ?? new Set();
    set.add(listener);
    listeners.set(type, set);
  };
  const remove = (type: string, listener: (event: ReelPointerEvent) => void) => {
    listeners.get(type)?.delete(listener);
  };
  const fire = (type: string, event: ReelPointerEvent) => {
    for (const listener of [...(listeners.get(type) ?? [])]) listener(event);
  };
  const calls: string[] = [];
  const engine = {
    pointerDown() {
      calls.push("down");
    },
    pointerMove() {
      calls.push("move");
    },
    pointerUp() {
      calls.push("up");
    },
  };
  const cancel = beginReelPointer({
    event: { type: "pointerdown", button: 0, pointerId: 3, clientY: 400, timeStamp: 10, cancelable: true },
    host: {
      focus() {},
      blur() {},
      getBoundingClientRect: () => ({ top: 0, height: 258 }),
    },
    engine,
    add,
    remove,
  });
  cancel();
  fire("pointermove", { type: "pointermove", pointerId: 3, clientY: 360, timeStamp: 30 });
  fire("touchend", { type: "touchend", timeStamp: 40, changedTouches: [{ clientY: 360 }] });
  assert.deepEqual(calls, ["down"]);
});

test("the reel column keeps the finger instead of scrolling the page", () => {
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.reel-column \{[\s\S]*?touch-action:\s*none/);
  assert.match(css, /\.reel-viewport \{[\s\S]*?touch-action:\s*none/);
  const snap = readFileSync(new URL("../components/page-snap.tsx", import.meta.url), "utf8");
  assert.match(snap, /reel-column/);
});
