import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  HAGGLE_SHUTTLE_FAR_MS,
  HAGGLE_SHUTTLE_NEAR_MS,
  haggleDialCenterY,
  haggleDialDeadStopPx,
  haggleDialDy,
  haggleShuttleMs,
} from "@/lib/purity-haggle";
import { APP_PREVIEW_VERSION, APP_VERSION, PREVIEW_ROUND, appVersionBadge } from "@/lib/version";

const controls = readFileSync(new URL("../components/melt-controls.tsx", import.meta.url), "utf8");
const snap = readFileSync(new URL("../components/page-snap.tsx", import.meta.url), "utf8");

test("v8.15 preview badge uses round 1", () => {
  assert.equal(APP_VERSION, "v8.15");
  assert.equal(PREVIEW_ROUND, 2);
  assert.equal(APP_PREVIEW_VERSION, "v8.15-2");
  assert.equal(appVersionBadge("preview"), "v8.15-2");
  assert.equal(appVersionBadge("production"), "v8.15");
  assert.equal(appVersionBadge(""), "v8.15");
});

test("haggle shuttle anchors to the dial center and treats the dial face as the dead stop", () => {
  assert.equal(HAGGLE_SHUTTLE_NEAR_MS, 550);
  assert.equal(HAGGLE_SHUTTLE_FAR_MS, 52);
  assert.equal(haggleDialCenterY(100, 48), 124);
  assert.equal(haggleDialDeadStopPx(48), 24);
  assert.equal(haggleDialDy(124, 100, 48), 0);
  assert.equal(haggleDialDy(110, 100, 48), -14);
  assert.equal(haggleShuttleMs(0, 24), null);
  assert.equal(haggleShuttleMs(24, 24), null);
  assert.equal(haggleShuttleMs(-24, 24), null);
  const edge = haggleShuttleMs(-25, 24);
  const far = haggleShuttleMs(-140, 24);
  assert.ok(edge != null && far != null);
  assert.ok(edge >= 520 && edge <= 550);
  assert.ok(far >= 45 && far <= 60);
  assert.ok(far < edge);
  assert.match(controls, /haggleDialDy/);
  assert.match(controls, /haggleDialDeadStopPx/);
  assert.match(controls, /\[data-arc="haggle"\]/);
  assert.match(controls, /haggleShuttleMs\(state\.dy, state\.deadZone\)/);
});

test("soft-stop rest pin holds the stored pixel until the next gesture", () => {
  assert.match(snap, /held = root\.scrollTop/);
  assert.match(snap, /hold\(root\.scrollTop\)/);
  assert.match(snap, /pinScroll\(root\.scrollTop\)/);
  assert.match(snap, /if \(gliding\) return/);
  assert.equal(snap.includes("}, 180)"), false);
  assert.equal(snap.includes("actual - placed"), false);
});
