import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  SWIPE_REVEAL_PX,
  clampSwipe,
  crossedDetent,
  crossedEditLock,
  crossedLock,
  lockSwipeAxis,
  leverTapDeletes,
  settleSwipe,
  swallowGestureClick,
  wellSide,
} from "@/lib/swipe-delete";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const card = readFileSync(new URL("../components/swipe-card.tsx", import.meta.url), "utf8");
const sound = readFileSync(new URL("../lib/flap-sound.ts", import.meta.url), "utf8");

test("a sideways drag locks to the track and a vertical move keeps scrolling", () => {
  assert.equal(lockSwipeAxis(2, 3), "undecided");
  assert.equal(lockSwipeAxis(20, 4), "drag");
  assert.equal(lockSwipeAxis(6, 22), "scroll");
  assert.equal(clampSwipe(-12), 0);
  assert.equal(clampSwipe(40), 40);
  assert.equal(clampSwipe(200), SWIPE_REVEAL_PX);
  assert.equal(SWIPE_REVEAL_PX, 46.25);
  assert.equal(wellSide(58.25, 6), 46.25);
  assert.equal(wellSide(72.172, 6), 60.172);
  assert.equal(wellSide(0, 6), SWIPE_REVEAL_PX);
  assert.equal(wellSide(Number.NaN, 6), SWIPE_REVEAL_PX);
  assert.equal(clampSwipe(200, 60.172), 60.172);
  assert.equal(settleSwipe(30, 60.172), "shut");
  assert.equal(settleSwipe(31, 60.172), "shut");
  assert.equal(settleSwipe(60.172, 60.172), "open");
});

test("a fast fling only opens the card when it reaches the lock, and a later lever tap is what deletes", () => {
  assert.equal(settleSwipe(20), "shut");
  assert.equal(settleSwipe(30), "shut");
  assert.equal(settleSwipe(SWIPE_REVEAL_PX / 2), "shut");
  assert.equal(settleSwipe(SWIPE_REVEAL_PX - 0.6), "shut");
  assert.equal(settleSwipe(SWIPE_REVEAL_PX - 0.5), "shut");
  assert.equal(settleSwipe(SWIPE_REVEAL_PX - 1), "shut");
  assert.equal(settleSwipe(SWIPE_REVEAL_PX), "open");
  assert.equal(settleSwipe(-SWIPE_REVEAL_PX), "open");
  assert.equal(settleSwipe(-SWIPE_REVEAL_PX + 1), "shut");
  assert.equal(crossedEditLock(-20, -SWIPE_REVEAL_PX), true);
  assert.equal(crossedEditLock(-SWIPE_REVEAL_PX, -SWIPE_REVEAL_PX), false);
  assert.equal(crossedDetent(-10, -30), true);
  assert.equal(settleSwipe(SWIPE_REVEAL_PX * 2), "open");
  assert.equal(crossedLock(40, SWIPE_REVEAL_PX, SWIPE_REVEAL_PX), true);
  assert.equal(crossedLock(SWIPE_REVEAL_PX, SWIPE_REVEAL_PX, SWIPE_REVEAL_PX), false);
  assert.equal(crossedLock(SWIPE_REVEAL_PX, 40, SWIPE_REVEAL_PX), false);
  assert.equal(crossedLock(40, SWIPE_REVEAL_PX - 1, SWIPE_REVEAL_PX), false);
  assert.equal(crossedLock(40, SWIPE_REVEAL_PX, SWIPE_REVEAL_PX), true);
  assert.equal(leverTapDeletes(0), false);
  assert.equal(leverTapDeletes(50), false);
  assert.equal(leverTapDeletes(400), true);
  assert.equal(crossedDetent(20, 50), true);
  assert.equal(crossedDetent(50, 70), false);
  assert.equal(crossedDetent(60, 20), true);
  assert.match(card, /leverTapDeletes/);
  assert.equal(card.includes('end === "delete"'), false);
});

test("a fresh tap on the Delete lever is not swallowed by the swipe click", () => {
  assert.equal(swallowGestureClick(true), false);
  assert.equal(swallowGestureClick(false), true);
  assert.match(card, /swallowGestureClick\(onLever\)/);
  assert.match(card, /closest\("\.stack-swipe-delete"\)/);
  assert.match(card, /releaseGestureClick\(\)/);
  assert.match(card, /LEVER_TAP_GUARD_MS/);
  const capture = card.slice(card.indexOf("onClickCapture"), card.indexOf("onContextMenu"));
  assert.match(capture, /swallowGestureClick\(onLever\)/);
  assert.equal(capture.includes("event.preventDefault()"), true);
  const beforePrevent = capture.slice(0, capture.indexOf("event.preventDefault()"));
  assert.match(beforePrevent, /if \(!swallowGestureClick\(onLever\)\) return/);
});

test("the card slides on a vertical-scroll track and the clicks share the flap limiter", () => {
  assert.match(css, /\.stack-swipe \{[^}]*overflow:\s*visible/);
  assert.match(css, /\.stack-swipe \{[^}]*touch-action:\s*pinch-zoom/);
  assert.match(css, /\.stack-plate:has\(\.stack-swipe\.is-raised\) \{[^}]*overflow:\s*visible/);
  assert.match(css, /\.stack-swipe\.is-raised \.stack-card \{[^}]*box-shadow:/);
  assert.match(css, /\.stack-swipe-face\.is-dragging \{[^}]*user-select:\s*none/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[^}]*\.stack-swipe-face \{[^}]*transition:\s*none/);
  assert.match(css, /@media \(hover: none\), \(pointer: coarse\) \{[^}]*\.stack-remove \{[^}]*clip:/);
  assert.match(card, /Delete/);
  assert.match(card, /aria-label=\{`Delete \$\{label\}`\}/);
  assert.match(card, /stack-swipe-push/);
  assert.equal(card.includes("stack-swipe-lever"), false);
  assert.match(card, /leverTapDeletes/);
  assert.match(card, /playSwipeTone\("clunk"\)/);
  assert.match(css, /\.stack-swipe-plate \{[^}]*repeating-linear-gradient\(-45deg/);
  assert.match(css, /\.stack-swipe-plate \{[^}]*border-radius:\s*3px 0 0 3px/);
  assert.match(css, /\.stack-swipe-plate \{[^}]*position:\s*absolute/);
  assert.match(css, /\.stack-swipe-plate \{[^}]*inset:\s*0/);
  assert.match(css, /\.stack-swipe \{[^}]*--del-k:\s*calc\(var\(--reveal, 46\.25px\) \/ 76px\)/);
  assert.match(css, /\.stack-swipe-delete \{[^}]*aspect-ratio:\s*1/);
  assert.match(css, /\.stack-swipe-delete \{[^}]*bottom:\s*var\(--open-y\)/);
  assert.match(css, /\.stack-swipe-delete \{[^}]*left:\s*var\(--open-x\)/);
  assert.match(css, /\.stack-swipe-delete \{[^}]*top:\s*var\(--open-y\)/);
  assert.match(card, /ResizeObserver/);
  assert.match(card, /wellSide/);
  assert.match(card, /clampSwipe\(state\.origin \+ dx, revealRef\.current\)/);
  assert.match(card, /\["--reveal" as string\]: `\$\{reveal\}px`/);
  assert.match(css, /\.stack-swipe \{[^}]*--open-y:\s*var\(--pw\)/);
  assert.match(css, /\.stack-swipe \{[^}]*--open-x:\s*8px/);
  assert.match(css, /\.stack-swipe-push \{[^}]*border-radius:\s*50%/);
  assert.match(css, /\.stack-swipe-push \{[^}]*calc\(4px \* var\(--del-k\)\) #111/);
  assert.match(css, /\.stack-swipe:not\(\.is-raised\) \.stack-swipe-delete \{[^}]*visibility:\s*hidden/);
  assert.match(css, /\.stack-swipe-window \{[^}]*pointer-events:\s*none/);
  assert.match(css, /\.stack-swipe-face \{[^}]*pointer-events:\s*auto/);
  assert.match(card, /onClick=\{onLeverClick\}/);
  const lever = card.slice(card.indexOf('className="stack-swipe-delete"'), card.indexOf("stack-swipe-plate"));
  assert.match(lever, /onClick=\{onLeverClick\}/);
  assert.equal(lever.includes("pointer-events"), false);
  assert.match(card, /onOpen/);
  assert.match(sound, /function playSwipeTone/);
  assert.match(sound, /flapSum\(ctx\)/);
});

test("the delete button side is the card base well, and the swipe stop uses that side", () => {
  assert.equal(wellSide(58.25, 6), 46.25);
  assert.equal(wellSide(72.172, 6), 60.172);
  assert.equal(wellSide(90, 6), 78);
  assert.equal(wellSide(10, 6), SWIPE_REVEAL_PX);
  assert.equal(clampSwipe(90, wellSide(72.172, 6)), 60.172);
  assert.equal(settleSwipe(wellSide(72.172, 6) / 2, wellSide(72.172, 6)), "shut");
  assert.equal(settleSwipe(wellSide(72.172, 6), wellSide(72.172, 6)), "open");
  assert.match(css, /\.stack-swipe-delete \{[^}]*top:\s*var\(--open-y\)/);
  assert.match(css, /\.stack-swipe-delete \{[^}]*bottom:\s*var\(--open-y\)/);
  assert.match(css, /\.stack-swipe-delete \{[^}]*aspect-ratio:\s*1/);
  assert.match(card, /new ResizeObserver/);
  assert.match(card, /readWell/);
  assert.match(card, /settleSwipe\(state\.offset, revealRef\.current\)/);
});
