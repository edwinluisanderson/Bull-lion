import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { COIN_HOLD_MS, COIN_POP_MS } from "@/lib/coin-press";
import {
  DL_NOTCH_R,
  DL_RIM_W,
  DL_TRAY_CLEAR,
  DL_BOTTOM_R,
  DL_SHOULDER,
  DL_SHOULDER_ANGLE,
  DL_SHOULDER_RISE,
  DL_SIDE_BEND_R,
  DL_SLIDE_EASE_IN,
  DL_SLIDE_EASE_OUT,
  DL_TOP_BEND_R,
  downloadPlateOutline,
  downloadPlateSvg,
  downloadTrayOutline,
  downloadTraySvg,
} from "@/lib/download-plate";
import { PLATE_SLIDE_MS, RIM_BANDS } from "@/lib/info-plate";
import { INK_BELOW_CENTER, PUSH_CAP_H, PUSH_STYLE, lettersGap, pushFor, pushMax } from "@/lib/nameplate-push";
import { COIN_COLORS, CRYSTAL_TEAL } from "@/lib/coin-button";
import {
  EXPORT_NAME_MAX,
  defaultExportName,
  exportFilename,
  finalExportName,
  limitExportName,
  stripForbidden,
} from "@/lib/export-name";
import { SHEETS_LIVE_CHOICE, stackExport, stackExportChoices } from "@/lib/stack-export";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const list = readFileSync(new URL("../components/download-list.tsx", import.meta.url), "utf8");
const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");
const header = readFileSync(new URL("../components/header-nameplate.tsx", import.meta.url), "utf8");

test("the name slot starts as My Stack and the local day, and the limit is 33", () => {
  assert.equal(defaultExportName(new Date(2026, 11, 4)), "My Stack 2026-12-04");
  assert.equal(EXPORT_NAME_MAX, 33, "only the editable name counts; the prefix does not");
});

test("typing stops at 33 characters and says so, without a counter", () => {
  const full = limitExportName("x".repeat(34));
  assert.equal([...full.text].length, 33);
  assert.equal(full.full, true);
  assert.equal(limitExportName("x".repeat(33)).full, false);
  assert.equal(limitExportName("x".repeat(32)).full, false);
  assert.equal(
    finalExportName("x".repeat(33), new Date(2026, 11, 4)),
    "x".repeat(33),
    "the prefix is not in the count",
  );
  assert.equal(limitExportName("short").full, false);
  assert.match(list, /data-pulse=/);
  assert.match(css, /\.name-rim\[data-pulse="true"\] \{[^}]*animation:\s*name-rim-pulse/);
  assert.equal(/\bcount(er)?\b/i.test(list.replace(/setPulse\(\(count\) => count \+ 1\)/, "")), false);
});

test("characters phones refuse are stripped and an empty name reverts to the default", () => {
  assert.equal(stripForbidden('a/b\\c:d*e?f"g<h>i|j\u0007k'), "abcdefghijk");
  const day = new Date(2026, 11, 4);
  assert.equal(finalExportName("", day), "My Stack 2026-12-04");
  assert.equal(finalExportName("   ", day), "My Stack 2026-12-04");
  assert.equal(finalExportName("///", day), "My Stack 2026-12-04");
  assert.equal(finalExportName("..hidden", day), "hidden");
  assert.match(list, /if \(name\.trim\(\) === ""\) setName\(defaultExportName/);
});

test('the app adds the extension, the box never shows it, and "Bull-lion - " leads the file name', () => {
  const day = new Date(2026, 11, 4);
  assert.equal(exportFilename("Edwin's gold", "csv", day), "Bull-lion - Edwin's gold.csv");
  assert.equal(exportFilename("", "xlsx", day), "Bull-lion - My Stack 2026-12-04.xlsx");
  assert.equal(exportFilename("  a:b  ", "csv", day), "Bull-lion - ab.csv");
  const file = stackExport("ods", [], [], day, "Vault");
  assert.equal(file.filename, "Bull-lion - Vault.ods");
  assert.equal(/\.(csv|xlsx|ods)\b/.test(defaultExportName(day)), false);
});

test("each file type is its own plate, with one big name and at most one short line", () => {
  assert.deepEqual(
    stackExportChoices().map((choice) => choice.label),
    ["CSV", "Excel", "OpenDocument", "Google Sheets"],
  );
  for (const choice of stackExportChoices()) assert.ok(choice.detail.length > 24, choice.label);
  assert.match(css, /\.plate-name \{[^}]*font-size:\s*18px/);
  assert.match(css, /\.plate-line \{[^}]*font-size:\s*15px/);
  assert.match(css, /\.drop-plate \{[^}]*min-height:\s*56px/);
  assert.match(css, /\.drop-plate \{[^}]*background:\s*linear-gradient\(180deg,\s*#e8c25f 0%,\s*#dcb14f 100%\)/);
});

test("Google Sheets live prices is shown as coming later and does nothing", () => {
  assert.equal(SHEETS_LIVE_CHOICE.tag, "Coming soon");
  assert.equal(SHEETS_LIVE_CHOICE.detail, "Prices update about every hour. Other files keep today's prices.");
  assert.match(list, /stackExportChoices\(\)\.map/);
  assert.match(list, /onClick=\{\(\) => onPick\(choice\.id, finalExportName\(name, new Date\(\)\)\)\}/);
  assert.equal(list.includes("is-soon"), false);
});

test("no text in the new panels is gray or smaller than body size", () => {
  const block = css.slice(css.indexOf(".drop-panel {"), css.indexOf(".rounded-light {"));
  // The gold Rye prefix is the one exception: Rye's x-height is 0.57 em against Source Serif's 0.50, so at 17px
  // its lowercase stands at least as tall as the 18px cream name beside it (Edwin picked 17px over 16).
  const prefix = block.match(/\.name-prefix \{[^}]*font-size:\s*(\d+)px/);
  assert.equal(prefix && Number(prefix[1]), 17);
  assert.ok(17 * 0.57 >= 18 * 0.5);
  const sizes = [...block.replace(/\.name-prefix \{[^}]*\}/, "").matchAll(/font-size:\s*(\d+)px/g)].map((match) =>
    Number(match[1]),
  );
  assert.ok(sizes.length > 6);
  for (const size of sizes) assert.ok(size >= 18 || size === 15, `font-size ${size}px`);
  assert.equal(
    /color:\s*#?(gr[ae]y|[89a-f]{3}\b|[89a-f]{6}\b)/i.test(block.replace(/#f6e7c1|#e3b447|#f6dc8a/gi, "")),
    false,
  );
});

test("Info and Download are not held down until the panel finishes", () => {
  assert.ok(COIN_HOLD_MS > 0 && COIN_POP_MS >= 140);
  assert.equal(header.includes("afterCoinPop("), false);
  assert.equal(table.includes("afterCoinPop("), false);
  assert.equal(header.includes("setInfoPressed"), false);
  assert.equal(table.includes("setDownloadPressed"), false);
  assert.match(header, /setGearPressed\(false\)/);
  assert.match(css, /\.hp-coin:active > \.coin-face svg/);
  assert.match(css, /\.hp-coin\.is-pressing > \.coin-face svg/);
  assert.match(css, /\.stack-download:active svg/);
  assert.match(css, /\.stack-download\.is-pressing svg/);
  assert.match(css, /\.stack-download\.is-ice \.coin-enamel/);
  assert.equal(
    css.includes(".stack-download.is-ice .dish-lit"),
    false,
    "the warm dish light stays off while the ink dish is open",
  );
});

test("tapping outside closes neither the Download list nor the Info panel", () => {
  for (const source of [table, header, list]) {
    assert.equal(/pointerdown|mousedown|touchstart|addEventListener\("click"/.test(source), false);
  }
  assert.match(header, /onClick=\{toggleInfo\}/);
  assert.match(table, /onClick=\{toggleDownload\}/);
});

test("the Info manual is one plate in the header stage, not a modal", () => {
  assert.equal(header.includes("AssayDialog"), false);
  assert.match(
    header,
    /\{infoOpen \? <AssayPanel id=\{infoId\} docked=\{plateDocked\} glow=\{infoGlow\} plateRef=\{plateRef\} \/> : null\}/,
  );
  assert.ok(header.indexOf("<AssayPanel") < header.indexOf("</div>", header.indexOf("hp-coin hp-settings")));
  assert.match(css, /\.info-plate \{[^}]*position:\s*absolute/);
});

test("the name slot is one dark field: gold locked prefix, cream name, quill, and a big label above", () => {
  assert.equal(list.includes("name-tag"), false);
  assert.equal(list.includes("name-rivet"), false);
  assert.match(list, /File name/);
  assert.match(list, /aria-labelledby=\{labelId\}/);
  assert.ok(
    list.indexOf("name-prefix") < list.indexOf("<input") && list.indexOf("<input") < list.indexOf("<QuillCrystal />"),
  );
  assert.match(css, /\.name-label \{[^}]*font-size:\s*18px/);
  assert.match(css, /\.name-slot \{[^}]*background:\s*#110904/);
  assert.match(css, /\.name-prefix \{[^}]*font-family:\s*var\(--font-nameplate\)/);
  assert.match(css, /\.name-line \{[^}]*align-items:\s*baseline/);
  assert.ok(list.indexOf('className="name-line"') < list.indexOf("name-prefix"));
  assert.match(css, /\.name-field input \{[^}]*color:\s*#f6e7c1/);
});

test("editing lights an Pack-ice halo on the editable area only, with a crystal quill, behind one shared token", () => {
  assert.equal(CRYSTAL_TEAL, "#3f9f7a");
  assert.equal(COIN_COLORS.emerald.hi, CRYSTAL_TEAL, "Info, gear, and Download rest on one emerald");
  assert.equal(COIN_COLORS.emerald.hi, "#3f9f7a");
  // One token set, the PULL ball's aqua stops.
  for (const [name, hex] of [
    ["--pack-ice-pale", "#d1ecfa"],
    ["--pack-ice", "#6ebbe8"],
    ["--pack-ice-soft", "#489fd4"],
    ["--pack-ice-deep", "#2283bf"],
    ["--pack-ice-dark", "#154566"],
  ]) {
    assert.match(css, new RegExp(`${name}:\\s*${hex};`));
  }
  assert.equal(css.includes("#3f9f7a"), false, "no teal left in the stylesheet");
  const halo = css.match(/\.name-slot::after \{[^}]*\}/)?.[0] ?? "";
  assert.match(halo, /clip-path:\s*inset\(0 0 0 var\(--name-cut/);
  assert.match(halo, /var\(--pack-ice\)/);
  assert.match(halo, /transition:\s*opacity 180ms ease/);
  assert.equal(/#[0-9a-f]{6}|rgba\(/i.test(halo), false, "the halo reads only the shared tokens");
  const edge = css.match(/\.name-slot::before \{[^}]*\}/)?.[0] ?? "";
  assert.match(edge, /left:\s*var\(--name-cut/);
  assert.match(edge, /border-left:\s*1\.5px solid var\(--pack-ice\)/);
  assert.match(css, /\.name-slot:focus-within::after,\s*\.name-slot:focus-within::before \{[^}]*opacity:\s*1/);
  assert.match(css, /\.name-slot \{[^}]*background:\s*#110904/);
  assert.match(css, /\.name-slot > \.name-field \{[^}]*z-index:\s*1/, "text sits above the light");
  assert.match(list, /--name-cut/);
  assert.match(css, /\.name-quill-ice \{[^}]*opacity:\s*0/);
  assert.match(css, /\.name-quill,\s*\.name-quill-ice \{[^}]*transition:\s*opacity 180ms ease/);
  assert.match(css, /\.name-slot:focus-within \.name-quill-ice \{[^}]*opacity:\s*1/);
  assert.equal(/\.name-quill[^{]*\{[^}]*drop-shadow/.test(css), false, "no glow on the quill");
  assert.match(list, /fill="#d9a93f"/, "the resting quill stays brass");
  const crystal = list.slice(list.indexOf("function QuillCrystal"), list.indexOf("export function DownloadList"));
  assert.match(crystal, /var\(--pack-ice-pale\)/);
  assert.match(crystal, /var\(--pack-ice-dark\)/);
  assert.equal(/#3f9f7a|#2a8f68/.test(crystal), false);
  for (const tone of ["pale", "soft", "deep"]) assert.match(crystal, new RegExp(`var\\(--pack-ice-${tone}\\)`));
  assert.match(crystal, /const ice = "var\(--pack-ice\)"/);
  assert.match(crystal, /<path d=\{QUILL_PATH\} fill=\{ice\} \/>/, "Pack ice is the base tone of the upper blade");
  assert.equal(/#[0-9a-f]{6}/i.test(crystal.replace(/#fff/g, "")), false, "no blue is hard-coded outside the tokens");
  assert.match(css, /\.name-rim \{[^}]*z-index:\s*2/);
});

test("the Download coin stays emerald at rest and crossfades to an ink dish while open", () => {
  assert.equal(COIN_COLORS.packIce.hi, "var(--pack-ice, #6ebbe8)");
  assert.equal(COIN_COLORS.packIce.hot, "var(--pack-ice-pale, #d1ecfa)");
  assert.match(
    table,
    /color="emerald" lit=\{downloadLines\.length > 0\} id="stack-down"/,
    "the resting crystal is still green",
  );
  assert.match(table, /enamel="ink"/);
  assert.match(table, /\$\{iceOn \? " is-ice" : ""\}\$\{downloadRaised \? " is-raised" : ""\}/);
  assert.match(css, /\.coin-enamel \{[^}]*opacity:\s*0[^}]*transition:\s*opacity 350ms ease-in/);
  assert.match(css, /\.stack-download\.is-ice \.coin-enamel \{[^}]*opacity:\s*1[^}]*ease-out/);
  assert.match(css, /\.dish-lit \{[^}]*opacity:\s*0;/);
  assert.equal(/\.stack-download\.is-ice \.dish-lit/.test(css), false, "the warm dish light stays off while open");
  // The crystal shifts on the press. The coin is not held until the panel finishes.
  const toggle = table.slice(table.indexOf("function toggleDownload"), table.indexOf("function downloadStack"));
  assert.ok(toggle.indexOf("showDownloadLook()") < toggle.indexOf("setExportOpen(true)"));
  assert.equal(toggle.includes("setDownloadPressed"), false);
  assert.equal(toggle.includes("is-pressing"), false);
  assert.ok(toggle.indexOf("showDownloadLook()") < toggle.indexOf("setExportDocked(true)"));
  assert.equal(toggle.includes("afterCoinPop("), false);
  const dock = toggle.slice(toggle.indexOf("afterPanelSlide"));
  assert.equal(dock.includes("setDownloadPressed"), false, "the Download coin does not wait for the panel to dock");
  assert.match(dock, /settlePush\(true\)/);
  const pick = table.slice(table.indexOf("function downloadStack"), table.indexOf("function pinReorderScroll"));
  assert.match(pick, /hideDownloadLook\(\)/);
  const press = table.slice(table.indexOf("function showDownloadLook"), table.indexOf("function toggleDownload"));
  assert.match(press, /setIceOn\(false\)/);
  assert.match(press, /setDownloadRaised\(false\)/);
  assert.match(press, /setIceOn\(true\)/);
  assert.match(press, /setDownloadRaised\(true\)/);
  assert.match(press, /COIN_PRESS_BOTTOM_MS/);
  assert.match(press, /hideDownloadLook\(\)/);
  assert.match(press, /showDownloadLook\(\)/);
  assert.equal(pick.includes("setDownloadPressed"), false, "a file pick does not hold the coin down");
  assert.equal(pick.includes("is-pressing"), false);
});

test("the Download crescent waits until the panel slide ends, then fades in", () => {
  const toggle = table.slice(table.indexOf("function toggleDownload"), table.indexOf("function downloadStack"));
  const painted = toggle.slice(toggle.indexOf("requestAnimationFrame"));
  assert.ok(painted.indexOf("setExportDocked(true)") < painted.indexOf("afterPanelSlide"));
  const arrived = painted.slice(painted.indexOf("afterPanelSlide"));
  assert.match(arrived, /if \(downloadOpen\.current\) setDownloadGlow\(true\)/);
  assert.ok(arrived.indexOf("setDownloadGlow(true)") < arrived.indexOf("downloadBusy.current = false"));
  assert.equal(painted.slice(0, painted.indexOf("afterPanelSlide")).includes("setDownloadGlow"), false);
  const close = table.slice(table.indexOf("function closeExport"), table.indexOf("function toggleDownload"));
  assert.ok(close.indexOf("setDownloadGlow(false)") < close.indexOf("setExportDocked(false)"));
  assert.match(table, /window\.setTimeout\(finish, traySlideMs\(prefersReducedMotion\(\)\) \+ 600\)/);
  assert.match(toggle, /if \(reduce\) \{[^}]*setDownloadGlow\(true\)/);
  assert.match(list, /glow \? " is-glow"/);
  assert.match(css, /\.stack-export\.is-glow::before[\s\S]*?transition:\s*none !important/);
});

test("the Download panel slides up like the Info plate and docks with the coin half in its notch", () => {
  const panel = css.match(/\.stack-export \{[^}]*\}/)?.[0] ?? "";
  assert.match(panel, /top:\s*50%/, "its top edge is the coin's centre line");
  assert.match(panel, /transform:\s*translateY\(var\(--dl-from/);
  assert.match(panel, /transition:\s*transform 350ms ease-in/);
  assert.match(panel, /pointer-events:\s*none/);
  assert.match(css, /\.stack-export\.is-docked \{[^}]*pointer-events:\s*auto;[^}]*translateY\(0\)/);
  assert.match(css, /\.stack-export\.is-docked \{[^}]*transition:\s*transform 350ms ease-out/);
  assert.equal(DL_SLIDE_EASE_IN, "ease-out");
  assert.equal(DL_SLIDE_EASE_OUT, "ease-in");
  assert.equal(PLATE_SLIDE_MS, 350);
  assert.match(css, /\.split-stack-head\.is-dropped \.stack-download \{[^}]*z-index:\s*9/);
  // Close starts the slide on the press. The panel retracts on its own. A press mid-slide is ignored.
  assert.match(table, /if \(downloadBusy\.current\) return;/);
  const close = table.slice(table.indexOf("function closeExport"), table.indexOf("function toggleDownload"));
  assert.ok(close.indexOf("setExportDocked(false)") < close.indexOf("afterPanelSlide"));
  assert.ok(close.indexOf("afterPanelSlide") < close.lastIndexOf("setExportOpen(false)"));
  assert.match(close, /prefersReducedMotion\(\)/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{[^}]*\.stack-export,[^}]*transition:\s*none/);
  assert.equal(/pointerdown|mousedown|touchstart/.test(table), false, "coin-only close");
  const downloadCode = table.slice(
    table.indexOf("function afterPanelSlide"),
    table.indexOf("function pinReorderScroll"),
  );
  assert.equal(
    downloadCode.includes("pausePageScroll"),
    false,
    "the slide itself does not lock the page; the open-state effect does",
  );
  assert.match(table, /if \(!exportOpen\) return;\s*pausePageScroll\(\);/);
  assert.match(table, /removeEventListener\("touchmove", hold\);\s*resumePageScroll\(\);/);
  assert.match(table, /function scrollsInside/);
});

test("the Download casting: flat top as wide as the nameplate, a coin notch, 60 degree rounded shoulders, a wider body", () => {
  const box = { w: 362.8 + 24, h: 530, cx: 288 };
  const d = downloadPlateOutline(box);
  // Every bend is a true arc: two top bends, two side bends, the notch and two base corners.
  assert.equal((d.match(/A/g) ?? []).length, 2 + 2 + 1 + 2);
  assert.ok(d.includes(`A${DL_NOTCH_R} ${DL_NOTCH_R} 0 0 0`), "the notch is a half circle cut into the top edge");
  assert.equal(DL_NOTCH_R, 25.5, "the same radius as the nameplate's coin hole");
  assert.equal(DL_SHOULDER, 12);
  assert.equal(DL_SHOULDER_ANGLE, 60);
  assert.ok(Math.abs(DL_SHOULDER_RISE - 12 * Math.tan(Math.PI / 3)) < 1e-9);
  // The flat top spans exactly the nameplate: the body is one shoulder wider on each side.
  const top = DL_TOP_BEND_R;
  const leftEnd = Number(d.match(new RegExp(`A${top} ${top} 0 0 1 ([\\d.]+) 0L`))?.[1]);
  const rightStart = Number(d.match(new RegExp(`L([\\d.]+) 0A${top} ${top} 0 0 1`))?.[1]);
  assert.ok(leftEnd > DL_SHOULDER && leftEnd < DL_SHOULDER + DL_TOP_BEND_R, "the left bend ends on the flat top");
  assert.ok(Math.abs(box.w - rightStart - leftEnd) < 0.01, "the flat top is symmetric about the body");
  assert.ok(
    Math.abs(box.w - 2 * DL_SHOULDER - 362.8) < 0.5,
    "the body is a shoulder wider than a 362.8px nameplate on each side",
  );
  // The straight part of each shoulder runs 60 degrees from horizontal.
  const side = DL_SIDE_BEND_R;
  const left = d.match(new RegExp(`A${side} ${side} 0 0 1 ([\\d.]+) ([\\d.]+)L([\\d.]+) ([\\d.]+)`));
  assert.ok(left);
  const [x1, y1, x2, y2] = left.slice(1).map(Number);
  const angle = (Math.atan2(Math.abs(y2 - y1), Math.abs(x2 - x1)) * 180) / Math.PI;
  assert.ok(Math.abs(angle - 60) < 0.05, `the shoulder runs ${angle.toFixed(2)} degrees from horizontal`);
  // Both bends are soft and wider than the 10px rim inset, so the inner bands keep the outline's shape.
  assert.ok(DL_TOP_BEND_R > 10 && DL_SIDE_BEND_R > 10);
  const run = Math.hypot(x2 - x1, y2 - y1);
  assert.ok(run > 8, `${run.toFixed(1)}px of straight diagonal remains between the bends`);
  const svg = downloadPlateSvg(box);
  for (const [, color] of RIM_BANDS)
    assert.ok(svg.includes(`stroke="${color}"`), "same cast rim bands as the Info plate");
  assert.match(svg, /clip-path="url\(#dp-clip\)"/);
});

test("the Download panel pushes the nameplate's top section up, and the coin and socket stay put", () => {
  const H = 80.171875;
  const G = lettersGap(H);
  assert.ok(Math.abs(G - 27.09) < 0.05, "G is the top of the lettering to the top edge of the plate");
  // At full push the lettering's bottom sits exactly G above the docked panel's top edge.
  const lettersBottom = H / 2 + INK_BELOW_CENTER - pushMax(H);
  assert.ok(Math.abs(H / 2 - lettersBottom - G) < 1e-9);
  assert.ok(Math.abs(pushMax(H) - (G + INK_BELOW_CENTER)) < 1e-9);
  // Nothing moves until the panel's top edge is within G of the lettering's bottom, then it is one-for-one.
  assert.equal(pushFor(H, pushMax(H) + 40), 0);
  assert.equal(pushFor(H, pushMax(H)), 0);
  assert.ok(Math.abs(pushFor(H, pushMax(H) - 10) - 10) < 1e-9);
  assert.ok(Math.abs(pushFor(H, 0) - pushMax(H)) < 1e-9);
  assert.ok(pushFor(H, -6) > pushMax(H), "the panel's small overshoot carries the plate with it");
  // The lettering and the top screws ride the push. The lower screws, the coin and its ring do not.
  assert.match(
    css,
    /\.split-stack-head > \.split-stack-title,[^{]*data-corner="tl"\][^{]*data-corner="tr"\] \{[^}]*translateY\(calc\(-1 \* var\(--push/,
  );
  assert.equal(/data-corner="b[lr]"\][^{]*\{[^}]*--push/.test(css), false);
  assert.equal(/\.stack-download \{[^}]*--push/.test(css), false);
  assert.equal(/\.split-stack-head::after \{[^}]*--push/.test(css), false);
  // The panel sync: every frame of both slides, then it settles.
  const code = table.slice(table.indexOf("function setPush"), table.indexOf("function pinReorderScroll"));
  assert.match(code, /new DOMMatrix\(getComputedStyle\(panel\)\.transform\)\.m42/);
  assert.match(code, /requestAnimationFrame\(tick\)/);
  assert.ok((code.match(/trackPush\(\);/g) ?? []).length >= 2, "opening and closing both follow the panel");
  assert.match(code, /settlePush\(true\)/);
  assert.match(code, /settlePush\(false\)/);
  // The plate may rise above its box while the panel is open.
  assert.match(css, /clip-path:\s*inset\(-80px -824px -900px\)/);
  assert.ok(PUSH_STYLE === "telescope" || PUSH_STYLE === "stretch");
});

test("A telescopes a sleeve out of the plate; B stretches the plate itself", () => {
  assert.match(css, /\.split-stack-head\.push-telescope::before \{[^}]*clip-path:\s*inset\(var\(--cap-h\) 0 0 0\)/);
  assert.match(css, /\.plate-sleeve \{[^}]*z-index:\s*-1/);
  assert.match(css, /\.plate-cap \{[^}]*translateY\(calc\(-1 \* var\(--push/);
  assert.match(css, /\.split-stack-head\.push-stretch::before \{[^}]*top:\s*calc\(-1 \* var\(--push/);
  assert.match(css, /\.split-stack-head\.push-stretch \{[^}]*--plate-hole-y:\s*calc\(50% \+ var\(--push/);
  assert.equal(
    /\.plate-sleeve \{[^}]*(?:background-repeat|repeat)/.test(css),
    false,
    "the stretch is scaled, never tiled",
  );
  assert.match(table, /PUSH_STYLE === "telescope"/);
  assert.ok(PUSH_CAP_H >= 21, "the cap carries the top screws, which end 21px down");
});

test("the sunken tray follows the panel's outline: flat top, coin notch with clearance, 60 degree shoulders", () => {
  const box = { w: 386.8, h: 518, cx: 288 };
  const d = downloadTrayOutline(box);
  const outer = downloadPlateOutline(box);
  // One rim width in from the outer outline, all round.
  assert.equal(DL_RIM_W, 10);
  assert.ok(d.includes(`L${box.w - DL_RIM_W} `), "the right side is one rim width in");
  assert.match(d, /^M10 /, "the left side is one rim width in");
  // Bends are concentric with the outer ones: each keeps its centre and loses one rim width of radius.
  assert.ok(d.includes(`A${DL_TOP_BEND_R - DL_RIM_W} ${DL_TOP_BEND_R - DL_RIM_W} 0 0 1`));
  assert.ok(d.includes(`A${DL_SIDE_BEND_R - DL_RIM_W} ${DL_SIDE_BEND_R - DL_RIM_W} 0 0 1`));
  assert.ok(d.includes(`A${DL_BOTTOM_R - DL_RIM_W} ${DL_BOTTOM_R - DL_RIM_W} 0 0 1`));
  // The notch wall: rim width plus clearance beyond the notch, around the same centre as the outer notch.
  const wall = DL_NOTCH_R + DL_RIM_W + DL_TRAY_CLEAR;
  assert.ok(d.includes(`A${wall} ${wall} 0 0 0`), `the notch wall is a circle of radius ${wall}`);
  assert.ok(wall - 28.9 >= 10, "the wall clears the coin's ring (outer radius 28.9) by 10px or more");
  assert.equal(DL_TRAY_CLEAR, 4);
  // The tray's top edge is a flat line one rim width below the outer top edge.
  assert.ok(/L[\d.]+ 10A6 6/.test(d), "the flat top (y = 10) turns into the notch wall through a soft fillet");
  // The shoulders keep the 60 degree angle.
  const diag = d.match(new RegExp(`A3 3 0 0 1 ([\\d.]+) ([\\d.]+)L([\\d.]+) ([\\d.]+)`));
  assert.ok(diag);
  const [x1, y1, x2, y2] = diag.slice(1).map(Number);
  const angle = (Math.atan2(Math.abs(y2 - y1), Math.abs(x2 - x1)) * 180) / Math.PI;
  assert.ok(Math.abs(angle - 60) < 0.1, `the tray shoulder runs ${angle.toFixed(2)} degrees`);
  assert.notEqual(d, outer);
  // Floor, edge and inner shadow all follow the contour; the tray's content sits on top of it.
  const svg = downloadTraySvg(box);
  assert.equal((svg.match(new RegExp(d.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) ?? []).length, 5);
  assert.match(svg, /feGaussianBlur stdDeviation="5"/);
  assert.match(
    css,
    /\.drop-panel \{[^}]*padding:\s*10px;/,
    "the tray starts one rim width down, so the panel gains no flat band",
  );
  assert.match(css, /\.drop-tray \{[^}]*padding:\s*10px 10px 12px/);
  assert.equal(/\.drop-tray \{[^}]*(background|box-shadow)/.test(css), false, "the tray is drawn by .drop-tray-wall");
  assert.match(list, /downloadTraySvg\(box\)/);
});

test("the Download panel has an even rim and a sunken tray, and its plates stay raised", () => {
  assert.match(list, /className="drop-tray"/);
  assert.match(css, /\.drop-tray-wall \{[^}]*position:\s*absolute/);
  assert.equal(/\.drop-panel \{[^}]*linear-gradient/.test(css), false);
  assert.match(css, /\.drop-plate \{[^}]*box-shadow/);
});
