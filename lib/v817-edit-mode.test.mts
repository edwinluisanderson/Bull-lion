import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  DESC_FLAP_COUNT,
  DESC_FLAP_H,
  DESC_FLAP_W,
  PACK_ICE,
  PACK_ICE_DARK,
  PACK_ICE_DEEP,
  PACK_ICE_PALE,
  SAVE_WORD,
  SAVE_WORD_SPHERE,
  autofillDescription,
  backspaceDescDraft,
  chainsDocked,
  editClimbMs,
  editFeedTiming,
  feedPlan,
  compactPurityMark,
  layoutDescBoard,
  neighborCoversOriginal,
  openDescDraft,
  quillHeldUntilCovered,
  replaceDescDraft,
  saveDescription,
  syncDescDraft,
  typeDescDraft,
} from "@/lib/edit-mode";
import { updateLine } from "@/lib/stack-board";
import { cardRowLayout } from "@/lib/stack-face";
import { FLAP_OZ } from "@/lib/split-flap";
import { APP_PREVIEW_VERSION, APP_VERSION, PREVIEW_ROUND, appVersionBadge } from "@/lib/version";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
const board = readFileSync(new URL("../components/custom-description.tsx", import.meta.url), "utf8");
const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");
const card = readFileSync(new URL("../components/swipe-card.tsx", import.meta.url), "utf8");
const lever = readFileSync(new URL("../components/lever.tsx", import.meta.url), "utf8");
const reel = readFileSync(new URL("../components/reel.tsx", import.meta.url), "utf8");

test("v8.17 preview badge uses round 30", () => {
  assert.equal(APP_VERSION, "v8.17");
  assert.equal(PREVIEW_ROUND, 30);
  assert.equal(APP_PREVIEW_VERSION, "v8.17-30");
  assert.equal(appVersionBadge("preview"), "v8.17-30");
  assert.equal(appVersionBadge("production"), "v8.17");
  assert.equal(appVersionBadge(""), "v8.17");
});

test("the calculator flop board is 14 flaps under the dyno tubes", () => {
  assert.equal(DESC_FLAP_COUNT, 14);
  assert.equal(DESC_FLAP_W, 19.7);
  assert.equal(DESC_FLAP_H, 26);
  const layout = layoutDescBoard("1 oz", "GOLD BAR", "24k");
  assert.equal([...layout.row].length, 14);
  assert.match(layout.row, /GOLD BAR/);
  assert.ok(layout.weight.length >= 2);
  assert.equal(layout.purity, "24K");
  assert.equal(layout.gap, "");
  assert.equal(layout.descriptionCap, 14 - [...layout.weight].length - [...layout.purity].length);
  assert.match(machine, /<CustomDescription/);
  assert.ok(machine.indexOf("<CustomDescription") > machine.indexOf("cabinet-gears"));
  assert.ok(machine.indexOf("<CustomDescription") > machine.indexOf("<PullBall"));
  assert.match(board, /CUSTOMIZABLE DESCRIPTION/);
  assert.match(css, /\.desc-board-trough \.flap-tile \{[^}]*width:\s*19\.7px/);
  assert.match(css, /\.desc-board-trough \.flap-tile \{[^}]*height:\s*26px/);
  assert.match(css, /\.desc-board-weight \.flap-tile/);
  assert.match(css, /#b8964e/);
});

test("autofill follows the reels until the user types custom text", () => {
  const open = openDescDraft("Gold");
  assert.equal(open.text, "GOLD");
  assert.equal(open.custom, false);
  const live = syncDescDraft(open, "Silver");
  assert.equal(live.text, "SILVER");
  const typed = typeDescDraft(live, "E", layoutDescBoard("1 oz", live.text, "24k").descriptionCap);
  assert.equal(typed.custom, true);
  assert.equal(typed.text, "E");
  const eagle = typeDescDraft(typed, "AGLE", layoutDescBoard("1 oz", typed.text, "24k").descriptionCap);
  assert.equal(eagle.text, "EAGLE");
  const held = syncDescDraft(eagle, "Platinum");
  assert.equal(held.text, "EAGLE");
  assert.equal(held.custom, true);
  assert.equal(autofillDescription("Gold"), "GOLD");
  const cleared = backspaceDescDraft(replaceDescDraft("AU", true));
  assert.equal(cleared.text, "A");
  const emptied = backspaceDescDraft(replaceDescDraft("A", true));
  assert.equal(emptied.text, "");
  assert.equal(emptied.custom, true);
  assert.equal(syncDescDraft(emptied, "Gold").text, "");
  assert.equal(saveDescription("GOLD EAGLE", "Gold 1 oz"), "GOLD EAGLE");
});

test("reverse-feed keeps the original quill visible until the neighbor covers it", () => {
  assert.deepEqual(feedPlan(0), ["pop", "drift", "dock", "tuck", "editing"]);
  assert.deepEqual(feedPlan(2), ["pop", "drift", "seat", "dock", "tuck", "editing"]);
  assert.equal(quillHeldUntilCovered(2, "pop"), true);
  assert.equal(quillHeldUntilCovered(2, "drift"), true);
  assert.equal(quillHeldUntilCovered(2, "shuffle"), false);
  assert.equal(neighborCoversOriginal(2, "shuffle"), true);
  assert.equal(quillHeldUntilCovered(0, "editing"), true);
  assert.equal(chainsDocked("dock"), true);
  assert.equal(chainsDocked("seat"), false);
  assert.equal(chainsDocked("editing"), true);
  assert.equal(chainsDocked("canceling"), true);
  assert.match(card, /is-quill-held/);
  assert.match(card, /playRewindSound/);
  assert.match(card, /startPeacefulMusic/);
  assert.match(card, /onBeginEdit/);
  assert.match(table, /quillHeldUntilCovered/);
  assert.match(table, /beginEdit/);
  assert.match(css, /\.stack-swipe\.is-quill-held \.mock-slot \.qz > \.stack-swipe-edit\.is-flush/);
});

test("Pack-Ice Edit Mode lights the reels, trough, waiting well, and SAVE ball", () => {
  assert.equal(PACK_ICE, "#6ebbe8");
  assert.equal(PACK_ICE_PALE, "#d1ecfa");
  assert.equal(PACK_ICE_DEEP, "#2283bf");
  assert.equal(PACK_ICE_DARK, "#154566");
  assert.equal(SAVE_WORD, "SAVE");
  assert.equal(SAVE_WORD_SPHERE, 0.81);
  assert.equal(css.includes('.cabinet[data-edit-phase]:not([data-edit-phase="idle"]) .window-frame'), false);
  assert.match(css, /\.cabinet\[data-edit-phase\]:not\(\[data-edit-phase="idle"\]\) \.desc-board-trough/);
  assert.match(css, /\.pull-ball\.is-save/);
  assert.match(css, /var\(--pack-ice\)/);
  assert.match(lever, /saveMode/);
  assert.match(lever, /SAVE/);
  assert.match(lever, /save-word-arc/);
  assert.match(lever, /textPath/);
  assert.match(board, /onBlur/);
  assert.equal(board.includes("inputRef.current?.focus({ preventScroll: true });\n  }, [editing]);"), false);
  assert.match(machine, /holdStop=\{heldWeightStop\}/);
  assert.match(machine, /holdStop=\{heldCountStop\}/);
  assert.match(machine, /heldBoard/);
  assert.match(css, /\.desc-board\.is-focused \.desc-board-text \.flap-tile\.is-cursor/);
  assert.match(css, /\.split-stack\.is-edit-feed \.stack-swipe > \.mock-slot/);
  assert.match(css, /inset 0 0 18px 4px rgba\(125, 211, 252, 0\.85\)/);
  assert.match(css, /inset 0 0 6px 2px rgba\(186, 230, 253, 0\.95\)/);
  assert.match(css, /\.reel-stage::before/);
  assert.match(css, /\.split-stack\.is-edit-feed \.stack-swipe\.is-edit-mode \.stack-swipe-window \{\s*filter: none;/);
  assert.match(machine, /saveMode=\{editPhase === "editing"/);
  assert.match(machine, /data-edit-phase=\{editPhase\}/);
  assert.match(reel, /rollReverse/);
});

test("SAVE writes live reel values and Cancel leaves the card unchanged", () => {
  const lines = [
    {
      id: "line-gold-1",
      symbol: "XAU",
      mark: "Au",
      weightLabel: "1 oz",
      grams: 31.1034768,
      qty: 1,
      description: "Gold 1 oz",
    },
  ];
  const saved = updateLine(lines, "line-gold-1", {
    symbol: "XAG",
    mark: "Ag",
    weightLabel: "2 oz",
    grams: 62.2069536,
    qty: 2,
    description: "SILVER BAR",
  });
  assert.equal(saved[0]?.symbol, "XAG");
  assert.equal(saved[0]?.qty, 2);
  assert.equal(saved[0]?.description, "SILVER BAR");
  assert.equal(lines[0]?.description, "Gold 1 oz");
  assert.match(table, /bull-lion-save-edit/);
  assert.match(table, /cancelEdit/);
  assert.match(table, /updateLine/);
  assert.match(machine, /bull-lion-save-edit/);
  assert.match(card, /onCancelEdit/);
});

test("docked waiting well is a full-width crystal cavity with a brass base bezel", () => {
  const well = table.slice(table.indexOf("split-edit-well is-wait-well"), table.indexOf("split-edit-well is-wait-well") + 700);
  assert.match(well, /split-edit-well is-wait-well is-edit is-edit-mode qz-on qz-lit/);
  assert.match(well, /className="mock-plate"/);
  assert.match(well, /className="mock-slot"/);
  assert.match(well, /className="mock-glow"/);
  assert.match(well, /QuartzWell id="split-edit-cancel"/);
  assert.match(css, /\.split-edit-well \.mock-slot \{[^}]*inset:\s*var\(--pw\)/);
  assert.match(css, /\.split-edit-well \.mock-slot \.qz \{[^}]*inset:\s*0/);
  assert.equal(/\.split-edit-well \.qz \{[^}]*width:\s*44px/.test(css), false);
  assert.equal(/\.split-edit-well \{[^}]*linear-gradient\(180deg, #154566, #06141c\)/.test(css), false);
});

test("description board accepts Android input, change, and composition without a keydown letter", () => {
  assert.match(board, /onInput=\{onInput\}/);
  assert.match(board, /onChange=\{onInput\}/);
  assert.match(board, /onCompositionEnd=\{onCompositionEnd\}/);
  assert.match(board, /pointer-events: auto|onPointerDown=\{tap\}/);
  assert.match(css, /\.desc-board-key \{[^}]*pointer-events:\s*auto/);
});

test("locked gold ends size the editable middle and drop the fineness dot", () => {
  assert.equal(compactPurityMark(".999"), "999");
  assert.equal(compactPurityMark(".925"), "925");
  assert.equal(compactPurityMark("24k"), "24K");
  assert.equal(compactPurityMark("9k"), "9K");
  assert.equal(layoutDescBoard("1 oz", "SOVEREIGN", "24k").descriptionCap, 9);
  assert.equal(layoutDescBoard("1 oz", "SOVEREIGN", "9k").descriptionCap, 10);
  assert.equal(layoutDescBoard("10 oz", "SOVEREIGN", "24k").descriptionCap, 8);
  assert.equal(layoutDescBoard("1 oz", "SOVEREIGN", ".999").descriptionCap, 9);
  const ends = layoutDescBoard("1 oz", "SOVEREIGN", "24k");
  assert.equal(ends.row, `1${FLAP_OZ}SOVEREIGN24K`);
  assert.equal(ends.row.includes(" 24K"), false);
  const card = cardRowLayout("1 oz", "SOVEREIGN", "24k");
  assert.equal(card.description, "SOVEREIGN");
  assert.equal(card.purity, "24K");
  assert.equal(card.leadGap, null);
  assert.equal(card.tailGap, null);
  assert.equal(card.row, ends.row);
  const short = cardRowLayout("1 oz", "GOLD 1", ".999");
  assert.equal(short.description, "GOLD 1");
  assert.equal(short.purity, "999");
  assert.equal(short.row.endsWith("999"), true);
  assert.equal(short.row.endsWith("999"), true);
  assert.equal(short.descriptionSpan?.start, (short.weightSpan?.start ?? 0) + (short.weightSpan?.length ?? 0));
  assert.equal(short.puritySpan?.start, (short.descriptionSpan?.start ?? 0) + (short.descriptionSpan?.length ?? 0));
  assert.match(machine, /setDescDraft\(next\)/);
  assert.match(machine, /if \(pullSerial === 0\) return;/);
  assert.match(board, /desc-board-purity/);
});

test("edit climb duration scales with cards passed and stays capped", () => {
  assert.equal(editClimbMs(0), 0);
  assert.equal(editClimbMs(1), 425);
  assert.equal(editClimbMs(3), 1275);
  assert.equal(editClimbMs(20), 4250);
  const near = editFeedTiming(1);
  const deep = editFeedTiming(4);
  assert.ok(near.pop >= 380 && near.pop <= 420);
  assert.ok(near.tuck >= 1100 && near.tuck <= 1300);
  assert.ok(near.saving >= 1400 && near.saving <= 1600);
  assert.ok(near.canceling >= 1400 && near.canceling <= 1600);
  assert.ok(deep.climb > near.climb);
  assert.equal(near.climb, near.drift);
  assert.ok(Math.abs(deep.climb - editClimbMs(4)) <= 2);
  assert.match(table, /editFeedTiming\(fromIndex\)/);
  assert.match(table, /onReorderStart\(id, clientY\)/);
  assert.match(table, /driveEditClimb\(id, timing\.drift\)/);
  assert.equal(table.includes("keepFeed"), false);
  assert.equal(css.includes("transition: transform 80ms ease, box-shadow 80ms ease, filter 80ms ease"), false);
});
