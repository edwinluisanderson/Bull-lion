import assert from "node:assert/strict";
import test from "node:test";

import { BALL_SAVE_SPIN_MS, BALL_SPIN_MS, ballSpinToPull, ballSpinToSave } from "./ball-spin";

test("the dock spin glides red to blue across about a second and keeps wrapping letters crisp", () => {
  assert.equal(BALL_SPIN_MS >= 1800 && BALL_SPIN_MS <= 1950, true);
  assert.equal(BALL_SAVE_SPIN_MS >= 1800 && BALL_SAVE_SPIN_MS <= 1950, true);
  const mid = ballSpinToSave(0.33);
  assert.equal(mid.word, "");
  assert.equal(mid.blue > 0.35 && mid.blue < 0.7, true);
  const wrap = ballSpinToSave(0.86);
  assert.equal(wrap.word, "SAVE");
  assert.equal(wrap.blur, 0);
  const back = ballSpinToPull(0.86);
  assert.equal(back.word, "PULL");
  assert.equal(back.blur, 0);
});
