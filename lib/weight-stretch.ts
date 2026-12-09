import { WEIGHTS } from "@/lib/metals";
import { originFor, placeSequence, type StretchDirection, type StretchOrigin } from "@/lib/stretch";
import { TROY_OUNCE_GRAMS } from "@/lib/value";

/**
 * Headroom for the nixie melt, in kilograms.
 * The weight stretch itself keeps counting past this: 1 kg, 2 kg, and onward.
 */
export const WEIGHT_KG_MAX = 10;

const OZ = TROY_OUNCE_GRAMS;
const GRAM_STOPS = [1, 2.5, 5, 10, 20, 25, 50, 100, 1000];

export function sameGrams(left: number, right: number): boolean {
  return Math.abs(left - right) <= 1e-6 * Math.max(1, Math.abs(left), Math.abs(right));
}

function isKg(value: number): boolean {
  return value >= 1000 && Math.abs(value / 1000 - Math.round(value / 1000)) < 1e-8;
}

function ounceOf(value: number): number {
  return value / OZ;
}

function isTroyFamily(value: number): boolean {
  const ounces = ounceOf(value);
  const known = [1 / 25, 1 / 20, 1 / 10, 1 / 5, 1 / 4, 1 / 2, 3 / 4, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  return known.some((target) => Math.abs(ounces - target) < 1e-8);
}

function wholeOunces(from: number, to: number): number[] {
  const fromOz = ounceOf(from);
  const toOz = ounceOf(to);
  if (fromOz < 1 || toOz < 1 || fromOz > 10 || toOz > 10) return [];
  const step = toOz > fromOz ? 1 : -1;
  const values: number[] = [];
  let ounces = step > 0 ? Math.floor(fromOz) + 1 : Math.ceil(fromOz) - 1;
  while ((step > 0 && ounces < toOz && ounces > fromOz) || (step < 0 && ounces > toOz && ounces < fromOz)) {
    values.push(ounces * OZ);
    ounces += step;
    if (values.length > 20) break;
  }
  return values;
}

/** A gram or kilogram on the place-value line, not a troy ounce. */
function isGramRun(value: number): boolean {
  if (isTroyFamily(value)) return false;
  if (isKg(value)) return true;
  if (GRAM_STOPS.some((stop) => sameGrams(stop, value))) return true;
  return Number.isInteger(value) && value >= 1;
}

/** Temporary weights between the pressed stop and the neighbor, in pull order. */
export function weightStretchBetween(
  anchor: number,
  toward: number,
  direction: StretchDirection,
  fineness = 0,
): number[] {
  if (sameGrams(anchor, OZ / 10) && sameGrams(toward, 1000)) return [OZ / 20, OZ / 25];
  if (sameGrams(anchor, OZ / 20) && sameGrams(toward, 1000)) return [OZ / 25];
  if (sameGrams(anchor, OZ / 25) && sameGrams(toward, OZ / 10)) return [OZ / 20];
  if (sameGrams(anchor, OZ / 25) && sameGrams(toward, 1000)) return [];
  if (sameGrams(anchor, OZ / 20) && sameGrams(toward, OZ / 10)) return [];

  const fifth = OZ / 5;
  const threeQuarter = OZ * 0.75;
  if (
    (sameGrams(anchor, OZ / 10) && sameGrams(toward, OZ / 4)) ||
    (sameGrams(anchor, OZ / 4) && sameGrams(toward, OZ / 10))
  ) {
    return [fifth];
  }
  if (sameGrams(anchor, fifth) && (sameGrams(toward, OZ / 10) || sameGrams(toward, OZ / 4))) return [];
  if (
    (sameGrams(anchor, OZ / 2) && sameGrams(toward, OZ)) ||
    (sameGrams(anchor, OZ) && sameGrams(toward, OZ / 2))
  ) {
    return [threeQuarter];
  }
  if (sameGrams(anchor, threeQuarter) && (sameGrams(toward, OZ / 2) || sameGrams(toward, OZ))) return [];

  if (isGramRun(anchor)) {
    const towardIsGram = isGramRun(toward);
    const walked = !towardIsGram
      ? direction
      : toward > anchor + 1e-6
        ? "up"
        : toward < anchor - 1e-6
          ? "down"
          : direction;
    return placeSequence(anchor, walked, fineness);
  }
  if (isTroyFamily(anchor) && isTroyFamily(toward)) return wholeOunces(anchor, toward);
  return [];
}

function stopIndex(stops: readonly number[], grams: number): number {
  return stops.findIndex((stop) => sameGrams(stop, grams));
}

function gapFor(stops: readonly number[], value: number): { lower: number; upper: number } | null {
  const pairs: [number, number][] = [
    [1, 2.5],
    [2.5, 5],
    [5, 10],
    [10, 20],
    [20, 25],
    [25, 50],
    [50, 100],
    [1000, OZ / 10],
    [OZ / 10, OZ / 4],
    [OZ / 2, OZ],
    [OZ * 2, OZ * 5],
    [OZ * 5, OZ * 10],
  ];
  for (const [lowerGrams, upperGrams] of pairs) {
    const inGrams =
      !isTroyFamily(value) &&
      !isKg(value) &&
      value > lowerGrams &&
      value < upperGrams &&
      upperGrams <= 100;
    const inTroy =
      (sameGrams(lowerGrams, 1000) &&
        sameGrams(upperGrams, OZ / 10) &&
        (sameGrams(value, OZ / 20) || sameGrams(value, OZ / 25))) ||
      (sameGrams(lowerGrams, OZ / 10) && sameGrams(upperGrams, OZ / 4) && sameGrams(value, OZ / 5)) ||
      (sameGrams(lowerGrams, OZ / 2) && sameGrams(upperGrams, OZ) && sameGrams(value, OZ * 0.75));
    const inOunces =
      isTroyFamily(value) &&
      isTroyFamily(lowerGrams) &&
      isTroyFamily(upperGrams) &&
      ounceOf(value) > ounceOf(lowerGrams) &&
      ounceOf(value) < ounceOf(upperGrams);
    const inKg = isKg(value) && value > 1000 && sameGrams(lowerGrams, 1000);
    if (!inGrams && !inTroy && !inOunces && !inKg) continue;
    const lower = stopIndex(stops, lowerGrams);
    const upper = stopIndex(stops, upperGrams);
    if (lower < 0 || upper < 0) return null;
    return { lower, upper };
  }
  return null;
}

const GRAM_ANCHORS = [1, 2.5, 5, 10, 20, 25, 50, 100, 1000] as const;

function gramRunOrigin(stops: readonly number[], value: number): StretchOrigin {
  const exact = stopIndex(stops, value);
  const below = [...GRAM_ANCHORS].reverse().find((grams) => grams < value - 1e-6);
  const above = GRAM_ANCHORS.find((grams) => grams > value + 1e-6);
  const lowerIndex = below == null ? -1 : stopIndex(stops, below);
  const upperIndex = above == null ? -1 : stopIndex(stops, above);
  if (exact >= 0) {
    return {
      anchor: value,
      anchorIndex: exact,
      lower: lowerIndex >= 0 ? (stops[lowerIndex] ?? value) : value,
      upper: upperIndex >= 0 ? (stops[upperIndex] ?? value) : value,
      lowerIndex: lowerIndex >= 0 ? lowerIndex : exact,
      upperIndex: upperIndex >= 0 ? upperIndex : exact,
      slot: null,
    };
  }
  const insert = lowerIndex >= 0 ? lowerIndex : 0;
  return {
    anchor: value,
    anchorIndex: null,
    lower: lowerIndex >= 0 ? (stops[lowerIndex] ?? value) : value,
    upper: upperIndex >= 0 ? (stops[upperIndex] ?? value) : value,
    lowerIndex: insert,
    upperIndex: upperIndex >= 0 ? upperIndex : insert,
    slot: insert + 0.5,
  };
}

export function weightStretchOrigin(stops: readonly number[], value: number): StretchOrigin {
  if (isGramRun(value)) return gramRunOrigin(stops, value);
  const index = stopIndex(stops, value);
  if (index >= 0) return originFor(stops, stops[index] ?? value);
  const gap = gapFor(stops, value);
  if (!gap) return originFor(stops, value);
  return {
    anchor: value,
    anchorIndex: null,
    lower: stops[gap.lower] ?? value,
    upper: stops[gap.upper] ?? value,
    lowerIndex: gap.lower,
    upperIndex: gap.upper,
    slot: gap.lower + 0.5,
  };
}

export function weightStretchLabel(grams: number): { mark: string; detail: string } {
  const listed = WEIGHTS.find((weight) => sameGrams(weight.grams, grams));
  if (listed) return { mark: listed.face, detail: listed.detail };
  if (isKg(grams)) {
    const kg = Math.round(grams / 1000);
    return { mark: `${kg} kg`, detail: kg === 1 ? "kilogram" : "kilograms" };
  }
  const ounces = ounceOf(grams);
  const fractions: [number, string][] = [
    [1 / 25, "1/25 oz"],
    [1 / 20, "1/20 oz"],
    [1 / 5, "1/5 oz"],
    [0.75, "3/4 oz"],
  ];
  for (const [amount, mark] of fractions) {
    if (Math.abs(ounces - amount) < 1e-8) return { mark, detail: "troy" };
  }
  if (Math.abs(ounces - Math.round(ounces)) < 1e-8 && ounces >= 1 && ounces <= 10) {
    return { mark: `${Math.round(ounces)} oz`, detail: "troy" };
  }
  const whole = Math.round(grams);
  return { mark: `${whole} g`, detail: whole === 1 ? "gram" : "grams" };
}
