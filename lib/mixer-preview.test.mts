import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { DELETE_AHOOGA_SECONDS } from "@/lib/delete-alarm";
import { LOCK_END_SECONDS } from "@/lib/lock-sound";
import { COINS_PREVIEW_S } from "@/lib/spin-overlay";
import { stretchEchoTailMs } from "@/lib/stretch-echo";
import {
  PREVIEW_INTERVAL_MS,
  createMixerPreview,
  type MixerPreviewClock,
} from "@/lib/mixer-preview";
import type { MixerControl } from "@/lib/sound-mixer";

type Timer = { fn: () => void; ms: number };

function fakeClock(): MixerPreviewClock & { fire: () => void; live: () => number; intervals: number[] } {
  let nextId = 1;
  const timers = new Map<number, Timer>();
  const intervals: number[] = [];
  return {
    intervals,
    setInterval(fn, ms) {
      const id = nextId;
      nextId += 1;
      timers.set(id, { fn, ms });
      intervals.push(ms);
      return id as unknown as ReturnType<typeof setInterval>;
    },
    clearInterval(id) {
      timers.delete(id as unknown as number);
    },
    fire() {
      for (const timer of [...timers.values()]) timer.fn();
    },
    live() {
      return timers.size;
    },
  };
}

function harness(start = 80) {
  const played: MixerControl[] = [];
  let level = start;
  const clock = fakeClock();
  const preview = createMixerPreview({
    play: (control) => played.push(control),
    percent: () => level,
    clock,
  });
  return {
    played,
    clock,
    preview,
    setLevel(next: number) {
      level = next;
    },
  };
}

test("a drag repeats the sample, then plays once more on release", () => {
  const { played, clock, preview } = harness();
  preview.pointerDown("reels");
  preview.input("reels");
  preview.input("reels");
  assert.deepEqual(played, ["reels"]);
  assert.equal(clock.intervals[0], PREVIEW_INTERVAL_MS.reels);
  clock.fire();
  clock.fire();
  assert.equal(played.length, 3);
  preview.pointerUp("reels");
  assert.equal(played.length, 4);
  const landed = played.length;
  preview.change("reels");
  clock.fire();
  assert.equal(played.length, landed);
  assert.equal(clock.live(), 0);
});

test("the horn, coins, lock, and pops wait longer than their own tails", () => {
  assert.ok(DELETE_AHOOGA_SECONDS * 1000 < PREVIEW_INTERVAL_MS.deleteHorn);
  assert.ok(COINS_PREVIEW_S * 1000 < PREVIEW_INTERVAL_MS.coins);
  assert.ok(LOCK_END_SECONDS * 1000 < PREVIEW_INTERVAL_MS.lockEnd);
  assert.ok(stretchEchoTailMs() < PREVIEW_INTERVAL_MS.stretchPops);
  const { clock, preview } = harness();
  preview.pointerDown("coins");
  preview.input("coins");
  preview.pointerDown("pops");
  preview.input("pops");
  assert.deepEqual(clock.intervals, [PREVIEW_INTERVAL_MS.coins, PREVIEW_INTERVAL_MS.pops]);
  preview.cancel();
  assert.equal(clock.live(), 0);
});

test("a tap or a keyboard step plays once, and a second change does not", () => {
  const tap = harness();
  tap.preview.pointerDown("flaps");
  tap.preview.input("flaps");
  tap.preview.pointerUp("flaps");
  tap.preview.change("flaps");
  tap.clock.fire();
  assert.deepEqual(tap.played, ["flaps"]);

  const keys = harness(40);
  keys.preview.input("master");
  keys.preview.input("master");
  keys.preview.change("master");
  assert.deepEqual(keys.played, ["master"]);
  keys.setLevel(55);
  keys.preview.change("master");
  assert.deepEqual(keys.played, ["master", "master"]);
});

test("release at 0% does not play, and cancel or unmount stops the loop", () => {
  const silent = harness(0);
  silent.preview.pointerDown("lever");
  silent.preview.input("lever");
  silent.preview.input("lever");
  silent.clock.fire();
  silent.preview.pointerUp("lever");
  silent.preview.change("lever");
  assert.deepEqual(silent.played, []);

  const drag = harness(60);
  drag.preview.pointerDown("pops");
  drag.preview.input("pops");
  drag.clock.fire();
  assert.equal(drag.played.length, 2);
  drag.preview.cancel();
  drag.clock.fire();
  drag.preview.pointerUp("pops");
  assert.equal(drag.played.length, 2);
  assert.equal(drag.clock.live(), 0);

  const replaced = harness(70);
  replaced.preview.pointerDown("coins");
  replaced.preview.input("coins");
  replaced.clock.fire();
  const before = replaced.played.length;
  replaced.preview.cancel("reels");
  replaced.clock.fire();
  assert.ok(replaced.played.length > before);
  replaced.preview.cancel("coins");
  const stopped = replaced.played.length;
  replaced.clock.fire();
  assert.equal(replaced.played.length, stopped);
  assert.equal(replaced.clock.live(), 0);
});

test("each slider previews its own family, and master borrows a reel click", () => {
  const source = readFileSync(new URL("./mixer-preview.ts", import.meta.url), "utf8");
  const ui = readFileSync(new URL("../components/sound-mixer.tsx", import.meta.url), "utf8");
  assert.match(source, /case "master":\s*case "ratchet":\s*case "ratchetLowPass":\s*playRatchetPreview\(\)/);
  assert.match(source, /playDeleteHornPreview\(\)/);
  assert.match(source, /playFlapPreview\(\)/);
  assert.match(source, /playLeverPreview\(\)/);
  assert.match(source, /playLockPreview\("end"\)/);
  assert.match(source, /playCoinsPreview\(\)/);
  assert.match(source, /playStretchPop\(\)/);
  assert.match(source, /playFreewheelPreview\(\)/);
  assert.match(ui, /mixerPreview\(\)\.cancel\(\)/);
  assert.equal(source.includes(".destination"), false);
});
