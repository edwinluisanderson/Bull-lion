import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { preventGestureZoom, preventMultiTouchZoom } from "@/lib/pinch-zoom";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
const snap = readFileSync(new URL("../components/page-snap.tsx", import.meta.url), "utf8");
const reel = readFileSync(new URL("../components/reel.tsx", import.meta.url), "utf8");

test("the page pans vertically and does not pinch-zoom", () => {
  assert.equal(css.includes("pinch-zoom"), false);
  assert.match(css, /html \{[^}]*touch-action:\s*pan-y/);
  assert.match(css, /\.reel-column \{[\s\S]*?touch-action:\s*none/);
  assert.match(css, /\.reel-viewport \{[^}]*touch-action:\s*none/);
  assert.match(css, /\.pull-ball \{[^}]*touch-action:\s*none/);
  assert.match(css, /\.stack-swipe \{[^}]*touch-action:\s*none/);
  assert.match(css, /\.stack-swipe-face \{[^}]*touch-action:\s*none/);
  assert.match(css, /\.stack-swipe-zone \{[^}]*touch-action:\s*none/);
  assert.match(css, /\.sound-mixer input\[type="range"\] \{[^}]*touch-action:\s*none/);
  assert.match(layout, /maximumScale:\s*1/);
  assert.match(layout, /userScalable:\s*false/);
  assert.match(reel, /touchAction:\s*"none"/);
  assert.match(snap, /preventMultiTouchZoom\(event\)/);
  assert.match(snap, /addEventListener\("gesturestart", onGestureStart, \{ passive: false \}\)/);
});

test("a second finger is cancelled and one finger still scrolls", () => {
  let prevented = 0;
  const preventDefault = () => {
    prevented += 1;
  };
  assert.equal(preventMultiTouchZoom({ touches: [{}], cancelable: true, preventDefault }), false);
  assert.equal(prevented, 0);
  assert.equal(preventMultiTouchZoom({ touches: [{}, {}], cancelable: false, preventDefault }), false);
  assert.equal(prevented, 0);
  assert.equal(preventMultiTouchZoom({ touches: [{}, {}], cancelable: true, preventDefault }), true);
  assert.equal(prevented, 1);
  preventGestureZoom({ preventDefault });
  assert.equal(prevented, 2);
});
