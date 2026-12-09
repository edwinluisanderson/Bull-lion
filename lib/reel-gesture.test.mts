import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";

import { createReelEngine, type StretchFrame } from "@/components/reel";
import { DIVIDER_BRIGHT, DIVIDER_DIM, dividerLevels, outerDividerLevels } from "@/lib/reel-dividers";
import { REEL_SPEED_CAP } from "@/lib/drum";
import { settleReels } from "@/lib/haptics";
import { COUNTS, REEL_ITEM_HEIGHT, WEIGHTS } from "@/lib/metals";
import { weightStretchBetween, weightStretchOrigin } from "@/lib/weight-stretch";
import {
  LANDING_KNOCK_GAIN,
  LANDING_PAWL_GAIN,
  loadReelClick,
  resetReelClickForTests,
} from "@/lib/reel-click";
import {
  betweenFaceVisible,
  centerFaceOffset,
  guestWindow,
  STRETCH_HOLD_MS,
  visibleCylinderFaces,
  type GuestCount,
} from "@/lib/stretch";

const queued: FrameRequestCallback[] = [];

function installFrame() {
  globalThis.requestAnimationFrame = (callback: FrameRequestCallback) => {
    queued.push(callback);
    return queued.length;
  };
  globalThis.cancelAnimationFrame = () => {};
}

function flushFrames() {
  const batch = queued.splice(0, queued.length);
  const time = performance.now() + 400;
  for (const callback of batch) callback(time);
}

function harness(start = COUNTS.indexOf(20)) {
  let position = start;
  let velocity = 0;
  let moving = false;
  let guest: GuestCount | null = null;
  let frame: StretchFrame | null = null;
  const engine = createReelEngine({
    initialIndex: start,
    setKinetics(next, speed) {
      position = next;
      velocity = speed;
    },
    getCount: () => COUNTS.length,
    onIndex() {},
    onMotion(next) {
      const previous = [moving];
      moving = next;
      settleReels(previous, [moving]);
    },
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
  });
  return {
    engine,
    read: () => ({ position, velocity, guest, frame }),
  };
}

function landingPairs(gains: number[]): number {
  let count = 0;
  for (let index = 0; index < gains.length - 1; index += 1) {
    if (gains[index] === LANDING_PAWL_GAIN && gains[index + 1] === LANDING_KNOCK_GAIN) count += 1;
  }
  return count;
}

type GainNode = { gain: { value: number }; connect: (target?: object) => void };

class FakeAudio {
  state: AudioContextState = "running";
  destination = {};
  currentTime = 0;
  gains: number[] = [];

  resume() {
    this.state = "running";
    return Promise.resolve();
  }

  decodeAudioData() {
    return Promise.resolve({ id: this.gains.length });
  }

  createGain(): GainNode {
    return {
      gain: { value: 1 },
      connect() {},
    };
  }

  createBiquadFilter() {
    return {
      type: "",
      Q: { value: 0 },
      frequency: {
        value: 20000,
        cancelScheduledValues() {},
        setValueAtTime() {},
        setTargetAtTime() {},
      },
      connect() {},
    };
  }

  createBufferSource() {
    const audio = this;
    const source = {
      buffer: null as object | null,
      playbackRate: { value: 1 },
      gainNode: null as GainNode | null,
      connect(node: GainNode) {
        source.gainNode = node;
      },
      start() {
        audio.gains.push(source.gainNode?.gain.value ?? -1);
      },
    };
    return source;
  }
}

function installAudio() {
  const fake = new FakeAudio();
  const host = globalThis as typeof globalThis & { window?: typeof globalThis };
  if (!host.window) {
    Object.defineProperty(host, "window", { configurable: true, writable: true, value: host });
  }
  Object.defineProperty(host.window ?? host, "AudioContext", {
    configurable: true,
    writable: true,
    value: function AudioContext() {
      return fake;
    },
  });
  host.fetch = (async () => ({
    ok: true,
    arrayBuffer: async () => new ArrayBuffer(8),
  })) as unknown as typeof fetch;
  return fake;
}

function coastUntilRest() {
  let now = performance.now();
  for (let frame = 0; frame < 400 && queued.length > 0; frame += 1) {
    const batch = queued.splice(0, queued.length);
    now += 16;
    for (const callback of batch) callback(now);
  }
}

afterEach(() => {
  resetReelClickForTests();
  mock.timers.reset();
});

function stretchCycle(engine: ReturnType<typeof createReelEngine>, time: number) {
  const y = 400;
  engine.pointerDown(y, time, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  engine.pointerMove(y + 180, time + STRETCH_HOLD_MS + 40);
  engine.pointerUp();
  flushFrames();
}

test("after stretch releases, a drag moves the reel and a fling spins it", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    for (const cycles of [1, 2, 3]) {
      const { engine, read } = harness();
      let time = 1_000;
      for (let cycle = 0; cycle < cycles; cycle += 1) {
        stretchCycle(engine, time);
        time += 1_000;
      }
      const rested = read().position;
      const y = 400;
      engine.pointerDown(y, time, 120, 258);
      engine.pointerMove(y + 70, time + 40);
      const dragged = read().position;
      assert.ok(Math.abs(dragged - rested) > 0.4, `drag after ${cycles} stretches did not move`);

      engine.pointerMove(y + 70, time + 80);
      engine.pointerMove(y + 160, time + 100);
      engine.pointerMove(y + 280, time + 120);
      const atRelease = read().position;
      engine.pointerUp();
      let spun = false;
      let now = performance.now();
      for (let frame = 0; frame < 6 && queued.length > 0; frame += 1) {
        const batch = queued.splice(0, queued.length);
        now += 16;
        for (const callback of batch) callback(now);
        if (Math.abs(read().position - atRelease) > 0.5) spun = true;
      }
      assert.equal(spun, true, `fling after ${cycles} stretches settled in place`);
      engine.destroy();
    }
  } finally {
    mock.timers.reset();
  }
});

function liftFaces(state: {
  position: number;
  guest: GuestCount | null;
  frame: StretchFrame | null;
}): number[] {
  const frame = state.frame;
  if (frame) {
    const rows = frame.rows
      .filter((row) => row.screenTop < REEL_ITEM_HEIGHT * 3 && row.screenTop + REEL_ITEM_HEIGHT > 0)
      .filter(
        (row) => row.role !== "between" || betweenFaceVisible(row.screenTop, REEL_ITEM_HEIGHT, frame.direction),
      )
      .sort((a, b) => a.screenTop - b.screenTop || a.value - b.value);
    const center = rows.findIndex((row) => row.centered);
    if (center >= 0) {
      return [center - 1, center, center + 1]
        .map((index) => rows[index]?.value)
        .filter((value): value is number => value !== undefined);
    }
  }
  return visibleFaces(state.position, state.guest);
}

function visibleFaces(position: number, guest: GuestCount | null): number[] {
  if (guest?.run?.length) return guestWindow(COUNTS, position, guest);
  const count = COUNTS.length;
  const center = Math.round(position);
  const at = (index: number) => COUNTS[((index % count) + count) % count];
  return [at(center - 1), at(center), at(center + 1)];
}

function settle(read: () => { position: number }) {
  let now = performance.now();
  for (let frame = 0; frame < 80 && queued.length > 0; frame += 1) {
    const batch = queued.splice(0, queued.length);
    now += 16;
    for (const callback of batch) callback(now);
  }
  return read().position;
}

test("a release keeps the centered face at the wrap and on a mixed window", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const y = 400;

  const wrap = harness(COUNTS.indexOf(100));
  wrap.engine.pointerDown(y, 1_000, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  wrap.engine.pointerMove(y - 90, 1_000 + STRETCH_HOLD_MS + 300);
  wrap.engine.pointerMove(y - 94, 1_000 + STRETCH_HOLD_MS + 320);
  const wrapHeld = liftFaces(wrap.read());
  assert.equal(wrapHeld.includes(1), false);
  assert.equal(wrapHeld.includes(200), true);
  assert.equal(wrapHeld.includes(100), true);
  wrap.engine.pointerUp();
  settle(wrap.read);
  const wrapRested = visibleFaces(wrap.read().position, wrap.read().guest);
  assert.equal(wrapRested.includes(1), false);
  assert.equal(wrapRested.includes(200), true);
  assert.equal(wrap.read().guest?.value, 200);
  wrap.engine.destroy();

  const mixed = harness(COUNTS.indexOf(50));
  mixed.engine.pointerDown(y, 2_000, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  mixed.engine.pointerUp();
  settle(mixed.read);
  mixed.engine.pointerDown(y, 3_000, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  mixed.engine.pointerMove(y + REEL_ITEM_HEIGHT, 3_000 + STRETCH_HOLD_MS + 200);
  mixed.engine.pointerUp();
  settle(mixed.read);
  assert.equal(mixed.read().guest?.value, 49);
  assert.deepEqual(visibleFaces(mixed.read().position, mixed.read().guest), [40, 49, 50]);
  const from = mixed.read().position;
  mixed.engine.pointerDown(y, 4_000, 40, 258);
  mixed.engine.pointerMove(y - 40, 4_300);
  mixed.engine.pointerMove(y - 80, 4_700);
  assert.equal(mixed.read().guest?.value, 49);
  assert.ok(Math.abs(mixed.read().position - from) > 0.5);
  mixed.engine.pointerUp();
  settle(mixed.read);
  assert.equal(mixed.read().guest?.value, 49);
  mixed.engine.destroy();
});

test("a one-step stretch to 200 can be dragged and flung, and 300 never appears", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  for (const cycle of [1, 2, 3]) {
    const { engine, read } = harness(COUNTS.indexOf(100));
    const time = 1_000;
    const y = 400;
    engine.pointerDown(y, time, 120, 258);
    mock.timers.tick(STRETCH_HOLD_MS);
    engine.pointerMove(y - 96, time + STRETCH_HOLD_MS + 40);
    engine.pointerUp();
    flushFrames();
    const restedFaces = read();
    const guest = restedFaces.guest;
    if (!guest?.run?.length) assert.fail("the one-step face was not kept");
    const faces = guestWindow(COUNTS, restedFaces.position, guest);
    assert.equal(faces.includes(300), false, `cycle ${cycle} showed 300`);
    assert.equal(faces.includes(200), true);
    assert.equal(faces.includes(1), false);
    const rested = read().position;
    engine.pointerDown(y, time + 800, 40, 258);
    engine.pointerMove(y + 80, time + 840);
    assert.ok(Math.abs(read().position - rested) > 0.4, `drag after one-step stretch ${cycle} did not move`);
    engine.pointerMove(y + 170, time + 870);
    engine.pointerMove(y + 280, time + 900);
    const atRelease = read().position;
    engine.pointerUp();
    let spun = false;
    let now = performance.now();
    for (let frame = 0; frame < 8 && queued.length > 0; frame += 1) {
      const batch = queued.splice(0, queued.length);
      now += 16;
      for (const callback of batch) callback(now);
      if (Math.abs(read().position - atRelease) > 0.5) spun = true;
    }
    assert.equal(spun, true, `fling after one-step stretch ${cycle} settled in place`);
    const after = read();
    if (after.guest) {
      assert.equal(guestWindow(COUNTS, after.position, after.guest).includes(300), false);
    }
    engine.destroy();
  }
});

test("a stretch from rest 100 to 200 keeps that custom and does not wrap", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const { engine, read } = harness(COUNTS.indexOf(100));
  const y = 400;
  engine.pointerDown(y, 1_000, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  engine.pointerMove(y - REEL_ITEM_HEIGHT, 1_000 + STRETCH_HOLD_MS + 40);
  engine.pointerUp();
  settle(read);
  const rested = read();
  const guest = rested.guest;
  if (!guest?.run?.length) assert.fail("stretch release dropped the custom notch");
  const faces = guestWindow(COUNTS, rested.position, guest);
  assert.equal(faces.includes(200), true);
  assert.equal(faces.includes(1), false);
  assert.equal(faces.includes(300), false);
  engine.destroy();
});

test("a fling after 1, 2, and 3 stretches lands with the pawl and knock", async () => {
  installFrame();
  const fake = installAudio();
  await loadReelClick();
  mock.timers.enable({ apis: ["setTimeout"] });
  for (const cycles of [1, 2, 3]) {
    fake.gains.length = 0;
    const { engine } = harness();
    let time = 1_000;
    for (let cycle = 0; cycle < cycles; cycle += 1) {
      stretchCycle(engine, time);
      time += 1_000;
    }
    const afterRelease = landingPairs(fake.gains);
    assert.equal(afterRelease, cycles, `release landing missing after ${cycles} stretches`);
    const y = 400;
    engine.pointerDown(y, time, 120, 258);
    engine.pointerMove(y + 70, time + 40);
    engine.pointerMove(y + 160, time + 70);
    engine.pointerMove(y + 280, time + 100);
    engine.pointerUp();
    coastUntilRest();
    assert.equal(
      landingPairs(fake.gains),
      cycles + 1,
      `fling landing missing after ${cycles} stretches`,
    );
    assert.equal(queued.length, 0);
    engine.destroy();
  }
});

test("wrap stretches keep the lift faces and rest on an exact notch", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const cases: { start: number; sign: number; steps: number; extra?: number }[] = [
    { start: 100, sign: -1, steps: 1 },
    { start: 100, sign: -1, steps: 2 },
    { start: 100, sign: -1, steps: 3 },
    { start: 100, sign: 1, steps: 1 },
    { start: 100, sign: 1, steps: 2 },
    { start: 100, sign: 1, steps: 3 },
    { start: 1, sign: 1, steps: 1 },
    { start: 1, sign: 1, steps: 2 },
    { start: 1, sign: 1, steps: 3 },
    { start: 100, sign: -1, steps: 1, extra: 5 },
  ];
  for (const item of cases) {
    const { engine, read } = harness(COUNTS.indexOf(item.start));
    const y0 = 400;
    let time = 5_000;
    engine.pointerDown(y0, time, 120, 258);
    mock.timers.tick(STRETCH_HOLD_MS);
    time += STRETCH_HOLD_MS;
    const travel = item.sign * (item.steps * REEL_ITEM_HEIGHT + (item.extra ?? 0));
    const moves = 8;
    for (let step = 1; step <= moves; step += 1) {
      time += 16;
      engine.pointerMove(y0 + (travel * step) / moves, time);
    }
    const centered = read().frame?.centered;
    engine.pointerUp();
    settle(read);
    const rested = read();
    const label = `${item.start} ${item.sign < 0 ? "up" : "down"} ${item.steps}${item.extra ? `+${item.extra}px` : ""}`;
    const restedFaces = visibleFaces(rested.position, rested.guest);
    if (COUNTS.includes(centered ?? -1)) {
      assert.equal(rested.guest, null, label);
      assert.ok(restedFaces.includes(centered ?? -1), label);
    } else {
      assert.equal(rested.guest?.value, centered, label);
      assert.ok(restedFaces.includes(centered ?? -1), label);
    }
    if ((centered ?? 0) > 100) assert.equal(restedFaces.includes(1), false, label);
    assert.ok(Math.abs(centerFaceOffset(rested.position)) < 1e-9, `${label} offset`);
    assert.ok(Math.abs(rested.position - Math.round(rested.position)) < 1e-9, `${label} notch`);
    engine.destroy();
  }
});

test("a metal drag release keeps the far outer light dim while the count reel jumps", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const flags = () => ({ motion: false, gesture: false });
  const metal = flags();
  const count = flags();
  const engineFor = (slot: { motion: boolean; gesture: boolean }, index: number) =>
    createReelEngine({
      initialIndex: index,
      setKinetics() {},
      getCount: () => COUNTS.length,
      onIndex() {},
      onMotion(moving) {
        slot.motion = moving;
      },
      onGestureMotion(moving) {
        slot.gesture = moving;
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
  const metalEngine = engineFor(metal, 2);
  const countEngine = engineFor(count, 0);
  const y = 400;
  metalEngine.pointerDown(y, 1_000, 40, 258);
  metalEngine.pointerMove(y + 24, 1_200);
  metalEngine.pointerUp();
  countEngine.jump(1);
  assert.equal(metal.motion, true);
  assert.equal(metal.gesture, true);
  assert.equal(count.motion, true);
  assert.equal(count.gesture, false);
  const moving = [metal.motion, false, count.motion];
  const handled = [metal.gesture, false, count.gesture];
  assert.equal(dividerLevels(moving).right, DIVIDER_BRIGHT);
  assert.deepEqual(outerDividerLevels(handled), { left: DIVIDER_BRIGHT, right: DIVIDER_DIM });
  metalEngine.destroy();
  countEngine.destroy();
});

test("a one-step stretch from 50 to 49 keeps 40 and then sits still", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const { engine, read } = harness(COUNTS.indexOf(50));
  const y = 400;
  const time = 8_000;
  engine.pointerDown(y, time, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  engine.pointerMove(y + REEL_ITEM_HEIGHT * 1.5, time + STRETCH_HOLD_MS + 300);
  const held = read().frame?.rows.find((row) => row.centered)?.value;
  assert.equal(held, 40);
  engine.pointerUp();
  settle(read);
  const rested = read();
  assert.equal(rested.guest, null);
  assert.deepEqual(visibleFaces(rested.position, rested.guest), [30, 40, 50]);
  const parked = rested.position;
  settle(read);
  assert.equal(read().position, parked);
  assert.deepEqual(visibleFaces(read().position, read().guest), [30, 40, 50]);
  engine.destroy();
});

function trackingHarness(start = COUNTS.indexOf(20), reduced = false, same = false) {
  let position = start;
  let velocity = 0;
  let moving = false;
  let guest: GuestCount | null = null;
  let frame: StretchFrame | null = null;
  let lastExpanded = start;
  let pending: { from: number; guest: GuestCount } | null = null;
  let removals = 0;
  const engine = createReelEngine({
    initialIndex: start,
    setKinetics(next, speed) {
      if (pending) {
        const expected = visibleCylinderFaces(COUNTS, pending.from, pending.guest);
        const actual = visibleCylinderFaces(COUNTS, next, null);
        assert.deepEqual(
          actual,
          expected,
          `removal changed the window at expanded ${pending.from} -> ${next}`,
        );
        pending = null;
        removals += 1;
      } else if (guest?.run?.length) {
        lastExpanded = next;
      }
      position = next;
      velocity = speed;
    },
    getCount: () => COUNTS.length,
    onIndex() {},
    onMotion(next) {
      const previous = [moving];
      moving = next;
      settleReels(previous, [moving]);
    },
    isReduced: () => reduced,
    isEnabled: () => true,
    getStretch: () => ({ stops: COUNTS, isValueEnabled: () => true }),
    onPieces() {},
    onStretchFrame(next) {
      frame = next;
    },
    onGuest(next) {
      if (guest?.run?.length && !next) pending = { from: lastExpanded, guest };
      guest = next;
    },
    alternatePullStops: () => false,
    speedCap: REEL_SPEED_CAP,
    pullSame: () => same,
    pullRandom: () => 0,
  });
  return {
    engine,
    read: () => ({ position, velocity, guest, frame, removals, pending }),
  };
}

test("a custom notch stays through a scroll in either direction until a spin", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  for (const reduced of [false, true]) {
    for (const direction of [1, -1] as const) {
      const { engine, read } = trackingHarness(COUNTS.indexOf(100), reduced);
      const y = 400;
      engine.pointerDown(y, 3_000, 120, 258);
      mock.timers.tick(STRETCH_HOLD_MS);
      engine.pointerMove(y - REEL_ITEM_HEIGHT, 3_000 + STRETCH_HOLD_MS + 40);
      engine.pointerUp();
      settle(read);
      assert.deepEqual(read().guest?.run, [200], `reduced ${reduced}`);
      engine.pointerDown(y, 4_000, 24, 258);
      engine.pointerMove(y + direction * REEL_ITEM_HEIGHT * 6, 5_000);
      engine.pointerUp();
      settle(read);
      assert.equal(read().removals, 0, "a scroll cleared the custom notch");
      assert.deepEqual(read().guest?.run, [200]);
      engine.lever(2);
      pumpPull();
      assert.ok(read().removals >= 1);
      assert.equal(read().guest, null);
      engine.destroy();
    }
  }
});

test("a place step from 20 rests on a printed stop going down and past 100 going up", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const down = trackingHarness(COUNTS.indexOf(20));
  const y = 400;
  const time = 9_000;
  down.engine.pointerDown(y, time, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  down.engine.pointerMove(y + REEL_ITEM_HEIGHT * 9 + 12, time + STRETCH_HOLD_MS + 80);
  down.engine.pointerUp();
  settle(down.read);
  assert.equal(down.read().guest, null);
  const downFaces = visibleCylinderFaces(COUNTS, down.read().position, null);
  assert.ok(downFaces.includes(10));
  assert.equal(downFaces.includes(200), false);
  down.engine.destroy();

  const up = trackingHarness(COUNTS.indexOf(20));
  up.engine.pointerDown(y, time + 5_000, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  up.engine.pointerMove(y - (REEL_ITEM_HEIGHT * 9 + 12), time + 5_000 + STRETCH_HOLD_MS + 80);
  up.engine.pointerUp();
  settle(up.read);
  assert.equal(up.read().guest?.value, 200);
  const upFaces = visibleCylinderFaces(COUNTS, up.read().position, up.read().guest);
  assert.ok(upFaces.includes(200));
  assert.equal(upFaces.includes(1), false);
  up.engine.destroy();
});

function pumpPull(ms = 16) {
  let now = performance.now();
  for (let frame = 0; frame < 500 && queued.length > 0; frame += 1) {
    const batch = queued.splice(0, queued.length);
    now += ms;
    for (const callback of batch) callback(now);
  }
}

test("a stretched number stays through a Same pull and clears on a finger spin", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const same = trackingHarness(COUNTS.indexOf(100), false, true);
  const y = 400;
  const time = 8_000;
  same.engine.pointerDown(y, time, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  same.engine.pointerMove(y - REEL_ITEM_HEIGHT, time + STRETCH_HOLD_MS + 300);
  same.engine.pointerUp();
  settle(same.read);
  assert.deepEqual(same.read().guest?.run, [200]);
  const stretched = visibleCylinderFaces(COUNTS, same.read().position, same.read().guest);
  assert.ok(stretched.includes(200));
  assert.equal(stretched.includes(1), false);
  same.engine.lever(2);
  pumpPull();
  assert.equal(same.read().removals, 0);
  assert.deepEqual(same.read().guest?.run, [200]);
  assert.ok(visibleCylinderFaces(COUNTS, same.read().position, same.read().guest).includes(200));
  same.engine.pointerDown(y, time + 4_000, 24, 258);
  same.engine.pointerMove(y + REEL_ITEM_HEIGHT * 4, time + 4_600);
  same.engine.pointerUp();
  settle(same.read);
  assert.equal(same.read().guest?.value, 200);
  same.engine.destroy();

  const random = trackingHarness(COUNTS.indexOf(100), false, false);
  random.engine.pointerDown(y, time + 30_000, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  random.engine.pointerMove(y - REEL_ITEM_HEIGHT, time + 30_000 + STRETCH_HOLD_MS + 300);
  random.engine.pointerUp();
  settle(random.read);
  assert.deepEqual(random.read().guest?.run, [200]);
  let scrollY = y;
  let scrollT = time + 40_000;
  random.engine.pointerDown(scrollY, scrollT, 24, 258);
  for (let step = 0; step < 12; step += 1) {
    scrollY += 50;
    scrollT += 200;
    random.engine.pointerMove(scrollY, scrollT);
  }
  random.engine.pointerUp();
  settle(random.read);
  assert.equal(random.read().guest?.value, 200);
  assert.equal(visibleCylinderFaces(COUNTS, random.read().position, random.read().guest).includes(200), false);
  random.engine.lever(2);
  pumpPull();
  assert.ok(random.read().removals >= 1);
  assert.equal(random.read().guest, null);
  const landed = visibleCylinderFaces(COUNTS, random.read().position, null);
  assert.ok(landed.every((value) => COUNTS.includes(value)));
  random.engine.destroy();
});

test("a long-press after a Same pull stretches the faces that are already showing", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const grams = WEIGHTS.map((weight) => weight.grams);
  const reels: { name: string; stops: readonly number[]; start: number; between?: typeof weightStretchBetween; origin?: typeof weightStretchOrigin }[] = [
    { name: "count", stops: COUNTS, start: COUNTS.indexOf(100) },
    {
      name: "weight",
      stops: grams,
      start: grams.findIndex((value) => value === 100),
      between: weightStretchBetween,
      origin: weightStretchOrigin,
    },
  ];
  try {
    for (const reel of reels) {
      let position = reel.start;
      let guest: GuestCount | null = null;
      const draw: { frame: StretchFrame | null } = { frame: null };
      const engine = createReelEngine({
        initialIndex: reel.start,
        setKinetics(next) {
          position = next;
        },
        getCount: () => reel.stops.length,
        onIndex() {},
        onMotion() {},
        isReduced: () => false,
        isEnabled: () => true,
        getStretch: () => ({
          stops: reel.stops,
          isValueEnabled: () => true,
          between: reel.between,
          origin: reel.origin,
        }),
        onPieces() {},
        onStretchFrame(next) {
          draw.frame = next;
        },
        onGuest(next) {
          guest = next;
        },
        alternatePullStops: () => false,
        speedCap: REEL_SPEED_CAP,
        pullSame: () => true,
        pullRandom: () => 0,
      });
      const y = 400;
      const time = 12_000;
      engine.pointerDown(y, time, 120, 258);
      mock.timers.tick(STRETCH_HOLD_MS);
      engine.pointerMove(y - REEL_ITEM_HEIGHT, time + STRETCH_HOLD_MS + 40);
      engine.pointerUp();
      settle(() => ({ position }));
      pumpPull();
      const current = guest as GuestCount | null;
      const beforePull = current ? guestWindow(reel.stops, position, current) : [];
      assert.ok(beforePull.length >= 2, `${reel.name} stretch did not keep a window: ${beforePull.join(",")}`);
      assert.ok(beforePull.includes(current?.value ?? -1), `${reel.name} dropped the custom`);
      engine.lever(reel.name === "weight" ? 1 : 2);
      pumpPull();
      const after = guest as GuestCount | null;
      const showing = after ? guestWindow(reel.stops, position, after) : visibleCylinderFaces(reel.stops, position, null);
      assert.deepEqual(showing, beforePull, `${reel.name} pull changed the window`);
      engine.pointerDown(y, time + 20_000, 120, 258);
      mock.timers.tick(STRETCH_HOLD_MS);
      const popped = draw.frame;
      assert.ok(popped, `${reel.name} long-press did not pop`);
      assert.equal(popped.centered, showing[1], `${reel.name} pop centered ${popped.centered}, window was ${showing.join(",")}`);
      for (const row of popped.rows) {
        assert.ok(
          showing.includes(row.value),
          `${reel.name} pop showed ${row.value}, window was ${showing.join(",")}`,
        );
      }
      engine.destroy();
    }
  } finally {
    mock.timers.reset();
  }
});
