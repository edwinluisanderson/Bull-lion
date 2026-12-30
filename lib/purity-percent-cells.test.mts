import assert from "node:assert/strict";
import test from "node:test";

import { purityCells } from "../components/melt-controls";
import { purityPercentLabel } from "./purity-haggle";

function litDigits(symbol: string, stopLabel: string, factor: number) {
  const percentLabel = purityPercentLabel(symbol, factor);
  const cells = purityCells(symbol, percentLabel ?? stopLabel, symbol === "XAU", percentLabel != null);
  return cells.map((cell) => ("lit" in cell ? cell.lit : null));
}

test("copper and silver percent faces light both digits and the percent sign", () => {
  assert.deepEqual(litDigits("HG", ".950", 0.95), [9, 5, "%"]);
  assert.deepEqual(litDigits("XAG", ".900", 0.9), [9, 0, "%"]);
  assert.deepEqual(litDigits("XAG", ".800", 0.8), [8, 0, "%"]);
  assert.deepEqual(litDigits("XAG", ".400", 0.4), [4, 0, "%"]);
});
