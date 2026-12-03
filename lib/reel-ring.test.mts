import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  FASTENER,
  RING,
  ROD_COVERS,
  TOP_LIP_TONE,
  concentricOffset,
  cornerCenters,
  earBlendPath,
  earGeometry,
  frameGradientCss,
  glassBoxOffset,
  mountGeometry,
  mountPlatePath,
  ringLayout,
  rivetTone,
  rodCovers,
} from "@/lib/reel-ring";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
const lever = readFileSync(new URL("../components/lever.tsx", import.meta.url), "utf8");

const REF_W = 268.81;
const REF_H = 284;

test("the reel ring has 22 rivets, five of them on the widened top lip", () => {
  const { cTop, cBot, outerT, innerTop, innerBot } = cornerCenters();
  assert.ok(Math.abs(outerT - 5.272) < 0.01);
  assert.ok(Math.abs(innerTop - 16) < 0.001);
  assert.ok(Math.abs(innerBot - 16.929) < 0.01);
  assert.ok(Math.abs(cTop - 10.64) < 0.01);
  assert.ok(Math.abs(cBot - 11.1) < 0.01);

  const layout = ringLayout({ W: REF_W, H: REF_H });
  assert.equal(layout.rivets.length, 22);
  assert.equal(layout.rivets.filter((rivet) => rivet.group === "top").length, 5);
  assert.equal(layout.rivets.filter((rivet) => rivet.group === "bottom").length, 5);
  assert.equal(layout.rivets.filter((rivet) => rivet.group === "left").length, 4);
  assert.equal(layout.rivets.filter((rivet) => rivet.group === "right").length, 4);
  assert.equal(layout.rivets.filter((rivet) => rivet.group === "corner").length, 4);

  for (const rivet of layout.rivets.filter((item) => item.group === "top")) {
    assert.equal(rivet.size, RING.topRivet);
    assert.equal(rivet.y, RING.topPad / 2);
    assert.deepEqual(rivetTone(rivet, REF_H), TOP_LIP_TONE);
  }
  for (const rivet of layout.rivets.filter((item) => item.group !== "top")) {
    assert.equal(rivet.size, RING.rivet);
    assert.notDeepEqual(rivetTone(rivet, REF_H), TOP_LIP_TONE);
  }

  assert.ok(Math.abs(layout.sidePitch - 52.45) < 0.05);
  assert.ok(Math.abs(layout.botPitch - 41.1) < 0.05);
  assert.ok(Math.abs(layout.topPitch - layout.botPitch) < 1);

  const mounts = layout.rivets.filter((rivet) => rivet.mount).map((rivet) => rivet.id);
  assert.deepEqual(mounts, ["r2", "r3"]);
  const r2 = layout.rivets.find((rivet) => rivet.id === "r2");
  const r3 = layout.rivets.find((rivet) => rivet.id === "r3");
  assert.ok(r2 && r3);
  assert.ok(Math.abs(r2.y - 115.54) < 0.2);
  assert.ok(Math.abs(r3.y - 167.99) < 0.2);
  assert.ok(Math.abs(r2.x - (REF_W - RING.run)) < 0.01);

  assert.deepEqual([...ROD_COVERS], ["r1", "r4"]);
  assert.equal(rodCovers("r1"), true);
  assert.equal(rodCovers("r4"), true);
  assert.equal(rodCovers("r2"), false);
});

test("the swept plate lands on r2 and r3 and the ear stays inside the cabinet", () => {
  const layout = ringLayout({ W: REF_W, H: REF_H });
  const r2 = layout.rivets.find((rivet) => rivet.id === "r2");
  const r3 = layout.rivets.find((rivet) => rivet.id === "r3");
  assert.ok(r2 && r3);
  const hubX = 266.41;
  const hubY = (r2.y + r3.y) / 2;
  const mount = mountGeometry(REF_W, hubX, hubY, r2.y, r3.y);
  assert.ok(Math.abs(mount.xl - 255.31) < 0.05);
  assert.ok(Math.abs(mount.xr - 268.31) < 0.05);
  assert.equal(mount.xr - mount.xl, RING.mount.cap * 2);
  assert.ok(Math.abs(mount.xb - (hubX + RING.mount.boss)) < 0.001);
  assert.ok(Math.abs(mount.xb - mount.xl - 21.1) < 0.05);
  const path = mountPlatePath(mount);
  assert.match(path, new RegExp(`M ${mount.xl} ${mount.y1}`));
  assert.match(path, /Z$/);

  const ear = earGeometry(REF_W, mount.ymid);
  assert.equal(ear.out, 10);
  assert.equal(ear.rail, REF_W - 1);
  assert.equal(ear.outer, REF_W + 10);
  assert.equal(ear.ye2 - ear.ys, RING.ear.half * 2);
  assert.ok(ear.body.includes(`${REF_W + 10}`));
  assert.match(ear.body, /Z$/);
  assert.equal(ear.edge.includes("Z"), false);
  assert.equal(earBlendPath(REF_W, mount.ymid, RING.ear).body, ear.body);
  const hardware = readFileSync(new URL("../components/reel-hardware.tsx", import.meta.url), "utf8");
  assert.match(hardware, /stroke="rgba\(40,22,5,\.7\)" strokeWidth="0\.6"/);
  assert.match(hardware, /id="earOutside"/);
  assert.equal(hardware.includes("drop-shadow(1.5px 2px 2px"), false);
});

test("silver fasteners keep the rev 7 boxes and the scrap plate is left alone", () => {
  assert.equal(concentricOffset(FASTENER.cabinet.radius, FASTENER.cabinet.box), 15.5);
  assert.equal(FASTENER.cabinet.hexD, 17);
  assert.equal(FASTENER.cabinet.washerD, 20);
  assert.equal(glassBoxOffset(), 0.5);
  assert.equal(FASTENER.glass.gasketD - FASTENER.glass.headD, 3);
  assert.equal(concentricOffset(FASTENER.nameplate.radius, FASTENER.nameplate.box), 3.5);
  assert.equal(concentricOffset(FASTENER.stack.radius, FASTENER.stack.box), 7);
  assert.equal(FASTENER.nameplate.size, 14.5);
  assert.equal(FASTENER.nameplate.washerD, 17.5);
  assert.equal(FASTENER.stack.size, 8);
  assert.equal(FASTENER.stack.washerD, 10.2);

  assert.match(css, /\.cabinet > \.rivet \{[^}]*width:\s*25px/);
  assert.match(css, /\.cabinet > \.rivet\[data-corner="tl"\] \{[^}]*top:\s*15\.5px/);
  assert.match(css, /\.gear-panel > \.rivet\[data-corner="tl"\] \{[^}]*top:\s*14px/);
  assert.match(css, /\.gear-panel > \.rivet \{[^}]*z-index:\s*6/);
  assert.doesNotMatch(css, /\.gear-panel > \.rivet \{[^}]*width:\s*25px/);
  assert.match(css, /\.nixie-glass > \.rivet \{[^}]*width:\s*20px/);
  assert.match(css, /\.nameplate > \.rivet \{[^}]*width:\s*21px/);
  assert.match(css, /\.nameplate > \.rivet\[data-corner="tl"\] \{[^}]*top:\s*3\.5px/);
  assert.match(css, /\.split-stack-head > \.rivet \{[^}]*width:\s*14px/);
  assert.match(css, /\.split-stack-head > \.rivet\[data-corner="tl"\] \{[^}]*top:\s*7px/);
  assert.match(css, /\.name-tag-screw \{[^}]*width:\s*4px/);
});

test("the live frame lip, handle shift, and rod stacking match v6.5.1-r4", () => {
  assert.equal(RING.topPad, 12);
  assert.equal(RING.handleShift, 4);
  assert.match(frameGradientCss(), /#6f4f1b 0\.0%/);
  assert.match(
    css,
    /html\[data-compact="3"\]\[data-plate\] \.window-frame \{[^}]*padding-top:\s*12px/,
  );
  assert.match(
    css,
    /html\[data-compact="3"\]\[data-plate\] \.window-frame \{[^}]*--plate-pad-top:\s*12px/,
  );
  assert.match(css, /html\[data-compact="3"\]\[data-plate\] \.window-frame \{[^}]*#6f4f1b 0%/);
  assert.match(css, /html\[data-compact="3"\]\[data-plate\] \.window-frame \{[^}]*rgba\(255, 214, 140, 0\.18\)/);
  assert.match(css, /html\[data-compact="3"\]\[data-plate\] \.window-frame \{[^}]*margin-top:\s*8px/);
  assert.match(css, /\.pull-rig,\s*\.pull-handle \{[^}]*right:\s*calc\(-1 \* var\(--side\) \+ 4px\)/);
  assert.match(css, /\.pull-mount \{[^}]*display:\s*none/);
  assert.match(css, /\.pull-drum \{[^}]*z-index:\s*2/);
  assert.match(css, /\.pull-arm \{[^}]*z-index:\s*3/);
  assert.match(css, /\.pull-cap \{[^}]*z-index:\s*4/);
  assert.equal(css.includes(".pull-slot"), false);
  assert.equal(lever.includes("pull-slot"), false);
  assert.match(machine, /<ReelHardware \/>/);
  assert.match(machine, /<FastenerSkin \/>/);
  assert.match(lever, /className="pull-mount"/);
  assert.match(css, /html\[data-compact="3"\] \.gauge-row \.gauge-unit \.gauge-nameplate \{[^}]*margin-top:\s*-5px/);
  assert.match(css, /html\[data-compact="3"\]\[data-plate\] \.playfield \{[^}]*margin-top:\s*-18px/);
});
