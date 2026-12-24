import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  FINE_PURITY,
  KNOB_SWEEP_DEG,
  finePurityStop,
  formatHaggle,
  haggleAngle,
  haggleGlow,
  haggleStops,
  isFinePurity,
  linePurityFactor,
  linePurityLabel,
  meltWithPurityHaggle,
  purityAfterMetalLand,
  purityAngle,
  purityGlow,
  purityLabel,
  purityStops,
  stepHaggle,
} from "@/lib/purity-haggle";
import { STACK_STORAGE_KEY, lineMelt, parseStack, proposeAdd, readStack, writeStack, type StackDraft } from "@/lib/stack-board";
import { stackToCsv } from "@/lib/stack-csv";
import { stackExport, stackSheetRows } from "@/lib/stack-export";
import { APP_PREVIEW_VERSION, APP_VERSION, PREVIEW_ROUND, appVersionBadge } from "@/lib/version";
import { TROY_OUNCE_GRAMS, meltValue } from "@/lib/value";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const controls = readFileSync(new URL("../components/melt-controls.tsx", import.meta.url), "utf8");
const readout = readFileSync(new URL("../components/readout.tsx", import.meta.url), "utf8");
const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");

test("v8.13 preview badge uses round 2", () => {
  assert.equal(APP_VERSION, "v8.13");
  assert.equal(PREVIEW_ROUND, 2);
  assert.equal(APP_PREVIEW_VERSION, "v8.13-2");
  assert.equal(appVersionBadge("preview"), "v8.13-2");
  assert.equal(appVersionBadge("production"), "v8.13");
  assert.equal(appVersionBadge(""), "v8.13");
});

test("each metal has the locked purity stops, labels, and fine default", () => {
  assert.deepEqual(
    purityStops("XAU").map((stop) => [stop.label, stop.factor]),
    [
      ["10k", 0.417],
      ["14k", 0.583],
      ["18k", 0.75],
      ["22k", 0.917],
      ["24k", 1],
    ],
  );
  assert.deepEqual(
    purityStops("XAG").map((stop) => stop.label),
    [".400", ".800", ".900", ".925", ".999"],
  );
  assert.deepEqual(
    purityStops("XPT").map((stop) => stop.label),
    [".850", ".900", ".950", ".999"],
  );
  assert.deepEqual(
    purityStops("XPD").map((stop) => stop.label),
    [".500", ".950", ".999"],
  );
  assert.deepEqual(
    purityStops("HG").map((stop) => stop.label),
    [".950", ".999"],
  );
  assert.equal(finePurityStop("XAU").label, "24k");
  assert.equal(finePurityStop("XAG").label, ".999");
  assert.equal(finePurityStop("XPT").factor, FINE_PURITY);
  assert.equal(purityLabel("XAU", 0.583), "14k");
  assert.equal(purityGlow("XAU", 1), "green");
  assert.equal(purityGlow("XAU", 0.75), "none");
  assert.equal(isFinePurity("XAG", 1), true);
  assert.match(machine, /purityAfterMetalLand/);
  assert.equal(machine.includes("setPurity(finePurityStop(next.symbol).factor)"), false);
  assert.equal(purityAfterMetalLand("XAU", "XAU", 0.583), 0.583);
  assert.equal(purityAfterMetalLand("XAU", "XAG", 0.583), 1);
  assert.equal(purityAfterMetalLand(null, "XAU", 0.583), 0.583);
});

test("haggle steps, labels, glow, and pointer sweep cover −30% to +30%", () => {
  assert.equal(formatHaggle(0), "+0.0%");
  assert.equal(formatHaggle(2.5), "+2.5%");
  assert.equal(formatHaggle(-8.5), "-8.5%");
  assert.equal(formatHaggle(10), "+10%");
  assert.equal(formatHaggle(15), "+15%");
  assert.equal(formatHaggle(-25), "-25%");
  assert.equal(formatHaggle(-30), "-30%");
  assert.equal(stepHaggle(0, 1), 0.5);
  assert.equal(stepHaggle(9.5, 1), 10);
  assert.equal(stepHaggle(10, 1), 11);
  assert.equal(stepHaggle(10, -1), 9.5);
  assert.equal(stepHaggle(-9.5, -1), -10);
  assert.equal(stepHaggle(-30, -1), -30);
  assert.equal(stepHaggle(30, 1), 30);
  assert.equal(stepHaggle(30, -1), 29);
  assert.equal(stepHaggle(29, -1), 28);
  assert.equal(stepHaggle(11, -1), 10);
  assert.equal(stepHaggle(-30, 1), -29);
  assert.equal(stepHaggle(-29, 1), -28);
  assert.equal(stepHaggle(-11, 1), -10);
  assert.equal(stepHaggle(-10, 1), -9.5);
  let down = 30;
  const downPath: number[] = [down];
  while (down > 9.5 + 1e-9) {
    down = stepHaggle(down, -1);
    downPath.push(down);
  }
  assert.deepEqual(downPath, [30, 29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9.5]);
  let up = -30;
  const upPath: number[] = [up];
  while (up < -9.5 - 1e-9) {
    up = stepHaggle(up, 1);
    upPath.push(up);
  }
  assert.deepEqual(upPath, [-30, -29, -28, -27, -26, -25, -24, -23, -22, -21, -20, -19, -18, -17, -16, -15, -14, -13, -12, -11, -10, -9.5]);
  const stops = haggleStops();
  assert.equal(stops[0], -30);
  assert.equal(stops.at(-1), 30);
  assert.equal(stops.includes(0), true);
  assert.equal(stops.includes(9.5), true);
  assert.equal(stops.includes(10), true);
  assert.equal(stops.includes(0.3), false);
  assert.equal(haggleAngle(-30), -KNOB_SWEEP_DEG);
  assert.equal(haggleAngle(0), 0);
  assert.equal(haggleAngle(30), KNOB_SWEEP_DEG);
  assert.equal(haggleGlow(2.5), "green");
  assert.equal(haggleGlow(-1), "red");
  assert.equal(haggleGlow(0), "none");
  assert.equal(purityAngle("XAU", 0.417), -KNOB_SWEEP_DEG);
  assert.equal(purityAngle("XAU", 1), KNOB_SWEEP_DEG);
});

test("live melt math is spot × weight × count × purity × (1 + haggle / 100)", () => {
  const spot = 4000;
  const grams = TROY_OUNCE_GRAMS;
  assert.equal(meltWithPurityHaggle(spot, grams, 2, 0.583, 0), meltValue(spot, grams, 2, 0.583, 0));
  assert.equal(meltWithPurityHaggle(spot, grams, 1, 1, 0), 4000);
  assert.equal(meltWithPurityHaggle(spot, grams, 1, 1, 10), 4000 * 1.1);
  assert.equal(meltWithPurityHaggle(spot, grams, 1, 1, -30), 4000 * 0.7);
  assert.match(readout, /const total = meltValue\(metal\.usdPerTroyOz, weight\.grams, pieces\) \* purity \* \(1 \+ haggle \/ 100\)/);
});

test("My Stack stores purity, defaults legacy cards to fine, and never stores haggle", () => {
  const gold: StackDraft = {
    symbol: "XAU",
    mark: "Au",
    weightLabel: "1 oz",
    grams: TROY_OUNCE_GRAMS,
    qty: 1,
    description: "Ring",
    purity: 0.583,
  };
  const added = proposeAdd([], gold, "ring-14k").lines[0];
  assert.equal(added?.purity, 0.583);
  assert.equal(linePurityLabel(added!), "14k");
  assert.equal(lineMelt(4000, added!), 4000 * 0.583);
  const bag = new Map<string, string>();
  const store = {
    getItem: (key: string) => bag.get(key) ?? null,
    setItem: (key: string, value: string) => {
      bag.set(key, value);
    },
  };
  writeStack(store, [added!]);
  assert.equal(store.getItem(STACK_STORAGE_KEY)?.includes("0.583"), true);
  assert.equal(store.getItem(STACK_STORAGE_KEY)?.includes("haggle"), false);
  assert.deepEqual(readStack(store)[0]?.purity, 0.583);

  const legacy = parseStack(
    JSON.stringify([
      {
        id: "legacy",
        symbol: "XAG",
        mark: "Ag",
        weightLabel: "1 oz",
        grams: TROY_OUNCE_GRAMS,
        qty: 1,
        description: "Bracelet",
      },
    ]),
  );
  assert.equal(legacy[0]?.purity, 1);
  assert.equal(linePurityFactor(legacy[0]!), 1);
  assert.equal(linePurityFactor({ symbol: "XAU", purity: 0.999 }), 1);
  assert.equal(linePurityLabel({ symbol: "XAU" }), "24k");
  assert.equal(lineMelt(4000, { symbol: "XAU", grams: TROY_OUNCE_GRAMS, qty: 1 }), 4000);

  const csv = stackToCsv([added!], [{ symbol: "XAU", usdPerTroyOz: 4000 }]);
  assert.match(csv, /Purity/);
  assert.match(csv, /14k/);
  assert.equal(csv.includes("haggle"), false);
  const rows = stackSheetRows([added!], [{ symbol: "XAU", usdPerTroyOz: 4000 }]);
  assert.equal(rows[0]?.includes("Purity"), true);
  assert.equal(rows[1]?.includes("14k"), true);
  const xlsx = stackExport("xlsx", [added!], [{ symbol: "XAU", usdPerTroyOz: 4000 }]);
  assert.equal(xlsx.bytes[0], 0x50);
  assert.match(table, /linePurityLabel\(line\)/);
  assert.match(table, /linePurityFactor\(line\)/);
  assert.equal(table.includes("setHaggle"), false);
  assert.equal(table.includes("data-haggle"), false);
});

test("knob gestures, twin displays, pack-ice glow, and the 320px polish are wired", () => {
  assert.match(controls, /LONG_PRESS_MS/);
  assert.match(controls, /DOUBLE_TAP_MS/);
  assert.match(controls, /data-unit="purity"/);
  assert.match(controls, /data-unit="haggle"/);
  assert.match(controls, /label="Purity"/);
  assert.match(controls, /label="Haggle"/);
  assert.match(css, /\.mk-bezel \{[^}]*width:\s*78px/);
  assert.match(css, /@media \(max-width: 359px\) \{[\s\S]*width:\s*72px/);
  assert.match(css, /rgba\(224, 246, 255/);
  assert.match(css, /rgba\(126, 212, 255/);
  assert.match(css, /rgba\(69, 166, 230/);
  assert.match(css, /\.mk-pane\[data-glow="green"\]/);
  assert.match(css, /\.mk-pane\[data-glow="red"\]/);
  assert.match(readout, /<MeltControls /);
});
