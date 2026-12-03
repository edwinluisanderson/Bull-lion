import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  CATCH_PX,
  CUSHION_ZONE_PX,
  FLING_MIN_PX_PER_SEC,
  FLING_SPEED_CAP,
  GLIDE_EASE,
  GLIDE_PX,
  GLIDE_SPEED,
  LAND_EPS_PX,
  RELEASE_SAMPLE_MS,
  SETTLE_PX,
  aimedSpeed,
  zoneEntryCap,
  advanceOwnedGlide,
  beginPageGesture,
  collectStops,
  cushionSpeed,
  dragCues,
  flingCues,
  REST_LEAVE_PX,
  REST_STOP_PX,
  flingStop,
  gestureLift,
  noteRestStop,
  magnetCaption,
  nearestStop,
  notePagePointerCancel,
  notePageScroll,
  notePageTouchMove,
  pageGestureVelocity,
  pageOwnsTouch,
  passStopPositions,
  planFling,
  releaseOrigin,
  snapStops,
  startOwnedGlide,
  stopsPassed,
  touchScrollVelocity,
} from "@/lib/page-snap";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
const readout = readFileSync(new URL("../components/readout.tsx", import.meta.url), "utf8");
const nameplate = readFileSync(new URL("../components/gauge-nameplate.tsx", import.meta.url), "utf8");
const reel = readFileSync(new URL("../components/reel.tsx", import.meta.url), "utf8");
const lever = readFileSync(new URL("../components/lever.tsx", import.meta.url), "utf8");
const swipe = readFileSync(new URL("../components/swipe-card.tsx", import.meta.url), "utf8");
const snapSource = readFileSync(new URL("../components/page-snap.tsx", import.meta.url), "utf8");

const page = [
  { at: 0, always: true, name: "top" },
  { at: 190, always: true, name: "melt" },
  { at: 538, always: true, name: "wheels" },
  { at: 946, always: false, name: "stack" },
  { at: 1500, always: true, name: "bottom" },
];

test("only the melt plate and whichever of My Stack or the bottom comes first", () => {
  const stops = collectStops(page, 1500);
  assert.deepEqual(
    stops.map((stop) => stop.name),
    ["melt", "stack"],
  );
  assert.deepEqual(snapStops(page, 1500), [190, 946]);
  assert.equal(stops.some((stop) => stop.name === "top" || stop.name === "wheels"), false);

  const stackFirst = collectStops(
    [
      { at: 180, always: true, name: "melt" },
      { at: 400, always: true, name: "wheels" },
      { at: 950, always: false, name: "stack" },
    ],
    1000,
  );
  assert.deepEqual(
    stackFirst.map((stop) => stop.at),
    [180, 950],
  );
  assert.equal(stackFirst.find((stop) => stop.at === 950)?.name, "stack");

  const bottomFirst = collectStops(
    [
      { at: 180, always: true, name: "melt" },
      { at: 1400, always: false, name: "stack" },
    ],
    1000,
  );
  assert.deepEqual(
    bottomFirst.map((stop) => stop.name),
    ["melt", "bottom"],
  );
  assert.deepEqual(
    bottomFirst.map((stop) => stop.at),
    [180, 1000],
  );

  const shared = collectStops([{ at: 200, always: true, name: "melt" }, { at: 1000, always: false, name: "stack" }], 1000);
  assert.equal(shared.find((stop) => Math.abs(stop.at - 1000) <= 0.5)?.name, "stack/bottom");
  assert.equal(shared.length, 2);
});

test("the reel name plates are a stop between the melt plate and My Stack", () => {
  const marks = [
    { at: 0, always: true, name: "top" },
    { at: 190, always: true, name: "melt" },
    { at: 420, always: false, name: "names" },
    { at: 418, always: false, name: "names" },
    { at: 421, always: false, name: "names" },
    { at: 538, always: true, name: "wheels" },
    { at: 946, always: false, name: "stack" },
    { at: 1500, always: true, name: "bottom" },
  ];
  const stops = collectStops(marks, 1500);
  assert.deepEqual(
    stops.map((stop) => stop.name),
    ["melt", "names", "stack"],
  );
  assert.deepEqual(
    stops.map((stop) => stop.at),
    [190, 418, 946],
  );
  assert.equal(stops.some((stop) => stop.name === "top" || stop.name === "wheels"), false);
  assert.deepEqual(
    collectStops(page, 1500).map((stop) => stop.name),
    ["melt", "stack"],
  );

  const input = { maxScroll: 1500, points: marks, reduced: false };
  assert.equal(planFling({ ...input, scrollTop: 200, velocity: 800 }).target, 418);
  assert.equal(planFling({ ...input, scrollTop: 500, velocity: 800 }).target, 946);
  assert.equal(planFling({ ...input, scrollTop: 700, velocity: -800 }).target, 418);
  assert.equal(planFling({ ...input, scrollTop: 300, velocity: -800 }).target, 190);
  assert.deepEqual(passStopPositions(marks, 1500), [190, 418, 946]);

  const namesThenBottom = collectStops(
    [
      { at: 80, always: true, name: "melt" },
      { at: 300, always: false, name: "names" },
      { at: 1400, always: false, name: "stack" },
    ],
    500,
  );
  assert.deepEqual(
    namesThenBottom.map((stop) => [stop.name, stop.at]),
    [
      ["melt", 80],
      ["names", 300],
      ["bottom", 500],
    ],
  );
  const namesPastTheEnd = collectStops(
    [
      { at: 100, always: true, name: "melt" },
      { at: 900, always: false, name: "names" },
      { at: 1400, always: false, name: "stack" },
    ],
    500,
  );
  assert.deepEqual(
    namesPastTheEnd.map((stop) => [stop.name, stop.at]),
    [
      ["melt", 100],
      ["bottom/names", 500],
    ],
  );
});

test("a lift with no fling stays and every fling takes the next stop", () => {
  const input = { maxScroll: 1500, points: page, reduced: false };
  const stay = planFling({ ...input, scrollTop: 210, velocity: 40 });
  assert.equal(stay.target, null);
  assert.equal(planFling({ ...input, scrollTop: 20, velocity: 0 }).target, null);
  assert.ok(40 < FLING_MIN_PX_PER_SEC);

  const normal = planFling({ ...input, scrollTop: 210, velocity: 700 });
  assert.equal(normal.target, 946);

  const fromTop = planFling({ ...input, scrollTop: 0, velocity: 2400 });
  assert.equal(fromTop.target, 190);
  const betweenDown = planFling({ ...input, scrollTop: 400, velocity: 2400 });
  assert.equal(betweenDown.target, 946);
  const betweenUp = planFling({ ...input, scrollTop: 700, velocity: -2400 });
  assert.equal(betweenUp.target, 190);
  const belowDown = planFling({ ...input, scrollTop: 1100, velocity: 2400 });
  assert.equal(belowDown.target, 1500);
  const belowUp = planFling({ ...input, scrollTop: 1200, velocity: -2400 });
  assert.equal(belowUp.target, 946);

  assert.equal(planFling({ ...input, scrollTop: 400, velocity: 900, reduced: true }).target, null);

  assert.equal(FLING_SPEED_CAP, 1500);
  assert.equal(releaseOrigin(100, 180, 2000), 100);
  assert.equal(releaseOrigin(100, 180, -2000), 180);
  assert.equal(releaseOrigin(400, 398, -1500), 400);
  assert.equal(aimedSpeed(2200, 100, 946), FLING_SPEED_CAP);
  assert.equal(aimedSpeed(-2200, 700, 0), -FLING_SPEED_CAP);
});

test("a fast fling that drags past the next stop still lands on it", () => {
  const input = { maxScroll: 1500, points: page, reduced: false as const };
  assert.equal(flingStop({ start: 0, released: 200, velocity: 900, ...input }), 190);
  assert.equal(flingStop({ start: 0, released: 250, velocity: 1200, ...input }), 190);
  assert.equal(flingStop({ start: 0, released: 300, velocity: 1600, ...input }), 190);
});

test("a flick that starts just behind a stop advances and does not pull back", () => {
  const input = { maxScroll: 1500, points: page, reduced: false as const };
  const down = flingStop({ start: 189, released: 230, velocity: 900, ...input });
  assert.equal(down, 190);
  const up = flingStop({ start: 191, released: 150, velocity: -900, ...input });
  assert.equal(up, 190);
  for (const offset of [1, 10, 16]) {
    const past = flingStop({
      start: 190 + offset,
      released: 190 + offset + 50,
      velocity: 900,
      ...input,
    });
    assert.notEqual(past, 190);
    assert.ok((past ?? 0) > 190 + offset, `down ${offset} pulled to ${past}`);
    const before = flingStop({
      start: 190 - offset,
      released: 190 - offset - 40,
      velocity: -900,
      ...input,
    });
    assert.notEqual(before, 190);
    assert.ok((before ?? 1) < 190 - offset, `up ${offset} pulled to ${before}`);
  }
});

test("one to sixteen pixels before a stop lands on that stop", () => {
  const input = { maxScroll: 1500, points: page, reduced: false as const };
  for (const offset of [1, 10, 16]) {
    assert.equal(
      flingStop({ start: 190 - offset, released: 190 - offset + 30, velocity: 900, ...input }),
      190,
      `down ${offset}`,
    );
    assert.equal(
      flingStop({ start: 190 + offset, released: 190 + offset - 30, velocity: -900, ...input }),
      190,
      `up ${offset}`,
    );
  }
  assert.equal(flingStop({ start: 190, released: 240, velocity: 900, ...input }), 946);
  assert.equal(flingStop({ start: 190, released: 140, velocity: -900, ...input }), 0);
});

test("dragging past the last stop still glides back onto it", () => {
  const stack = 893.73;
  const points = [
    { at: 0, always: true, name: "top" },
    { at: 190, always: true, name: "melt" },
    { at: 503, always: false, name: "names" },
    { at: stack, always: false, name: "stack" },
    { at: 1055, always: true, name: "bottom" },
  ];
  const input = { maxScroll: 1055, points, reduced: false as const };
  for (const ahead of [1, 8, 16]) {
    const start = stack - ahead;
    for (const travel of [40, 120, 200]) {
      const released = Math.min(1055, start + travel);
      const velocity = (travel / 110) * 1000;
      const target = flingStop({ start, released, velocity, ...input });
      assert.equal(target, stack, `fast ${ahead}/${travel}`);
      let state = startOwnedGlide(released, aimedSpeed(velocity, released, target ?? stack), target ?? stack, 1055);
      for (let frame = 0; frame < 500 && !state.done; frame += 1) {
        state = advanceOwnedGlide(state, 0.016, state.y).state;
      }
      assert.ok(state.done, `glide did not finish from ${ahead}px / ${travel}px`);
      assert.ok(Math.abs(state.y - stack) <= 1, `ended at ${state.y}, stack is ${stack}`);
    }
  }
  for (const [travel, ms] of [[40, 50], [80, 70], [120, 80], [200, 110]] as const) {
    const start = stack - 16;
    const released = Math.min(1055, start + travel);
    const velocity = (travel / ms) * 1000;
    assert.ok(velocity >= FLING_MIN_PX_PER_SEC);
    assert.equal(flingStop({ start, released, velocity, ...input }), stack, `${travel}/${ms}`);
  }
});

test("multi-step touches keep a real flick and leave a slow drag put", () => {
  const stack = 893.73;
  const maxScroll = 1028;
  const points = [
    { at: 0, always: true, name: "top" },
    { at: 190, always: true, name: "melt" },
    { at: 503, always: false, name: "names" },
    { at: stack, always: false, name: "stack" },
    { at: maxScroll, always: true, name: "bottom" },
  ];
  const input = { maxScroll, points, reduced: false as const };
  function gestureFor(start: number, travel: number, ms: number, steps: number, pauseMs = 0) {
    let gesture = beginPageGesture(0, start, 400);
    for (let step = 1; step <= steps; step += 1) {
      const t = (ms * step) / steps;
      const moved = (travel * step) / steps;
      const finger = 400 - moved;
      const scroll = Math.min(maxScroll, start + moved);
      gesture = notePageTouchMove(gesture, t, finger);
      gesture = notePageScroll(gesture, t, scroll);
    }
    if (pauseMs > 0) {
      gesture = notePageTouchMove(gesture, ms + pauseMs, 400 - travel);
    }
    return gesture;
  }
  for (const ahead of [1, 5, 10, 16]) {
    const start = stack - ahead;
    for (const [travel, ms] of [[40, 50], [80, 70], [120, 80], [200, 110]] as const) {
      const gesture = gestureFor(start, travel, ms, Math.max(2, Math.round(ms / 16)), 30);
      const velocity = pageGestureVelocity(gesture);
      const bare = gestureFor(start, travel, ms, Math.max(2, Math.round(ms / 16)), 0);
      assert.ok(pageGestureVelocity(bare) >= FLING_MIN_PX_PER_SEC, `empty lift ${travel}/${ms}`);
      assert.ok(velocity >= FLING_MIN_PX_PER_SEC, `${travel}/${ms} from ${ahead}px read ${velocity}`);
      const released = Math.min(maxScroll, start + travel);
      assert.equal(
        flingStop({ start, released, velocity, ...input }),
        stack,
        `${travel}/${ms} from ${ahead}px`,
      );
    }
  }
  const slow = gestureFor(814, 120, 600, 12);
  const slowSpeed = pageGestureVelocity(slow);
  assert.ok(slowSpeed < FLING_MIN_PX_PER_SEC, `slow drag read ${slowSpeed}`);
  assert.equal(
    flingStop({ start: 814, released: 934, velocity: slowSpeed, ...input }),
    null,
  );
});

test("a slow drag across a stop stays where the finger lifts", () => {
  const stack = 893.73;
  const points = [
    { at: 0, always: true, name: "top" },
    { at: 190, always: true, name: "melt" },
    { at: 503, always: false, name: "names" },
    { at: stack, always: false, name: "stack" },
    { at: 1055, always: true, name: "bottom" },
  ];
  const start = 814;
  const released = 934;
  const velocity = (120 / 600) * 1000;
  assert.ok(velocity < FLING_MIN_PX_PER_SEC);
  assert.ok(start < stack && released > stack);
  assert.equal(
    flingStop({ start, released, velocity, maxScroll: 1055, points, reduced: false }),
    null,
  );
});

test("a pointercancel in the middle of a pan still flings from the later samples", () => {
  assert.equal(gestureLift("pointercancel"), false);
  assert.equal(gestureLift("pointerup"), false);
  assert.equal(gestureLift("touchend"), true);
  assert.equal(gestureLift("touchcancel"), true);
  assert.ok(RELEASE_SAMPLE_MS >= 80 && RELEASE_SAMPLE_MS <= 100);

  let gesture = beginPageGesture(0, 100, 500);
  gesture = notePageTouchMove(gesture, 16, 490);
  gesture = notePagePointerCancel(gesture);
  assert.equal(gesture.active, true);
  gesture = notePageScroll(gesture, 40, 120);
  gesture = notePageScroll(gesture, 80, 150);
  gesture = notePageScroll(gesture, 130, 190);
  const velocity = pageGestureVelocity(gesture);
  assert.ok(velocity > FLING_MIN_PX_PER_SEC);
  const plan = planFling({
    scrollTop: 190,
    velocity,
    maxScroll: 1500,
    points: page,
    reduced: false,
  });
  assert.equal(plan.target, 946);
});

test("touch samples over the last 90ms are the release velocity", () => {
  const samples = [
    { t: 0, y: 400 },
    { t: 50, y: 390 },
    { t: 100, y: 380 },
    { t: 190, y: 200 },
  ];
  const velocity = touchScrollVelocity(samples);
  assert.ok(Math.abs(velocity - 2000) < 1);
  let gesture = beginPageGesture(0, 210, 400);
  for (const sample of samples) {
    gesture = notePageTouchMove(gesture, sample.t, sample.y);
    gesture = notePageScroll(gesture, sample.t, 210 + (400 - sample.y));
  }
  assert.ok(Math.abs(pageGestureVelocity(gesture) - 2000) < 1);
});

test("an owned glide keeps going when the scroller drifts and eases through the cushion", () => {
  let state = startOwnedGlide(0, 900, 400);
  let sawApproach = false;
  for (let frame = 0; frame < 500 && !state.done; frame += 1) {
    const before = state.y;
    const remaining = Math.abs(state.target - before);
    const drifted = before + 40;
    const next = advanceOwnedGlide(state, 0.016, drifted);
    if (remaining <= CUSHION_ZONE_PX - CATCH_PX && remaining > SETTLE_PX + 2 && !next.landed) {
      const moved = Math.abs(next.state.y - before) / 0.016;
      assert.ok(moved <= GLIDE_SPEED + 1.5, `approach sped up to ${moved}`);
      assert.ok(moved >= GLIDE_EASE - 1.5, `approach crawled at ${moved}`);
      sawApproach = true;
    }
    assert.notEqual(next.state.y, drifted);
    state = next.state;
  }
  assert.equal(sawApproach, true);
  assert.equal(state.done, true);
  assert.equal(state.y, 400);
});

test("the land cue fires once when scrollTop rounds off a fractional stop", () => {
  assert.equal(LAND_EPS_PX, 1);
  const target = 189.97;
  let state = startOwnedGlide(80, 700, target);
  let cues = 0;
  for (let frame = 0; frame < 800 && !state.done; frame += 1) {
    const scrollTop = Math.round(state.y);
    const next = advanceOwnedGlide(state, frame % 4 === 0 ? 0.031 : 0.016, scrollTop);
    if (next.landed) cues += 1;
    state = next.landed ? next.state : { ...next.state, y: Math.round(next.state.y) };
  }
  assert.equal(cues, 1);
  assert.equal(state.done, true);
  assert.ok(Math.abs(state.y - target) <= LAND_EPS_PX);
  assert.equal(advanceOwnedGlide(state, 0.016, Math.round(state.y)).landed, false);

  const packed = [
    { at: 0, always: true, name: "top" },
    { at: 838, always: true, name: "wheels" },
    { at: 844, always: true, name: "bottom" },
  ];
  const plan = planFling({ scrollTop: 600, velocity: 900, maxScroll: 844, points: packed, reduced: false });
  assert.equal(plan.target, 844);
  let cluster = startOwnedGlide(600, 900, plan.target ?? 838);
  let clusterLands = 0;
  for (let frame = 0; frame < 800 && !cluster.done; frame += 1) {
    const next = advanceOwnedGlide(cluster, 0.016, Math.round(cluster.y));
    if (next.landed) clusterLands += 1;
    cluster = next.state;
  }
  assert.equal(clusterLands, 1);
  assert.equal(cluster.y, 844);
});

test("a hard fling lands on the next stop from the top, between stops, and below My Stack", () => {
  const input = { maxScroll: 1500, points: page, reduced: false };
  const cases = [
    { scrollTop: 0, velocity: 2400, target: 190 },
    { scrollTop: 400, velocity: 2400, target: 946 },
    { scrollTop: 700, velocity: -2400, target: 190 },
    { scrollTop: 1100, velocity: 2400, target: 1500 },
    { scrollTop: 1200, velocity: -2400, target: 946 },
  ];
  for (const item of cases) {
    const plan = planFling({ ...input, scrollTop: item.scrollTop, velocity: item.velocity });
    assert.equal(plan.target, item.target, `${item.scrollTop} at ${item.velocity}`);
    const speed = aimedSpeed(item.velocity, item.scrollTop, item.target);
    let state = startOwnedGlide(item.scrollTop, speed, item.target, input.maxScroll);
    let lands = 0;
    for (let frame = 0; frame < 800 && !state.done; frame += 1) {
      const next = advanceOwnedGlide(state, 0.016, state.y);
      if (next.landed) lands += 1;
      state = next.state;
      if (item.velocity > 0) assert.ok(state.y <= item.target + 0.01);
      else assert.ok(state.y >= item.target - 0.01);
    }
    assert.equal(lands, 1, `${item.scrollTop} lands`);
    assert.ok(Math.abs(state.y - item.target) <= LAND_EPS_PX);
    assert.equal(state.target, item.target);
  }
});

test("the first owned frame uses the capped speed and does not reverse or overshoot", () => {
  const dt = 0.016;
  const opened = startOwnedGlide(100, 2600, 900, 1500);
  assert.ok(opened.speed <= FLING_SPEED_CAP);
  const first = advanceOwnedGlide(opened, dt, opened.y);
  const moved = first.state.y - 100;
  assert.ok(moved > 0, "a downward fling must not reverse");
  assert.ok(Math.abs(moved - FLING_SPEED_CAP * dt) < 0.6, `first step ${moved}`);

  const near = startOwnedGlide(165, 1200, 190, 700);
  assert.ok(near.speed <= zoneEntryCap(25) + 1);
  const nearStep = advanceOwnedGlide(near, dt, near.y);
  assert.ok(nearStep.state.y <= 190);
  assert.ok(nearStep.state.y >= 165);

  const close = startOwnedGlide(185, 1000, 190, 700);
  assert.ok(close.speed <= GLIDE_SPEED + 1);
  const closeStep = advanceOwnedGlide(close, dt, close.y);
  assert.ok(closeStep.state.y <= 190);
  assert.ok(closeStep.state.y >= 185);
  assert.equal(closeStep.landed, false);

  let onto = startOwnedGlide(100, 700, 190, 700);
  let cues = 0;
  for (let frame = 0; frame < 400 && !onto.done; frame += 1) {
    const next = advanceOwnedGlide(onto, 0.016, onto.y);
    if (next.landed) cues += 1;
    onto = next.state;
    assert.ok(onto.y <= 190 + 0.01);
  }
  assert.equal(cues, 1);
  assert.ok(Math.abs(onto.y - 190) <= LAND_EPS_PX);
  const held = advanceOwnedGlide(onto, 0.016, onto.y);
  assert.equal(held.landed, false);
  assert.equal(held.state.y, onto.y);
});

test("catch speed stays continuous when frame times are uneven", () => {
  let state = startOwnedGlide(0, 1000, 500);
  let prev = state.speed;
  let entered = false;
  const dts = [0.016, 0.005, 0.04, 0.008, 0.028, 0.016];
  for (let frame = 0; frame < 500 && !state.done; frame += 1) {
    const before = state.y;
    const dt = dts[frame % dts.length];
    const remaining = Math.abs(state.target - before);
    const next = advanceOwnedGlide(state, dt, Math.round(before));
    const used = dt > 0 ? Math.abs(next.state.y - before) / Math.min(dt, 0.032) : 0;
    if (!entered && remaining > CUSHION_ZONE_PX && Math.abs(state.target - next.state.y) <= CUSHION_ZONE_PX) {
      entered = true;
      assert.ok(Math.abs((next.state.entrySpeed ?? 0) - 1000) < 1);
    }
    if (remaining <= CUSHION_ZONE_PX && remaining > SETTLE_PX) {
      assert.ok(used >= -1, `catch reversed at ${used}`);
      assert.ok(used <= prev + 24, `catch spiked from ${prev} to ${used}`);
    }
    prev = used;
    state = next.state;
  }
  assert.equal(entered, true);
  assert.equal(state.done, true);
  assert.equal(state.y, 500);
});

test("the cushion eases the fling down through the glide band and stops at zero", () => {
  assert.equal(CUSHION_ZONE_PX, 60);
  assert.equal(CATCH_PX, 20);
  assert.equal(SETTLE_PX, 10);
  assert.equal(GLIDE_PX, 30);
  assert.equal(GLIDE_SPEED, 130);
  assert.equal(GLIDE_EASE, 120);
  assert.ok(GLIDE_EASE >= 120 && GLIDE_SPEED <= 140 && GLIDE_EASE <= GLIDE_SPEED);
  const fling = 900;
  assert.equal(cushionSpeed(60, fling), fling);
  assert.equal(cushionSpeed(61, fling), fling);
  assert.ok(Math.abs(cushionSpeed(40.001, fling) - GLIDE_SPEED) < 1);
  const at35 = cushionSpeed(35, fling);
  const at20 = cushionSpeed(20, fling);
  assert.ok(at35 < GLIDE_SPEED && at35 > at20, `approach ${at35} then ${at20}`);
  assert.ok(at20 > GLIDE_EASE);
  assert.ok(Math.abs(cushionSpeed(10, fling) - GLIDE_EASE) < 1);
  assert.equal(cushionSpeed(0, fling), 0);
  assert.ok(cushionSpeed(5, fling) > 0 && cushionSpeed(5, fling) < GLIDE_EASE);

  const started = 50;
  assert.equal(cushionSpeed(started, fling, started), fling);
  assert.ok(Math.abs(cushionSpeed(40.001, fling, started) - GLIDE_SPEED) < 1);
  const carried = cushionSpeed(20, 400);
  assert.ok(carried < GLIDE_SPEED && carried > GLIDE_EASE, `carried approach ${carried}`);
});

test("the sliding cap is about 600 at 30px and the glide speed in the last 10", () => {
  assert.equal(zoneEntryCap(60), FLING_SPEED_CAP);
  assert.equal(zoneEntryCap(10), GLIDE_SPEED);
  const at30 = zoneEntryCap(30);
  assert.ok(at30 > 520 && at30 < 680, `cap at 30px was ${at30}`);
  assert.ok(zoneEntryCap(45) > at30);
  assert.ok(zoneEntryCap(15) < at30 && zoneEntryCap(15) > GLIDE_SPEED);
  const toward = aimedSpeed(1400, 160, 190);
  assert.ok(Math.abs(toward) < 1400);
  assert.ok(Math.abs(toward) <= zoneEntryCap(30) + 1);
  const away = aimedSpeed(1400, 160, 900);
  assert.equal(away, 1400);
});

test("touching the page edge cancels the soft close and holds", () => {
  let state = startOwnedGlide(200, 900, 800, 360);
  let lands = 0;
  for (let frame = 0; frame < 200 && !state.done; frame += 1) {
    const next = advanceOwnedGlide(state, 0.016, state.y);
    if (next.landed) lands += 1;
    state = next.state;
  }
  assert.equal(state.done, true);
  assert.equal(state.y, 360);
  assert.equal(lands, 0);
  assert.equal(advanceOwnedGlide(state, 0.016, state.y).state.y, 360);
});

test("pass and landing cues fire once for the stops they belong to", () => {
  assert.deepEqual(flingCues(), ["land"]);
  assert.deepEqual(dragCues(0), []);
  assert.deepEqual(dragCues(2), ["pass", "pass"]);
  assert.deepEqual(stopsPassed(200, 600, [0, 190, 538, 946, 1500]), [538]);
  assert.deepEqual(stopsPassed(1000, 100, [0, 190, 538, 946, 1500]), [946, 538, 190]);
  assert.deepEqual(stopsPassed(190, 538, [190, 538]), [538]);
  assert.deepEqual(stopsPassed(189, 190, [190]), [190]);
  assert.deepEqual(stopsPassed(189.6, 190.4, [190.2]), [190.2]);
  assert.deepEqual(stopsPassed(190, 191, [190]), []);
  assert.deepEqual(passStopPositions(page, 1500), [190, 946]);
});

test("the caption names distance from the nearest stop", () => {
  assert.equal(magnetCaption(15, "melt"), "15px from melt · cushion");
  assert.equal(magnetCaption(50, "wheels"), "50px from wheels · cushion");
  assert.equal(magnetCaption(130, "top"), "130px from top · free");
});

test("reduced motion does not pull the page", () => {
  assert.equal(planFling({ scrollTop: 15, maxScroll: 1500, points: page, velocity: 900, reduced: true }).target, null);
});

test("the page eases after scrollend and the plates are marked", () => {
  assert.match(css, /html \{[^}]*scroll-snap-type:\s*none/);
  assert.match(css, /html \{[^}]*overscroll-behavior-y:\s*none/);
  const htmlBlocks = css.match(/html \{[^}]*\}/g) ?? [];
  assert.equal(
    htmlBlocks.some((block) => /overscroll-behavior(?:-y)?:\s*contain/.test(block)),
    false,
  );
  assert.match(snapSource, /overscrollBehaviorY = atTop \? "auto" : "none"/);
  assert.equal(css.includes("scroll-snap-type: y proximity"), false);
  assert.equal(css.includes("scroll-snap-type: y mandatory"), false);
  assert.match(css, /scroll-snap-align:\s*start/);
  assert.match(layout, /data-snap="top"/);
  assert.match(layout, /data-snap="bottom"/);
  assert.equal(machine.includes('data-snap="main"'), false);
  assert.equal(machine.includes('data-snap="scrap"'), false);
  assert.match(machine, /data-snap="wheels"/);
  assert.match(machine, /data-snap="stack"/);
  assert.match(readout, /data-snap="melt"/);
  assert.match(nameplate, /data-snap="names"/);
  assert.match(css, /\.reel-viewport \{[^}]*touch-action:\s*pinch-zoom/);
  assert.match(css, /\.pull-ball \{[^}]*touch-action:\s*pinch-zoom/);
  assert.match(css, /\.stack-swipe \{[^}]*touch-action:\s*pinch-zoom/);
  assert.match(css, /\.stack-swipe-face \{[^}]*touch-action:\s*pinch-zoom/);
  assert.match(css, /\.stack-swipe-zone \{[^}]*touch-action:\s*pinch-zoom/);
  assert.match(reel, /preventDefault\(\)/);
  assert.match(lever, /preventDefault\(\)/);
  assert.match(swipe, /onPointerDown/);
  assert.match(snapSource, /flingStop/);
  assert.match(snapSource, /noteRestStop/);
  assert.match(snapSource, /disabledStop/);
  assert.match(snapSource, /advanceOwnedGlide/);
  assert.match(snapSource, /scrollingElement/);
  assert.match(snapSource, /touchstart/);
  assert.match(snapSource, /touchmove/);
  assert.match(snapSource, /touchend/);
  assert.match(snapSource, /touchcancel/);
  assert.equal(snapSource.includes('addEventListener("pointerdown"'), false);
  assert.equal(snapSource.includes('addEventListener("pointerup"'), false);
  assert.equal(snapSource.includes('addEventListener("pointercancel"'), false);
  assert.match(snapSource, /prefers-reduced-motion: reduce/);
  assert.match(snapSource, /preventDefault\(\)/);
  assert.match(snapSource, /passive:\s*false/);
  assert.match(snapSource, /pageOwnsTouch/);
  assert.equal(snapSource.includes("actual - placed"), false);
  assert.match(snapSource, /wheel/);
  assert.match(snapSource, /get\("magnet"\) !== "1"/);
  assert.match(snapSource, /pointer-events:\s*none/);
  assert.match(snapSource, /aimedSpeed/);
  assert.match(snapSource, /passStopPositions/);
  assert.match(snapSource, /reel-viewport/);
  assert.match(snapSource, /pull-ball/);
  assert.equal(/HANDLED_DRAG = "[^"]*stack-swipe/.test(snapSource), false);
  assert.match(snapSource, /frozen/);
  assert.match(snapSource, /pinScroll/);
  assert.match(snapSource, /if \(gliding\) return/);
});

test("the page owns a vertical drag and leaves pull-to-refresh, sideways, and controls alone", () => {
  assert.equal(
    pageOwnsTouch({ reduced: false, interactive: false, scrollTop: 200, originX: 0, originY: 100, x: 2, y: 40 }),
    true,
  );
  assert.equal(
    pageOwnsTouch({ reduced: false, interactive: false, scrollTop: 0, originX: 0, originY: 100, x: 0, y: 130 }),
    false,
  );
  assert.equal(
    pageOwnsTouch({ reduced: false, interactive: false, scrollTop: 0, originX: 0, originY: 100, x: 0, y: 70 }),
    true,
  );
  assert.equal(
    pageOwnsTouch({ reduced: false, interactive: false, scrollTop: 200, originX: 0, originY: 100, x: 40, y: 104 }),
    false,
  );
  assert.equal(
    pageOwnsTouch({ reduced: true, interactive: false, scrollTop: 200, originX: 0, originY: 100, x: 0, y: 40 }),
    false,
  );
  assert.equal(
    pageOwnsTouch({ reduced: false, interactive: true, scrollTop: 200, originX: 0, originY: 100, x: 0, y: 40 }),
    false,
  );
});

test("owned frames do not reverse and obey both speed caps", () => {
  const dt = 0.016;
  let state = startOwnedGlide(100, 540, 900, 2000);
  let previous = 100;
  for (const frame of [0.012, 0.015, 0.017]) {
    const next = advanceOwnedGlide(state, frame, state.y);
    const delta = next.state.y - previous;
    assert.ok(delta > 0, `frame reversed by ${delta}`);
    assert.ok(Math.abs(delta - 540 * Math.min(frame, 0.032)) < 0.75);
    previous = next.state.y;
    state = next.state;
  }

  const capped = startOwnedGlide(100, 2700, 900, 2000);
  assert.ok(capped.speed <= FLING_SPEED_CAP);
  const first = advanceOwnedGlide(capped, dt, capped.y);
  assert.ok((first.state.y - 100) / dt <= FLING_SPEED_CAP + 1);

  for (const [distance, limit] of [
    [25, zoneEntryCap(25)],
    [15, zoneEntryCap(15)],
    [5, zoneEntryCap(5)],
  ] as const) {
    const near = startOwnedGlide(190 - distance, 2000, 190, 800);
    assert.ok(near.speed <= limit + 1, `${distance}px started at ${near.speed} over ${limit}`);
    const step = advanceOwnedGlide(near, dt, near.y);
    assert.ok(step.state.y <= 190);
    assert.ok((step.state.y - (190 - distance)) / dt <= limit + 1);
  }
});

test("a normal upward fling from mid page lands on melt once", () => {
  const plan = planFling({
    scrollTop: 400,
    velocity: -700,
    maxScroll: 1500,
    points: page,
    reduced: false,
  });
  assert.equal(plan.target, 190);
  let state = startOwnedGlide(400, aimedSpeed(-700, 400, 190), plan.target ?? 190, 1500);
  let cues = 0;
  for (let frame = 0; frame < 500 && !state.done; frame += 1) {
    const next = advanceOwnedGlide(state, 0.016, state.y);
    if (next.landed) cues += 1;
    state = next.state;
    assert.ok(state.y >= 190 - 0.01, `passed melt at ${state.y}`);
  }
  assert.equal(cues, 1);
  assert.ok(Math.abs(state.y - 190) <= LAND_EPS_PX);
});

function hasStop(stop: { names: readonly string[] } | null, name: string): boolean {
  return !!stop?.names.some((entry) => entry.split("/").includes(name));
}

function coast(from: number, velocity: number, target: number, maxScroll: number): number {
  let state = startOwnedGlide(from, aimedSpeed(velocity, from, target), target, maxScroll);
  for (let frame = 0; frame < 800 && !state.done; frame += 1) {
    state = advanceOwnedGlide(state, 0.016, state.y).state;
  }
  assert.equal(state.done, true, `glide from ${from} to ${target} did not finish at ${state.y}`);
  return state.y;
}

test("landing on a soft stop turns that stop off", () => {
  assert.equal(REST_STOP_PX, 2);
  const open = noteRestStop({ y: 400, maxScroll: 1500, points: page, disabledStop: null });
  assert.equal(open, null);
  const rested = noteRestStop({ y: 190, maxScroll: 1500, points: page, disabledStop: null });
  assert.equal(hasStop(rested, "melt"), true);
  const drifted = noteRestStop({ y: 192, maxScroll: 1500, points: page, disabledStop: rested });
  assert.equal(hasStop(drifted, "melt"), true);

  const plan = planFling({ scrollTop: 400, velocity: 900, maxScroll: 1500, points: page, reduced: false });
  assert.equal(plan.target, 946);
  const landed = coast(400, 900, plan.target ?? 946, 1500);
  assert.ok(Math.abs(landed - 946) <= LAND_EPS_PX);
  const disabledStop = noteRestStop({ y: landed, maxScroll: 1500, points: page, disabledStop: null });
  assert.equal(hasStop(disabledStop, "stack"), true);
  assert.equal(hasStop(disabledStop, "melt"), false);
});

test("the next flick ignores the resting stop in either direction, even with a pixel or two of drift", () => {
  const disabledStop = noteRestStop({ y: 190, maxScroll: 1500, points: page, disabledStop: null });
  const input = { maxScroll: 1500, points: page, reduced: false as const, disabledStop };
  for (const drift of [-2, -1, 0, 1, 2]) {
    const y = 190 + drift;
    assert.notEqual(planFling({ ...input, scrollTop: y, velocity: 900 }).target, 190, `down ${drift}`);
    assert.notEqual(planFling({ ...input, scrollTop: y, velocity: -900 }).target, 190, `up ${drift}`);
    assert.equal(flingStop({ start: y, released: y + 40, velocity: 900, ...input }), 946, `fling down ${drift}`);
    assert.equal(flingStop({ start: y, released: y - 40, velocity: -900, ...input }), 0, `fling up ${drift}`);
  }
  assert.equal(planFling({ ...input, scrollTop: 192, velocity: 900 }).target, 946);
  assert.equal(planFling({ ...input, scrollTop: 188, velocity: -900 }).target, 0);
  // A flick that has not settled there still owes that stop. The half-pixel skip does not cover chrome drift.
  assert.equal(planFling({ ...input, scrollTop: 192, velocity: -900, disabledStop: null }).target, 190);
  assert.equal(planFling({ ...input, scrollTop: 188, velocity: 900, disabledStop: null }).target, 190);

  const shifted = page.map((point) => (point.name === "melt" ? { ...point, at: 192 } : point));
  assert.equal(
    planFling({ scrollTop: 192, velocity: -900, maxScroll: 1500, points: shifted, reduced: false, disabledStop }).target,
    0,
  );
  assert.notEqual(
    planFling({ scrollTop: 191, velocity: 900, maxScroll: 1500, points: shifted, reduced: false, disabledStop }).target,
    192,
  );
});

test("landing on a new stop turns the previous one back on", () => {
  let disabledStop = noteRestStop({ y: 190, maxScroll: 1500, points: page, disabledStop: null });
  assert.equal(
    planFling({ scrollTop: 192, velocity: 900, maxScroll: 1500, points: page, reduced: false, disabledStop }).target,
    946,
  );
  const landed = coast(192, 900, 946, 1500);
  disabledStop = noteRestStop({ y: landed, maxScroll: 1500, points: page, disabledStop });
  assert.equal(hasStop(disabledStop, "stack"), true);
  assert.equal(hasStop(disabledStop, "melt"), false);
  const input = { maxScroll: 1500, points: page, reduced: false as const, disabledStop };
  assert.equal(planFling({ ...input, scrollTop: 948, velocity: -900 }).target, 190);
  assert.equal(planFling({ ...input, scrollTop: 944, velocity: -900 }).target, 190);
  assert.equal(planFling({ ...input, scrollTop: 944, velocity: 900 }).target, 1500);
  assert.equal(flingStop({ start: 948, released: 900, velocity: -900, ...input }), 190);
  assert.equal(flingStop({ start: 944, released: 1000, velocity: 900, ...input }), 1500);
  assert.notEqual(planFling({ ...input, scrollTop: 948, velocity: -900 }).target, 946);
});

test("a slow drag within 80px of the resting stop leaves it off", () => {
  assert.equal(REST_LEAVE_PX, 80);
  const disabledStop = noteRestStop({ y: 190, maxScroll: 1500, points: page, disabledStop: null });
  assert.ok(disabledStop);
  const nudged = noteRestStop({ y: 192, maxScroll: 1500, points: page, disabledStop });
  assert.equal(hasStop(nudged, "melt"), true);
  assert.equal(planFling({ scrollTop: 192, velocity: -900, maxScroll: 1500, points: page, reduced: false, disabledStop: nudged }).target, 0);
  const parked = noteRestStop({ y: 190 + REST_LEAVE_PX, maxScroll: 1500, points: page, disabledStop });
  assert.equal(parked, disabledStop);
  const shy = noteRestStop({ y: 193, maxScroll: 1500, points: page, disabledStop });
  assert.equal(shy, disabledStop);
  const input = { maxScroll: 1500, points: page, reduced: false as const, disabledStop: parked };
  assert.equal(planFling({ ...input, scrollTop: 240, velocity: -900 }).target, 0);
  assert.equal(planFling({ ...input, scrollTop: 240, velocity: 900 }).target, 946);
  assert.equal(flingStop({ start: 240, released: 200, velocity: -900, ...input }), 0);
  assert.notEqual(flingStop({ start: 240, released: 200, velocity: -900, ...input }), 190);
});

test("a slow drag more than 80px into open space turns the resting stop back on", () => {
  const disabledStop = noteRestStop({ y: 190, maxScroll: 1500, points: page, disabledStop: null });
  assert.equal(noteRestStop({ y: 190 + REST_LEAVE_PX + 1, maxScroll: 1500, points: page, disabledStop }), null);
  assert.equal(noteRestStop({ y: 190 - (REST_LEAVE_PX + 1), maxScroll: 1500, points: page, disabledStop }), null);
  assert.equal(noteRestStop({ y: 190 - REST_LEAVE_PX, maxScroll: 1500, points: page, disabledStop }), disabledStop);
  const input = { maxScroll: 1500, points: page, reduced: false as const };
  assert.equal(planFling({ ...input, scrollTop: 271, velocity: -900 }).target, 190);
  assert.equal(flingStop({ start: 271, released: 240, velocity: -900, ...input }), 190);
  assert.equal(flingStop({ start: 109, released: 140, velocity: 900, ...input }), 190);
});

test("a slow drag that lands on a different stop turns that one off", () => {
  const points = [
    { at: 0, always: true, name: "top" },
    { at: 300, always: true, name: "melt" },
    { at: 360, always: false, name: "names" },
    { at: 900, always: false, name: "stack" },
  ];
  const maxScroll = 1000;
  let disabledStop = noteRestStop({ y: 300, maxScroll, points, disabledStop: null });
  assert.equal(hasStop(disabledStop, "melt"), true);
  disabledStop = noteRestStop({ y: 360, maxScroll, points, disabledStop });
  assert.equal(hasStop(disabledStop, "names"), true);
  assert.equal(hasStop(disabledStop, "melt"), false);
  const input = { maxScroll, points, reduced: false as const, disabledStop };
  assert.equal(planFling({ ...input, scrollTop: 358, velocity: -900 }).target, 300);
  assert.equal(planFling({ ...input, scrollTop: 362, velocity: 900 }).target, 900);
  assert.equal(planFling({ ...input, scrollTop: 362, velocity: -900 }).target, 300);
  disabledStop = noteRestStop({ y: 900, maxScroll, points, disabledStop });
  assert.equal(hasStop(disabledStop, "stack"), true);
  assert.equal(
    planFling({ scrollTop: 200, velocity: 900, maxScroll, points, reduced: false, disabledStop }).target,
    300,
  );
});

test("a glide that coasts into open space follows the same 80px rule", () => {
  let disabledStop = noteRestStop({ y: 190, maxScroll: 1500, points: page, disabledStop: null });
  const away = planFling({
    scrollTop: 192,
    velocity: -900,
    maxScroll: 1500,
    points: page,
    reduced: false,
    disabledStop,
  });
  assert.equal(away.target, 0);
  const top = coast(192, -900, away.target ?? 0, 1500);
  assert.equal(top, 0);
  assert.equal(noteRestStop({ y: top, maxScroll: 1500, points: page, disabledStop }), null);

  const near = [
    { at: 0, always: true, name: "top" },
    { at: REST_LEAVE_PX, always: true, name: "melt" },
    { at: 400, always: false, name: "stack" },
  ];
  disabledStop = noteRestStop({ y: REST_LEAVE_PX, maxScroll: 800, points: near, disabledStop: null });
  const up = planFling({
    scrollTop: REST_LEAVE_PX + 2,
    velocity: -900,
    maxScroll: 800,
    points: near,
    reduced: false,
    disabledStop,
  });
  assert.equal(up.target, 0);
  const held = coast(REST_LEAVE_PX + 2, -900, 0, 800);
  assert.equal(held, 0);
  const still = noteRestStop({ y: held, maxScroll: 800, points: near, disabledStop });
  assert.equal(hasStop(still, "melt"), true);
  assert.equal(
    planFling({ scrollTop: 0, velocity: 900, maxScroll: 800, points: near, reduced: false, disabledStop: still }).target,
    400,
  );

  const farther = [
    { at: 0, always: true, name: "top" },
    { at: REST_LEAVE_PX + 1, always: true, name: "melt" },
    { at: 400, always: false, name: "stack" },
  ];
  const armed = noteRestStop({ y: REST_LEAVE_PX + 1, maxScroll: 800, points: farther, disabledStop: null });
  assert.equal(noteRestStop({ y: 0, maxScroll: 800, points: farther, disabledStop: armed }), null);
});

test("a 120Hz frame through the approach moves a full pixel and the settle is short", () => {
  const frame = 1 / 120;
  let state = startOwnedGlide(0, 900, 400);
  let sawApproach = false;
  for (let step = 0; step < 800 && !state.done; step += 1) {
    const before = state.y;
    const remaining = Math.abs(state.target - before);
    const next = advanceOwnedGlide(state, frame, before);
    if (remaining <= CUSHION_ZONE_PX - CATCH_PX && remaining > SETTLE_PX + 1 && !next.landed) {
      const moved = Math.abs(next.state.y - before);
      assert.ok(moved >= 1 - 1e-6, `frame moved ${moved}px at ${remaining}px out`);
      assert.ok(moved < 1.4, `frame jumped ${moved}px at ${remaining}px out`);
      sawApproach = true;
    }
    state = next.state;
  }
  assert.equal(sawApproach, true);
  assert.equal(state.y, 400);

  let settling = startOwnedGlide(190 - SETTLE_PX, 400, 190, 800);
  let elapsed = 0;
  for (let step = 0; step < 80 && !settling.done; step += 1) {
    settling = advanceOwnedGlide(settling, frame, settling.y).state;
    elapsed += frame;
  }
  assert.equal(settling.done, true);
  assert.equal(settling.y, 190);
  assert.ok(elapsed < 0.25, `settle took ${elapsed}s`);
});

test("a flick into the page edge does not yank onto a resting stop that sits there", () => {
  const points = [
    { at: 0, always: true, name: "top" },
    { at: 200, always: true, name: "melt" },
    { at: 1000, always: false, name: "stack" },
  ];
  const disabledStop = noteRestStop({ y: 998, maxScroll: 1000, points, disabledStop: null });
  assert.equal(hasStop(disabledStop, "stack"), true);
  const input = { maxScroll: 1000, points, reduced: false as const, disabledStop };
  assert.equal(planFling({ ...input, scrollTop: 998, velocity: 900 }).target, null);
  assert.equal(flingStop({ start: 998, released: 1000, velocity: 900, ...input }), null);
  assert.equal(planFling({ ...input, scrollTop: 998, velocity: -900 }).target, 200);
});

test("a stack that changes height stays the disabled stop", () => {
  const disabledStop = noteRestStop({ y: 946, maxScroll: 1500, points: page, disabledStop: null });
  assert.equal(hasStop(disabledStop, "stack"), true);
  const grown = page.map((point) => (point.name === "stack" ? { ...point, at: 1200 } : point));
  const kept = noteRestStop({ y: 948, maxScroll: 1600, points: grown, disabledStop });
  assert.equal(kept, disabledStop);
  const input = { maxScroll: 1600, points: grown, reduced: false as const, disabledStop: kept };
  assert.equal(planFling({ ...input, scrollTop: 1300, velocity: -900 }).target, 190);
  assert.notEqual(planFling({ ...input, scrollTop: 1100, velocity: 900 }).target, 1200);
  assert.equal(planFling({ ...input, scrollTop: 1300, velocity: -900, disabledStop: null }).target, 1200);
});
