import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { APP_VERSION } from "@/lib/version";
import { pageScrollPaused, pausePageScroll, resumePageScroll, scrollerCanMove, subscribePageScroll } from "@/lib/page-scroll-lock";

test("the release shows v6.9 above the cabinet without taking part in layout", () => {
  assert.match(APP_VERSION, /^v\d+\.\d+(\.\d+)?$/);
  const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(machine, /className="app-version"/);
  assert.match(machine, /\{APP_VERSION\}/);
  assert.match(css, /\.app-version \{[^}]*position:\s*absolute/);
  assert.match(css, /\.app-version \{[^}]*pointer-events:\s*none/);
  assert.match(css, /\.app-version \{[^}]*white-space:\s*nowrap/);
  assert.match(css, /\.app-version \{[^}]*right:\s*0\.55rem/);
});

test("lifting a flop board pauses page scroll and dropping it follows again immediately", () => {
  resumePageScroll();
  const seen: boolean[] = [];
  const stop = subscribePageScroll((next) => seen.push(next));
  assert.equal(pageScrollPaused(), false);
  pausePageScroll();
  pausePageScroll();
  assert.equal(pageScrollPaused(), true);
  assert.deepEqual(seen, [true]);
  resumePageScroll();
  assert.equal(pageScrollPaused(), false);
  assert.deepEqual(seen, [true, false]);
  stop();
  pausePageScroll();
  assert.deepEqual(seen, [true, false]);
  resumePageScroll();

  const snap = readFileSync(new URL("../components/page-snap.tsx", import.meta.url), "utf8");
  const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");
  assert.match(snap, /pageScrollPaused\(\)/);
  assert.match(snap, /subscribePageScroll/);
  assert.match(table, /pausePageScroll\(\)/);
  assert.match(table, /resumePageScroll\(\)/);
});

test("a paused page cancels a touch at either end of a scroller and keeps overscroll contained", () => {
  const well = { scrollTop: 0, scrollHeight: 1000, clientHeight: 400 };
  assert.equal(scrollerCanMove({ ...well, deltaY: 20 }), false, "at the top a downward finger stops");
  assert.equal(scrollerCanMove({ ...well, scrollTop: 200, deltaY: 20 }), true);
  assert.equal(scrollerCanMove({ ...well, scrollTop: 200, deltaY: -20 }), true);
  assert.equal(scrollerCanMove({ ...well, scrollTop: 600, deltaY: -20 }), false, "at the bottom an upward finger stops");
  assert.equal(scrollerCanMove({ ...well, scrollTop: 600, deltaY: 0 }), false);

  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const scroll = css.slice(css.indexOf(".info-plate-scroll {"), css.indexOf(".info-plate-scroll .assay-sub {"));
  assert.match(scroll, /overscroll-behavior:\s*contain/);
  const panel = css.match(/\.stack-export \{[^}]*\}/)?.[0] ?? "";
  const tray = css.match(/\.drop-tray \{[^}]*\}/)?.[0] ?? "";
  assert.match(panel, /overscroll-behavior:\s*contain/);
  assert.match(tray, /overscroll-behavior:\s*contain/);

  const snap = readFileSync(new URL("../components/page-snap.tsx", import.meta.url), "utf8");
  const pausedMove = snap.slice(snap.indexOf("const onTouchMove"), snap.indexOf("const claimed = claim"));
  assert.match(pausedMove, /pageScrollPaused\(\)/);
  assert.match(pausedMove, /touchTargetCanScroll\(event\.target, dy\)/);
  assert.match(pausedMove, /preventDefault\(\)/);
  assert.match(snap, /addEventListener\("touchmove", onTouchMove, \{ passive: false \}\)/);
  assert.match(snap, /overscrollBehaviorY = "none"/);
  const lift = snap.slice(snap.indexOf("const onLift"), snap.indexOf("const onWheel"));
  const pausedLift = lift.slice(lift.indexOf("if (pageScrollPaused())"), lift.indexOf("if (!gestureLift"));
  assert.equal(/preventDefault\(/.test(pausedLift), false);
});
