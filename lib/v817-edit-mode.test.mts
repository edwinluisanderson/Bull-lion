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
import { APP_PREVIEW_VERSION, APP_VERSION, PREVIEW_ROUND, appVersionBadge } from "@/lib/version";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
const board = readFileSync(new URL("../components/custom-description.tsx", import.meta.url), "utf8");
const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");
const card = readFileSync(new URL("../components/swipe-card.tsx", import.meta.url), "utf8");
const lever = readFileSync(new URL("../components/lever.tsx", import.meta.url), "utf8");
const reel = readFileSync(new URL("../components/reel.tsx", import.meta.url), "utf8");

test("v8.17 preview badge uses round 12", () => {
  assert.equal(APP_VERSION, "v8.17");
  assert.equal(PREVIEW_ROUND, 12);
  assert.equal(APP_PREVIEW_VERSION, "v8.17-12");
  assert.equal(appVersionBadge("preview"), "v8.17-12");
  assert.equal(appVersionBadge("production"), "v8.17");
  assert.equal(appVersionBadge(""), "v8.17");
});

test("the calculator flop board is 14 flaps under the dyno tubes", () => {
  assert.equal(DESC_FLAP_COUNT, 14);
  assert.equal(DESC_FLAP_W, 19.7);
  assert.equal(DESC_FLAP_H, 26);
  const layout = layoutDescBoard("1 oz", "GOLD EAGLE");
  assert.equal([...layout.row].length, 14);
  assert.match(layout.row, /GOLD EAGLE/);
  assert.ok(layout.weight.length >= 2);
  assert.equal(layout.descriptionCap, 14 - [...layout.weight].length - 1);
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
  const typed = typeDescDraft(live, "E", layoutDescBoard("1 oz", live.text).descriptionCap);
  assert.equal(typed.custom, true);
  assert.equal(typed.text, "E");
  const eagle = typeDescDraft(typed, "AGLE", layoutDescBoard("1 oz", typed.text).descriptionCap);
  assert.equal(eagle.text, "EAGLE");
  const held = syncDescDraft(eagle, "Platinum");
  assert.equal(held.text, "EAGLE");
  assert.equal(held.custom, true);
  assert.equal(autofillDescription("Gold"), "GOLD");
  const cleared = backspaceDescDraft(replaceDescDraft("AU", true));
  assert.equal(cleared.text, "A");
  const emptied = backspaceDescDraft(replaceDescDraft("A", true));
  assert.equal(emptied.text, "");
  assert.equal(emptied.custom, false);
  assert.equal(syncDescDraft(emptied, "Gold").text, "GOLD");
  assert.equal(saveDescription("GOLD EAGLE", "Gold 1 oz"), "GOLD EAGLE");
});

test("reverse-feed keeps the original quill visible until the neighbor covers it", () => {
  assert.deepEqual(feedPlan(0), ["pop", "drift", "dock", "seat", "tuck", "editing"]);
  assert.deepEqual(feedPlan(2), ["pop", "drift", "shuffle", "dock", "seat", "tuck", "editing"]);
  assert.equal(quillHeldUntilCovered(2, "pop"), true);
  assert.equal(quillHeldUntilCovered(2, "drift"), true);
  assert.equal(quillHeldUntilCovered(2, "shuffle"), false);
  assert.equal(neighborCoversOriginal(2, "shuffle"), true);
  assert.equal(quillHeldUntilCovered(0, "editing"), true);
  assert.equal(chainsDocked("dock"), false);
  assert.equal(chainsDocked("seat"), true);
  assert.equal(chainsDocked("editing"), true);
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
  assert.match(css, /\.cabinet\[data-edit-phase\]:not\(\[data-edit-phase="idle"\]\) \.window-frame/);
  assert.match(css, /\.cabinet\[data-edit-phase\]:not\(\[data-edit-phase="idle"\]\) \.desc-board-trough/);
  assert.match(css, /\.pull-ball\.is-save/);
  assert.match(css, /var\(--pack-ice\)/);
  assert.match(lever, /saveMode/);
  assert.match(lever, /SAVE/);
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

test("edit climb duration scales with cards passed and stays capped", () => {
  assert.equal(editClimbMs(0), 520);
  assert.equal(editClimbMs(1), 760);
  assert.equal(editClimbMs(3), 1240);
  assert.equal(editClimbMs(20), 1700);
  const near = editFeedTiming(1);
  const deep = editFeedTiming(4);
  assert.ok(near.pop >= 380 && near.pop <= 420);
  assert.ok(near.tuck >= 520 && near.tuck <= 580);
  assert.ok(near.saving >= 680 && near.saving <= 750);
  assert.ok(near.canceling >= 680 && near.canceling <= 750);
  assert.ok(deep.climb > near.climb);
  assert.equal(near.climb, near.drift + near.shuffle + near.dock);
  assert.ok(Math.abs(deep.climb - editClimbMs(4)) <= 2);
  assert.match(table, /editFeedTiming\(fromIndex\)/);
  assert.match(css, /--feed-climb-ms/);
  assert.match(css, /var\(--feed-climb-ms, 520ms\)/);
});
