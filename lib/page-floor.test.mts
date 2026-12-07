import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { pushMax } from "@/lib/nameplate-push";
import { collectStops } from "@/lib/page-snap";
import { floorGap, floorScroll, logoScrollTop, restedContentHeight, slideInflation, stackScrollTop } from "@/lib/page-floor";

const floorSource = readFileSync(new URL("../components/page-floor.tsx", import.meta.url), "utf8");
const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");

test("short, middle, and long stacks end exactly on the floor", () => {
  // One or two cards: the stack and the sound settings panel fit. Stop at My Stack's top.
  const short = floorScroll({ stackTop: 900, settingsBottom: 1200, viewHeight: 800 });
  assert.equal(short, 900);
  assert.equal(short + 800, 1700, "the page ends one screen below My Stack, background under the settings");

  // Four to nine cards still follow whichever rule the span picks, and end on that line.
  const middleFit = floorScroll({ stackTop: 900, settingsBottom: 1600, viewHeight: 800 });
  assert.equal(middleFit, 900);
  assert.equal(middleFit + 800, 1700);
  const middlePast = floorScroll({ stackTop: 900, settingsBottom: 1900, viewHeight: 800 });
  assert.equal(middlePast, 1100);
  assert.equal(middlePast + 800, 1900, "the page ends on the settings panel, not past it and not short of it");

  // A long stack: the bottom of the sound settings panel meets the bottom of the screen.
  const long = floorScroll({ stackTop: 900, settingsBottom: 2200, viewHeight: 800 });
  assert.equal(long, 1400);
  assert.equal(long + 800, 2200);
});

test("a sliding Download panel does not collapse the floor, and the room is the final layout", () => {
  assert.equal(slideInflation(1800, 1196), 604);
  const measured = 2000;
  const rested = measured - slideInflation(1800, 1196);
  const floor = floorScroll({ stackTop: 980, settingsBottom: 1400, viewHeight: 800 });
  assert.equal(floor, 980);
  assert.equal(floorGap(rested, floor, 800), 980 + 800 - rested);
  assert.ok(floorGap(rested, floor, 800) > -1, "the in-flight translate must not leave a negative spacer");
  assert.equal(floorGap(measured, floor, 800), -220);
});

test("a long floor removes the workshop padding the spacer cannot cancel", () => {
  const view = 800;
  const stackTop = 900;
  for (const padding of [24, 36]) {
    const settingsBottom = 2200;
    const floor = floorScroll({ stackTop, settingsBottom, viewHeight: view });
    assert.equal(floor, settingsBottom - view);
    const content = settingsBottom + padding;
    assert.equal(floorGap(content, floor, view), -padding);
    assert.equal(floorGap(restedContentHeight(content, padding, true), floor, view), 0);
  }
  const short = floorScroll({ stackTop, settingsBottom: 1200, viewHeight: view });
  assert.equal(short, stackTop);
  assert.equal(floorGap(restedContentHeight(2000, 24, false), short, view), floorGap(2000, short, view));
  assert.match(floorSource, /paddingBottom = long \? "0px" : ""/);
});

test("the floor is recomputed after the slide and when the stack or settings panel changes size", () => {
  assert.match(floorSource, /ResizeObserver/);
  assert.match(floorSource, /\.stack-plate/);
  assert.match(floorSource, /\.gear-panel/);
  assert.match(floorSource, /slideInflation/);
  const open = table.slice(table.indexOf("Two frames so the panel"), table.indexOf("function downloadStack"));
  assert.ok(open.indexOf("alignStack(true)") < open.indexOf("afterPanelSlide"));
  assert.ok(open.indexOf("afterPanelSlide") < open.lastIndexOf("syncPageFloor("));
});

test("Download's stretched top is the push above the plate, 45px at 80 and 38px at 66", () => {
  assert.equal(pushMax(80), 45);
  assert.equal(pushMax(66), 38);
  assert.equal(stackScrollTop(400, 500, 45), 855);
  assert.equal(logoScrollTop(120, 80), 200);
  assert.equal(logoScrollTop(10, -40), 0);
  const stops = collectStops(
    [
      { at: 190, always: true, name: "melt" },
      { at: 900, always: false, name: "stack" },
      { at: 1400, always: false, name: "floor" },
    ],
    1400,
  );
  assert.deepEqual(
    stops.map((stop) => stop.name),
    ["melt", "stack", "floor/bottom"],
  );
});
