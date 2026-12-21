import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { pullBallReelClip, pullReelCutPx, pullTouchHitsBall, PULL_RING_PAD_PX } from "@/lib/pull-cut";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const lever = readFileSync(new URL("../components/lever.tsx", import.meta.url), "utf8");

test("the flat cut follows the Stack reel's right edge", () => {
  const ball = { left: 300, top: 80, width: 48, height: 48 };
  const reelRight = 318;
  const cut = pullReelCutPx(ball.left, reelRight);
  assert.equal(cut, 18);
  assert.equal(pullReelCutPx(ball.left, 300), 0);
  assert.equal(pullReelCutPx(ball.left, 280), 0);
  const clip = pullBallReelClip(cut + PULL_RING_PAD_PX);
  assert.equal(clip, "inset(0 0 0 30px)");
  assert.equal(pullBallReelClip(0), null);

  const onReel = { x: reelRight - 4, y: ball.top + 24 };
  const ballRight = { x: ball.left + 40, y: ball.top + 24 };
  const ringTop = { x: ball.left + 30, y: ball.top - 8 };
  const ringRight = { x: ball.left + ball.width + 8, y: ball.top + 20 };
  const ringOverReel = { x: ball.left + 4, y: ball.top - 6 };
  assert.equal(pullTouchHitsBall({ ball, reelRight, ...onReel }), false);
  assert.equal(pullTouchHitsBall({ ball, reelRight, ...ballRight }), true);
  assert.equal(pullTouchHitsBall({ ball, reelRight, ...ringTop }), true);
  assert.equal(pullTouchHitsBall({ ball, reelRight, ...ringRight }), true);
  assert.equal(pullTouchHitsBall({ ball, reelRight, ...ringOverReel }), false);
  assert.equal(pullTouchHitsBall({ ball, reelRight: ball.left, x: ball.left + 4, y: ball.top + 10 }), true);
});

test("the ball measures the last reel viewport and keeps the grab ring's own clip", () => {
  assert.match(lever, /querySelectorAll\("\.reel-viewport"\)/);
  assert.match(lever, /views\[views\.length - 1\]/);
  assert.match(lever, /pullReelCutPx\(ballBox\.left - PULL_RING_PAD_PX, reelRight\)/);
  assert.match(lever, /className="pull-ball-hit"/);
  assert.match(lever, /clipPath: reelClip/);
  const painted = lever.slice(lever.indexOf("className={`pull-ball"), lever.indexOf('className="pull-ball-hit"'));
  assert.equal(painted.includes("clipPath"), false);
  const ring = css.match(/\.pull-ball::before \{[^}]*\}/)?.[0] ?? "";
  assert.match(ring, /clip-path:\s*inset\(0 0 12px 12px\)/);
  assert.match(ring, /pointer-events:\s*none/);
  assert.match(css, /\.pull-handle \{[^}]*pointer-events:\s*none/);
  assert.match(css, /\.pull-ball \{[^}]*pointer-events:\s*none/);
  assert.match(css, /\.pull-ball-hit \{[^}]*pointer-events:\s*auto/);
});
