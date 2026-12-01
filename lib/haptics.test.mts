import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test } from "node:test";

import { LEVER_TICK_VIBRATE_MS, leverTick } from "@/lib/lever-sound";
import {
  HAPTIC_DETENT_MS,
  HAPTIC_MIN_GAP_MS,
  HAPTIC_PAGE_TICK_MS,
  HAPTIC_REEL_LANDING_MS,
  HAPTIC_STAGE_MS,
  HAPTIC_STOP_MS,
  hapticClick,
  hapticDetent,
  hapticPageLand,
  hapticPageTick,
  hapticReelLanding,
  resetHapticQueue,
  settleReels,
} from "@/lib/haptics";
import { resetReelClickForTests, reelSnap } from "@/lib/reel-click";
import { playSettledLanding } from "@/lib/reel-landing";

type Vibrate = (pattern: number | number[]) => boolean;

const vibrateDescriptor = Object.getOwnPropertyDescriptor(Navigator.prototype, "vibrate");
const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window");

afterEach(() => {
  resetHapticQueue();
  resetReelClickForTests();
  if (vibrateDescriptor) {
    Object.defineProperty(Navigator.prototype, "vibrate", vibrateDescriptor);
  } else {
    delete (Navigator.prototype as { vibrate?: Vibrate }).vibrate;
  }
  if (windowDescriptor) {
    Object.defineProperty(globalThis, "window", windowDescriptor);
  } else {
    delete (globalThis as { window?: unknown }).window;
  }
});

function installVibrate(impl: Vibrate) {
  Object.defineProperty(Navigator.prototype, "vibrate", {
    configurable: true,
    writable: true,
    value: impl,
  });
}

function vibrateDurations(pattern: number | number[]): number[] {
  const steps = Array.isArray(pattern) ? pattern : [pattern];
  return steps.filter((_, index) => index % 2 === 0);
}

test("a lit reel stop is a 6ms buzz, the same length as the page tick", () => {
  const calls: Array<number | number[]> = [];
  installVibrate((pattern) => {
    calls.push(pattern);
    return true;
  });

  assert.equal(hapticDetent(), true);

  assert.deepEqual(calls, [HAPTIC_DETENT_MS]);
  assert.equal(HAPTIC_DETENT_MS, 6);
  assert.equal(HAPTIC_DETENT_MS, HAPTIC_PAGE_TICK_MS);
  assert.equal(HAPTIC_MIN_GAP_MS, 40);
});

test("finger lift, keyboard step, jump, and the lever start stay a 15ms tap", () => {
  const calls: Array<number | number[]> = [];
  installVibrate((pattern) => {
    calls.push(pattern);
    return true;
  });

  hapticClick();

  assert.deepEqual(calls, [HAPTIC_STOP_MS]);
  assert.equal(HAPTIC_STOP_MS, 15);
});

test("rapid lit stops drop late ticks instead of queueing them", async () => {
  const calls: Array<number | number[]> = [];
  installVibrate((pattern) => {
    calls.push(pattern);
    return true;
  });
  let now = 1_000;
  const nowDescriptor = Object.getOwnPropertyDescriptor(performance, "now");
  Object.defineProperty(performance, "now", { configurable: true, value: () => now });

  hapticDetent();
  hapticDetent();
  hapticDetent();
  assert.deepEqual(calls, [HAPTIC_DETENT_MS]);

  now += HAPTIC_MIN_GAP_MS - 1;
  hapticDetent();
  assert.deepEqual(calls, [HAPTIC_DETENT_MS]);

  now += 1;
  hapticDetent();
  assert.deepEqual(calls, [HAPTIC_DETENT_MS, HAPTIC_DETENT_MS]);

  now += 10;
  hapticClick();
  hapticClick();
  assert.deepEqual(calls, [HAPTIC_DETENT_MS, HAPTIC_DETENT_MS]);

  now += 5;
  playSettledLanding();
  hapticDetent();
  assert.deepEqual(calls, [HAPTIC_DETENT_MS, HAPTIC_DETENT_MS, HAPTIC_REEL_LANDING_MS]);

  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual(calls, [HAPTIC_DETENT_MS, HAPTIC_DETENT_MS, HAPTIC_REEL_LANDING_MS]);

  if (nowDescriptor) Object.defineProperty(performance, "now", nowDescriptor);
});

test("prefers-reduced-motion does not suppress the click", () => {
  const calls: Array<number | number[]> = [];
  installVibrate((pattern) => {
    calls.push(pattern);
    return true;
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    writable: true,
    value: {
      matchMedia: (query: string) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
        media: query,
      }),
    },
  });

  hapticDetent();
  resetHapticQueue();
  hapticReelLanding();
  resetHapticQueue();
  hapticClick();
  resetHapticQueue();
  hapticPageTick();
  resetHapticQueue();
  hapticPageLand();

  assert.equal(calls.length, 5);
});

test("missing vibrate support is a no-op", () => {
  delete (Navigator.prototype as { vibrate?: Vibrate }).vibrate;
  assert.equal("vibrate" in navigator, false);
  assert.doesNotThrow(() => hapticClick());
  assert.doesNotThrow(() => hapticDetent());
  assert.doesNotThrow(() => hapticReelLanding());
  assert.doesNotThrow(() => hapticPageTick());
  assert.doesNotThrow(() => hapticPageLand());
  assert.doesNotThrow(() => leverTick());
});

test("a thrown or rejected vibrate call stays inside the helper", () => {
  installVibrate(() => {
    throw new Error("blocked");
  });
  assert.doesNotThrow(() => hapticClick());
  assert.doesNotThrow(() => hapticDetent());
  assert.doesNotThrow(() => hapticReelLanding());
  assert.doesNotThrow(() => playSettledLanding());
  assert.doesNotThrow(() => reelSnap());
  resetHapticQueue();

  let returned = true;
  installVibrate(() => {
    returned = false;
    return false;
  });
  assert.doesNotThrow(() => hapticClick());
  assert.equal(returned, false);
});

function applyMotion(previous: boolean[], reel: number, moving: boolean): boolean[] {
  const next = previous.slice();
  next[reel] = moving;
  settleReels(previous, next);
  return next;
}

test("vibrate(0) is called once when the last reel settles", () => {
  const calls: Array<number | number[]> = [];
  installVibrate((pattern) => {
    calls.push(pattern);
    return true;
  });

  let moving = [true, true, true];
  moving = applyMotion(moving, 0, false);
  assert.deepEqual(calls, []);
  moving = applyMotion(moving, 1, false);
  assert.deepEqual(calls, []);
  applyMotion(moving, 2, false);
  assert.deepEqual(calls, [0]);
});

test("a reel landing is not followed by vibrate(0)", () => {
  const calls: Array<number | number[]> = [];
  installVibrate((pattern) => {
    calls.push(pattern);
    return true;
  });
  let now = 8_000;
  const nowDescriptor = Object.getOwnPropertyDescriptor(performance, "now");
  Object.defineProperty(performance, "now", { configurable: true, value: () => now });
  hapticDetent();
  playSettledLanding();
  settleReels([true, false, false], [false, false, false]);
  now += 200;
  settleReels([false, false, false], [false, false, false]);
  assert.equal(calls.at(-1), HAPTIC_REEL_LANDING_MS);
  assert.equal(calls.includes(0), false);
  if (nowDescriptor) Object.defineProperty(performance, "now", nowDescriptor);
});

test("vibrate(0) is not called when one reel settles while another is still moving", () => {
  const calls: Array<number | number[]> = [];
  installVibrate((pattern) => {
    calls.push(pattern);
    return true;
  });

  settleReels([true, true, false], [false, true, false]);
  settleReels([true, false, false], [true, false, false]);

  assert.deepEqual(calls, []);
});

test("reel landing and the stretch-release snap are one 20ms buzz", () => {
  const calls: Array<number | number[]> = [];
  installVibrate((pattern) => {
    calls.push(pattern);
    return true;
  });
  let now = 5_000;
  const nowDescriptor = Object.getOwnPropertyDescriptor(performance, "now");
  Object.defineProperty(performance, "now", { configurable: true, value: () => now });

  playSettledLanding();
  hapticDetent();
  settleReels([true, false, false], [false, false, false]);
  assert.deepEqual(calls, [HAPTIC_REEL_LANDING_MS]);
  assert.equal(HAPTIC_REEL_LANDING_MS, 20);
  assert.equal(calls[0], 20);

  now += 10;
  hapticReelLanding();
  assert.deepEqual(calls, [20, 20]);

  now += HAPTIC_REEL_LANDING_MS - 1;
  settleReels([true, false, false], [false, false, false]);
  assert.deepEqual(calls, [20, 20]);

  now += 1;
  settleReels([true, false, false], [false, false, false]);
  assert.deepEqual(calls, [20, 20]);
  now += HAPTIC_MIN_GAP_MS;
  hapticDetent();
  settleReels([true, false, false], [false, false, false]);
  assert.deepEqual(calls, [20, 20, HAPTIC_DETENT_MS, 0]);

  if (nowDescriptor) Object.defineProperty(performance, "now", nowDescriptor);
});

test("lever stage B is one 40ms buzz and its protect window covers that buzz", () => {
  const calls: Array<number | number[]> = [];
  installVibrate((pattern) => {
    calls.push(pattern);
    return true;
  });
  let now = 7_000;
  const nowDescriptor = Object.getOwnPropertyDescriptor(performance, "now");
  Object.defineProperty(performance, "now", { configurable: true, value: () => now });

  reelSnap();
  settleReels([true, false, false], [false, false, false]);
  assert.deepEqual(calls, [HAPTIC_STAGE_MS]);
  assert.equal(HAPTIC_STAGE_MS, 40);
  assert.equal(calls[0], 40);

  now += HAPTIC_STAGE_MS - 1;
  settleReels([true, false, false], [false, false, false]);
  assert.deepEqual(calls, [40]);

  now += 1;
  settleReels([true, false, false], [false, false, false]);
  assert.deepEqual(calls, [40, 0]);

  now += 31;
  hapticClick();
  assert.deepEqual(calls, [40, 0, HAPTIC_STOP_MS]);

  if (nowDescriptor) Object.defineProperty(performance, "now", nowDescriptor);
});

test("settling the last reel clears the queued pulse", async () => {
  const calls: Array<number | number[]> = [];
  installVibrate((pattern) => {
    calls.push(pattern);
    return true;
  });

  hapticDetent();
  hapticDetent();
  hapticDetent();
  assert.deepEqual(calls, [HAPTIC_DETENT_MS]);

  settleReels([true, false, false], [false, false, false]);
  assert.deepEqual(calls, [HAPTIC_DETENT_MS, 0]);

  await new Promise((resolve) => setTimeout(resolve, 180));
  assert.deepEqual(calls, [HAPTIC_DETENT_MS, 0]);
});

test("the page tick stays 6ms and the page settle stays 15ms", () => {
  const calls: Array<number | number[]> = [];
  installVibrate((pattern) => {
    calls.push(pattern);
    return true;
  });
  let now = 9_000;
  const nowDescriptor = Object.getOwnPropertyDescriptor(performance, "now");
  Object.defineProperty(performance, "now", { configurable: true, value: () => now });

  assert.equal(hapticPageTick(), true);
  assert.equal(hapticPageTick(), false);
  hapticPageLand();
  assert.deepEqual(calls, [HAPTIC_PAGE_TICK_MS, HAPTIC_STOP_MS]);
  assert.equal(HAPTIC_PAGE_TICK_MS, 6);
  assert.equal(HAPTIC_STOP_MS, 15);

  now += HAPTIC_MIN_GAP_MS;
  assert.equal(hapticPageTick(), true);
  assert.deepEqual(calls, [6, 15, 6]);

  if (nowDescriptor) Object.defineProperty(performance, "now", nowDescriptor);
});

test("the lever tick stays a 6ms buzz and still plays its tick", () => {
  const calls: Array<number | number[]> = [];
  installVibrate((pattern) => {
    calls.push(pattern);
    return true;
  });
  const sound = readFileSync(new URL("./lever-sound.ts", import.meta.url), "utf8");
  const body = sound.slice(sound.indexOf("export function leverTick"), sound.indexOf("export function leverRelease"));

  leverTick();

  assert.equal(LEVER_TICK_VIBRATE_MS, 6);
  assert.deepEqual(calls, [LEVER_TICK_VIBRATE_MS]);
  assert.match(body, /vibrate\(LEVER_TICK_VIBRATE_MS\)/);
  assert.match(body, /createBufferSource\(\)/);
  assert.match(body, /bandpass/);
});

test("each haptic call site keeps the duration that belongs to it", () => {
  const reel = readFileSync(new URL("../components/reel.tsx", import.meta.url), "utf8");
  const landing = readFileSync(new URL("./reel-landing.ts", import.meta.url), "utf8");
  const click = readFileSync(new URL("./reel-click.ts", import.meta.url), "utf8");
  const lever = readFileSync(new URL("../components/lever.tsx", import.meta.url), "utf8");
  const page = readFileSync(new URL("../components/page-snap.tsx", import.meta.url), "utf8");

  assert.match(reel, /if \(detent\.haptic\) hapticDetent\(\)/);
  assert.equal(reel.includes("hapticClick(false)"), false);
  assert.equal(reel.includes("hapticClick(true)"), false);
  assert.equal(reel.match(/hapticClick\(\)/g)?.length, 4);
  assert.match(reel, /pointerUp\([^)]*\) \{\n[\s\S]*?\n      hapticClick\(\);/);
  assert.match(reel, /step\(direction\) \{\n[\s\S]*?\n      hapticClick\(\);/);
  assert.match(reel, /jump\(index\) \{\n[\s\S]*?\n      hapticClick\(\);/);
  assert.match(reel, /lever\(order\) \{\n      hapticClick\(\);/);
  assert.equal(reel.split("if (cue.play) playSettledLanding()").length - 1, 2);

  const crossed = reel.slice(reel.indexOf("for (const stop of stopsCrossed"), reel.indexOf("if (runLeft"));
  assert.match(crossed, /playReelClick\(audioSpin, true\)/);
  assert.equal(crossed.includes("haptic"), false);

  assert.match(
    landing,
    /export function playSettledLanding\(\): void \{\n  hapticReelLanding\(\);\n  playReelClick\(false, false, true, true\);\n\}/,
  );
  assert.match(
    click,
    /export function reelSnap\(\): void \{\n  hapticStageSnap\(\);\n  playReelClick\(false, false, true\);\n\}/,
  );
  const haptics = readFileSync(new URL("./haptics.ts", import.meta.url), "utf8");
  assert.match(haptics, /export function hapticClick\(\): boolean/);
  assert.equal(haptics.includes("HAPTIC_LANDING_PATTERN"), false);
  assert.equal(haptics.includes("HAPTIC_LANDING_MS"), false);
  assert.match(lever, /if \(previous === "a" && \(stage === "b" \|\| stage === "c"\)\) reelSnap\(\)/);
  assert.match(lever, /if \(tooth > toothRef\.current\) leverTick\(\)/);
  assert.match(page, /function passCue\(\): void \{\n  if \(!hapticPageTick\(\)\) return;\n  pagePassClick\(\);\n\}/);
  assert.match(page, /function landCue\(\): void \{\n  hapticPageLand\(\);\n  pageLandClick\(\);\n\}/);
});
