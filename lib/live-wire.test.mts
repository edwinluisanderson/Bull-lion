import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  LIVE_WIRE_DOWN_AFTER,
  LIVE_WIRE_GREEN_MS,
  LIVE_WIRE_YEAR_DROP_MAX_PX,
  LIVE_WIRE_YELLOW_MS,
  feedStatusForFailures,
  formatLiveWireStamp,
  liveWireLabel,
  liveWireState,
  nextFeedFailures,
} from "@/lib/live-wire";

const readout = readFileSync(new URL("../components/readout.tsx", import.meta.url), "utf8");
const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("the live wire sits in the melt plate, with no ounce line under the wheels", () => {
  assert.equal(readout.includes('className="tagline"'), false);
  const figure = readout.indexOf('className="melt-figure"');
  const wire = readout.indexOf('data-testid="price-source"');
  assert.ok(figure > 0);
  assert.ok(wire > figure);
  assert.match(readout, /className="lamp"/);
  assert.match(readout, /liveWireLabel\(feed\)/);
  assert.equal(readout.includes("URLSearchParams"), false);
  assert.equal(readout.includes("lamp-text"), true);
  assert.equal(machine.includes('data-testid="price-source"'), false);
  assert.equal(machine.includes('className="lamp"'), false);
  const plateLamp = css.slice(css.indexOf(".melt-plate .lamp,"));
  assert.match(plateLamp, /\.melt-plate \.lamp,\s*\.melt-plate \.lamp span \{\s*color:\s*#3a2710;/);
  assert.match(css, /\.melt-plate \.lamp \{[^}]*position:\s*absolute;/);
  assert.match(css, /\.melt-plate \.lamp \{[^}]*bottom:\s*6px;/);
  assert.match(css, /\.eyebrow,\s*\.tagline,\s*\.plate-title \{\s*color:\s*#3a2710;/);
  assert.match(css, /\.melt-heading \{[^}]*min-height:\s*calc\(var\(--nameplate-h\) - 8px\)/);
  assert.match(css, /\.melt-plate \.plate-title \{[^}]*font-size:\s*30px/);
});

const NOW = Date.parse("2026-11-14T12:00:00.000Z");
const at = (ms: number) => new Date(ms).toISOString();

test("the live wire lamp is green for a check 30 minutes old", () => {
  assert.equal(LIVE_WIRE_GREEN_MS, 30 * 60 * 1000);
  assert.equal(LIVE_WIRE_YELLOW_MS, 2 * 60 * 60 * 1000);
  assert.equal(liveWireState(at(NOW), NOW, false), "green");
  assert.equal(liveWireState(at(NOW - LIVE_WIRE_GREEN_MS), NOW, false), "green");
  assert.equal(liveWireState(at(NOW + 60_000), NOW, false), "green");
});

test("the live wire lamp is yellow after 30 minutes and through 2 hours", () => {
  assert.equal(liveWireState(at(NOW - LIVE_WIRE_GREEN_MS - 1), NOW, false), "yellow");
  assert.equal(liveWireState(at(NOW - 60 * 60 * 1000), NOW, false), "yellow");
  assert.equal(liveWireState(at(NOW - LIVE_WIRE_YELLOW_MS), NOW, false), "yellow");
});

test("the live wire lamp is red after 2 hours or when only the sample card is showing", () => {
  assert.equal(liveWireState(at(NOW - LIVE_WIRE_YELLOW_MS - 1), NOW, false), "red");
  assert.equal(liveWireState(at(NOW - 5 * 60 * 60 * 1000), NOW, false), "red");
  assert.equal(liveWireState(at(NOW), NOW, true), "red");
  assert.equal(liveWireState(null, NOW, false), "red");
  assert.equal(liveWireState("not-a-time", NOW, false), "red");
});

test("price age paints the bulb green through 30 minutes, amber through 2 hours, then red", () => {
  assert.equal(liveWireState(at(NOW - LIVE_WIRE_GREEN_MS), NOW, false), "green");
  assert.equal(liveWireState(at(NOW - LIVE_WIRE_GREEN_MS - 1), NOW, false), "yellow");
  assert.equal(liveWireState(at(NOW - LIVE_WIRE_YELLOW_MS), NOW, false), "yellow");
  assert.equal(liveWireState(at(NOW - LIVE_WIRE_YELLOW_MS - 1), NOW, false), "red");
});

test("the feed words go Live Wire, then Lag, then Down at three failures, then recover", () => {
  assert.equal(LIVE_WIRE_DOWN_AFTER, 3);
  let failures = 0;
  assert.equal(feedStatusForFailures(failures), "live");
  assert.equal(liveWireLabel("live"), "Live Wire");

  failures = nextFeedFailures(failures, false);
  assert.equal(failures, 1);
  assert.equal(feedStatusForFailures(failures), "lag");
  assert.equal(liveWireLabel("lag"), "Live Wire Lag");

  failures = nextFeedFailures(failures, false);
  assert.equal(failures, 2);
  assert.equal(feedStatusForFailures(failures), "lag");

  failures = nextFeedFailures(failures, false);
  assert.equal(failures, 3);
  assert.equal(feedStatusForFailures(failures), "down");
  assert.equal(liveWireLabel("down"), "Live Wire Down");

  failures = nextFeedFailures(failures, false);
  assert.equal(feedStatusForFailures(failures), "down");

  failures = nextFeedFailures(failures, true);
  assert.equal(failures, 0);
  assert.equal(feedStatusForFailures(failures), "live");
  assert.equal(liveWireLabel(feedStatusForFailures(failures)), "Live Wire");
});

test("en-US and en-GB stamps use the local clock, a 2-digit year, and drop the year at 320", () => {
  const local = new Date(2026, 11, 14, 12, 30);
  const iso = local.toISOString();
  const localTime = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" })
    .format(local)
    .replace(/[\u202f\u00a0]/g, " ");
  assert.equal(formatLiveWireStamp(iso, "en-US", 412).split(" · ")[0], localTime);
  assert.equal(formatLiveWireStamp(iso, "en-US", 412), "12:30 PM · 12/14/26");
  assert.equal(formatLiveWireStamp(iso, "en-GB", 412), "12:30 · 14/12/26");
  assert.equal(formatLiveWireStamp(iso, "en-US", 320), "12:30 PM · 12/14");
  assert.equal(formatLiveWireStamp(iso, "en-GB", 320), "12:30 · 14/12");
  assert.equal(formatLiveWireStamp(iso, "en-US", LIVE_WIRE_YEAR_DROP_MAX_PX), "12:30 PM · 12/14");
  assert.equal(formatLiveWireStamp(iso, "en-US", LIVE_WIRE_YEAR_DROP_MAX_PX + 1), "12:30 PM · 12/14/26");
  assert.equal(formatLiveWireStamp("not-a-time", "en-US", 412), "time unknown");
  assert.equal(formatLiveWireStamp(null, "en-US", 412), "time unknown");
  assert.match(css, /@media \(max-width: 360px\) \{\s*\.melt-figure > \.lamp \.lamp-year \{\s*display:\s*none;\s*\}/);
});

test("the live wire stamp follows the device time zone rather than UTC", () => {
  const result = spawnSync(
    process.execPath,
    [
      "--experimental-strip-types",
      "--input-type=module",
      "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
      "-e",
      `import { formatLiveWireStamp } from "./lib/live-wire.ts";
       const text = formatLiveWireStamp("2026-12-14T17:30:00.000Z", "en-US", 412);
       if (text !== "12:30 PM · 12/14/26") {
         console.error(JSON.stringify(text));
         process.exit(1);
       }`,
    ],
    {
      cwd: new URL("..", import.meta.url).pathname,
      env: { ...process.env, TZ: "America/New_York" },
      encoding: "utf8",
    },
  );
  assert.equal(result.status, 0, result.stderr || result.stdout);
});
