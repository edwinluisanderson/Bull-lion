import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { APP_VERSION } from "@/lib/version";
import { pageScrollPaused, pausePageScroll, resumePageScroll, subscribePageScroll } from "@/lib/page-scroll-lock";

test("the preview build shows v6.2.1-r1 above the cabinet without taking part in layout", () => {
  assert.equal(APP_VERSION, "v6.2.1-r1");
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
