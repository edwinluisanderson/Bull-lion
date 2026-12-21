import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock, test } from "node:test";

import { createReelEngine, type StretchFrame } from "@/components/reel";
import { REEL_SPEED_CAP } from "@/lib/drum";
import { COUNTS, REEL_ITEM_HEIGHT, WEIGHTS } from "@/lib/metals";
import {
  createStretchGlowMemory,
  noteStretchGlow,
  originFromWindow,
  sequenceFrom,
  stopsAlreadyShowing,
  stretchGlowFace,
  stretchLayout,
  stretchPassLayout,
  STRETCH_HOLD_MS,
  type GuestCount,
} from "@/lib/stretch";
import { weightStretchBetween, weightStretchOrigin } from "@/lib/weight-stretch";

const HEIGHT = REEL_ITEM_HEIGHT;

test("an existing custom stop does not glow when a new count is pulled toward it", () => {
  const stops = COUNTS;
  const origin = originFromWindow({
    above: 76,
    center: 80,
    below: 100,
    insertAfter: COUNTS.indexOf(50),
    upperIndex: COUNTS.indexOf(50) + 1,
  });
  const sequence = sequenceFrom(origin, "down");
  assert.deepEqual(sequence.slice(0, 3), [79, 78, 77]);
  const present = stopsAlreadyShowing({ run: [75, 76, 80], anchor: 80, lower: 76, upper: 100 });
  let memory = createStretchGlowMemory();
  const toward = noteStretchGlow(memory, {
    direction: "down",
    travel: HEIGHT * 0.5,
    itemHeight: HEIGHT,
    centered: 79,
    stops,
    sequence,
    present,
  });
  assert.ok(toward.rim.opacity > 0);
  const layout = stretchLayout({
    direction: "down",
    anchor: 80,
    pin: 76,
    pushed: 100,
    sequence,
    travel: HEIGHT * 0.5,
    itemHeight: HEIGHT,
  });
  assert.equal(layout.rows.find((row) => row.role === "pin")?.value, 76);
  assert.equal(stretchGlowFace(layout.rows, toward.rim), layout.centered);
  assert.notEqual(stretchGlowFace(layout.rows, toward.rim), 76);

  memory = toward.memory;
  const on76 = noteStretchGlow(memory, {
    direction: "down",
    travel: HEIGHT * 4,
    itemHeight: HEIGHT,
    centered: 76,
    stops,
    sequence,
    present,
  });
  assert.equal(on76.rim.opacity, 0);
  assert.equal(stretchGlowFace(layout.rows, on76.rim), null);

  const back = noteStretchGlow(on76.memory, {
    direction: "up",
    travel: HEIGHT,
    itemHeight: HEIGHT,
    centered: 80,
    stops,
    sequence: [77, 78, 79],
    present,
  });
  assert.equal(back.rim.opacity, 0, "80 is already sitting on the reel");
  const fresh = noteStretchGlow(back.memory, {
    direction: "up",
    travel: HEIGHT,
    itemHeight: HEIGHT,
    centered: 81,
    stops,
    sequence: [81],
    present,
  });
  assert.ok(fresh.rim.opacity > 0, "a count that is not on the reel still glows the first time");
});

test("Edwin's 100 → 70 → 76, then 80 → 76, lights only new stops on count and weight", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    for (const kind of ["count", "weight"] as const) {
      const stops = kind === "count" ? [...COUNTS] : WEIGHTS.map((weight) => weight.grams);
      const start = stops.indexOf(100);
      const state: { position: number; guest: GuestCount | null; frame: StretchFrame | null } = {
        position: start,
        guest: null,
        frame: null,
      };
      const frames: StretchFrame[] = [];
      const engine = createReelEngine({
        initialIndex: start,
        setKinetics(next: number) {
          state.position = next;
        },
        getCount: () => stops.length,
        onIndex() {},
        onMotion() {},
        isReduced: () => false,
        isEnabled: () => true,
        getStretch: () =>
          kind === "count"
            ? { stops, isValueEnabled: () => true }
            : {
                stops,
                isValueEnabled: () => true,
                between: weightStretchBetween,
                origin: weightStretchOrigin,
              },
        onPieces() {},
        onStretchFrame(next: StretchFrame | null) {
          state.frame = next;
          if (next) frames.push(next);
        },
        onGuest(next: GuestCount | null) {
          state.guest = next;
        },
        alternatePullStops: () => false,
        speedCap: REEL_SPEED_CAP,
      });
      const y = 400;
      const dragStretch = (time: number, dy: number) => {
        engine.pointerDown(y, time, 120, 258);
        mock.timers.tick(STRETCH_HOLD_MS);
        const steps = 24;
        for (let step = 1; step <= steps; step += 1) {
          engine.pointerMove(y + (dy * step) / steps, time + STRETCH_HOLD_MS + step * 20);
        }
        engine.pointerUp();
      };
      frames.length = 0;
      dragStretch(1_000, 3 * HEIGHT);
      assert.ok(
        frames.some((entry) => entry.centered === 70 && entry.rim.opacity > 0),
        `${kind} 70 glows the first time it is pulled out`,
      );
      assert.ok(
        frames.filter((entry) => entry.centered === 50 || entry.centered === 100).every((entry) => entry.rim.opacity === 0),
        `${kind} printed stops stay dark`,
      );

      frames.length = 0;
      dragStretch(8_000, -6 * HEIGHT);
      assert.equal(state.frame, null);
      assert.ok(state.guest?.run?.includes(76), `${kind} lands with 76 on the reel`);
      assert.ok(
        frames.some((entry) => entry.centered === 76 && entry.rim.opacity > 0),
        `${kind} 76 glows the first time`,
      );

      engine.pointerDown(y, 16_000, 120, 258);
      engine.pointerMove(y - 30, 16_020);
      engine.pointerMove(y - HEIGHT, 16_040);
      engine.pointerUp(y - HEIGHT, 16_060);
      const sitting = new Set(state.guest?.run ?? []);
      assert.ok(sitting.has(76) && sitting.has(80), `${kind} 76 and 80 are both still on the reel`);

      frames.length = 0;
      engine.pointerDown(y, 24_000, 120, 258);
      mock.timers.tick(STRETCH_HOLD_MS);
      let sawNewBeside76 = false;
      for (let step = 1; step <= 28; step += 1) {
        engine.pointerMove(y + (8 * HEIGHT * step) / 28, 24_000 + STRETCH_HOLD_MS + step * 20);
        const live = state.frame as StretchFrame | null;
        if (!live) break;
        const pin = live.rows.find((row) => row.role === "pin");
        if (live.rim.opacity > 0) {
          const lit = stretchGlowFace(live.rows, live.rim);
          assert.equal(lit, live.centered, `${kind} glow sits on the centered face`);
          assert.ok(!sitting.has(live.centered), `${kind} ${live.centered} was already on the reel`);
          assert.ok(!stops.includes(live.centered), `${kind} printed ${live.centered} glowed`);
          if (pin?.value === 76 && live.centered !== 76) sawNewBeside76 = true;
        }
        if (sitting.has(live.centered) || stops.includes(live.centered)) {
          assert.equal(live.rim.opacity, 0, `${kind} ${live.centered} glowed even though it was already showing`);
        }
      }
      assert.equal(sawNewBeside76, true, `${kind} a new face glows while 76 is the pin`);
      assert.ok(
        frames.some((entry) => entry.centered === 76),
        `${kind} the stretch reaches 76`,
      );
      assert.ok(
        frames.filter((entry) => entry.centered === 76).every((entry) => entry.rim.opacity === 0),
        `${kind} 76 stays dark when approached from 80`,
      );
      assert.notEqual(state.position, start);
      engine.destroy();
    }
  } finally {
    mock.timers.reset();
  }
});

test("pass-through past a caught stop turns the blue rim off", () => {
  const sequence = [79, 78, 77];
  const before = stretchPassLayout({
    direction: "down",
    anchor: 80,
    pin: 76,
    pushed: 100,
    sequence,
    continued: [75, 74, 73],
    terminal: 50,
    travel: sequence.length * HEIGHT - 4,
    itemHeight: HEIGHT,
  });
  assert.equal(before.passing, undefined);
  assert.equal(before.rows.find((row) => row.role === "pin")?.value, 76);
  const sliding = stretchPassLayout({
    direction: "down",
    anchor: 80,
    pin: 76,
    pushed: 100,
    sequence,
    continued: [75, 74, 73],
    terminal: 50,
    travel: sequence.length * HEIGHT + HEIGHT * 2,
    itemHeight: HEIGHT,
  });
  assert.equal(sliding.passing, true);
  assert.ok([75, 74, 73, 76].includes(sliding.centered));
  const reel = readFileSync(new URL("../components/reel.tsx", import.meta.url), "utf8");
  assert.match(reel, /layout\.passing \? \{ \.\.\.noted\.rim, opacity: 0 \}/);
});

test("the stretch rim is painted on the pin seam, and only while the live target is lit", () => {
  const reel = readFileSync(new URL("../components/reel.tsx", import.meta.url), "utf8");
  const paint = reel.slice(reel.indexOf('className="stretch-rim"') - 220, reel.indexOf('className="stretch-rim"'));
  assert.match(paint, /row\.role === "pin" && rimOpacity > 0/);
  assert.match(reel, /const rimOpacity = stretchFrame\?\.rim\.opacity \?\? 0/);
  assert.match(reel, /stopsAlreadyShowing\(/);
});
