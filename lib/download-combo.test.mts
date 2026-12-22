import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { downloadComboScrollTop, downloadTrayFloor } from "@/lib/page-floor";

const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");
const floorSource = readFileSync(new URL("../components/page-floor.tsx", import.meta.url), "utf8");
const list = readFileSync(new URL("../components/download-list.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const dialog = readFileSync(new URL("../components/assay-dialog.tsx", import.meta.url), "utf8").replace(/\s+/g, " ");

test("opening Download centers the nameplate and tray when the combo fits", () => {
  // Combo is 400px tall in an 800px view: 200px above the nameplate and 200px below the tray.
  assert.equal(
    downloadComboScrollTop({
      scrollTop: 500,
      comboTop: 0,
      comboBottom: 400,
      trayTop: 70,
      viewHeight: 800,
    }),
    300,
  );
  const targetTop = 200;
  const targetBottom = 600;
  assert.equal(targetTop, 800 - targetBottom, "equal breathing room above the nameplate and below the tray");
});

test("a combo that already sits centered does not move", () => {
  assert.equal(
    downloadComboScrollTop({
      scrollTop: 120,
      comboTop: 200,
      comboBottom: 600,
      trayTop: 270,
      viewHeight: 800,
    }),
    120,
  );
});

test("a short screen keeps the full Download tray visible", () => {
  // Combo is 750px, tray is 700px, view is 700px. Centering would clip the tray; pin the tray instead.
  const next = downloadComboScrollTop({
    scrollTop: 400,
    comboTop: 0,
    comboBottom: 750,
    trayTop: 50,
    viewHeight: 700,
  });
  assert.equal(next, 450);
  const trayTopAfter = 50 - (next - 400);
  const trayBottomAfter = 750 - (next - 400);
  assert.equal(trayTopAfter, 0);
  assert.equal(trayBottomAfter, 700);
});

test("the tray floor is the scroll that puts the tray bottom on the viewport", () => {
  assert.equal(downloadTrayFloor(1500, 800), 700);
  assert.equal(downloadTrayFloor(400, 800), 0);
});

test("Download still restores the saved scroll when the tray closes", () => {
  const align = table.slice(table.indexOf("function alignStack"), table.indexOf("function closeExport"));
  assert.match(align, /scrollPageTo\(savedScroll\.current, ms\)/);
  assert.match(align, /downloadComboScrollTop/);
  assert.match(align, /syncPageFloor\(0, 0\)/);
  assert.match(table, /savedScroll\.current = document\.scrollingElement\?\.scrollTop \?\? 0/);
  assert.match(floorSource, /pendingTrayFloor/);
});

test("the Download tray opens with Download My Hoard above Name your file", () => {
  assert.match(list, /Download My Hoard/);
  assert.match(list, /to keep it safe/);
  assert.ok(list.indexOf("Download My Hoard") < list.indexOf("Name your file"));
  assert.ok(list.indexOf("to keep it safe") < list.indexOf("Name your file"));
  assert.match(css, /\.drop-hoard \{[^}]*margin:\s*28px 0 10px/);
  assert.match(css, /\.drop-hoard \{[^}]*text-align:\s*center/);
  assert.match(css, /\.drop-hoard-title \{[^}]*font-family:\s*var\(--font-display\), Palatino, serif/);
  assert.match(css, /\.drop-hoard-title \{[^}]*font-size:\s*22px/);
  assert.match(css, /\.drop-hoard-title \{[^}]*font-weight:\s*800/);
  assert.match(css, /\.drop-hoard-title \{[^}]*line-height:\s*1\.15/);
  assert.match(css, /\.drop-hoard-title \{[^}]*letter-spacing:\s*0\.01em/);
  assert.match(css, /\.drop-hoard-title \{[^}]*color:\s*#1c1005/);
  assert.match(css, /\.drop-hoard-sub \{[^}]*font-family:\s*var\(--font-body\), Palatino, serif/);
  assert.match(css, /\.drop-hoard-sub \{[^}]*font-size:\s*18px/);
  assert.match(css, /\.drop-hoard-sub \{[^}]*font-weight:\s*600/);
  assert.match(css, /\.drop-hoard-sub \{[^}]*font-style:\s*italic/);
  assert.match(css, /\.drop-hoard-sub \{[^}]*margin-top:\s*2px/);
  assert.match(css, /\.drop-hoard-sub \{[^}]*color:\s*#2a1a08/);
});

test("v8.7 Operator's Manual copy covers stretch-to-fill and a device backup", () => {
  assert.ok(
    dialog.includes(
      "Spin the third reel. Missing a weight or a number? Press and hold the weight or quantity reel to fill in any missing number you might need. Give the reel a spin to clear them. You can even go past 100. Show-off.",
    ),
  );
  assert.ok(
    dialog.includes(
      "Every pull drops a flop board onto the pile. Swipe right to toss one, swipe left to rewrite history, or press and hold to lift and reorder your hoard. Your stack lives on this device—download a copy anytime to keep a backup.",
    ),
  );
});
