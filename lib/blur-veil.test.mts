import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { COIN_GLINT_MS, holdInertBehind } from "@/components/blur-veil";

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
  assert.match(block, /position:\s*fixed/);
  assert.match(block, /top:\s*-25vh/);
  assert.match(block, /right:\s*0/);
  assert.match(block, /bottom:\s*-25vh/);
  assert.match(block, /left:\s*0/);
  assert.match(block, /pointer-events:\s*auto/);
  assert.equal(/inset:\s*0/.test(block), false);
  assert.match(block, /will-change:\s*opacity/);
  assert.match(block, /transition:\s*opacity 350ms ease-in/);
  assert.match(css, /\.blur-veil\.is-in \{[^}]*transition:\s*opacity 350ms ease-out/);
  assert.equal(/transition:[^;]*backdrop-filter/.test(block), false);
  assert.match(css, /\.blur-veil\.is-in \{[^}]*opacity:\s*1/);
  assert.match(
    css,
    /@supports not \(\(backdrop-filter: blur\(1px\)\) or \(-webkit-backdrop-filter: blur\(1px\)\)\) \{\s*\.blur-veil \{\s*background:\s*rgba\(16,\s*12,\s*9,\s*0\.7\)/,
  );
  const fallback = css.match(/@supports not \(\(backdrop-filter: blur\(1px\)\) or \(-webkit-backdrop-filter: blur\(1px\)\)\) \{\s*\.blur-veil \{[^}]*\}/)?.[0] ?? "";
  assert.match(fallback, /top:\s*-25vh/);
  assert.match(fallback, /bottom:\s*-25vh/);
  assert.match(fallback, /left:\s*0/);
  assert.match(fallback, /right:\s*0/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{[\s\S]*?\.blur-veil,[^}]*transition:\s*none/);
  assert.match(css, /html\[data-blur-veil\] \.machine-wrap \{[^}]*z-index:\s*auto/);
  assert.match(css, /html\[data-blur-veil\] \.hp-crest\[data-above-veil\],\s*html\[data-blur-veil\] \.split-stack-head\[data-above-veil\] \{[^}]*z-index:\s*70/);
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
  assert.match(table, /lift=\{\[headRef\]\}/);
  assert.match(table, /stack-card-veil/);
  assert.match(lever, /if \(blurVeilBlocks\(\)\) return;/);
  assert.match(lever, /if \(blurVeilBlocks\(\)\) \{\s*restFromVeil\(\);/);
  assert.match(lever, /subscribeBlurVeil\(\(\) => \{\s*if \(blurVeilBlocks\(\)\) restFromVeil\(\);/);
  assert.match(lever, /setTravelValue\(0\);\s*onBend\(0\);\s*settleAtRest\(\);\s*endPull\(false\);/);
  const onLift = snap.slice(snap.indexOf("const onLift"), snap.indexOf("const onWheel"));
  const paused = onLift.slice(onLift.indexOf("if (pageScrollPaused())"), onLift.indexOf("if (!gestureLift"));
  assert.equal(/preventDefault\(/.test(paused), false, "a touch on the Info coin still produces a click");
  assert.match(header, /onClick=\{toggleInfo\}/);
  assert.match(header, /pausePageScroll\(\)/);
});

test("inert covers everything except the raised panel and comes off when the veil does", () => {
  const body = el("body");
  const doc = { body };
  const workshop = el("div", doc);
  const cabinet = el("div", doc);
  const crest = el("div", doc);
  const playfield = el("div", doc);
  const reel = el("div", doc);
  const gear = el("div", doc);
  const stack = el("div", doc);
  const veil = el("div", doc);
  veil.className = "blur-veil";
  body.append(workshop);
  workshop.append(cabinet);
  cabinet.append(crest);
  cabinet.append(playfield);
  cabinet.append(gear);
  playfield.append(reel);
  gear.append(stack);
  body.append(veil);

  const release = holdInertBehind([crest as unknown as Element]);
  assert.equal(playfield.inert, true);
  assert.equal(reel.inert, false, "the reel is covered because its playfield is inert");
  assert.equal(gear.inert, true);
  assert.equal(stack.inert, false, "the stack is covered because its panel is inert");
  assert.equal(crest.inert, false, "the raised root stays interactive");
  assert.equal(cabinet.inert, false, "ancestors of the raised root stay interactive");
  assert.equal(veil.inert, false);
  release();
  assert.equal(playfield.inert, false);
  assert.equal(gear.inert, false);
});

function el(tag: string, doc?: { body: Fake }): Fake {
  const node: Fake = {
    tag,
    parentElement: null,
    children: [],
    attrs: new Set<string>(),
    className: "",
    ownerDocument: doc ?? { body: null as unknown as Fake },
    classList: { contains: () => false },
    setAttribute(name: string) {
      this.attrs.add(name);
    },
    hasAttribute(name: string) {
      return this.attrs.has(name);
    },
    removeAttribute(name: string) {
      this.attrs.delete(name);
    },
    append(child: Fake) {
      child.parentElement = this;
      this.children.push(child);
    },
    get inert() {
      return this.attrs.has("inert");
    },
  };
  node.classList.contains = (name: string) => node.className.split(/\s+/).includes(name);
  if (!doc) node.ownerDocument.body = node;
  return node;
}

type Fake = {
  tag: string;
  parentElement: Fake | null;
  children: Fake[];
  attrs: Set<string>;
  className: string;
  ownerDocument: { body: Fake };
  classList: { contains: (name: string) => boolean };
  setAttribute: (name: string, value?: string) => void;
  hasAttribute: (name: string) => boolean;
  removeAttribute: (name: string) => void;
  append: (child: Fake) => void;
  inert: boolean;
};
