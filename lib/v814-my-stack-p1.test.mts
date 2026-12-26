import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { BOARD_HOLD_MS, holeFromLift, reorderDrift, REORDER_DRIFT_PX } from "@/lib/board-gesture";
import { quillSVG } from "@/lib/edit-quill";
import { atPageFloor, floorGive, FLOOR_GIVE_MAX_PX } from "@/lib/floor-spring";
import { facets, quartzSVG, wellMarkup } from "@/lib/quartz-well";
import { APP_PREVIEW_VERSION, APP_VERSION, PREVIEW_ROUND, appVersionBadge } from "@/lib/version";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const card = readFileSync(new URL("../components/swipe-card.tsx", import.meta.url), "utf8");
const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");
const snap = readFileSync(new URL("../components/page-snap.tsx", import.meta.url), "utf8");
const well = readFileSync(new URL("../components/quartz-well.tsx", import.meta.url), "utf8");
const quill = readFileSync(new URL("../components/edit-quill.tsx", import.meta.url), "utf8");

test("v8.14 preview badge uses round 16", () => {
  assert.equal(APP_VERSION, "v8.14");
  assert.equal(PREVIEW_ROUND, 16);
  assert.equal(APP_PREVIEW_VERSION, "v8.14-16");
  assert.equal(appVersionBadge("preview"), "v8.14-16");
  assert.equal(appVersionBadge("production"), "v8.14");
  assert.equal(appVersionBadge(""), "v8.14");
});

test("drag hold pops the board after 275ms", () => {
  assert.equal(BOARD_HOLD_MS, 275);
});

test("Option B split-flap geometry sits on 46.5% with centered rings and trimmed type", () => {
  assert.match(css, /--flap-font:\s*calc\(var\(--flap-h\) \* 0\.88 \* 0\.945\)/);
  assert.match(css, /\.flap-top,\s*\.flap-leaf \{[^}]*height:\s*calc\(var\(--flap-h, 17px\) \* 0\.465\)/);
  assert.match(css, /\.flap-bottom \{[^}]*top:\s*calc\(var\(--flap-h, 17px\) \* 0\.465\)/);
  assert.match(css, /\.flap-bottom \{[^}]*height:\s*calc\(var\(--flap-h, 17px\) \* 0\.535\)/);
  assert.match(css, /\.flap-tile::before,\s*\.flap-tile::after \{[^}]*top:\s*calc\(var\(--flap-h, 17px\) \* 0\.465\)/);
  assert.match(css, /\.flap-tile::before,\s*\.flap-tile::after \{[^}]*margin-top:\s*0/);
  assert.match(css, /\.flap-tile::before,\s*\.flap-tile::after \{[^}]*transform:\s*translateY\(-50%\)/);
  assert.match(css, /\.stack-card \.flap-top span,\s*\.stack-card \.flap-leaf span,\s*\.split-total \.flap-top span,\s*\.split-total \.flap-leaf span \{[^}]*top:\s*0/);
  assert.match(css, /\.stack-card \.flap-bottom span,\s*\.split-total \.flap-bottom span \{[^}]*bottom:\s*0/);
  assert.match(css, /\.split-total \{[^}]*--word-font:\s*calc\(var\(--word-h\) \* 0\.86 \* 0\.945\)/);
  assert.match(css, /\.split-total \{[^}]*--amount-font:\s*calc\(var\(--amount-h\) \* 0\.89 \* 0\.945\)/);
});

test("EM2 crystal well uses Dee's soft generator and lights Pack-Ice on Edit and drag", () => {
  assert.match(css, /\.stack-swipe\.qz-on \.mock-slot/);
  assert.match(css, /\.stack-swipe\.qz-on \.mock-slot,[\s\S]*?border:\s*0/);
  assert.match(css, /\.stack-swipe\.qz-lit \.mock-slot/);
  assert.match(css, /\.stack-swipe\.is-edit \.mock-slot/);
  assert.match(css, /\.stack-swipe\.is-lifted \.mock-slot/);
  assert.match(css, /--pack-ice-pale:\s*#d1ecfa/);
  assert.match(css, /\.stack-swipe\.is-lifted \.mock-glow/);
  assert.match(css, /\.stack-swipe\.qz-rest \.mock-glow/);
  assert.match(css, /\.stack-swipe\.is-lifted \.stack-swipe-delete/);
  assert.match(card, /qz-lit/);
  assert.match(card, /is-edit-closing/);
  assert.match(card, /QuartzWell/);
  assert.match(card, /onReorderCancel/);
  assert.match(card, /pointercancel/);
  assert.match(well, /wellMarkup/);
  assert.match(well, /wellMarkup\(`\$\{safe\}L`, true\)/);
  assert.equal(well.includes("false)"), false);
  const lit = wellMarkup("tL", true);
  assert.match(lit, /#06141c/);
  assert.equal(lit.includes("gear"), false);
  assert.equal(lit.includes("feGaussianBlur"), true);
  assert.equal(lit.includes("feTurbulence"), true);
  assert.match(lit, /preserveAspectRatio="none"/);
  assert.match(wellMarkup("cardA", true), /id="cardAf0"/);
  assert.match(wellMarkup("cardB", true), /id="cardBf0"/);
  assert.ok(facets(7).length > 8);
  assert.match(quartzSVG({ lit: true, soft: true, seed: 7, gears: false, id: "u" }), /<polygon /);
});

test("Q4 two-tone bullion quill sits flush behind the EM2-v3 V-cut divider", () => {
  assert.match(card, /stack-swipe-edit/);
  assert.match(card, /aria-label=\{`Edit \$\{label\}`\}/);
  assert.match(card, /EditQuill/);
  assert.match(card, /is-flush/);
  assert.match(quill, /quillSVG/);
  assert.match(quill, /qb-cut-facet-l/);
  assert.match(quill, /qb-cut-seam/);
  assert.match(css, /\.qb-flush \.qb-cut \{[^}]*width:\s*9\.5px/);
  assert.match(css, /\.qb-flush \.qb-cut-seam/);
  const svg = quillSVG("q4");
  assert.match(svg, /url\(#q4pt\)/);
  assert.match(svg, /url\(#q4gold\)/);
  assert.equal((svg.match(/r="\.55"/g) ?? []).length, 5);
});

test("MY HOARD total board uses brushed pale brass polarity", () => {
  assert.match(css, /\.split-total \.flap-tile \{[^}]*color:\s*#1a120c/);
  assert.match(css, /\.split-total \.flap-top,\s*\.split-total \.flap-leaf \{[^}]*#b8964e/);
  assert.match(css, /\.split-total \.flap-bottom \{[^}]*#b8964e/);
  assert.equal(/\.split-total \.flap-top,[\s\S]*?repeating-linear-gradient\(90deg/.test(css), false);
  assert.match(wellMarkup("glow", true), /cx="34"/);
  assert.match(css, /drop-shadow\(0 1\.5px 2px rgba\(0, 8, 16, 0\.85\)\)/);
  assert.match(css, /\.stack-swipe\.is-hole \.mock-slot/);
  assert.match(table, /paintVacatedWell/);
});

test("bubble-push drag reads the whole list and keeps a short sideways drift", () => {
  const slots = [
    { top: 0, height: 58 },
    { top: 66, height: 58 },
    { top: 132, height: 58 },
    { top: 198, height: 58 },
  ];
  assert.equal(holeFromLift(0, 58, slots), 0);
  assert.equal(holeFromLift(70, 58, slots), 1);
  assert.equal(holeFromLift(140, 58, slots), 2);
  assert.equal(holeFromLift(200, 58, slots), 3);
  assert.equal(REORDER_DRIFT_PX, 12);
  assert.ok(Math.abs(reorderDrift(40)) <= 12);
  assert.ok(reorderDrift(8) > 4);
  assert.match(table, /holeFromLift/);
  assert.match(table, /autoScrollReorder/);
  assert.match(table, /reorderDrift/);
  assert.match(table, /dataset\.reorderScroll/);
  assert.match(table, /onReorderCancel/);
  assert.match(css, /scale\(1\.04\)/);
  assert.match(css, /lift-pop 280ms/);
  assert.match(card, /onReorderMove\?\.\(id, event\.clientY, event\.clientX\)/);
});

test("locked Edit swipe lights the Option A white-ice core above the crystal and below the quill", () => {
  assert.match(well, /qz-edit-lock-core/);
  assert.match(well, /qz-edit-lock-rim/);
  assert.match(card, /is-edit-locked/);
  assert.match(css, /\.stack-swipe \.mock-slot \.qz > \.qz-edit-lock-core,[\s\S]*?z-index:\s*1/);
  assert.match(css, /mix-blend-mode:\s*screen/);
  assert.match(css, /rgba\(255, 255, 255, 1\) 0%/);
  assert.match(css, /rgba\(240, 250, 255, 0\.78\)/);
  assert.match(css, /\.stack-swipe \.mock-slot \.qz > \.stack-swipe-edit\.is-flush \{[\s\S]*?z-index:\s*2/);
  assert.match(card, /hideEditQuillIfShut/);
  assert.match(card, /280/);
});

test("resting cards tuck the crystal past the face clip and open states restore the full well", () => {
  assert.match(css, /\.stack-swipe:not\(\.is-raised\):not\(\.is-lifted\):not\(\.is-edit\):not\(\.is-edit-mode\):not\(\.is-hole\):not\(\.is-edit-closing\) \.mock-slot \{[^}]*inset:\s*9px 11px/);
  assert.match(css, /\.stack-swipe:not\(\.is-raised\):not\(\.is-lifted\):not\(\.is-edit\):not\(\.is-edit-mode\):not\(\.is-hole\):not\(\.is-edit-closing\) \.mock-slot \{[^}]*border-radius:\s*5px/);
  assert.match(css, /\.stack-swipe\.is-raised \.mock-slot,[\s\S]*?inset:\s*var\(--pw\)/);
  assert.match(css, /\.stack-swipe\.is-raised \.mock-slot,[\s\S]*?border-radius:\s*3px/);
  assert.match(css, /\.stack-swipe\.is-hole \.mock-slot,[\s\S]*?inset:\s*var\(--pw\)/);
  assert.match(css, /\.stack-swipe\.is-edit-mode \.mock-slot,[\s\S]*?inset:\s*var\(--pw\)/);
  assert.match(css, /\.stack-swipe\.is-lifted \.mock-slot,[\s\S]*?inset:\s*var\(--pw\)/);
});

test("Delete swipe covers the crystal well so Pack-Ice cannot peek around the button", () => {
  assert.match(css, /\.stack-swipe\.is-raised:not\(\.is-edit\):not\(\.is-edit-mode\):not\(\.is-edit-closing\):not\(\.is-lifted\):not\(\.is-hole\) \.stack-swipe-plate \{[^}]*left:\s*calc\(var\(--pw\) - var\(--open-x\) - 1px\)/);
  assert.match(css, /\.stack-swipe\.is-raised:not\(\.is-edit\):not\(\.is-edit-mode\):not\(\.is-edit-closing\):not\(\.is-lifted\):not\(\.is-hole\) \.mock-slot \.qz \{[^}]*visibility:\s*hidden/);
  assert.match(css, /\.stack-swipe-plate \{[^}]*inset:\s*0/);
  assert.match(css, /\.stack-swipe-delete \{[^}]*left:\s*var\(--open-x\)/);
});

test("mock-glow stays off at rest and on Delete, and lights only when the crystal well is open", () => {
  assert.equal(css.includes(".stack-swipe.qz-lit .mock-glow"), false);
  assert.match(css, /\.stack-swipe\.is-edit \.mock-glow,[\s\S]*?\.stack-swipe\.is-edit-mode \.mock-glow,[\s\S]*?\.stack-swipe\.is-hole \.mock-glow,[\s\S]*?\.stack-swipe\.is-lifted \.mock-glow \{[\s\S]*?display:\s*block/);
  assert.match(css, /\.stack-swipe:not\(\.is-edit\):not\(\.is-edit-mode\):not\(\.is-hole\):not\(\.is-lifted\) \.mock-glow \{[^}]*display:\s*none/);
  assert.match(css, /\.stack-swipe\.is-raised:not\(\.is-edit\):not\(\.is-edit-mode\):not\(\.is-hole\):not\(\.is-lifted\) \.mock-glow/);
  assert.match(css, /\.mock-glow \{ display:\s*none; \}/);
});

test("page floor gives and springs back without moving the interim stop", () => {
  assert.equal(atPageFloor(800, 800), true);
  assert.equal(atPageFloor(700, 800), false);
  assert.equal(floorGive(0), 0);
  assert.ok(floorGive(40) > 8);
  assert.equal(floorGive(400), FLOOR_GIVE_MAX_PX);
  assert.match(snap, /floorGive/);
  assert.match(snap, /is-floor-give/);
  assert.match(snap, /is-floor-spring/);
  assert.match(css, /\.workshop\.is-floor-give/);
  assert.match(css, /\.workshop\.is-floor-spring/);
  const floor = readFileSync(new URL("../components/page-floor.tsx", import.meta.url), "utf8");
  assert.match(floor, /scrap-dock/);
  assert.match(floor, /breath = 40/);
});
