import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { COIN_GLINT_MS } from "@/components/blur-veil";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const veil = readFileSync(new URL("../components/blur-veil.tsx", import.meta.url), "utf8");
const header = readFileSync(new URL("../components/header-nameplate.tsx", import.meta.url), "utf8");
const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");
const lever = readFileSync(new URL("../components/lever.tsx", import.meta.url), "utf8");
const snap = readFileSync(new URL("../components/page-snap.tsx", import.meta.url), "utf8");

test("the veil blurs and dims at a fixed radius and only fades its opacity", () => {
  const block = css.match(/\.blur-veil \{[^}]*\}/)?.[0] ?? "";
  assert.match(block, /-webkit-backdrop-filter:\s*blur\(8px\)/);
  assert.match(block, /backdrop-filter:\s*blur\(8px\)/);
  assert.match(block, /background:\s*rgba\(16,\s*12,\s*9,\s*0\.4\)/);
  assert.match(block, /will-change:\s*opacity/);
  assert.match(block, /transition:\s*opacity 200ms cubic-bezier\(0\.22, 0\.78, 0\.32, 1\.07\)/);
  assert.equal(/transition:[^;]*backdrop-filter/.test(block), false);
  assert.match(css, /\.blur-veil\.is-in \{[^}]*opacity:\s*1/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{[\s\S]*?\.blur-veil,[^}]*transition:\s*none/);
  assert.match(css, /html\[data-blur-veil\] \.machine-wrap \{[^}]*z-index:\s*auto/);
  assert.match(css, /html\[data-blur-veil\] \.hp-crest\[data-above-veil\],\s*html\[data-blur-veil\] \.split-stack\[data-above-veil\] \{[^}]*z-index:\s*70/);
});

test("a blocked tap glints the open coin for 300ms and does not stack a second sweep", () => {
  assert.equal(COIN_GLINT_MS, 300);
  assert.match(css, /@keyframes coin-glint \{[\s\S]*?brightness\(1\.65\)/);
  assert.match(css, /\.hp-coin\[data-glint\] > \.coin-face svg,\s*\.stack-download\[data-glint\] svg \{[^}]*animation:\s*coin-glint 300ms ease-out/);
  assert.match(veil, /setOn\(false\);\s*window\.requestAnimationFrame\(\(\) => \{\s*setOn\(true\);/);
  assert.match(veil, /window\.clearTimeout\(timer\.current\)/);
  assert.match(header, /onBlockedTap=\{pulseInfo\}/);
  assert.match(table, /onBlockedTap=\{pulseDownload\}/);
  assert.equal(header.slice(header.indexOf("function pulseInfo"), header.indexOf("function toggleInfo")).includes("setInfoOpen"), false);
  assert.equal(table.slice(table.indexOf("function pulseDownload"), table.indexOf("function closeExport")).includes("setExportOpen"), false);
});

test("the veil blocks the page, including the lever's window listeners, and leaves the coin's click alone", () => {
  assert.match(veil, /event\.stopPropagation\(\)/);
  assert.match(veil, /passive:\s*false/);
  assert.match(veil, /isAboveVeil\(event\.target\)\) return/);
  assert.match(header, /<BlurVeil open=\{plateDocked\}/);
  assert.match(header, /lift=\{\[crestRef\]\}/);
  assert.match(table, /<BlurVeil open=\{exportDocked\}/);
  assert.match(table, /lift=\{\[boardRef\]\}/);
  assert.match(lever, /if \(blurVeilBlocks\(\)\) return;/);
  assert.match(lever, /if \(blurVeilBlocks\(\)\) \{\s*endPull\(false\);/);
  const onLift = snap.slice(snap.indexOf("const onLift"), snap.indexOf("const onWheel"));
  const paused = onLift.slice(onLift.indexOf("if (pageScrollPaused())"), onLift.indexOf("if (!gestureLift"));
  assert.equal(/preventDefault\(/.test(paused), false, "a touch on the Info coin still produces a click");
  assert.match(header, /onClick=\{toggleInfo\}/);
  assert.match(header, /pausePageScroll\(\)/);
});
