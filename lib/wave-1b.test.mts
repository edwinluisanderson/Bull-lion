import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { HAPTIC_PAGE_TICK_MS, hapticSoftStop, resetHapticQueue } from "@/lib/haptics";
import { COUNTS } from "@/lib/metals";
import { onPinchRelease, pinchReleaseCount, releaseForPinch, secondFinger } from "@/lib/pinch-zoom";
import {
  SYMBOL_DETAIL_REM,
  SYMBOL_DETAIL_TRACKING_EM,
  SYMBOL_MARK_REM,
  SYMBOL_PLATE_PX,
  symbolClearanceEachSide,
  symbolFacePx,
  symbolRoomPx,
} from "@/lib/reel-text";
import { APP_VERSION } from "@/lib/version";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
const snap = readFileSync(new URL("../components/page-snap.tsx", import.meta.url), "utf8");
const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
const lever = readFileSync(new URL("../components/lever.tsx", import.meta.url), "utf8");
const swipe = readFileSync(new URL("../components/swipe-card.tsx", import.meta.url), "utf8");
const reel = readFileSync(new URL("../components/reel.tsx", import.meta.url), "utf8");

test("the shipped app version is v6.9-r7", () => {
  assert.equal(APP_VERSION, "v6.9-r7");
});

test("the stack reel has thirteen stops and the gauge ticks match", () => {
  assert.deepEqual([...COUNTS], [1, 2, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
  assert.match(machine, /stops=\{COUNTS\.length\}/);
  assert.match(machine, /index=\{countIndex\}/);
  const stack = machine.slice(machine.indexOf('label="STACK"'), machine.indexOf('className="playfield"'));
  assert.match(stack, /stops=\{COUNTS\.length\}/);
});

test("reel text is the hybrid size and narrow plates still clear PALLADIUM", () => {
  assert.equal(SYMBOL_MARK_REM, 1.78);
  assert.equal(SYMBOL_DETAIL_REM, 0.78);
  assert.equal(SYMBOL_DETAIL_TRACKING_EM, 0.04);
  assert.match(css, /\.symbol-mark \{[^}]*font-size:\s*1\.78rem/);
  assert.match(css, /\.symbol-detail \{[^}]*font-size:\s*0\.78rem/);
  assert.match(css, /\.symbol-detail \{[^}]*letter-spacing:\s*0\.04em/);
  assert.match(css, /\.symbol-mark \{[^}]*white-space:\s*nowrap/);
  assert.match(css, /font-size:\s*min\(1\.78rem, calc\(\(100cqi - 14px\) \/ 2\.573\)\)/);
  assert.match(css, /font-size:\s*min\(0\.78rem, calc\(\(100cqi - 14px\) \/ 6\.45\)\)/);
  assert.match(css, /\.symbol-mark \{[^}]*width:\s*max-content/);
  assert.match(css, /\.symbol-detail \{[^}]*width:\s*max-content/);

  const wide = symbolFacePx(SYMBOL_PLATE_PX.wide);
  const narrow = symbolFacePx(SYMBOL_PLATE_PX.narrow);
  assert.equal(wide.mark, 1.78 * 16);
  assert.equal(wide.detail, 0.78 * 16);
  const room = symbolRoomPx(SYMBOL_PLATE_PX.wide);
  const side = symbolClearanceEachSide(wide.detail, room, 6.45);
  assert.ok(side > 3.5 && side < 4.2, `PALLADIUM side clearance ${side}`);
  assert.ok(narrow.detail < wide.detail);
  assert.ok(narrow.mark < wide.mark);
  assert.ok(symbolClearanceEachSide(narrow.detail, symbolRoomPx(SYMBOL_PLATE_PX.narrow), 6.45) >= -0.05);
  assert.ok(symbolClearanceEachSide(narrow.mark, symbolRoomPx(SYMBOL_PLATE_PX.narrow), 2.573) >= -0.05);
});

test("page soft stops use the 6ms minimum when flung onto and when dragged across", () => {
  assert.equal(HAPTIC_PAGE_TICK_MS, 6);
  assert.match(snap, /if \(!hapticPageTick\(\)\) return;\n  pagePassClick\(\)/);
  assert.match(snap, /hapticSoftStop\(\);\n  pageLandClick\(\)/);
  const calls: number[] = [];
  const previous = navigator.vibrate;
  Object.defineProperty(navigator, "vibrate", {
    configurable: true,
    value: (pattern: number) => {
      calls.push(pattern);
      return true;
    },
  });
  resetHapticQueue();
  hapticSoftStop();
  assert.deepEqual(calls, [6]);
  Object.defineProperty(navigator, "vibrate", { configurable: true, value: previous });
});

test("two fingers release a captured control and do not keep the page", () => {
  assert.equal(secondFinger(1), false);
  assert.equal(secondFinger(2), true);
  let released = 0;
  const stop = onPinchRelease(() => {
    released += 1;
  });
  assert.equal(pinchReleaseCount() > 0, true);
  releaseForPinch();
  assert.equal(released, 1);
  stop();
  releaseForPinch();
  assert.equal(released, 1);
  assert.match(reel, /pointerCancel\(\)/);
  assert.match(reel, /touchAction: "pinch-zoom"/);
  assert.match(lever, /releasePointerCapture/);
  assert.match(lever, /onPinchRelease/);
  assert.match(swipe, /abortForPinch/);
  assert.match(swipe, /releasePointerCapture/);
  assert.match(snap, /secondFinger\(event\.touches\.length\)/);
  assert.match(snap, /releaseForPinch\(\)/);
});

test("html stays dark brown and overscroll is off below the top", () => {
  assert.match(layout, /themeColor: "#140e0a"/);
  assert.match(css, /html \{[^}]*background:\s*#140e0a/);
  assert.match(css, /html \{[^}]*overscroll-behavior-y:\s*none/);
  assert.match(snap, /const atTop = root\.scrollTop === 0/);
  assert.match(snap, /overscrollBehaviorY = atTop \? "auto" : "none"/);
  assert.match(snap, /setOverscroll\(\)/);
});
