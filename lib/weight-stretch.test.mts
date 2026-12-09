import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { COUNTS, REEL_ITEM_HEIGHT, WEIGHTS } from "@/lib/metals";
import { guestWindow, releasePlacement, stretchLayout, stretchSequence } from "@/lib/stretch";
import { TROY_OUNCE_GRAMS } from "@/lib/value";
import { formatWeightPhrase } from "@/lib/weight-label";
import {
  WEIGHT_KG_MAX,
  weightStretchBetween,
  weightStretchLabel,
  weightStretchOrigin,
} from "@/lib/weight-stretch";

const OZ = TROY_OUNCE_GRAMS;
const stops = WEIGHTS.map((weight) => weight.grams);
const grams = (id: string) => {
  const weight = WEIGHTS.find((entry) => entry.id === id);
  if (!weight) throw new Error(id);
  return weight.grams;
};

function between(fromId: string, toId: string) {
  return weightStretchBetween(grams(fromId), grams(toId), "down").map((value) =>
    weightStretchLabel(value).mark,
  );
}

test("the quantity stretch steps by place and does not wrap past 100", () => {
  assert.deepEqual(stretchSequence(COUNTS, COUNTS.indexOf(10), "down"), []);
  assert.deepEqual(stretchSequence(COUNTS, COUNTS.indexOf(10), "up").slice(0, 4), [20, 30, 40, 50]);
  assert.equal(stretchSequence(COUNTS, COUNTS.indexOf(10), "up").includes(1), false);
  assert.deepEqual(stretchSequence(COUNTS, COUNTS.indexOf(1), "down"), []);
  assert.deepEqual(stretchSequence(COUNTS, COUNTS.indexOf(100), "up").slice(0, 3), [200, 300, 400]);
  assert.deepEqual(stretchSequence(COUNTS, COUNTS.indexOf(2), "down"), [1]);
});

test("gram stretches follow place value and fill the gap from 100 g through kilograms", () => {
  assert.deepEqual(between("1g", "2.5g").slice(0, 4), ["2 g", "3 g", "4 g", "5 g"]);
  assert.deepEqual(between("2.5g", "5g").slice(0, 3), ["3 g", "4 g", "5 g"]);
  assert.deepEqual(between("10g", "20g").slice(0, 4), ["20 g", "30 g", "40 g", "50 g"]);
  assert.deepEqual(between("50g", "100g").slice(0, 3), ["60 g", "70 g", "80 g"]);
  const upFrom100 = weightStretchBetween(grams("100g"), grams("1kg"), "up");
  assert.deepEqual(upFrom100.slice(0, 10), [200, 300, 400, 500, 600, 700, 800, 900, 1000, 2000]);
  assert.equal(upFrom100.includes(1), false);
  assert.deepEqual(weightStretchBetween(grams("1kg"), grams("100g"), "down"), []);
  assert.deepEqual(weightStretchLabel(2).detail, "grams");
  assert.deepEqual(weightStretchLabel(grams("2.5g")), { mark: "2.5 g", detail: "grams" });
  assert.equal(weightStretchLabel(200).mark, "200 g");
  assert.equal(weightStretchLabel(900).mark, "900 g");
  assert.deepEqual(weightStretchLabel(1000), { mark: "1 kg", detail: "kilogram" });
  assert.deepEqual(weightStretchLabel(2000), { mark: "2 kg", detail: "kilograms" });
});

test("whole ounces stretch between 2 and 5 and between 5 and 10 only", () => {
  assert.deepEqual(between("1oz", "2oz"), []);
  assert.deepEqual(between("2oz", "5oz"), ["3 oz", "4 oz"]);
  assert.deepEqual(between("5oz", "10oz"), ["6 oz", "7 oz", "8 oz", "9 oz"]);
  assert.deepEqual(weightStretchBetween(grams("10oz"), grams("1g"), "up"), []);
  assert.equal(weightStretchLabel(3 * OZ).detail, "troy");
  assert.equal(formatWeightPhrase({ id: "3oz", face: "3 oz", detail: "troy", grams: 3 * OZ }), "3 ounces troy");
});

test("fractional ounces insert 1/20, 1/25, 1/5, and 3/4 only", () => {
  assert.deepEqual(between("1/10", "1kg"), ["1/20 oz", "1/25 oz"]);
  assert.deepEqual(weightStretchBetween(OZ / 20, grams("1kg"), "down").map((value) => weightStretchLabel(value).mark), [
    "1/25 oz",
  ]);
  assert.deepEqual(weightStretchBetween(OZ / 25, grams("1/10"), "up").map((value) => weightStretchLabel(value).mark), [
    "1/20 oz",
  ]);
  assert.deepEqual(between("1/10", "1/4"), ["1/5 oz"]);
  assert.deepEqual(between("1/4", "1/2"), []);
  assert.deepEqual(between("1/2", "1oz"), ["3/4 oz"]);
  assert.equal(weightStretchLabel(OZ / 20).detail, "troy");
  assert.equal(
    formatWeightPhrase({ id: "1/20", face: "1/20 oz", detail: "troy", grams: OZ / 20 }),
    "1/20 ounce troy",
  );
});

test("1 kg stretches upward through 2 kg and onward, and back down the kilogram line", () => {
  const up = weightStretchBetween(grams("1kg"), grams("1/10"), "up");
  assert.equal(WEIGHT_KG_MAX, 10);
  assert.deepEqual(
    up.slice(0, 10).map((grams) => weightStretchLabel(grams).mark),
    ["2 kg", "3 kg", "4 kg", "5 kg", "6 kg", "7 kg", "8 kg", "9 kg", "10 kg", "20 kg"],
  );
  assert.ok(up.length > 10);
  assert.equal(up.includes(1), false);
  assert.deepEqual(weightStretchLabel(10000), { mark: "10 kg", detail: "kilograms" });
  assert.equal(formatWeightPhrase({ id: "2kg", face: "2 kg", detail: "kilograms", grams: 2000 }), "2 kilograms");
  assert.deepEqual(weightStretchBetween(grams("1kg"), grams("100g"), "down"), []);
  const pastTen = weightStretchBetween(10000, grams("1/10"), "up");
  assert.equal(weightStretchLabel(pastTen[0] ?? 0).mark, "20 kg");
  const fromTwo = weightStretchBetween(2000, grams("1/10"), "up");
  assert.equal(weightStretchLabel(fromTwo[0] ?? 0).mark, "3 kg");
  assert.ok((fromTwo.at(-1) ?? 0) > 10000);
  assert.equal(weightStretchLabel(fromTwo.at(-1) ?? 0).detail, "kilograms");
  assert.deepEqual(weightStretchBetween(2000, 1000, "down"), [1000]);
  assert.deepEqual(weightStretchBetween(3000, 1000, "down"), [2000, 1000]);
});

test("a temporary weight remembers the real stops on either side", () => {
  const three = weightStretchOrigin(stops, 3);
  assert.equal(three.lower, grams("2.5g"));
  assert.equal(three.upper, grams("5g"));
  assert.equal(weightStretchLabel(weightStretchBetween(3, grams("5g"), "up")[0] ?? 0).mark, "4 g");
  assert.deepEqual(weightStretchBetween(3, grams("2.5g"), "down"), [2, 1]);
  const fifth = weightStretchOrigin(stops, OZ / 5);
  assert.ok(Math.abs(fifth.lower - grams("1/10")) < 1e-8);
  assert.ok(Math.abs(fifth.upper - grams("1/4")) < 1e-8);
  const twoKg = weightStretchOrigin(stops, 2000);
  assert.equal(twoKg.lower, 1000);
  assert.equal(twoKg.upper, 2000);
  assert.ok(Math.abs(twoKg.upper - grams("1/10")) > 1);
});

test("releasing 1/10 stretched to 1/20 keeps 1 kg above it", () => {
  const origin = weightStretchOrigin(stops, grams("1/10"));
  const sequence = weightStretchBetween(origin.anchor, origin.lower, "down");
  for (const travel of [REEL_ITEM_HEIGHT, REEL_ITEM_HEIGHT * 1.2, REEL_ITEM_HEIGHT * 1.5]) {
    const layout = stretchLayout({
      direction: "down",
      anchor: origin.anchor,
      pin: origin.lower,
      pushed: origin.upper,
      sequence,
      travel,
      itemHeight: REEL_ITEM_HEIGHT,
    });
    assert.equal(weightStretchLabel(layout.centered).mark, "1/20 oz", `centered at ${travel}`);
    const placed = releasePlacement({
      direction: "down",
      origin,
      sequence,
      stops,
      travel,
      itemHeight: REEL_ITEM_HEIGHT,
      centered: layout.centered,
    });
    assert.ok(placed);
    const window = guestWindow(stops, placed.center, placed.guest).map((value) => weightStretchLabel(value).mark);
    assert.deepEqual(window, ["1 kg", "1/20 oz", "1/10 oz"]);
    assert.equal(window.includes("1/25 oz"), false);
  }
});

test("releasing 1/10 stretched up to 1/5 keeps 1/4 below it", () => {
  const origin = weightStretchOrigin(stops, grams("1/10"));
  const sequence = weightStretchBetween(origin.anchor, origin.upper, "up");
  for (const travel of [REEL_ITEM_HEIGHT, REEL_ITEM_HEIGHT * 1.2, REEL_ITEM_HEIGHT * 1.5]) {
    const layout = stretchLayout({
      direction: "up",
      anchor: origin.anchor,
      pin: origin.upper,
      pushed: origin.lower,
      sequence,
      travel,
      itemHeight: REEL_ITEM_HEIGHT,
    });
    assert.equal(weightStretchLabel(layout.centered).mark, "1/5 oz", `centered at ${travel}`);
    const placed = releasePlacement({
      direction: "up",
      origin,
      sequence,
      stops,
      travel,
      itemHeight: REEL_ITEM_HEIGHT,
      centered: layout.centered,
    });
    assert.ok(placed);
    const window = guestWindow(stops, placed.center, placed.guest).map((value) => weightStretchLabel(value).mark);
    assert.deepEqual(window, ["1/10 oz", "1/5 oz", "1/4 oz"]);
  }
});

test("regular weight stops are not grayed, so temporary ones are not either", () => {
  const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
  const weight = machine.slice(machine.indexOf('label="Weight"'), machine.indexOf('label="Count"'));
  assert.match(weight, /isValueEnabled: \(\) => true/);
  assert.equal(weight.includes("weightShowsDollars"), false);
  assert.match(machine, /weightShowsDollars\(metal\.usdPerTroyOz, weight\.grams, count\)/);
});
