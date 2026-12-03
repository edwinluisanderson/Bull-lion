import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  BOARD_HOLD_MS,
  EDIT_SWIPE_ENABLED,
  SWIPE_COMMIT_PX,
  REORDER_SLIDE_MS,
  boardShift,
  clampLatchedSwipe,
  clampLiftTop,
  holdPhase,
  latchSwipeSide,
  latchedOffset,
  nextReorderHole,
  openingClickSuppressed,
  reorderLines,
  restingTranslate,
  swipeZoneReach,
  zoneOwner,
  type CardEdge,
} from "@/lib/board-gesture";
import { SWIPE_AXIS_SLOP, SWIPE_REVEAL_PX, settleSwipe } from "@/lib/swipe-delete";
import { stackSheetRows } from "@/lib/stack-export";
import { BOARD_LIFT_POP_URL } from "@/lib/stretch-pop";
import type { StackLine } from "@/lib/stack-board";

const card = readFileSync(new URL("../components/swipe-card.tsx", import.meta.url), "utf8");
const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

const slots = [
  { top: 0, height: 58 },
  { top: 66, height: 58 },
  { top: 132, height: 58 },
];

function line(id: string, mark: string): StackLine {
  return {
    id,
    symbol: "XAU",
    mark,
    weightLabel: "1 oz",
    grams: 31.1034768,
    qty: 1,
    description: `${mark} coin`,
  };
}

test("touch zones split each gap in half and never claim the same point", () => {
  const cards: CardEdge[] = [
    { top: 0, bottom: 58 },
    { top: 66, bottom: 124 },
    { top: 132, bottom: 190 },
  ];
  const reach = swipeZoneReach(cards, { before: -20, after: 198 });
  assert.deepEqual(reach, [
    { up: 10, down: 4 },
    { up: 4, down: 4 },
    { up: 4, down: 4 },
  ]);
  assert.equal(zoneOwner(61, cards, reach), 0);
  assert.equal(zoneOwner(62, cards, reach), 1);
  assert.equal(zoneOwner(20, cards, reach), 0);
  assert.equal(zoneOwner(200, cards, reach), -1);
  for (let y = -10; y < 194; y += 0.5) {
    assert.notEqual(zoneOwner(y, cards, reach), -2);
  }
  const odd = swipeZoneReach(
    [
      { top: 0, bottom: 10 },
      { top: 19, bottom: 30 },
    ],
    {},
  );
  assert.equal(odd[0]?.down, 4);
  assert.equal(odd[1]?.up, 5);
  assert.equal((odd[0]?.down ?? 0) + (odd[1]?.up ?? 0), 9);
});

test("a still hold lifts, a vertical move scrolls, and a sideways move swipes", () => {
  assert.equal(BOARD_HOLD_MS, 450);
  assert.equal(holdPhase(0, 0, 0), "pending");
  assert.equal(holdPhase(BOARD_HOLD_MS - 1, 2, 3), "pending");
  assert.equal(holdPhase(BOARD_HOLD_MS, 2, 3), "lift");
  assert.equal(holdPhase(BOARD_HOLD_MS, 0, SWIPE_AXIS_SLOP + 1), "scroll");
  assert.equal(holdPhase(0, SWIPE_AXIS_SLOP + 4, 2), "swipe");
  assert.equal(holdPhase(BOARD_HOLD_MS, SWIPE_AXIS_SLOP + 4, 1), "swipe");
  assert.equal(SWIPE_COMMIT_PX, 4);
  assert.equal(holdPhase(80, SWIPE_COMMIT_PX + 1, 1), "swipe");
  assert.equal(holdPhase(BOARD_HOLD_MS, SWIPE_COMMIT_PX + 1, 1), "swipe");
});

test("delete and edit cannot cross in one gesture, and only the lock stays open", () => {
  assert.equal(EDIT_SWIPE_ENABLED, true);
  assert.equal(latchSwipeSide("closed", 12), "delete");
  assert.equal(latchSwipeSide("closed", -12), "edit");
  assert.equal(latchSwipeSide("closed", -12, true), "edit");
  assert.equal(latchSwipeSide("delete", -40), "delete");
  assert.equal(latchSwipeSide("edit", 40), "edit");
  assert.equal(clampLatchedSwipe(-20, "delete", 46), 0);
  assert.equal(clampLatchedSwipe(80, "delete", 46), 46);
  assert.equal(clampLatchedSwipe(20, "edit", 46), 0);
  assert.equal(clampLatchedSwipe(-80, "edit", 46), -46);

  const opened = latchedOffset("closed", 0, 30, SWIPE_REVEAL_PX);
  assert.equal(opened.side, "delete");
  assert.equal(opened.offset, 30);
  const blocked = latchedOffset("delete", SWIPE_REVEAL_PX, -SWIPE_REVEAL_PX - 20, SWIPE_REVEAL_PX);
  assert.equal(blocked.side, "delete");
  assert.equal(blocked.offset, 0);
  const intoEdit = latchedOffset("delete", 10, -30, 46, true);
  assert.equal(intoEdit.offset, 0);
  const editSide = latchedOffset("edit", -10, -40, 46, true);
  assert.equal(editSide.offset, -46);

  assert.equal(settleSwipe(SWIPE_REVEAL_PX / 2), "shut");
  assert.equal(settleSwipe(SWIPE_REVEAL_PX - 1), "shut");
  assert.equal(settleSwipe(SWIPE_REVEAL_PX - 0.01), "shut");
  assert.equal(settleSwipe(SWIPE_REVEAL_PX), "open");
  assert.equal(openingClickSuppressed(true, SWIPE_REVEAL_PX, 8, SWIPE_REVEAL_PX), true);
  assert.equal(openingClickSuppressed(true, SWIPE_REVEAL_PX, -8, SWIPE_REVEAL_PX), false);
  assert.equal(openingClickSuppressed(true, -SWIPE_REVEAL_PX, -8, SWIPE_REVEAL_PX), true);
  assert.equal(openingClickSuppressed(true, -SWIPE_REVEAL_PX, 8, SWIPE_REVEAL_PX), false);
  assert.equal(openingClickSuppressed(false, 0, 8, SWIPE_REVEAL_PX), false);
});

test("a neighbor slides once the lifted board covers half of it, and nothing passes the last plate", () => {
  assert.equal(REORDER_SLIDE_MS, 180);
  let hole = 0;
  const seen: number[] = [];
  for (const top of [0, 30, 36, 37, 40, 100, 103, 110, 100, 95, 29]) {
    for (let guard = 0; guard < slots.length; guard += 1) {
      const next = nextReorderHole(hole, top, 58, slots);
      if (next === hole) break;
      hole = next;
    }
    seen.push(hole);
  }
  assert.deepEqual(seen, [0, 0, 0, 1, 1, 1, 2, 2, 2, 1, 0]);
  assert.equal(nextReorderHole(2, 400, 58, slots), 2);
  assert.equal(clampLiftTop(-20, 58, slots), 0);
  assert.equal(clampLiftTop(240, 58, slots), 132);
  assert.equal(boardShift(1, 0, 2), -1);
  assert.equal(boardShift(2, 0, 2), -1);
  assert.equal(boardShift(0, 2, 0), 1);
  assert.equal(restingTranslate(2, 0, 2, slots), -66);
  assert.equal(restingTranslate(0, 2, 0, slots), 66);

  const rows = [line("a", "Au"), line("b", "Ag"), line("c", "Pt")];
  const moved = reorderLines(rows, 0, 2);
  assert.deepEqual(moved.map((entry) => entry.id), ["b", "c", "a"]);
  assert.deepEqual(rows.map((entry) => entry.id), ["a", "b", "c"]);
  const sheet = stackSheetRows(moved, []);
  assert.deepEqual(
    sheet.slice(1, -1).map((row) => row[1]),
    ["Ag coin", "Pt coin", "Au coin"],
  );
  assert.equal(sheet.at(-1)?.[0], "Total");
  assert.deepEqual(reorderLines(rows, 1, 5).map((entry) => entry.id), ["a", "b", "c"]);
});

test("the board grows a pan-y zone, lifts on its own, and the lock has no buzz", () => {
  assert.equal(BOARD_LIFT_POP_URL, "/sounds/pop-1.mp3");
  assert.match(card, /stack-swipe-zone/);
  assert.match(card, /latchedOffset/);
  assert.match(card, /stack-swipe-edit/);
  assert.match(card, /crossedEditLock/);
  assert.match(card, /openingClickSuppressed/);
  assert.match(card, /holdPhase/);
  assert.match(card, /clampSwipe\(state\.origin \+ dx, revealRef\.current\)/);
  assert.match(card, /settleSwipe\(state\.offset, revealRef\.current\)/);
  assert.match(css, /\.stack-swipe-zone \{[^}]*touch-action:\s*pinch-zoom/);
  assert.match(css, /\.stack-swipe\.is-lifted \.stack-swipe-window \{[^}]*scale\(1\.04\)/);
  assert.match(css, /\.stack-swipe\.is-lifted\.is-settling \.stack-swipe-window \{[^}]*180ms/);
  assert.match(css, /\.split-stack\.is-reordering \.stack-swipe:not\(\.is-lifted\) \.stack-swipe-window \{[^}]*180ms/);
  assert.match(css, /cubic-bezier\(0\.22,\s*1\.28,\s*0\.36,\s*1\)/);
  assert.match(css, /\.split-stack\.is-reordering \.stack-swipe,\s*\.split-stack\.is-reordering \.stack-swipe\.is-lifted \{[^}]*z-index:\s*auto/);
  assert.doesNotMatch(css, /\.split-stack\.is-reordering \.stack-swipe:not\(\.is-lifted\),/);
  assert.match(card, /closing \? " is-raised"/);
  assert.match(card, /crossedLock/);
  assert.match(card, /hapticPageLand/);
  assert.match(card, /setPointerCapture/);
  assert.doesNotMatch(css, /\.stack-swipe\.is-lifted \{[^}]*transform:/);
  const finish = card.slice(card.indexOf("function finish"), card.indexOf("function depart"));
  assert.equal(/haptic|vibrate/.test(finish), false);
  const move = card.slice(card.indexOf("function onPointerMove"), card.indexOf("function finish"));
  assert.equal(move.includes("setOffset"), false);
  assert.equal(move.includes("setDragging"), false);
  assert.match(move, /paintSwipe\(next\)/);
  const down = card.slice(card.indexOf("function onPointerDown"), card.indexOf("function depart"));
  assert.equal(down.includes("readWell("), false);
  assert.match(down, /unlockAppAudio\(\)/);
  assert.match(table, /playBoardLiftPop\(\)/);
  assert.match(table, /playReelClick\(false, false, true, true\)/);
  assert.match(table, /hapticClick\(\)/);
  assert.match(table, /reorderLines/);
});
