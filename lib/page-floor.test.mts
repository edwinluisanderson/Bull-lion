import assert from "node:assert/strict";
import test from "node:test";

import { pushMax } from "@/lib/nameplate-push";
import { floorGap, floorScroll, logoScrollTop, stackScrollTop } from "@/lib/page-floor";

test("a short stack stops at its top and a tall stack stops with its bottom on the screen", () => {
  assert.equal(floorScroll({ stackTop: 900, stackHeight: 200, viewHeight: 800 }), 900);
  assert.equal(floorScroll({ stackTop: 900, stackHeight: 1000, viewHeight: 800 }), 1100);
  assert.equal(floorGap(1000, 900, 800), 700);
  assert.equal(floorGap(2000, 900, 800), -300);
});

test("Download's stretched top is the push above the plate, 45px at 80 and 38px at 66", () => {
  assert.equal(pushMax(80), 45);
  assert.equal(pushMax(66), 38);
  assert.equal(floorScroll({ stackTop: 900, stackHeight: 200, viewHeight: 800, push: 45 }), 855);
  assert.equal(floorScroll({ stackTop: 900, stackHeight: 1000, viewHeight: 800, push: 45 }), 1100);
  assert.equal(stackScrollTop(400, 500, 45), 855);
  assert.equal(logoScrollTop(120, 80), 200);
  assert.equal(logoScrollTop(10, -40), 0);
});
