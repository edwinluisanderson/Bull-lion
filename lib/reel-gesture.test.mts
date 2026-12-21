import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";

import { createReelEngine, type StretchFrame } from "@/components/reel";
import { DIVIDER_BRIGHT, DIVIDER_DIM, dividerLevels, outerDividerLevels } from "@/lib/reel-dividers";
import { REEL_SPEED_CAP } from "@/lib/drum";
import { settleReels } from "@/lib/haptics";
import { COUNTS, REEL_ITEM_HEIGHT, WEIGHTS } from "@/lib/metals";
import { weightStretchBetween, weightStretchLabel, weightStretchOrigin } from "@/lib/weight-stretch";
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
  originFor,
  sequenceFrom,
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

  const wrap = harness(COUNTS.indexOf(500));
  wrap.engine.pointerDown(y, 1_000, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  wrap.engine.pointerMove(y - 90, 1_000 + STRETCH_HOLD_MS + 300);
  wrap.engine.pointerMove(y - 94, 1_000 + STRETCH_HOLD_MS + 320);
  assert.equal(wrap.read().frame?.centered, 600);
  assert.equal(wrap.read().frame?.rows.find((row) => row.role === "pin")?.value, 1);
  assert.equal(wrap.read().frame?.rows.some((row) => row.value === 1 && row.role === "between"), false);
  wrap.engine.pointerUp();
  settle(wrap.read);
  const released = visibleFaces(wrap.read().position, wrap.read().guest);
  assert.equal(released[1], 600);
  assert.ok((released[0] ?? 0) < 600);
  assert.notDeepEqual(released, [1, 600, 2]);
  wrap.engine.destroy();

  const mixed = harness(COUNTS.indexOf(20));
  mixed.engine.pointerDown(y, 2_000, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  mixed.engine.pointerMove(y + 3 * 86, 2_000 + STRETCH_HOLD_MS + 200);
  mixed.engine.pointerUp();
  settle(mixed.read);
  assert.deepEqual(visibleFaces(mixed.read().position, mixed.read().guest), [10, 17, 18]);
  const from = mixed.read().position;
  mixed.engine.pointerDown(y, 4_000, 40, 258);
  mixed.engine.pointerMove(y - 12, 4_360);
  mixed.engine.pointerMove(y - 90, 4_360 + (90 - 12) / 0.028);
  assert.deepEqual(visibleFaces(mixed.read().position, mixed.read().guest), [17, 18, 20]);
  assert.ok(Math.abs(mixed.read().position - from) > 0.5);
  mixed.engine.pointerUp();
  settle(mixed.read);
  assert.deepEqual(visibleFaces(mixed.read().position, mixed.read().guest), [17, 18, 20]);
  mixed.engine.destroy();
});

test("a one-step stretch to 6 can be dragged and flung, and 7 never appears", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  for (const cycle of [1, 2, 3]) {
    const { engine, read } = harness(COUNTS.indexOf(5));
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
    assert.equal(faces.includes(7), false, `cycle ${cycle} showed 7`);
    assert.equal(faces.includes(6), true);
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
      assert.equal(guestWindow(COUNTS, after.position, after.guest).includes(7), false);
    }
    engine.destroy();
  }
});

test("a stretch from rest 20 to x18 keeps the faces that cleared the pin", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const { engine, read } = harness();
  stretchCycle(engine, 1_000);
  const rested = read();
  const guest = rested.guest;
  if (!guest?.run?.length) assert.fail("stretch release dropped the visible run");
  assert.deepEqual(guestWindow(COUNTS, rested.position, guest), [10, 18, 19]);
  assert.equal(guestWindow(COUNTS, rested.position, guest).includes(17), false);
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
    const held = liftFaces(read());
    engine.pointerUp();
    settle(read);
    const rested = read();
    const label = `${item.start} ${item.sign < 0 ? "up" : "down"} ${item.steps}${item.extra ? `+${item.extra}px` : ""}`;
    assert.deepEqual(visibleFaces(rested.position, rested.guest), held, label);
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

test("a one-step stretch from 50 to 40 keeps 25 and then sits still", () => {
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
  assert.deepEqual(visibleFaces(rested.position, rested.guest), [25, 40, 50]);
  const parked = rested.position;
  settle(read);
  assert.equal(read().position, parked);
  assert.deepEqual(visibleFaces(read().position, read().guest), [25, 40, 50]);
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

/** Finger y grows downward, which scrolls the reel toward lower indexes. */
function scrollUntilGone(
  engine: ReturnType<typeof createReelEngine>,
  read: ReturnType<typeof trackingHarness>["read"],
  direction: 1 | -1,
) {
  const y0 = 480;
  let time = 60_000;
  let y = y0;
  const before = read().removals;
  engine.pointerDown(y0, time, 24, 258);
  let parked: number | null = null;
  for (let step = 0; step < 160 && parked === null; step += 1) {
    y += direction * 8;
    time += 100;
    engine.pointerMove(y, time);
    if (read().removals > before) parked = read().position;
  }
  assert.ok(parked !== null, "added stops never left the window");
  y += direction * 8;
  time += 100;
  engine.pointerMove(y, time);
  const delta = read().position - parked;
  assert.ok(
    Math.abs(delta + (direction * 8) / REEL_ITEM_HEIGHT) < 1e-6,
    `scroll jumped after removal (${delta})`,
  );
  assert.equal(read().guest, null);
  engine.pointerUp();
  settle(read);
  assert.equal(read().pending, null);
  assert.equal(read().guest, null);
  const faces = visibleCylinderFaces(COUNTS, read().position, null);
  assert.ok(faces.every((value) => COUNTS.includes(value)));
  assert.ok(faces.length >= 3);
}

function stepUntilGone(
  engine: ReturnType<typeof createReelEngine>,
  read: ReturnType<typeof trackingHarness>["read"],
  direction: 1 | -1,
) {
  const before = read().removals;
  for (let step = 0; step < 16 && read().removals === before; step += 1) {
    engine.step(direction);
    settle(read);
  }
  assert.ok(read().removals > before, `arrow ${direction} left the added stops on the reel`);
  assert.equal(read().guest, null);
  assert.equal(read().pending, null);
  const faces = visibleCylinderFaces(COUNTS, read().position, null);
  assert.ok(faces.every((value) => COUNTS.includes(value)));
}

test("added stops leave once they roll out of the window, without a face change", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  for (const reduced of [false, true]) {
    for (const direction of [1, -1] as const) {
      const { engine, read } = trackingHarness(COUNTS.indexOf(20), reduced);
      stretchCycle(engine, 3_000);
      const run = read().guest?.run;
      assert.ok(run && run.length >= 2, `reduced ${reduced} did not keep a multi-stop run`);
      const held = read().removals;
      const y0 = 320;
      engine.pointerDown(y0, 4_000, 24, 258);
      engine.pointerMove(y0 + 12, 4_100);
      engine.pointerUp();
      settle(read);
      assert.equal(read().removals, held, "a short drag dropped the run early");
      assert.ok(read().guest?.run?.length);
      scrollUntilGone(engine, read, direction);
      engine.destroy();
    }
  }
});

test("a one-stop run leaves in either direction and a second stretch can leave again", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const { engine, read } = trackingHarness(COUNTS.indexOf(50));
  const y = 400;
  let time = 8_000;
  engine.pointerDown(y, time, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  engine.pointerMove(y + REEL_ITEM_HEIGHT * 1.5, time + STRETCH_HOLD_MS + 300);
  engine.pointerUp();
  settle(read);
  assert.deepEqual(read().guest?.run, [40]);
  scrollUntilGone(engine, read, 1);
  engine.jump(COUNTS.indexOf(50));
  settle(read);
  time = 20_000;
  engine.pointerDown(y, time, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  engine.pointerMove(y + REEL_ITEM_HEIGHT * 1.5, time + STRETCH_HOLD_MS + 300);
  engine.pointerUp();
  settle(read);
  assert.deepEqual(read().guest?.run, [40]);
  scrollUntilGone(engine, read, -1);
  assert.ok(read().removals >= 2);
  engine.destroy();
});

test("a handoff run of every in-between leaves by drag and by arrow", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  for (const direction of [1, -1] as const) {
    const dragged = trackingHarness(COUNTS.indexOf(20));
    const y = 400;
    const time = 9_000;
    dragged.engine.pointerDown(y, time, 120, 258);
    mock.timers.tick(STRETCH_HOLD_MS);
    dragged.engine.pointerMove(y + REEL_ITEM_HEIGHT * 9 + 12, time + STRETCH_HOLD_MS + 80);
    dragged.engine.pointerUp();
    settle(dragged.read);
    assert.equal(dragged.read().removals, 0);
    assert.ok(
      (dragged.read().guest?.run?.length ?? 0) >= 4,
      `handoff did not keep the whole gap: ${JSON.stringify(dragged.read().guest)} pos ${dragged.read().position}`,
    );
    scrollUntilGone(dragged.engine, dragged.read, direction);
    dragged.engine.destroy();

    const stepped = trackingHarness(COUNTS.indexOf(20));
    stepped.engine.pointerDown(y, time + 5_000, 120, 258);
    mock.timers.tick(STRETCH_HOLD_MS);
    stepped.engine.pointerMove(y + REEL_ITEM_HEIGHT * 9 + 12, time + 5_000 + STRETCH_HOLD_MS + 80);
    stepped.engine.pointerUp();
    settle(stepped.read);
    assert.ok((stepped.read().guest?.run?.length ?? 0) >= 4);
    stepUntilGone(stepped.engine, stepped.read, direction);
    stepped.engine.destroy();
  }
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
  const same = trackingHarness(COUNTS.indexOf(50), false, true);
  const y = 400;
  const time = 8_000;
  same.engine.pointerDown(y, time, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  same.engine.pointerMove(y + REEL_ITEM_HEIGHT * 1.5, time + STRETCH_HOLD_MS + 300);
  same.engine.pointerUp();
  settle(same.read);
  assert.deepEqual(same.read().guest?.run, [40]);
  const stretched = visibleCylinderFaces(COUNTS, same.read().position, same.read().guest);
  assert.ok(stretched.includes(40));
  same.engine.lever(2);
  pumpPull();
  assert.equal(same.read().removals, 0);
  assert.deepEqual(same.read().guest?.run, [40]);
  assert.ok(visibleCylinderFaces(COUNTS, same.read().position, same.read().guest).includes(40));
  scrollUntilGone(same.engine, same.read, 1);
  assert.equal(same.read().guest, null);
  same.engine.destroy();

  const random = trackingHarness(COUNTS.indexOf(50), false, false);
  random.engine.pointerDown(y, time + 30_000, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  random.engine.pointerMove(y + REEL_ITEM_HEIGHT * 1.5, time + 30_000 + STRETCH_HOLD_MS + 300);
  random.engine.pointerUp();
  settle(random.read);
  assert.deepEqual(random.read().guest?.run, [40]);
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
    { name: "count", stops: COUNTS, start: COUNTS.indexOf(10) },
    {
      name: "weight",
      stops: grams,
      start: grams.findIndex((value) => value === 10),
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
      engine.pointerMove(y + REEL_ITEM_HEIGHT, time + STRETCH_HOLD_MS + 40);
      engine.pointerUp();
      settle(() => ({ position }));
      pumpPull();
      const beforePull = guest ? guestWindow(reel.stops, position, guest) : [];
      assert.ok(beforePull.length === 3, `${reel.name} stretch did not keep a window: ${beforePull.join(",")}`);
      engine.lever(reel.name === "weight" ? 1 : 2);
      pumpPull();
      const showing = guest ? guestWindow(reel.stops, position, guest) : visibleCylinderFaces(reel.stops, position, null);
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

test("a printed neighbor hands off to a drag, and x1000 and 10 kg do too", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const y = 400;
  const time = 30_000;

  const printed = harness(COUNTS.indexOf(2));
  printed.engine.pointerDown(y, time, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  printed.engine.pointerMove(y + 40, time + STRETCH_HOLD_MS + 80);
  assert.equal(printed.read().frame, null);
  assert.equal(printed.read().guest, null);
  assert.ok(printed.read().position < COUNTS.indexOf(2));
  printed.engine.destroy();

  const cap = harness(COUNTS.indexOf(500));
  const countSequence = sequenceFrom(originFor(COUNTS, 500), "up");
  assert.equal(countSequence.at(-1), 1000);
  assert.equal(countSequence.includes(1), false);
  cap.engine.pointerDown(y, time + 5_000, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  cap.engine.pointerMove(y - 30, time + 5_000 + STRETCH_HOLD_MS + 40);
  assert.notEqual(cap.read().frame, null);
  assert.notEqual(cap.read().frame?.centered, 1);
  const capTravel = countSequence.length * REEL_ITEM_HEIGHT + 24;
  cap.engine.pointerMove(y - capTravel, time + 5_000 + STRETCH_HOLD_MS + 200);
  assert.equal(cap.read().frame, null);
  assert.equal(cap.read().guest?.run?.at(-1), 1000);
  assert.equal(cap.read().guest?.run?.includes(1), false);
  assert.ok((cap.read().guest?.run ?? []).every((value) => value <= 1000));
  cap.engine.destroy();

  const grams = WEIGHTS.map((weight) => weight.grams);
  const kilo = grams.findIndex((value) => value === 1000);
  const state: { position: number; guest: GuestCount | null; frame: StretchFrame | null } = {
    position: kilo,
    guest: null,
    frame: null,
  };
  const weight = createReelEngine({
    initialIndex: kilo,
    setKinetics(next) {
      state.position = next;
    },
    getCount: () => grams.length,
    onIndex() {},
    onMotion() {},
    isReduced: () => false,
    isEnabled: () => true,
    getStretch: () => ({
      stops: grams,
      isValueEnabled: () => true,
      between: weightStretchBetween,
      origin: weightStretchOrigin,
    }),
    onPieces() {},
    onStretchFrame(next) {
      state.frame = next;
    },
    onGuest(next) {
      state.guest = next;
    },
    alternatePullStops: () => false,
    speedCap: REEL_SPEED_CAP,
  });
  const weightSequence = weightStretchBetween(1000, weightStretchOrigin(grams, 1000).upper, "up");
  assert.equal(weightSequence.at(-1), 10000);
  assert.ok(weightSequence.every((value) => value <= 10000));
  weight.pointerDown(y, time + 10_000, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  weight.pointerMove(y - (weightSequence.length * REEL_ITEM_HEIGHT + 24), time + 10_000 + STRETCH_HOLD_MS + 200);
  assert.equal(state.frame, null);
  assert.equal(state.guest?.run?.at(-1), 10000);
  assert.ok((state.guest?.run ?? []).every((value) => value <= 10000 && value >= 2000));
  assert.ok(state.position > kilo);
  weight.destroy();
});

test("a grab, hold, and still release keep the labels that are already showing", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const y = 400;

  function frameLabels(frame: StretchFrame | null): number[] {
    return (frame?.rows ?? [])
      .slice()
      .sort((a, b) => a.screenTop - b.screenTop || a.value - b.value)
      .map((row) => row.value);
  }

  function open(stops: readonly number[], start: number, between?: typeof weightStretchBetween, origin?: typeof weightStretchOrigin) {
    const state: { position: number; guest: GuestCount | null; frame: StretchFrame | null } = {
      position: start,
      guest: null,
      frame: null,
    };
    const engine = createReelEngine({
      initialIndex: start,
      setKinetics(next) {
        state.position = next;
      },
      getCount: () => stops.length,
      onIndex() {},
      onMotion() {},
      isReduced: () => false,
      isEnabled: () => true,
      getStretch: () => ({ stops, isValueEnabled: () => true, between, origin }),
      onPieces() {},
      onStretchFrame(next) {
        state.frame = next;
      },
      onGuest(next) {
        state.guest = next;
      },
      alternatePullStops: () => false,
      speedCap: REEL_SPEED_CAP,
    });
    return { engine, state };
  }

  function windowOf(stops: readonly number[], position: number, guest: GuestCount | null): number[] {
    if (guest?.run?.length) return guestWindow(stops, position, guest);
    const count = stops.length;
    const center = Math.round(position);
    const at = (index: number) => stops[((index % count) + count) % count] ?? 0;
    return [at(center - 1), at(center), at(center + 1)];
  }

  function stretchTo(engine: ReturnType<typeof createReelEngine>, time: number, rows: number) {
    engine.pointerDown(y, time, 120, 258);
    mock.timers.tick(STRETCH_HOLD_MS);
    engine.pointerMove(y + rows * REEL_ITEM_HEIGHT, time + STRETCH_HOLD_MS + 40);
    engine.pointerUp();
    settle(() => ({ position: 0 }));
  }

  function still(engine: ReturnType<typeof createReelEngine>, time: number, stops: readonly number[], state: { position: number; guest: GuestCount | null; frame: StretchFrame | null }) {
    const before = windowOf(stops, state.position, state.guest);
    engine.pointerDown(y, time, 120, 258);
    mock.timers.tick(STRETCH_HOLD_MS);
    assert.deepEqual(frameLabels(state.frame), before, `hold changed ${before.join(",")}`);
    engine.pointerUp();
    settle(() => ({ position: state.position }));
    assert.equal(state.frame, null);
    assert.deepEqual(windowOf(stops, state.position, state.guest), before, `release changed ${before.join(",")}`);
    return before;
  }

  const count = open(COUNTS, COUNTS.indexOf(100));
  stretchTo(count.engine, 1_000, -2);
  const countHeld = still(count.engine, 8_000, COUNTS, count.state);
  assert.deepEqual(countHeld, [200, 300, 500]);
  assert.equal(countHeld.includes(100), false);
  count.engine.destroy();

  const grams = WEIGHTS.map((weight) => weight.grams);
  const hundred = grams.findIndex((value) => value === 100);
  const weight = open(grams, hundred, weightStretchBetween, weightStretchOrigin);
  stretchTo(weight.engine, 20_000, -1);
  const weightHeld = still(weight.engine, 28_000, grams, weight.state);
  assert.equal(weightHeld.includes(200), true);
  assert.notDeepEqual(weightHeld, [100, 100, 1000]);
  assert.equal(weightHeld.filter((value) => value === 100).length <= 1, true);
  weight.engine.destroy();

  const neighbor = open(COUNTS, COUNTS.indexOf(100));
  stretchTo(neighbor.engine, 40_000, -1);
  neighbor.engine.pointerDown(y, 46_000, 20, 258);
  neighbor.engine.pointerMove(y + 12, 46_360);
  neighbor.engine.pointerMove(y + REEL_ITEM_HEIGHT * 0.7, 46_360 + (REEL_ITEM_HEIGHT * 0.7 - 12) / 0.028);
  neighbor.engine.pointerUp();
  settle(() => ({ position: neighbor.state.position }));
  const beside = windowOf(COUNTS, neighbor.state.position, neighbor.state.guest);
  assert.deepEqual(beside, [50, 100, 200]);
  const afterNeighbor = still(neighbor.engine, 56_000, COUNTS, neighbor.state);
  assert.deepEqual(afterNeighbor, beside);
  neighbor.engine.destroy();

  const weightNeighbor = open(grams, hundred, weightStretchBetween, weightStretchOrigin);
  stretchTo(weightNeighbor.engine, 70_000, -1);
  weightNeighbor.engine.pointerDown(y, 76_000, 20, 258);
  weightNeighbor.engine.pointerMove(y + 12, 76_360);
  weightNeighbor.engine.pointerMove(y + REEL_ITEM_HEIGHT * 0.7, 76_360 + (REEL_ITEM_HEIGHT * 0.7 - 12) / 0.028);
  weightNeighbor.engine.pointerUp();
  settle(() => ({ position: weightNeighbor.state.position }));
  const weightBeside = windowOf(grams, weightNeighbor.state.position, weightNeighbor.state.guest);
  assert.equal(weightBeside.includes(200), true);
  assert.equal(weightBeside.includes(1000), false);
  const afterWeight = still(weightNeighbor.engine, 86_000, grams, weightNeighbor.state);
  assert.deepEqual(afterWeight, weightBeside);
  weightNeighbor.engine.destroy();
});

test("a moved down-stretch releases on the labels that were showing", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const y = 400;

  function frameTriple(frame: StretchFrame | null): number[] {
    return (frame?.rows ?? [])
      .filter((row) => {
        const mid = row.screenTop + REEL_ITEM_HEIGHT / 2;
        return mid >= 0 && mid < REEL_ITEM_HEIGHT * 3;
      })
      .sort((a, b) => a.screenTop - b.screenTop)
      .map((row) => row.value);
  }

  function runReel(stops: readonly number[], start: number, between?: typeof weightStretchBetween, origin?: typeof weightStretchOrigin) {
    const state: { position: number; guest: GuestCount | null; frame: StretchFrame | null } = {
      position: start,
      guest: null,
      frame: null,
    };
    const engine = createReelEngine({
      initialIndex: start,
      setKinetics(next) {
        state.position = next;
      },
      getCount: () => stops.length,
      onIndex() {},
      onMotion() {},
      isReduced: () => false,
      isEnabled: () => true,
      getStretch: () => ({ stops, isValueEnabled: () => true, between, origin }),
      onPieces() {},
      onStretchFrame(next) {
        state.frame = next;
      },
      onGuest(next) {
        state.guest = next;
      },
      alternatePullStops: () => false,
      speedCap: REEL_SPEED_CAP,
    });
    const pull = (time: number, rows: number) => {
      engine.pointerDown(y, time, 120, 258);
      mock.timers.tick(STRETCH_HOLD_MS);
      engine.pointerMove(y + rows * REEL_ITEM_HEIGHT, time + STRETCH_HOLD_MS + 40);
      const held = frameTriple(state.frame);
      engine.pointerUp();
      settle(() => ({ position: state.position }));
      const released = state.guest?.run?.length ? guestWindow(stops, state.position, state.guest) : [];
      return { held, released };
    };
    return { engine, pull };
  }

  const count = runReel(COUNTS, COUNTS.indexOf(100));
  count.pull(1_000, -2);
  const down = count.pull(8_000, 3);
  assert.deepEqual(down.held, [200, 270, 280]);
  assert.deepEqual(down.released, down.held);
  count.engine.destroy();

  const grams = WEIGHTS.map((weight) => weight.grams);
  const weight = runReel(grams, grams.findIndex((value) => value === 100), weightStretchBetween, weightStretchOrigin);
  const gramsDown = weight.pull(20_000, 3);
  assert.equal(gramsDown.held[1], 70);
  assert.deepEqual(gramsDown.released, gramsDown.held);
  weight.engine.destroy();
});

test("stretching up reuses a saved custom and keeps going past it", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const y = 400;
  const state: { position: number; guest: GuestCount | null; frame: StretchFrame | null } = {
    position: COUNTS.indexOf(100),
    guest: null,
    frame: null,
  };
  const engine = createReelEngine({
    initialIndex: state.position,
    setKinetics(next) {
      state.position = next;
    },
    getCount: () => COUNTS.length,
    onIndex() {},
    onMotion() {},
    isReduced: () => false,
    isEnabled: () => true,
    getStretch: () => ({ stops: COUNTS, isValueEnabled: () => true }),
    onPieces() {},
    onStretchFrame(next) {
      state.frame = next;
    },
    onGuest(next) {
      state.guest = next;
    },
    alternatePullStops: () => false,
    speedCap: REEL_SPEED_CAP,
  });
  const pull = (time: number, rows: number, release: boolean) => {
    engine.pointerDown(y, time, 120, 258);
    mock.timers.tick(STRETCH_HOLD_MS);
    engine.pointerMove(y + rows * REEL_ITEM_HEIGHT, time + STRETCH_HOLD_MS + 40);
    const held = (state.frame?.rows ?? [])
      .filter((row) => {
        const mid = row.screenTop + REEL_ITEM_HEIGHT / 2;
        return mid >= 0 && mid < REEL_ITEM_HEIGHT * 3;
      })
      .sort((a, b) => a.screenTop - b.screenTop)
      .map((row) => row.value);
    if (release) {
      engine.pointerUp();
      settle(() => ({ position: state.position }));
    }
    return held;
  };
  pull(1_000, -2, true);
  engine.pointerDown(y, 12_000, 120, 258);
  engine.pointerMove(y + 12, 12_360);
  engine.pointerMove(y + REEL_ITEM_HEIGHT, 12_360 + (REEL_ITEM_HEIGHT - 12) / 0.028);
  engine.pointerUp();
  settle(() => ({ position: state.position }));
  const seen: number[] = [];
  engine.pointerDown(y, 20_000, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  let blank = false;
  let handed = false;
  for (let step = 1; step <= 900 && !handed; step += 1) {
    engine.pointerMove(y - step * 12, 20_000 + STRETCH_HOLD_MS + step * 16);
    const frame = state.frame;
    if (!frame) {
      handed = true;
      break;
    }
    const faces = frame.rows
      .filter((row) => {
        const mid = row.screenTop + REEL_ITEM_HEIGHT / 2;
        return mid >= 0 && mid < REEL_ITEM_HEIGHT * 3;
      })
      .sort((a, b) => a.screenTop - b.screenTop)
      .map((row) => row.value);
    if (faces.length < 3) blank = true;
    if (seen.length === 0 || seen[seen.length - 1] !== frame.centered) seen.push(frame.centered);
  }
  assert.equal(blank, false);
  assert.equal(handed, true);
  for (let index = 1; index < seen.length; index += 1) {
    assert.ok(seen[index] > seen[index - 1], `${seen[index - 1]} then ${seen[index]}`);
  }
  assert.equal(seen.includes(300), true);
  assert.equal(seen.includes(310), true);
  assert.equal(seen.includes(490), true);
  const landed = state.guest ? guestWindow(COUNTS, state.position, state.guest) : [];
  assert.deepEqual(landed, [480, 490, 500]);
  assert.equal(landed.includes(200), false);
  assert.equal(landed.includes(280), false);
  const run = state.guest?.run ?? [];
  assert.equal(run.filter((value) => value === 300).length, 1);
  engine.destroy();
});

test("an ounce custom lands on the printed side, and an ounce stretch shows no gram faces", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const y = 400;
  const grams = WEIGHTS.map((weight) => weight.grams);
  const quarter = WEIGHTS.findIndex((weight) => weight.id === "1/4");
  const state: { position: number; guest: GuestCount | null; frame: StretchFrame | null } = {
    position: quarter,
    guest: null,
    frame: null,
  };
  const engine = createReelEngine({
    initialIndex: quarter,
    setKinetics(next) {
      state.position = next;
    },
    getCount: () => grams.length,
    onIndex() {},
    onMotion() {},
    isReduced: () => false,
    isEnabled: () => true,
    getStretch: () => ({
      stops: grams,
      isValueEnabled: () => true,
      between: weightStretchBetween,
      origin: weightStretchOrigin,
    }),
    onPieces() {},
    onStretchFrame(next) {
      state.frame = next;
    },
    onGuest(next) {
      state.guest = next;
    },
    alternatePullStops: () => false,
    speedCap: REEL_SPEED_CAP,
  });
  const marks = (values: readonly number[]) => values.map((value) => weightStretchLabel(value).mark);
  const triple = (frame: StretchFrame | null) =>
    (frame?.rows ?? [])
      .filter((row) => {
        const mid = row.screenTop + REEL_ITEM_HEIGHT / 2;
        return mid >= 0 && mid < REEL_ITEM_HEIGHT * 3;
      })
      .sort((a, b) => a.screenTop - b.screenTop)
      .map((row) => row.value);
  const windowMarks = () =>
    marks(state.guest?.run?.length ? guestWindow(grams, state.position, state.guest) : []);
  const stripMarks = () => {
    const items = grams.slice();
    if (state.guest?.run?.length && state.guest.insertAfter != null) {
      items.splice(state.guest.insertAfter + 1, 0, ...state.guest.run);
    }
    return marks(items);
  };
  const noGrams = (labels: readonly string[], where: string) => {
    for (const label of labels) {
      assert.equal(/\d+ g$/.test(label), false, `${where} showed ${label}`);
      assert.equal(label.endsWith(" g"), false, `${where} showed ${label}`);
    }
  };

  engine.pointerDown(y, 1_000, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  engine.pointerMove(y + REEL_ITEM_HEIGHT * 0.85, 1_000 + STRETCH_HOLD_MS + 80);
  assert.deepEqual(marks(triple(state.frame)), ["1/10 oz", "1/5 oz", "1/4 oz"]);
  engine.pointerUp();
  settle(() => ({ position: state.position }));
  assert.deepEqual(windowMarks(), ["1/10 oz", "1/5 oz", "1/4 oz"]);

  engine.pointerDown(y, 8_000, 120, 258);
  engine.pointerMove(y + 12, 8_360);
  engine.pointerMove(y + REEL_ITEM_HEIGHT, 8_360 + (REEL_ITEM_HEIGHT - 12) / 0.028);
  engine.pointerUp();
  settle(() => ({ position: state.position }));
  assert.deepEqual(windowMarks(), ["1 kg", "1/10 oz", "1/5 oz"]);

  engine.pointerDown(y, 16_000, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  engine.pointerMove(y + REEL_ITEM_HEIGHT, 16_000 + STRETCH_HOLD_MS + 80);
  const held = marks(triple(state.frame));
  assert.deepEqual(held, ["1 kg", "1/20 oz", "1/10 oz"]);
  noGrams(held, "1/20 stretch");
  engine.pointerUp();
  settle(() => ({ position: state.position }));
  assert.deepEqual(windowMarks(), ["1 kg", "1/20 oz", "1/10 oz"]);
  const strip = stripMarks();
  const kilo = strip.indexOf("1 kg");
  const twentieth = strip.indexOf("1/20 oz");
  const tenth = strip.indexOf("1/10 oz");
  assert.ok(kilo >= 0 && twentieth === kilo + 1 && tenth === twentieth + 1, strip.join(", "));
  assert.ok(twentieth < tenth);
  engine.destroy();

  const again: typeof state = {
    position: WEIGHTS.findIndex((weight) => weight.id === "1/10"),
    guest: null,
    frame: null,
  };
  const upward = createReelEngine({
    initialIndex: again.position,
    setKinetics(next) {
      again.position = next;
    },
    getCount: () => grams.length,
    onIndex() {},
    onMotion() {},
    isReduced: () => false,
    isEnabled: () => true,
    getStretch: () => ({
      stops: grams,
      isValueEnabled: () => true,
      between: weightStretchBetween,
      origin: weightStretchOrigin,
    }),
    onPieces() {},
    onStretchFrame(next) {
      again.frame = next;
    },
    onGuest(next) {
      again.guest = next;
    },
    alternatePullStops: () => false,
    speedCap: REEL_SPEED_CAP,
  });
  upward.pointerDown(y, 30_000, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  upward.pointerMove(y + REEL_ITEM_HEIGHT * 1.85, 30_000 + STRETCH_HOLD_MS + 80);
  noGrams(marks(triple(again.frame)), "down to 1/25");
  assert.equal(weightStretchLabel(again.frame?.centered ?? 0).mark, "1/25 oz");
  upward.pointerUp();
  settle(() => ({ position: again.position }));
  upward.pointerDown(y, 40_000, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  const shown = new Set<string>();
  for (let step = 1; step <= 12; step += 1) {
    upward.pointerMove(y - step * REEL_ITEM_HEIGHT, 40_000 + STRETCH_HOLD_MS + step * 30);
    for (const value of triple(again.frame)) shown.add(weightStretchLabel(value).mark);
    if (again.guest?.run?.length) {
      for (const value of guestWindow(grams, again.position, again.guest)) {
        shown.add(weightStretchLabel(value).mark);
      }
      for (const value of again.guest.run) shown.add(weightStretchLabel(value).mark);
    }
  }
  upward.pointerUp();
  settle(() => ({ position: again.position }));
  if (again.guest?.run?.length) {
    for (const value of again.guest.run) shown.add(weightStretchLabel(value).mark);
    for (const value of guestWindow(grams, again.position, again.guest)) {
      shown.add(weightStretchLabel(value).mark);
    }
  }
  noGrams([...shown], "back toward 1/10");
  assert.equal([...shown].some((label) => label === "2 g" || label === "3 g"), false);
  upward.destroy();
});

test("a long press on 1 oz keeps 3/4 beside it, and a small drag up does not invent 3 oz", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const y = 400;
  const grams = WEIGHTS.map((weight) => weight.grams);
  const ounce = WEIGHTS.findIndex((weight) => weight.id === "1oz");
  const state: { position: number; guest: GuestCount | null; frame: StretchFrame | null } = {
    position: ounce,
    guest: null,
    frame: null,
  };
  const engine = createReelEngine({
    initialIndex: ounce,
    setKinetics(next) {
      state.position = next;
    },
    getCount: () => grams.length,
    onIndex() {},
    onMotion() {},
    isReduced: () => false,
    isEnabled: () => true,
    getStretch: () => ({
      stops: grams,
      isValueEnabled: () => true,
      between: weightStretchBetween,
      origin: weightStretchOrigin,
    }),
    onPieces() {},
    onStretchFrame(next) {
      state.frame = next;
    },
    onGuest(next) {
      state.guest = next;
    },
    alternatePullStops: () => false,
    speedCap: REEL_SPEED_CAP,
  });
  const marks = (values: readonly number[]) => values.map((value) => weightStretchLabel(value).mark);
  const triple = (frame: StretchFrame | null) =>
    (frame?.rows ?? [])
      .filter((row) => {
        const mid = row.screenTop + REEL_ITEM_HEIGHT / 2;
        return mid >= 0 && mid < REEL_ITEM_HEIGHT * 3;
      })
      .sort((a, b) => a.screenTop - b.screenTop)
      .map((row) => row.value);
  const windowMarks = () =>
    marks(state.guest?.run?.length ? guestWindow(grams, state.position, state.guest) : []);

  engine.pointerDown(y, 1_000, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  engine.pointerMove(y + REEL_ITEM_HEIGHT * 0.85, 1_000 + STRETCH_HOLD_MS + 80);
  assert.deepEqual(marks(triple(state.frame)), ["1/2 oz", "3/4 oz", "1 oz"]);
  engine.pointerUp();
  settle(() => ({ position: state.position }));
  assert.deepEqual(windowMarks(), ["1/2 oz", "3/4 oz", "1 oz"]);

  engine.pointerDown(y, 8_000, 120, 258);
  engine.pointerMove(y - 12, 8_360);
  engine.pointerMove(y - REEL_ITEM_HEIGHT, 8_360 + (REEL_ITEM_HEIGHT - 12) / 0.028);
  engine.pointerUp();
  settle(() => ({ position: state.position }));
  assert.deepEqual(windowMarks(), ["3/4 oz", "1 oz", "2 oz"]);

  const parked = state.position;
  engine.pointerDown(y, 16_000, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  assert.equal(state.position, parked);
  assert.deepEqual(marks(triple(state.frame)), ["3/4 oz", "1 oz", "2 oz"]);
  assert.equal(weightStretchLabel(state.frame?.centered ?? 0).mark, "1 oz");

  const seen = new Set<string>(marks(triple(state.frame)));
  engine.pointerMove(y - 28, 16_000 + STRETCH_HOLD_MS + 60);
  for (const value of triple(state.frame)) seen.add(weightStretchLabel(value).mark);
  if (state.guest?.run?.length) {
    for (const value of guestWindow(grams, state.position, state.guest)) seen.add(weightStretchLabel(value).mark);
    for (const value of state.guest.run) seen.add(weightStretchLabel(value).mark);
  }
  engine.pointerUp();
  settle(() => ({ position: state.position }));
  assert.deepEqual(windowMarks(), ["3/4 oz", "1 oz", "2 oz"]);
  assert.equal(seen.has("3 oz"), false);
  assert.equal([...seen].some((label) => /\d+ g$/.test(label)), false);
  engine.destroy();
});

test("a saved gram custom does not pull the next release out of value order", () => {
  installFrame();
  mock.timers.enable({ apis: ["setTimeout"] });
  const y = 400;
  const grams = WEIGHTS.map((weight) => weight.grams);
  const at = (id: string) => WEIGHTS.findIndex((weight) => weight.id === id);
  function open(start: number) {
    const state: { position: number; guest: GuestCount | null; frame: StretchFrame | null } = {
      position: start,
      guest: null,
      frame: null,
    };
    const engine = createReelEngine({
      initialIndex: start,
      setKinetics(next) {
        state.position = next;
      },
      getCount: () => grams.length,
      onIndex() {},
      onMotion() {},
      isReduced: () => false,
      isEnabled: () => true,
      getStretch: () => ({
        stops: grams,
        isValueEnabled: () => true,
        between: weightStretchBetween,
        origin: weightStretchOrigin,
      }),
      onPieces() {},
      onStretchFrame(next) {
        state.frame = next;
      },
      onGuest(next) {
        state.guest = next;
      },
      alternatePullStops: () => false,
      speedCap: REEL_SPEED_CAP,
    });
    const marks = (values: readonly number[]) => values.map((value) => weightStretchLabel(value).mark);
    const triple = (frame: StretchFrame | null) =>
      (frame?.rows ?? [])
        .filter((row) => {
          const mid = row.screenTop + REEL_ITEM_HEIGHT / 2;
          return mid >= 0 && mid < REEL_ITEM_HEIGHT * 3;
        })
        .sort((a, b) => a.screenTop - b.screenTop)
        .map((row) => row.value);
    const windowMarks = () =>
      marks(state.guest?.run?.length ? guestWindow(grams, state.position, state.guest) : []);
    const drag = (time: number, rows: number) => {
      engine.pointerDown(y, time, 120, 258);
      const travel = rows * REEL_ITEM_HEIGHT;
      const first = Math.sign(travel || 1) * 12;
      engine.pointerMove(y + first, time + 360);
      engine.pointerMove(y + travel, time + 360 + Math.abs(travel - first) / 0.028);
      engine.pointerUp();
      settle(() => ({ position: state.position }));
    };
    const stretch = (time: number, rows: number, release: boolean) => {
      engine.pointerDown(y, time, 120, 258);
      mock.timers.tick(STRETCH_HOLD_MS);
      engine.pointerMove(y + rows * REEL_ITEM_HEIGHT, time + STRETCH_HOLD_MS + 80);
      const held = marks(triple(state.frame));
      if (release) {
        engine.pointerUp();
        settle(() => ({ position: state.position }));
      }
      return held;
    };
    return { engine, state, marks, triple, windowMarks, drag, stretch };
  }

  const ordered = (labels: readonly string[]) => {
    const gramsOf = (label: string) => {
      if (label === "1 kg") return 1000;
      const match = /^(\d+(?:\.\d+)?) g$/.exec(label);
      return match ? Number(match[1]) : Number.NaN;
    };
    for (let index = 1; index < labels.length; index += 1) {
      assert.ok(gramsOf(labels[index - 1]) < gramsOf(labels[index]), labels.join(" | "));
    }
  };

  const hundred = open(at("100g"));
  hundred.stretch(1_000, -1.85, true);
  assert.equal(hundred.windowMarks()[1], "300 g");
  hundred.drag(8_000, 2);
  assert.equal(hundred.windowMarks()[1], "100 g");
  const down = hundred.stretch(16_000, 2.85, true);
  assert.deepEqual(down, ["50 g", "70 g", "80 g"]);
  assert.deepEqual(hundred.windowMarks(), ["50 g", "70 g", "80 g"]);
  ordered(hundred.windowMarks());
  hundred.engine.destroy();

  const fiftyDown = open(at("50g"));
  fiftyDown.stretch(1_000, -0.85, true);
  assert.equal(fiftyDown.windowMarks()[1], "60 g");
  fiftyDown.drag(8_000, 1);
  assert.deepEqual(fiftyDown.windowMarks(), ["25 g", "50 g", "60 g"]);
  const toForty = fiftyDown.stretch(16_000, 0.85, true);
  assert.deepEqual(toForty, ["25 g", "40 g", "50 g"]);
  assert.deepEqual(fiftyDown.windowMarks(), ["25 g", "40 g", "50 g"]);
  ordered(fiftyDown.windowMarks());
  fiftyDown.engine.destroy();

  const fiftyUp = open(at("50g"));
  fiftyUp.stretch(1_000, 0.85, true);
  assert.equal(fiftyUp.windowMarks()[1], "40 g");
  fiftyUp.drag(8_000, -1);
  assert.deepEqual(fiftyUp.windowMarks(), ["40 g", "50 g", "100 g"]);
  const toSixty = fiftyUp.stretch(16_000, -0.85, true);
  assert.deepEqual(toSixty, ["50 g", "60 g", "100 g"]);
  assert.deepEqual(fiftyUp.windowMarks(), ["50 g", "60 g", "100 g"]);
  ordered(fiftyUp.windowMarks());
  fiftyUp.engine.destroy();

  const ninety = open(at("100g"));
  ninety.stretch(1_000, 1.85, true);
  assert.equal(ninety.windowMarks()[1], "80 g");
  ninety.drag(8_000, -1);
  assert.deepEqual(ninety.windowMarks(), ["80 g", "90 g", "100 g"]);
  ninety.engine.pointerDown(y, 16_000, 120, 258);
  mock.timers.tick(STRETCH_HOLD_MS);
  const stepped: string[] = [];
  for (const rows of [0.95, 1.95, 2.95]) {
    ninety.engine.pointerMove(y + rows * REEL_ITEM_HEIGHT, 16_000 + STRETCH_HOLD_MS + 40);
    const mark = weightStretchLabel(ninety.state.frame?.centered ?? 0).mark;
    if (stepped.at(-1) !== mark) stepped.push(mark);
  }
  assert.deepEqual(stepped.slice(0, 3), ["89 g", "88 g", "87 g"]);
  ninety.engine.destroy();
});
