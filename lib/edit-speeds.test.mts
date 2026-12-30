import assert from "node:assert/strict";
import test from "node:test";

import { editClimbMs, editFeedTiming } from "@/lib/edit-mode";
import {
  EDIT_SPEED_DEFAULTS,
  clampEditSpeeds,
  machineDurations,
  traySlideMs,
} from "@/lib/edit-speeds";

test("edit speed defaults keep the current climb and machine timings", () => {
  assert.deepEqual(clampEditSpeeds(null), EDIT_SPEED_DEFAULTS);
  assert.equal(editClimbMs(1), 425);
  assert.equal(editClimbMs(3), 1275);
  const timing = editFeedTiming(2);
  assert.equal(timing.tuck, 1500);
  assert.equal(timing.saving, 1500);
  assert.equal(timing.canceling, 1500);
  assert.deepEqual(machineDurations(1500), {
    tuck: 1500,
    saving: 1500,
    canceling: 1500,
    payout: 1500,
  });
});

test("tray slide speed defaults to 350 ms and stays inside 150 to 2000", () => {
  assert.equal(traySlideMs(true), 0);
  assert.equal(EDIT_SPEED_DEFAULTS.traySlideMs, 350);
  assert.equal(clampEditSpeeds({}).traySlideMs, 350);
  assert.equal(clampEditSpeeds({ traySlideMs: 80 }).traySlideMs, 150);
  assert.equal(clampEditSpeeds({ traySlideMs: 2400 }).traySlideMs, 2000);
  assert.equal(clampEditSpeeds({ traySlideMs: 512 }).traySlideMs, 500);
});

test("tuned climb scales with cards passed and machine travel uses the slider", () => {
  assert.equal(editClimbMs(3, 200), 600);
  const timing = editFeedTiming(3, { climbMs: 200, machineMs: 400 });
  assert.equal(timing.climb, 600);
  assert.equal(timing.tuck, 400);
  assert.equal(timing.saving, 400);
  assert.equal(timing.canceling, 400);
  assert.equal(machineDurations(400).payout, 400);
});
