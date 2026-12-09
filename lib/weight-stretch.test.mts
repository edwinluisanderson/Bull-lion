import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { COUNTS, REEL_ITEM_HEIGHT, WEIGHTS } from "@/lib/metals";
import { guestWindow, handoffPlacement, releasePlacement, stretchLayout, stretchSequence } from "@/lib/stretch";
import { meltValue, TROY_OUNCE_GRAMS } from "@/lib/value";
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

test("the quantity stretch still steps by fineness and does not wrap past the ends", () => {
  assert.deepEqual(stretchSequence(COUNTS, COUNTS.indexOf(10), "down"), [9, 8, 7, 6]);
  assert.deepEqual(stretchSequence(COUNTS, COUNTS.indexOf(10), "up"), []);
  assert.deepEqual(stretchSequence(COUNTS, COUNTS.indexOf(5), "up"), [6, 7, 8, 9]);
  assert.deepEqual(stretchSequence(COUNTS, COUNTS.indexOf(1), "down"), []);
  assert.deepEqual(stretchSequence(COUNTS, COUNTS.indexOf(100), "up").slice(0, 2), [200, 300]);
  assert.equal(stretchSequence(COUNTS, COUNTS.indexOf(100), "up").includes(1), false);
  assert.deepEqual(stretchSequence(COUNTS, COUNTS.indexOf(2), "down"), []);
});

test("gram stretches follow fineness, and fractional gram stops keep their whole-gram fills", () => {
  assert.deepEqual(between("1g", "2.5g"), ["2 g"]);
  assert.deepEqual(between("2.5g", "5g"), ["3 g", "4 g"]);
  assert.deepEqual(between("5g", "10g"), ["6 g", "7 g", "8 g", "9 g"]);
  assert.deepEqual(between("10g", "20g"), []);
  assert.deepEqual(between("20g", "25g"), []);
  assert.deepEqual(
    between("25g", "50g"),
    Array.from({ length: 24 }, (_, index) => `${26 + index} g`),
  );
  assert.deepEqual(between("50g", "100g"), ["60 g", "70 g", "80 g", "90 g"]);
  assert.deepEqual(
    weightStretchBetween(grams("100g"), grams("1kg"), "up").map((value) => weightStretchLabel(value).mark),
    ["200 g", "300 g", "400 g", "500 g", "600 g", "700 g", "800 g", "900 g"],
  );
  assert.deepEqual(weightStretchLabel(2).detail, "grams");
  assert.deepEqual(weightStretchLabel(grams("2.5g")), { mark: "2.5 g", detail: "grams" });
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

test("1 kg stretches upward through 10 kg and not past it", () => {
  const up = weightStretchBetween(grams("1kg"), grams("1/10"), "up");
  assert.equal(WEIGHT_KG_MAX, 10);
  assert.deepEqual(
    up.map((value) => weightStretchLabel(value).mark),
    ["2 kg", "3 kg", "4 kg", "5 kg", "6 kg", "7 kg", "8 kg", "9 kg", "10 kg"],
  );
  assert.equal(up.length, 9);
  assert.equal(up.at(-1), 10000);
  assert.ok(up.every((value) => value <= 10000));
  assert.deepEqual(weightStretchLabel(10000), { mark: "10 kg", detail: "kilograms" });
  assert.equal(formatWeightPhrase({ id: "2kg", face: "2 kg", detail: "kilograms", grams: 2000 }), "2 kilograms");
  assert.deepEqual(weightStretchBetween(10000, grams("1/10"), "up"), []);
  const fromTwo = weightStretchBetween(2000, grams("1/10"), "up");
  assert.equal(weightStretchLabel(fromTwo[0] ?? 0).mark, "3 kg");
  assert.equal(weightStretchLabel(fromTwo.at(-1) ?? 0).mark, "10 kg");
  assert.ok(fromTwo.every((value) => value <= 10000));
});

test("a temporary weight remembers the real stops on either side", () => {
  const three = weightStretchOrigin(stops, 3);
  assert.equal(three.lower, grams("2.5g"));
  assert.equal(three.upper, grams("5g"));
  assert.deepEqual(weightStretchBetween(3, grams("5g"), "up").map((value) => weightStretchLabel(value).mark), ["4 g"]);
  assert.deepEqual(weightStretchBetween(3, grams("2.5g"), "down"), []);
  const fifth = weightStretchOrigin(stops, OZ / 5);
  assert.ok(Math.abs(fifth.lower - grams("1/10")) < 1e-8);
  assert.ok(Math.abs(fifth.upper - grams("1/4")) < 1e-8);
  const twoKg = weightStretchOrigin(stops, 2000);
  assert.equal(twoKg.lower, 1000);
  assert.ok(Math.abs(twoKg.upper - grams("1/10")) < 1e-8);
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

test("weight fineness stays locked to the value the stretch began on", () => {
  assert.deepEqual(weightStretchBetween(100, 50, "down").slice(0, 3), [90, 80, 70]);
  assert.deepEqual(weightStretchBetween(300, 100, "down").slice(0, 3), [290, 280, 270]);
  assert.deepEqual(weightStretchBetween(60, 50, "down").slice(0, 3), [59, 58, 57]);
  assert.deepEqual(weightStretchBetween(100, 1000, "up").slice(0, 2), [200, 300]);
  assert.equal(weightStretchBetween(100, 1000, "up").at(-1), 900);
  assert.deepEqual(weightStretchBetween(280, 1000, "up").slice(0, 3), [290, 300, 310]);
  assert.deepEqual(weightStretchBetween(90, 50, "down").slice(0, 2), [89, 88]);
  assert.deepEqual(weightStretchBetween(3000, 1000, "down"), [2000]);
  assert.deepEqual(weightStretchBetween(2000, 1000, "down"), []);
  assert.deepEqual(weightStretchBetween(1000, grams("1/10"), "up").slice(0, 2), [2000, 3000]);
  assert.equal(weightStretchBetween(1000, grams("1/10"), "up").at(-1), 10000);
});

test("kilos step in whole kilograms, and grams below 1 kg keep fineness", () => {
  assert.deepEqual(weightStretchBetween(3000, 1000, "down"), [2000]);
  assert.deepEqual(weightStretchBetween(2000, 1000, "down"), []);
  assert.equal(weightStretchLabel(2000).mark, "2 kg");
  assert.equal(weightStretchLabel(1000).mark, "1 kg");
  assert.deepEqual(weightStretchBetween(4000, 1000, "down"), [3000, 2000]);
  const fromOneKilo = weightStretchBetween(1000, 100, "down");
  assert.deepEqual(fromOneKilo.slice(0, 2), [900, 800]);
  assert.ok(fromOneKilo.every((value) => value < 1000));
  assert.deepEqual(weightStretchBetween(300, 100, "down").slice(0, 3), [290, 280, 270]);
  assert.deepEqual(weightStretchBetween(60, 100, "up").slice(0, 2), [70, 80]);
  assert.deepEqual(weightStretchBetween(100, 50, "down").slice(0, 3), [90, 80, 70]);
  assert.deepEqual(weightStretchBetween(90, 50, "down").slice(0, 2), [89, 88]);
  assert.equal(weightStretchBetween(280, 100, "down")[0], 279);
  assert.deepEqual(weightStretchBetween(280, 1000, "up").slice(0, 2), [290, 300]);
  assert.deepEqual(
    weightStretchBetween(100, 1000, "up").slice(-2),
    [800, 900],
  );
  const price = 3200;
  assert.equal(meltValue(price, 2000, 1), meltValue(price, weightStretchBetween(3000, 1000, "down")[0] ?? 0, 1));
  assert.equal(weightStretchLabel(1900).mark, "1900 g");
  assert.equal(formatWeightPhrase({ id: "1900g", face: "1900 g", detail: "grams", grams: 1900 }), "1900 grams");
  const produced = [
    ...weightStretchBetween(100, 1000, "up"),
    ...weightStretchBetween(1000, 100, "down"),
    ...weightStretchBetween(1000, grams("1/10"), "up"),
    ...weightStretchBetween(300, 100, "down"),
  ];
  for (let kg = 2; kg <= 10; kg += 1) {
    produced.push(...weightStretchBetween(kg * 1000, 1000, "down"));
    produced.push(...weightStretchBetween(kg * 1000, grams("1/10"), "up"));
  }
  for (const value of produced) {
    if (value < 1000) continue;
    assert.equal(value % 1000, 0, `${value} is not a whole kilogram`);
  }
});

test("10 kg is the highest weight a stretch can make, and reaching it hands off like a printed stop", () => {
  const origin = weightStretchOrigin(stops, grams("1kg"));
  const sequence = weightStretchBetween(origin.anchor, origin.upper, "up");
  assert.equal(sequence.at(-1), 10000);
  assert.ok(sequence.every((value) => value <= 10000));
  assert.equal(sequence.some((value) => Math.abs(value - grams("1/10")) < 1), false);
  assert.equal(sequence.includes(1), false);
  const edge = stretchLayout({
    direction: "up",
    anchor: origin.anchor,
    pin: origin.upper,
    pushed: origin.lower,
    sequence,
    travel: sequence.length * REEL_ITEM_HEIGHT,
    itemHeight: REEL_ITEM_HEIGHT,
  });
  assert.equal(edge.handoff, true);
  assert.equal(edge.centered, 10000);
  const placed = handoffPlacement({
    direction: "up",
    anchorIndex: origin.anchorIndex ?? 0,
    origin,
    sequence,
    stops,
    remainderPx: 0,
    itemHeight: REEL_ITEM_HEIGHT,
  });
  assert.equal(placed.guest?.value, 10000);
  assert.deepEqual(placed.guest?.run, sequence);
  const dragged = handoffPlacement({
    direction: "up",
    anchorIndex: origin.anchorIndex ?? 0,
    origin,
    sequence,
    stops,
    remainderPx: REEL_ITEM_HEIGHT / 2,
    itemHeight: REEL_ITEM_HEIGHT,
  });
  assert.equal(dragged.position, placed.position + 0.5);
  const printed = weightStretchOrigin(stops, grams("5g"));
  const printedSequence = weightStretchBetween(printed.anchor, printed.upper, "up");
  const printedEdge = stretchLayout({
    direction: "up",
    anchor: printed.anchor,
    pin: printed.upper,
    pushed: printed.lower,
    sequence: printedSequence,
    travel: printedSequence.length * REEL_ITEM_HEIGHT,
    itemHeight: REEL_ITEM_HEIGHT,
  });
  assert.equal(printedEdge.handoff, true);
  assert.equal(printedEdge.centered, printedSequence.at(-1));
});

test("280 g sits between 100 g and 1 kg, in value order", () => {
  const origin = weightStretchOrigin(stops, 280);
  assert.equal(origin.lower, grams("100g"));
  assert.equal(origin.upper, grams("1kg"));
  const sequence = weightStretchBetween(280, origin.upper, "up");
  const travel = REEL_ITEM_HEIGHT;
  const layout = stretchLayout({
    direction: "up",
    anchor: 280,
    pin: origin.upper,
    pushed: origin.lower,
    sequence,
    travel,
    itemHeight: REEL_ITEM_HEIGHT,
  });
  assert.equal(layout.centered, 290);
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
  const window = guestWindow(stops, placed.center, placed.guest);
  assert.ok(window[0] < window[1] && window[1] < window[2]);
  assert.equal(window[1], 290);
});
