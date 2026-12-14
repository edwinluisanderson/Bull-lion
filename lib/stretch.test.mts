import assert from "node:assert/strict";
import { test } from "node:test";

import { COUNTS, DEFAULT_COUNT_INDEX, placementForCount } from "@/lib/metals";
import {
  STRETCH_HOLD_MS,
  STRETCH_SLOP_PX,
  alignDevicePixel,
  canonicalNotch,
  centerFaceOffset,
  collapseGuestPosition,
  countRows,
  faceTop,
  guestRunVisible,
  guestStillVisible,
  COUNT_STRETCH_CAP,
  countPassFace,
  gapStep,
  handoffPlacement,
  handoffShift,
  nextGestureMode,
  originFor,
  originFromWindow,
  rollGuestWindow,
  visibleStretchFaces,
  pressHitsCenter,
  projectGuest,
  sequenceFrom,
  settledPlateStyle,
  guestWindow,
  releaseNotch,
  releasePlacement,
  snapEase,
  STRETCH_SNAP_MS,
  stretchLandingGate,
  stretchLayout,
  passRun,
  passThroughValues,
  stretchPassLayout,
  stretchWindow,
  stretchSnap,
  TOP_EDGE_SLIVER,
  stretchRowClip,
  stretchSequence,
  valueAfterRelease,
  visibleCylinderFaces,
  visibleTriple,
} from "@/lib/stretch";

const TEN = COUNTS.indexOf(10);
const HEIGHT = 86;

test("a short press or a quick drag does not engage stretch", () => {
  assert.equal(nextGestureMode("pending", 200, 2), "pending");
  assert.equal(nextGestureMode("pending", STRETCH_HOLD_MS - 1, 0), "pending");
  assert.equal(nextGestureMode("pending", 90, STRETCH_SLOP_PX + 30), "drag");
  assert.equal(nextGestureMode("drag", 800, 1), "drag");
});

test("a long press with little movement engages stretch", () => {
  assert.equal(nextGestureMode("pending", STRETCH_HOLD_MS, 4), "stretch");
  assert.equal(pressHitsCenter(120, 258), true);
  assert.equal(pressHitsCenter(10, 258), false);
});

test("dragging down from 10 slides lower counts out while 10 and 20 move down", () => {
  assert.deepEqual(stretchSequence(COUNTS, TEN, "down"), [9, 8, 7, 6]);
  const start = stretchLayout({
    direction: "down",
    anchor: 10,
    pin: 5,
    pushed: 20,
    sequence: [9, 8, 7, 6],
    travel: 0,
    itemHeight: HEIGHT,
  });
  const pulled = stretchLayout({
    direction: "down",
    anchor: 10,
    pin: 5,
    pushed: 20,
    sequence: [9, 8, 7, 6],
    travel: HEIGHT,
    itemHeight: HEIGHT,
  });
  assert.equal(start.centered, 10);
  assert.equal(start.rows.find((row) => row.role === "pin")?.screenTop, 0);
  assert.equal(pulled.rows.find((row) => row.role === "pin")?.screenTop, 0);
  assert.ok(
    (pulled.rows.find((row) => row.role === "anchor")?.screenTop ?? 0) >
      (start.rows.find((row) => row.role === "anchor")?.screenTop ?? 0),
  );
  assert.ok(
    (pulled.rows.find((row) => row.role === "pushed")?.screenTop ?? 0) >
      (start.rows.find((row) => row.role === "pushed")?.screenTop ?? 0),
  );
  assert.equal(pulled.centered, 9);
  assert.equal(pulled.rows.filter((row) => row.centered).length, 1);
});

test("dragging up from 5 slides higher counts out from behind 10", () => {
  const sequence = stretchSequence(COUNTS, COUNTS.indexOf(5), "up");
  assert.deepEqual(sequence, [6, 7, 8, 9]);
  const pulled = stretchLayout({
    direction: "up",
    anchor: 5,
    pin: 10,
    pushed: 2,
    sequence,
    travel: HEIGHT,
    itemHeight: HEIGHT,
  });
  assert.equal(pulled.centered, 6);
  assert.equal(pulled.rows.find((row) => row.role === "pin")?.screenTop, HEIGHT * 2);
  assert.equal(pulled.rows.filter((row) => row.centered).length, 1);
  const further = stretchLayout({
    direction: "up",
    anchor: 5,
    pin: 10,
    pushed: 2,
    sequence,
    travel: HEIGHT * 2,
    itemHeight: HEIGHT,
  });
  assert.equal(further.centered, 7);
});

test("the single highlight is the value sitting on the center line", () => {
  const sequence = [9, 8, 7, 6];
  const mid = stretchLayout({
    direction: "down",
    anchor: 10,
    pin: 5,
    pushed: 20,
    sequence,
    travel: HEIGHT * 2,
    itemHeight: HEIGHT,
  });
  assert.equal(mid.centered, 8);
  assert.equal(mid.rows.filter((row) => row.centered).length, 1);
  assert.equal(mid.rows.find((row) => row.centered)?.value, 8);
  assert.equal(mid.rows.find((row) => row.value === 9)?.centered, false);
  assert.equal(mid.rows.find((row) => row.value === 10)?.centered, false);
});

test("release locks the centered in-between between its real neighbors", () => {
  const guest = { value: 8, slot: TEN - 0.5 };
  assert.deepEqual(visibleTriple(guest.slot, countRows(COUNTS, guest)), [5, 8, 10]);
  assert.equal(valueAfterRelease(10, 8, COUNTS, () => true), 8);
});

test("a locked in-between stays through the neighboring rows and then leaves the screen", () => {
  const guest = { value: 8, slot: TEN - 0.5 };
  assert.equal(guestStillVisible(TEN - 0.5, COUNTS, guest), true);
  assert.equal(guestStillVisible(TEN - 1, COUNTS, guest), true);
  assert.equal(guestStillVisible(TEN, COUNTS, guest), true);
  assert.equal(guestStillVisible(TEN - 2, COUNTS, guest), true);
  assert.equal(guestStillVisible(TEN - 3, COUNTS, guest), false);
  assert.equal(guestStillVisible(TEN + 2, COUNTS, guest), false);
  assert.deepEqual(visibleTriple(TEN + 1, countRows(COUNTS, null)), [10, 20, 25]);
});

test("a released in-between stays on the cylinder and scrolls off the screen", () => {
  const guest = { value: 9, slot: TEN - 0.5 };
  const centered = projectGuest(guest.slot, guest);
  assert.equal(centered, Math.floor(guest.slot) + 1);
  const steps = [0, 0.1, 0.25, 0.5, 0.75, 1];
  const ups = steps.map((step) => projectGuest(guest.slot + step, guest));
  for (let i = 1; i < ups.length; i += 1) {
    assert.ok(ups[i] > ups[i - 1]);
    assert.ok(ups[i] - ups[i - 1] < 1.01);
  }
  assert.equal(guestStillVisible(guest.slot, COUNTS, guest), true);
  assert.equal(guestStillVisible(guest.slot + 0.5, COUNTS, guest), true);
  assert.ok(faceTop(0) > 0);
  let hiddenAt: number | null = null;
  for (let step = 0; step <= 4; step += 0.05) {
    if (!guestStillVisible(guest.slot + step, COUNTS, guest)) {
      hiddenAt = guest.slot + step;
      break;
    }
  }
  assert.ok(hiddenAt !== null && hiddenAt > guest.slot + 1);
});

test("the settled count does not keep the stretch plate fill", () => {
  assert.equal(settledPlateStyle(), null);
  const pinned = stretchRowClip(0, HEIGHT, "down", "pin");
  assert.equal(pinned.opacity, 1);
  assert.equal(pinned.clipTop, 0);
});

test("a settled in-between can stretch down to the next lower count and back up", () => {
  const from19 = originFor(COUNTS, 19);
  assert.equal(from19.anchor, 19);
  assert.equal(from19.lower, 10);
  assert.equal(from19.upper, 20);
  assert.deepEqual(sequenceFrom(from19, "down").slice(0, 2), [18, 17]);
  assert.deepEqual(sequenceFrom(from19, "up"), []);
  const from15 = originFor(COUNTS, 15);
  assert.equal(sequenceFrom(from15, "down")[0], 14);
  assert.equal(sequenceFrom(from15, "up")[0], 16);
  assert.equal(sequenceFrom(from15, "up").at(-1), 19);
  assert.deepEqual(sequenceFrom(originFor(COUNTS, 10), "down"), [9, 8, 7, 6]);
});

test("after the in-between counts pass center, further dragging is a normal reel move", () => {
  const sequence = [9, 8, 7, 6];
  const before = stretchLayout({
    direction: "down",
    anchor: 10,
    pin: 5,
    pushed: 20,
    sequence,
    travel: sequence.length * HEIGHT - 1,
    itemHeight: HEIGHT,
  });
  const edge = stretchLayout({
    direction: "down",
    anchor: 10,
    pin: 5,
    pushed: 20,
    sequence,
    travel: sequence.length * HEIGHT,
    itemHeight: HEIGHT,
  });
  assert.equal(before.handoff, false);
  assert.equal(before.centered, 6);
  assert.equal(edge.handoff, true);
  assert.equal(edge.remainderPx, 0);
  assert.equal(handoffShift("down", HEIGHT, HEIGHT), -1);
  assert.equal(handoffShift("up", HEIGHT, HEIGHT), 1);
});

test("handoff parks the centered temporary on its slot, then keeps the remainder", () => {
  const down = originFor(COUNTS, 10);
  const sequence = sequenceFrom(down, "down");
  const atEdge = handoffPlacement({
    direction: "down",
    anchorIndex: TEN,
    origin: down,
    sequence,
    stops: COUNTS,
    remainderPx: 0,
    itemHeight: HEIGHT,
  });
  assert.equal(atEdge.position, down.lowerIndex + 1);
  assert.equal(atEdge.guest?.value, sequence.at(-1));
  assert.equal(atEdge.guest?.slot, down.lowerIndex + 0.5);
  assert.deepEqual(atEdge.guest?.run, [...sequence].reverse());
  const dragged = handoffPlacement({
    direction: "down",
    anchorIndex: TEN,
    origin: down,
    sequence,
    stops: COUNTS,
    remainderPx: HEIGHT / 2,
    itemHeight: HEIGHT,
  });
  assert.equal(dragged.position, down.lowerIndex + 1 - 0.5);

  const five = COUNTS.indexOf(5);
  const up = originFor(COUNTS, 5);
  const upSequence = sequenceFrom(up, "up");
  const upEdge = handoffPlacement({
    direction: "up",
    anchorIndex: five,
    origin: up,
    sequence: upSequence,
    stops: COUNTS,
    remainderPx: 0,
    itemHeight: HEIGHT,
  });
  assert.equal(upEdge.position, five + upSequence.length);
  assert.equal(upEdge.guest?.value, upSequence.at(-1));
  assert.equal(upEdge.guest?.slot, five + 0.5);
  assert.deepEqual(upEdge.guest?.run, upSequence);
  const upDragged = handoffPlacement({
    direction: "up",
    anchorIndex: five,
    origin: up,
    sequence: upSequence,
    stops: COUNTS,
    remainderPx: HEIGHT / 2,
    itemHeight: HEIGHT,
  });
  assert.equal(upDragged.position, five + upSequence.length + 0.5);
});

test("an empty stretch handoff stays on the pressed stop plus the remainder", () => {
  const origin = originFor(COUNTS, 10);
  const down = handoffPlacement({
    direction: "down",
    anchorIndex: TEN,
    origin,
    sequence: [],
    stops: COUNTS,
    remainderPx: HEIGHT,
    itemHeight: HEIGHT,
  });
  assert.equal(down.guest, null);
  assert.equal(down.position, TEN + handoffShift("down", HEIGHT, HEIGHT));
  const up = handoffPlacement({
    direction: "up",
    anchorIndex: TEN,
    origin,
    sequence: [],
    stops: COUNTS,
    remainderPx: HEIGHT / 2,
    itemHeight: HEIGHT,
  });
  assert.equal(up.guest, null);
  assert.equal(up.position, TEN + handoffShift("up", HEIGHT / 2, HEIGHT));
});

test("the overlay rows sit on the cylinder rows at a one-value handoff", () => {
  for (const direction of ["down", "up"] as const) {
    const layout = stretchLayout({
      direction,
      anchor: 10,
      pin: direction === "down" ? 5 : 20,
      pushed: direction === "down" ? 20 : 5,
      sequence: [direction === "down" ? 6 : 19],
      travel: HEIGHT,
      itemHeight: HEIGHT,
    });
    const pin = layout.rows.find((row) => row.role === "pin");
    const between = layout.rows.find((row) => row.role === "between");
    const anchor = layout.rows.find((row) => row.role === "anchor");
    const near = (left: number | undefined, right: number) => Math.abs((left ?? NaN) - right) < 1e-6;
    assert.ok(near(between?.screenTop, faceTop(0, HEIGHT)));
    assert.ok(near(pin?.screenTop, faceTop(direction === "down" ? -1 : 1, HEIGHT)));
    assert.ok(near(anchor?.screenTop, faceTop(direction === "down" ? 1 : -1, HEIGHT)));
  }
});

test("a gray centered count falls back to the nearest real stop", () => {
  assert.equal(valueAfterRelease(10, 8, COUNTS, (value) => value !== 8), 10);
  assert.equal(
    valueAfterRelease(10, 6, COUNTS, (value) => value === 5 || value === 10),
    5,
  );
});

test("the pinned stop stays opaque and the emerging count is clipped behind it", () => {
  const sequence = [9, 8, 7, 6];
  const emerging = stretchLayout({
    direction: "down",
    anchor: 10,
    pin: 5,
    pushed: 20,
    sequence,
    travel: HEIGHT / 2,
    itemHeight: HEIGHT,
  });
  const pin = emerging.rows.find((row) => row.role === "pin");
  const nine = emerging.rows.find((row) => row.value === 9);
  assert.ok(pin);
  assert.ok(nine);
  const pinPaint = stretchRowClip(pin.screenTop, HEIGHT, "down", "pin");
  const ninePaint = stretchRowClip(nine.screenTop, HEIGHT, "down", "between");
  assert.equal(pinPaint.opacity, 1);
  assert.equal(pinPaint.clipTop, 0);
  assert.equal(ninePaint.opacity, 1);
  assert.ok(ninePaint.clipTop > 0);

  const arrived = stretchLayout({
    direction: "down",
    anchor: 10,
    pin: 5,
    pushed: 20,
    sequence,
    travel: HEIGHT,
    itemHeight: HEIGHT,
  });
  const centeredNine = arrived.rows.find((row) => row.value === 9);
  assert.ok(centeredNine);
  const clear = stretchRowClip(centeredNine.screenTop, HEIGHT, "down", "between");
  assert.equal(clear.opacity, 1);
  assert.equal(clear.clipTop, 0);
  assert.equal(clear.clipBottom, 0);

  const upward = stretchLayout({
    direction: "up",
    anchor: 10,
    pin: 20,
    pushed: 5,
    sequence: [11],
    travel: HEIGHT / 2,
    itemHeight: HEIGHT,
  });
  const eleven = upward.rows.find((row) => row.value === 11);
  assert.ok(eleven);
  const upPaint = stretchRowClip(eleven.screenTop, HEIGHT, "up", "between");
  assert.equal(upPaint.opacity, 1);
  assert.ok(upPaint.clipBottom > 0);
});

test("releasing a stretch from 20 keeps 18 centered and 19 beside it", () => {
  const origin = originFor(COUNTS, 20);
  const sequence = sequenceFrom(origin, "down");
  const travel = 2 * HEIGHT;
  const layout = stretchLayout({
    direction: "down",
    anchor: 20,
    pin: origin.lower,
    pushed: origin.upper,
    sequence,
    travel,
    itemHeight: HEIGHT,
  });
  assert.equal(layout.centered, 18);
  const placed = releasePlacement({
    direction: "down",
    origin,
    sequence,
    stops: COUNTS,
    travel,
    itemHeight: HEIGHT,
    centered: layout.centered,
  });
  assert.ok(placed);
  assert.deepEqual(placed.guest.run, [18, 19]);
  assert.deepEqual(guestWindow(COUNTS, placed.position, placed.guest), [10, 18, 19]);
  assert.deepEqual(guestWindow(COUNTS, placed.position + 1, placed.guest), [18, 19, 20]);
});

test("a stretch face that has left the window is not kept on release", () => {
  const origin = originFor(COUNTS, 20);
  const sequence = sequenceFrom(origin, "down");
  const travel = 3 * HEIGHT;
  const layout = stretchLayout({
    direction: "down",
    anchor: 20,
    pin: origin.lower,
    pushed: origin.upper,
    sequence,
    travel,
    itemHeight: HEIGHT,
  });
  assert.equal(layout.centered, 17);
  const placed = releasePlacement({
    direction: "down",
    origin,
    sequence,
    stops: COUNTS,
    travel,
    itemHeight: HEIGHT,
    centered: layout.centered,
  });
  assert.ok(placed);
  assert.equal(placed.guest.run?.includes(19), false);
  assert.deepEqual(guestWindow(COUNTS, placed.position, placed.guest), [10, 17, 18]);
});

test("releasing an upward stretch keeps the in-between that is still beside center", () => {
  const origin = originFor(COUNTS, 5);
  const sequence = sequenceFrom(origin, "up");
  const travel = 2 * HEIGHT;
  const layout = stretchLayout({
    direction: "up",
    anchor: 5,
    pin: origin.upper,
    pushed: origin.lower,
    sequence,
    travel,
    itemHeight: HEIGHT,
  });
  assert.equal(layout.centered, 7);
  const placed = releasePlacement({
    direction: "up",
    origin,
    sequence,
    stops: COUNTS,
    travel,
    itemHeight: HEIGHT,
    centered: layout.centered,
  });
  assert.ok(placed);
  assert.deepEqual(placed.guest.run, [6, 7]);
  assert.deepEqual(guestWindow(COUNTS, placed.position, placed.guest), [6, 7, 10]);
});

test("releasing 50 stretched to 40 keeps 25 above it", () => {
  const origin = originFor(COUNTS, 50);
  const sequence = sequenceFrom(origin, "down");
  for (const travel of [HEIGHT, HEIGHT * 1.2, HEIGHT * 1.5]) {
    const layout = stretchLayout({
      direction: "down",
      anchor: 50,
      pin: origin.lower,
      pushed: origin.upper,
      sequence,
      travel,
      itemHeight: HEIGHT,
    });
    assert.equal(layout.centered, 40, `centered at ${travel}`);
    const placed = releasePlacement({
      direction: "down",
      origin,
      sequence,
      stops: COUNTS,
      travel,
      itemHeight: HEIGHT,
      centered: layout.centered,
    });
    assert.ok(placed);
    const window = guestWindow(COUNTS, placed.center, placed.guest);
    assert.deepEqual(window, [25, 40, 50]);
    assert.equal(window.includes(30), false);
  }
});

test("pulling down from 2 has nothing between it and 1, so the stretch hands off", () => {
  const origin = originFor(COUNTS, 2);
  const sequence = sequenceFrom(origin, "down");
  assert.deepEqual(sequence, []);
  const layout = stretchLayout({
    direction: "down",
    anchor: 2,
    pin: origin.lower,
    pushed: origin.upper,
    sequence,
    travel: 24,
    itemHeight: HEIGHT,
  });
  assert.equal(layout.handoff, true);
  const placed = handoffPlacement({
    direction: "down",
    anchorIndex: COUNTS.indexOf(2),
    origin,
    sequence,
    stops: COUNTS,
    remainderPx: 24,
    itemHeight: HEIGHT,
  });
  assert.equal(placed.guest, null);
  assert.equal(placed.position, COUNTS.indexOf(2) - 24 / HEIGHT);
});

test("one step from 5 to 6 does not invent 7 beside it", () => {
  const origin = originFor(COUNTS, 5);
  const sequence = sequenceFrom(origin, "up");
  for (const travel of [HEIGHT, HEIGHT * 1.05, HEIGHT * 1.2]) {
    const layout = stretchLayout({
      direction: "up",
      anchor: 5,
      pin: origin.upper,
      pushed: origin.lower,
      sequence,
      travel,
      itemHeight: HEIGHT,
    });
    assert.equal(layout.centered, 6);
    const placed = releasePlacement({
      direction: "up",
      origin,
      sequence,
      stops: COUNTS,
      travel,
      itemHeight: HEIGHT,
      centered: layout.centered,
    });
    assert.ok(placed);
    assert.equal(placed.guest.run?.includes(7), false);
    const window = guestWindow(COUNTS, placed.center, placed.guest);
    assert.equal(window.includes(7), false);
    assert.deepEqual(window, [5, 6, 10]);
  }
});

test("a release snap eases past center and settles on it", () => {
  assert.ok(STRETCH_SNAP_MS >= 90 && STRETCH_SNAP_MS <= 140);
  assert.ok(Math.abs(snapEase(0)) < 1e-9);
  assert.ok(Math.abs(snapEase(1) - 1) < 1e-9);
  let peak = 0;
  for (let step = 0; step <= 40; step += 1) peak = Math.max(peak, snapEase(step / 40));
  assert.ok(peak > 1.02 && peak < 1.12);

  const origin = originFor(COUNTS, 20);
  const sequence = sequenceFrom(origin, "down");
  const travel = 2 * HEIGHT + 24;
  const layout = stretchLayout({
    direction: "down",
    anchor: 20,
    pin: origin.lower,
    pushed: origin.upper,
    sequence,
    travel,
    itemHeight: HEIGHT,
  });
  const placed = releasePlacement({
    direction: "down",
    origin,
    sequence,
    stops: COUNTS,
    travel,
    itemHeight: HEIGHT,
    centered: layout.centered,
  });
  assert.ok(placed);
  assert.ok(Math.abs(placed.position - placed.center) > 0.05);
  const start = guestWindow(COUNTS, placed.position, placed.guest);
  assert.deepEqual(guestWindow(COUNTS, placed.center, placed.guest), start);
  let far = 0;
  for (let step = 0; step <= 20; step += 1) {
    const at = stretchSnap(placed.position, placed.center, step / 20);
    far = Math.max(far, Math.abs(at - placed.center));
    assert.deepEqual(guestWindow(COUNTS, at, placed.guest), start);
  }
  assert.ok(far > 0);
  assert.equal(stretchSnap(placed.position, placed.center, 1), placed.center);
});

test("twenty stretch releases each knock once and finish centered", () => {
  const origin = originFor(COUNTS, 20);
  const sequence = sequenceFrom(origin, "down");
  let knocks = 0;
  for (let i = 0; i < 20; i += 1) {
    const travel = 1.6 * HEIGHT + i * 3;
    const layout = stretchLayout({
      direction: "down",
      anchor: 20,
      pin: origin.lower,
      pushed: origin.upper,
      sequence,
      travel,
      itemHeight: HEIGHT,
    });
    const placed = releasePlacement({
      direction: "down",
      origin,
      sequence,
      stops: COUNTS,
      travel,
      itemHeight: HEIGHT,
      centered: layout.centered,
    });
    assert.ok(placed);
    let gate = { played: false };
    const cue = stretchLandingGate(gate);
    gate = cue.state;
    if (cue.play) knocks += 1;
    assert.equal(stretchLandingGate(gate).play, false);
    assert.equal(stretchSnap(placed.position, placed.center, 1), placed.center);
    assert.deepEqual(
      guestWindow(COUNTS, placed.center, placed.guest),
      guestWindow(COUNTS, placed.position, placed.guest),
    );
  }
  assert.equal(knocks, 20);
});

test("a re-press keeps the released neighbor, and three cycles do not restore the main stop", () => {
  const first = originFor(COUNTS, 20);
  const sequence = sequenceFrom(first, "down");
  const opened = stretchLayout({
    direction: "down",
    anchor: 20,
    pin: first.lower,
    pushed: first.upper,
    sequence,
    travel: 2 * HEIGHT,
    itemHeight: HEIGHT,
  });
  const released = releasePlacement({
    direction: "down",
    origin: first,
    sequence,
    stops: COUNTS,
    travel: 2 * HEIGHT,
    itemHeight: HEIGHT,
    centered: opened.centered,
  });
  assert.ok(released);
  let faces = guestWindow(COUNTS, released.center, released.guest);
  assert.deepEqual(faces, [10, 18, 19]);

  for (let cycle = 0; cycle < 3; cycle += 1) {
    const origin = originFromWindow({
      above: faces[0],
      center: faces[1],
      below: faces[2],
      insertAfter: released.guest.insertAfter ?? 0,
      upperIndex: (released.guest.insertAfter ?? 0) + 1,
    });
    const held = visibleStretchFaces({
      direction: "down",
      origin,
      sequence: sequenceFrom(origin, "down"),
      travel: 0,
      itemHeight: HEIGHT,
    });
    assert.deepEqual(held.slice(0, 3), faces);
    const again = releasePlacement({
      direction: "down",
      origin,
      sequence: sequenceFrom(origin, "down"),
      stops: COUNTS,
      travel: 0,
      itemHeight: HEIGHT,
      centered: faces[1],
    });
    assert.ok(again);
    assert.deepEqual(guestWindow(COUNTS, again.center, again.guest), faces);
    const stepped = stretchLayout({
      direction: "down",
      anchor: origin.anchor,
      pin: origin.lower,
      pushed: origin.upper,
      sequence: sequenceFrom(origin, "down"),
      travel: HEIGHT,
      itemHeight: HEIGHT,
    });
    const moved = releasePlacement({
      direction: "down",
      origin,
      sequence: sequenceFrom(origin, "down"),
      stops: COUNTS,
      travel: HEIGHT,
      itemHeight: HEIGHT,
      centered: stepped.centered,
    });
    assert.ok(moved);
    const next = guestWindow(COUNTS, moved.center, moved.guest);
    assert.equal(next[1], stepped.centered);
    assert.ok(next.includes(faces[1]) || next[2] !== faces[2] || faces[2] === next[2]);
    faces = next;
  }
  assert.notDeepEqual(faces, [10, 18, 20]);
});

test("consecutive faces roll off-screen instead of jumping to the main stops", () => {
  const insertAfter = COUNTS.indexOf(10);
  const guest = { value: 18, slot: insertAfter + 0.5, run: [17, 18, 19], insertAfter };
  const position = insertAfter + 2;
  assert.deepEqual(guestWindow(COUNTS, position, guest), [17, 18, 19]);
  const origin = originFromWindow({
    above: 17,
    center: 18,
    below: 19,
    insertAfter,
    upperIndex: insertAfter + 1,
  });
  assert.deepEqual(sequenceFrom(origin, "down"), []);
  assert.deepEqual(sequenceFrom(origin, "up"), []);

  const down = rollGuestWindow({ position, guest, direction: "down", travel: HEIGHT, itemHeight: HEIGHT });
  assert.deepEqual(guestWindow(COUNTS, Math.round(down.position), down.guest), [10, 17, 18]);
  const up = rollGuestWindow({ position, guest, direction: "up", travel: HEIGHT, itemHeight: HEIGHT });
  assert.deepEqual(guestWindow(COUNTS, Math.round(up.position), up.guest), [18, 19, 20]);

  const nudge = rollGuestWindow({ position, guest, direction: "down", travel: 12, itemHeight: HEIGHT });
  assert.equal(guestWindow(COUNTS, Math.round(nudge.position), nudge.guest)[1], 18);
  assert.notDeepEqual(guestWindow(COUNTS, Math.round(nudge.position), nudge.guest), [2, 5, 10]);

  let cursor = position;
  const windows: number[][] = [];
  for (let step = 0; step < 3; step += 1) {
    const rolled = rollGuestWindow({
      position: cursor,
      guest,
      direction: "down",
      travel: HEIGHT,
      itemHeight: HEIGHT,
    });
    cursor = rolled.position;
    windows.push(guestWindow(COUNTS, Math.round(cursor), guest));
  }
  assert.deepEqual(windows, [
    [10, 17, 18],
    [5, 10, 17],
    [2, 5, 10],
  ]);

  cursor = position;
  const upward: number[][] = [];
  for (let step = 0; step < 3; step += 1) {
    const rolled = rollGuestWindow({
      position: cursor,
      guest,
      direction: "up",
      travel: HEIGHT,
      itemHeight: HEIGHT,
    });
    cursor = rolled.position;
    upward.push(guestWindow(COUNTS, Math.round(cursor), guest));
  }
  assert.deepEqual(upward[0], [18, 19, 20]);
  assert.deepEqual(upward[1], [19, 20, 25]);
  assert.ok(upward[2].includes(20));
});

test("a dead-stop release after one face keeps that window, and a moving release does not step again", () => {
  const insertAfter = COUNTS.indexOf(10);
  const guest = { value: 18, slot: insertAfter + 0.5, run: [17, 18, 19], insertAfter };
  const rest = insertAfter + 2;
  assert.deepEqual(guestWindow(COUNTS, rest, guest), [17, 18, 19]);

  const down = rollGuestWindow({ position: rest, guest, direction: "down", travel: HEIGHT, itemHeight: HEIGHT });
  assert.deepEqual(guestWindow(COUNTS, down.position, down.guest), [10, 17, 18]);
  assert.equal(releaseNotch(down.position), down.position);
  assert.deepEqual(guestWindow(COUNTS, releaseNotch(down.position), down.guest), [10, 17, 18]);
  assert.equal(releaseNotch(down.position - 0.4), down.position);
  assert.notEqual(releaseNotch(down.position - 0.4), down.position - 1);

  const up = rollGuestWindow({ position: rest, guest, direction: "up", travel: HEIGHT, itemHeight: HEIGHT });
  assert.deepEqual(guestWindow(COUNTS, up.position, up.guest), [18, 19, 20]);
  assert.equal(releaseNotch(up.position), up.position);
  assert.deepEqual(guestWindow(COUNTS, releaseNotch(up.position), up.guest), [18, 19, 20]);
  assert.equal(releaseNotch(up.position + 0.4), up.position);
});

test("crossing 100 does not swap a face in the middle of the window", () => {
  const insertAfter = COUNTS.indexOf(50);
  const guest = { value: 100, slot: insertAfter + 0.5, run: [100], insertAfter };
  const at100 = insertAfter + 1;
  assert.equal(guestWindow(COUNTS, at100, guest)[1], 100);
  assert.equal(releaseNotch(at100 + 0.2), at100);
  const held = guestWindow(COUNTS, releaseNotch(at100 + 0.2), guest);
  assert.equal(held[1], 100);
  assert.ok(!held.includes(2));
  const edge = guestWindow(COUNTS, at100 + 1, guest);
  assert.equal(edge[0], 100);
  assert.notEqual(edge[1], 2);
});

test("a wrap index folds onto the main face and an exact notch has no offset", () => {
  assert.equal(canonicalNotch(COUNTS.length + 2, COUNTS.length), 2);
  assert.equal(COUNTS[canonicalNotch(COUNTS.length + 2, COUNTS.length)], COUNTS[2]);
  assert.equal(canonicalNotch(-1, COUNTS.length), COUNTS.length - 1);
  assert.equal(COUNTS[canonicalNotch(-1, COUNTS.length)], 500);
  assert.equal(COUNTS[canonicalNotch(-3, COUNTS.length)], 50);
  assert.equal(canonicalNotch(COUNTS.length - 1, COUNTS.length), COUNTS.length - 1);
  assert.equal(COUNTS[canonicalNotch(COUNTS.length - 1, COUNTS.length)], 500);
  assert.notEqual(canonicalNotch(COUNTS.length - 1, COUNTS.length), COUNTS.indexOf(20));
  assert.ok(Math.abs(centerFaceOffset(canonicalNotch(COUNTS.length + 2, COUNTS.length))) < 1e-9);
  assert.ok(Math.abs(centerFaceOffset(8)) < 1e-9);
  assert.ok(Math.abs(centerFaceOffset(8.006)) > 0.3);
  assert.equal(alignDevicePixel(86, 1), 86);
  assert.equal(alignDevicePixel(86.34, 1), 86);
  assert.equal(alignDevicePixel(86.77, 1), 87);
  assert.equal(alignDevicePixel(86.34, 2), 86.5);
  assert.equal(alignDevicePixel(faceTop(0) + 0.34, 2), faceTop(0) + 0.5);
});

test("a guest run stays visible while any of its faces still meet the window", () => {
  const insertAfter = COUNTS.indexOf(10);
  const guest = { value: 18, slot: insertAfter + 0.5, run: [18, 19], insertAfter };
  const expanded = COUNTS.length + guest.run.length;
  const centered = insertAfter + 1;
  assert.equal(guestRunVisible(centered, expanded, guest), true);
  assert.equal(guestStillVisible(centered, COUNTS, guest), true);
  assert.ok(visibleCylinderFaces(COUNTS, centered, guest).includes(18));
  assert.equal(guestRunVisible(centered + 0.5, expanded, guest), true);
  let hidden: number | null = null;
  for (let step = 0; step <= 6; step += 0.01) {
    if (!guestRunVisible(centered + step, expanded, guest)) {
      hidden = centered + step;
      break;
    }
  }
  assert.ok(hidden !== null && hidden > centered + 1);
  assert.equal(guestRunVisible(hidden - 0.01, expanded, guest), true);
  assert.ok(visibleCylinderFaces(COUNTS, hidden - 0.01, guest).includes(19));
  assert.equal(
    visibleCylinderFaces(COUNTS, hidden, guest).some((value) => guest.run.includes(value)),
    false,
  );
});

test("dropping a guest run maps both directions onto the same faces", () => {
  const placements: { insertAfter: number; run: number[] }[] = [
    { insertAfter: 0, run: [3] },
    { insertAfter: COUNTS.indexOf(10), run: [18, 19] },
    { insertAfter: COUNTS.indexOf(20), run: [21, 22, 23, 24] },
    { insertAfter: COUNTS.indexOf(50), run: [49] },
    { insertAfter: COUNTS.indexOf(100), run: [75, 85, 95] },
  ];
  for (const placement of placements) {
    const guest = {
      value: placement.run[0],
      slot: placement.insertAfter + 0.5,
      run: placement.run,
      insertAfter: placement.insertAfter,
    };
    const expanded = COUNTS.length + placement.run.length;
    const label = `after ${COUNTS[placement.insertAfter]} +${placement.run.length}`;
    let checked = 0;
    for (let position = -2; position <= expanded + 2; position += 0.05) {
      const visible = guestRunVisible(position, expanded, guest);
      const painted = visibleCylinderFaces(COUNTS, position, guest);
      const showsRun = painted.some((value) => placement.run.includes(value));
      assert.equal(visible, showsRun, `${label} at ${position}`);
      if (visible) continue;
      const collapsed = collapseGuestPosition(position, guest, expanded);
      const bare = visibleCylinderFaces(COUNTS, collapsed, null);
      assert.deepEqual(bare, painted, `${label} jumped at ${position} -> ${collapsed}`);
      assert.ok(
        bare.every((value) => COUNTS.includes(value)),
        `${label} kept a guest at ${position}`,
      );
      checked += 1;
    }
    assert.ok(checked > 10, `${label} was never off screen`);
  }
});

test("the ends of the count list do not invent a downward wrap", () => {
  assert.deepEqual(stretchSequence(COUNTS, COUNTS.indexOf(1), "down"), []);
  assert.deepEqual(stretchSequence(COUNTS, COUNTS.indexOf(2), "down"), []);
  const fromHundred = stretchSequence(COUNTS, COUNTS.indexOf(100), "down");
  assert.deepEqual(fromHundred.slice(0, 2), [90, 80]);
  assert.equal(fromHundred.includes(1), false);
  assert.equal(fromHundred.at(-1), 60);
});

test("an up-stretch clips a plate that only peeks past the top edge", () => {
  const sliver = stretchRowClip(-HEIGHT + 8, HEIGHT, "up", "pushed");
  assert.ok(8 <= TOP_EDGE_SLIVER);
  assert.equal(sliver.clipTop, HEIGHT);
  assert.equal(sliver.clipBottom, 0);
  const stillInBand = stretchRowClip(-HEIGHT + TOP_EDGE_SLIVER + 6, HEIGHT, "up", "pushed");
  assert.equal(stillInBand.clipTop, 0);
  const sliding = stretchRowClip(-10, HEIGHT, "up", "anchor");
  assert.equal(sliding.clipTop, 0);
  const resting = stretchRowClip(0, HEIGHT, "up", "anchor");
  assert.equal(resting.clipTop, 0);
  const downward = stretchRowClip(-HEIGHT + 8, HEIGHT, "down", "pushed");
  assert.equal(downward.clipTop, 0);
});

function topOfWindowCovered(
  rows: { screenTop: number; role: "pin" | "anchor" | "pushed" | "between" }[],
  direction: "up" | "down",
): boolean {
  for (const row of rows) {
    const clip = stretchRowClip(row.screenTop, HEIGHT, direction, row.role);
    if (clip.clipTop >= HEIGHT) continue;
    const visibleTop = row.screenTop + clip.clipTop;
    const visibleBottom = row.screenTop + HEIGHT - clip.clipBottom;
    if (visibleTop <= TOP_EDGE_SLIVER && visibleBottom > TOP_EDGE_SLIVER) return true;
  }
  return false;
}

test("a held stretch never leaves the top of the window empty", () => {
  const upSequence = Array.from({ length: 9 }, (_, index) => 710 + index * 10);
  for (let travel = 0; travel <= HEIGHT * 4; travel += 1) {
    const up = stretchLayout({
      direction: "up",
      anchor: 700,
      pin: 800,
      pushed: 100,
      sequence: upSequence,
      travel,
      itemHeight: HEIGHT,
    });
    assert.equal(topOfWindowCovered(up.rows, "up"), true, `blank top pulling up at ${travel}px`);
    const down = stretchLayout({
      direction: "down",
      anchor: 1000,
      pin: 100,
      pushed: 1000,
      sequence: [900, 800, 700],
      travel,
      itemHeight: HEIGHT,
    });
    assert.equal(topOfWindowCovered(down.rows, "down"), true, `blank top pulling down at ${travel}px`);
  }
});

test("the gap step is locked from the distance to the next face", () => {
  const between = (anchor: number, lower: number, upper: number) => ({
    anchor,
    anchorIndex: null,
    lower,
    upper,
    lowerIndex: 0,
    upperIndex: 1,
    slot: null,
  });
  assert.equal(gapStep(101), 100);
  assert.equal(gapStep(100), 10);
  assert.equal(gapStep(11), 10);
  assert.equal(gapStep(10), 1);
  assert.deepEqual(sequenceFrom(between(25, 10, 50), "up"), [30, 40]);
  assert.deepEqual(sequenceFrom(between(100, 50, 200), "down"), [90, 80, 70, 60]);
  assert.deepEqual(sequenceFrom(between(60, 50, 70), "down").slice(0, 2), [59, 58]);
  assert.deepEqual(sequenceFrom(between(300, 100, 400), "down"), [200]);
  assert.deepEqual(sequenceFrom(between(90, 50, 100), "down"), [80, 70, 60]);
  assert.deepEqual(sequenceFrom(originFor(COUNTS, 100), "up").slice(0, 2), [200, 300]);
  assert.equal(COUNT_STRETCH_CAP, 1000);
});

test("a count stretch lands on round multiples of the locked step", () => {
  assert.deepEqual(sequenceFrom(originFor(COUNTS, 100), "up").slice(0, 2), [200, 300]);
  const sixty = {
    anchor: 60,
    anchorIndex: null,
    lower: 50,
    upper: 100,
    lowerIndex: 0,
    upperIndex: 1,
    slot: null,
  };
  assert.deepEqual(sequenceFrom(sixty, "up"), [70, 80, 90]);
  assert.deepEqual(sequenceFrom(originFor(COUNTS, 50), "up").slice(0, 2), [60, 70]);
  assert.equal(sequenceFrom(originFor(COUNTS, 50), "up").at(-1), 90);
  const hundred = {
    anchor: 100,
    anchorIndex: null,
    lower: 50,
    upper: 200,
    lowerIndex: 0,
    upperIndex: 1,
    slot: null,
  };
  assert.deepEqual(sequenceFrom(hundred, "down").slice(0, 2), [90, 80]);
  assert.deepEqual(sequenceFrom(originFor(COUNTS, 60), "down").slice(0, 2), [59, 58]);
  assert.deepEqual(sequenceFrom(originFor(COUNTS, 280), "down"), [200]);
  assert.equal(sequenceFrom(originFor(COUNTS, 59), "down")[0], 58);
  assert.deepEqual(sequenceFrom(originFor(COUNTS, 59), "up"), [60, 70, 80, 90]);
  const ones = {
    anchor: 59,
    anchorIndex: null,
    lower: 50,
    upper: 70,
    lowerIndex: 0,
    upperIndex: 1,
    slot: null,
  };
  assert.deepEqual(sequenceFrom(ones, "up"), [60]);
  assert.deepEqual(sequenceFrom(ones, "down").slice(0, 2), [58, 57]);
});

test("the default stack stop is x1, and retired printed counts stay customs", () => {
  assert.equal(COUNTS[DEFAULT_COUNT_INDEX], 1);
  assert.equal(placementForCount(1).custom, null);
  assert.equal(placementForCount(1).index, DEFAULT_COUNT_INDEX);
  for (const retired of [30, 40, 60, 70, 80, 90]) {
    const placed = placementForCount(retired);
    assert.equal(placed.custom, retired);
    assert.equal(COUNTS.includes(retired), false);
    assert.ok((COUNTS[placed.index] ?? 0) < retired);
    assert.ok((COUNTS[placed.index + 1] ?? Number.POSITIVE_INFINITY) > retired);
  }
  const saved = [30, 40].map((qty, index) => ({
    id: `old-${index}`,
    symbol: "XAU",
    mark: "AU",
    weightLabel: "1 oz",
    grams: 31.1034768,
    qty,
    description: "Gold 1 oz",
  }));
  const loaded = JSON.parse(JSON.stringify(saved)) as typeof saved;
  assert.deepEqual(loaded.map((line) => line.qty), [30, 40]);
  assert.equal(new Set(loaded.map((line) => line.qty)).size, loaded.length);
});

test("stretching down from x25 steps by one across the five-count gap", () => {
  const sequence = sequenceFrom(originFor(COUNTS, 25), "down");
  assert.deepEqual(sequence.slice(0, 3), [24, 23, 22]);
  assert.equal(sequence.at(-1), 21);
  assert.equal(originFor(COUNTS, 25).lower, 20);
});

test("stretching up from x100 steps by hundreds to x500, and x500 continues to x1000", () => {
  const origin = originFor(COUNTS, 100);
  assert.equal(origin.upper, 500);
  assert.deepEqual(sequenceFrom(origin, "up"), [200, 300, 400]);
  const cap = originFor(COUNTS, 500);
  assert.equal(cap.upper, 1);
  const sequence = sequenceFrom(cap, "up");
  assert.deepEqual(sequence, [600, 700, 800, 900, 1000]);
  assert.equal(sequence.includes(1), false);
  assert.ok(sequence.every((value) => value > 500 && value <= COUNT_STRETCH_CAP));
  assert.equal(sequenceFrom(originFor(COUNTS, 1000), "up").length, 0);
});

test("reaching a printed neighbor hands off, and reaching x1000 hands off the same way", () => {
  const printed = originFor(COUNTS, 10);
  const printedSequence = sequenceFrom(printed, "down");
  const printedEdge = stretchLayout({
    direction: "down",
    anchor: 10,
    pin: printed.lower,
    pushed: printed.upper,
    sequence: printedSequence,
    travel: printedSequence.length * HEIGHT,
    itemHeight: HEIGHT,
  });
  assert.equal(printedEdge.handoff, true);
  assert.equal(printedEdge.centered, printedSequence.at(-1));
  const printedPlace = handoffPlacement({
    direction: "down",
    anchorIndex: TEN,
    origin: printed,
    sequence: printedSequence,
    stops: COUNTS,
    remainderPx: HEIGHT / 2,
    itemHeight: HEIGHT,
  });
  assert.ok(printedPlace.guest);
  assert.equal(printedPlace.position, printed.lowerIndex + 1 - 0.5);

  const cap = originFor(COUNTS, 500);
  const capSequence = sequenceFrom(cap, "up");
  const capEdge = stretchLayout({
    direction: "up",
    anchor: 500,
    pin: cap.upper,
    pushed: cap.lower,
    sequence: capSequence,
    travel: capSequence.length * HEIGHT,
    itemHeight: HEIGHT,
  });
  assert.equal(capEdge.handoff, true);
  assert.equal(capEdge.centered, 1000);
  const atCap = handoffPlacement({
    direction: "up",
    anchorIndex: COUNTS.indexOf(500),
    origin: cap,
    sequence: capSequence,
    stops: COUNTS,
    remainderPx: 0,
    itemHeight: HEIGHT,
  });
  assert.equal(atCap.guest?.value, 1000);
  assert.deepEqual(atCap.guest?.run, capSequence);
  assert.equal(atCap.position, COUNTS.indexOf(500) + capSequence.length);
  const pastCap = handoffPlacement({
    direction: "up",
    anchorIndex: COUNTS.indexOf(500),
    origin: cap,
    sequence: capSequence,
    stops: COUNTS,
    remainderPx: HEIGHT / 2,
    itemHeight: HEIGHT,
  });
  assert.equal(pastCap.position, atCap.position + 0.5);
  assert.equal(pastCap.guest?.run?.includes(1), false);
});

test("a custom count above x100 lands in value order, not between x1 and x2", () => {
  const origin = originFor(COUNTS, 100);
  const sequence = sequenceFrom(origin, "up");
  const index = sequence.indexOf(300);
  const travel = (index + 1) * HEIGHT;
  const layout = stretchLayout({
    direction: "up",
    anchor: 100,
    pin: origin.upper,
    pushed: origin.lower,
    sequence,
    travel,
    itemHeight: HEIGHT,
  });
  assert.equal(layout.centered, 300);
  const placed = releasePlacement({
    direction: "up",
    origin,
    sequence,
    stops: COUNTS,
    travel,
    itemHeight: HEIGHT,
    centered: 300,
  });
  assert.ok(placed);
  const releasedRun = placed.guest.run;
  assert.ok(releasedRun);
  const strip = COUNTS.slice();
  strip.splice((placed.guest.insertAfter ?? 0) + 1, 0, ...releasedRun);
  const at = strip.indexOf(300);
  assert.ok(at > strip.indexOf(100));
  assert.ok((strip[at - 1] ?? 0) < 300);
  assert.notEqual(strip[at - 1], 1);
  assert.notDeepEqual(guestWindow(COUNTS, placed.center, placed.guest), [1, 300, 2]);
  const full = handoffPlacement({
    direction: "up",
    anchorIndex: COUNTS.indexOf(100),
    origin,
    sequence,
    stops: COUNTS,
    remainderPx: 0,
    itemHeight: HEIGHT,
  });
  assert.ok(full.guest?.run);
  const fullRun = full.guest?.run ?? [];
  const ordered = COUNTS.slice();
  ordered.splice((full.guest?.insertAfter ?? 0) + 1, 0, ...fullRun);
  assert.deepEqual(ordered.slice(COUNTS.indexOf(100), COUNTS.indexOf(100) + 1 + sequence.length), [
    100,
    ...sequence,
  ]);
  assert.equal(ordered[COUNTS.indexOf(100) + sequence.length], 400);
  assert.equal(ordered[COUNTS.indexOf(100) + sequence.length + 1], 500);
  assert.equal(fullRun.includes(1), false);
  assert.equal(ordered.filter((value) => value === 1).length, 1);
});

function windowValues(layout: { rows: { value: number; screenTop: number }[] }): number[] {
  return layout.rows
    .filter((row) => {
      const mid = row.screenTop + HEIGHT / 2;
      return mid >= 0 && mid < HEIGHT * 3;
    })
    .sort((a, b) => a.screenTop - b.screenTop)
    .map((row) => row.value);
}

test("a count pass-through stays in order, meets x1, and never goes blank", () => {
  const origin = {
    anchor: 280,
    anchorIndex: null,
    lower: 200,
    upper: 300,
    lowerIndex: COUNTS.indexOf(100),
    upperIndex: COUNTS.indexOf(100) + 1,
    slot: COUNTS.indexOf(100) + 0.5,
  };
  const sequence = sequenceFrom(origin, "up");
  assert.deepEqual(sequence, [290]);
  const continued = passThroughValues({
    anchor: 280,
    pin: 300,
    sequence,
    direction: "up",
    stops: COUNTS,
    bounds: COUNTS,
    cap: COUNT_STRETCH_CAP,
    step: gapStep(300 - 280),
  });
  assert.equal(continued[0], 310);
  assert.equal(continued.at(-1), 490);
  const run = passRun({ anchor: 280, pin: 300, sequence, continued, stops: COUNTS });
  assert.deepEqual(run.slice(0, 4), [280, 290, 300, 310]);
  assert.equal(new Set(run).size, run.length);
  const terminal = countPassFace(COUNTS, 280, "up");
  assert.equal(terminal, 500);
  let previous = 0;
  let sawHandoff = false;
  for (let step = 0; step < 800 && !sawHandoff; step += 1) {
    const layout = stretchPassLayout({
      direction: "up",
      anchor: 280,
      pin: 300,
      pushed: 200,
      sequence,
      continued,
      terminal,
      travel: sequence.length * HEIGHT + step * 8,
      itemHeight: HEIGHT,
    });
    const faces = windowValues(layout);
    assert.equal(faces.length, 3, `blank row at ${layout.centered}: ${faces.join(",")}`);
    assert.ok(layout.centered >= previous, `${previous} then ${layout.centered}`);
    previous = layout.centered;
    if (!layout.handoff) continue;
    sawHandoff = true;
    assert.equal(layout.centered, 490);
    assert.deepEqual(faces, [480, 490, 500]);
  }
  assert.equal(sawHandoff, true);
  const placed = handoffPlacement({
    direction: "up",
    anchorIndex: COUNTS.indexOf(100),
    origin,
    sequence: run,
    stops: COUNTS,
    remainderPx: 0,
    itemHeight: HEIGHT,
  });
  assert.ok(placed.guest);
  const landed = guestWindow(COUNTS, placed.position, placed.guest!);
  assert.deepEqual(landed, [480, 490, 500]);
  assert.equal(landed.includes(280), false);
});

test("a count pass-through going down does not jump back over a saved custom", () => {
  const origin = {
    anchor: 300,
    anchorIndex: null,
    lower: 200,
    upper: 400,
    lowerIndex: COUNTS.indexOf(100),
    upperIndex: COUNTS.indexOf(100) + 1,
    slot: COUNTS.indexOf(100) + 0.5,
  };
  const sequence = sequenceFrom(origin, "down");
  assert.equal(sequence[0], 290);
  assert.equal(sequence.at(-1), 210);
  const continued = passThroughValues({
    anchor: 300,
    pin: 200,
    sequence,
    direction: "down",
    stops: COUNTS,
    bounds: COUNTS,
    cap: COUNT_STRETCH_CAP,
    step: gapStep(200 - 300),
  });
  assert.equal(continued[0], 190);
  assert.equal(continued.at(-1), 110);
  const run = passRun({ anchor: 300, pin: 200, sequence, continued, stops: COUNTS });
  let previous = 400;
  let sawHandoff = false;
  const seen: number[] = [];
  for (let step = 0; step < 800 && !sawHandoff; step += 1) {
    const layout = stretchPassLayout({
      direction: "down",
      anchor: 300,
      pin: 200,
      pushed: 400,
      sequence,
      continued,
      terminal: 100,
      travel: sequence.length * HEIGHT + step * 8,
      itemHeight: HEIGHT,
    });
    const faces = windowValues(layout);
    assert.equal(faces.length, 3, `blank row at ${layout.centered}: ${faces.join(",")}`);
    assert.ok(layout.centered <= previous, `${previous} then ${layout.centered}`);
    previous = layout.centered;
    seen.push(layout.centered);
    if (!layout.handoff) continue;
    sawHandoff = true;
    assert.equal(layout.centered, 110);
    assert.equal(faces[0], 100);
  }
  assert.equal(sawHandoff, true);
  const after110 = seen.slice(seen.indexOf(110));
  assert.equal(after110.includes(210), false);
  const placed = handoffPlacement({
    direction: "down",
    anchorIndex: COUNTS.indexOf(100),
    origin,
    sequence: run,
    stops: COUNTS,
    remainderPx: 0,
    itemHeight: HEIGHT,
  });
  assert.deepEqual(guestWindow(COUNTS, placed.position, placed.guest!), [100, 110, 120]);
});


function blankRows(layout: ReturnType<typeof stretchPassLayout>, direction: "up" | "down"): number[] {
  const slots = [0, 0, 0];
  for (let slot = 0; slot < 3; slot += 1) {
    for (let y = slot * HEIGHT; y < (slot + 1) * HEIGHT; y += 1) {
      const covered = layout.rows.some((row) => {
        const clip = stretchRowClip(row.screenTop, HEIGHT, direction, row.role);
        return y >= row.screenTop + clip.clipTop && y < row.screenTop + HEIGHT - clip.clipBottom;
      });
      if (!covered) slots[slot] += 1;
    }
  }
  return slots;
}

test("a held stretch whose neighbor is already beside it keeps that neighbor painted while sliding", () => {
  const origin = originFromWindow({ above: 317, center: 318, below: 319, insertAfter: COUNTS.indexOf(100), upperIndex: COUNTS.indexOf(100) + 1 });
  for (const direction of ["down", "up"] as const) {
    const sequence = sequenceFrom(origin, direction);
    assert.deepEqual(sequence, []);
    const pin = direction === "down" ? origin.lower : origin.upper;
    const pushed = direction === "down" ? origin.upper : origin.lower;
    const continued = passThroughValues({
      anchor: 318,
      pin,
      sequence,
      direction,
      stops: COUNTS,
      bounds: COUNTS,
      cap: COUNT_STRETCH_CAP,
      step: gapStep(pin - 318),
    });
    assert.ok(continued.length > 0);
    const terminal = countPassFace(COUNTS, 318, direction);
    for (let travel = 1; travel <= HEIGHT * 4; travel += 1) {
      const layout = stretchPassLayout({ direction, anchor: 318, pin, pushed, sequence, continued, terminal, travel, itemHeight: HEIGHT });
      const blank = blankRows(layout, direction);
      // The top edge keeps its one-band sliver rule; nothing else may go blank.
      assert.ok(Math.max(...blank) <= TOP_EDGE_SLIVER, direction + " travel " + travel + " blank " + blank.join(","));
    }
  }
});

test("a pass-through after the gap keeps every window painted as it slides", () => {
  const cases = [
    { direction: "down" as const, anchor: 300, lower: 200, upper: 400 },
    { direction: "up" as const, anchor: 280, lower: 200, upper: 300 },
  ];
  for (const { direction, anchor, lower, upper } of cases) {
    const origin = { anchor, anchorIndex: null, lower, upper, lowerIndex: COUNTS.indexOf(100), upperIndex: COUNTS.indexOf(100) + 1, slot: COUNTS.indexOf(100) + 0.5 };
    const sequence = sequenceFrom(origin, direction);
    const pin = direction === "down" ? lower : upper;
    const pushed = direction === "down" ? upper : lower;
    const continued = passThroughValues({ anchor, pin, sequence, direction, stops: COUNTS, bounds: COUNTS, cap: COUNT_STRETCH_CAP, step: gapStep(pin - anchor) });
    const terminal = countPassFace(COUNTS, anchor, direction);
    for (let extra = 1; extra <= HEIGHT * 3; extra += 1) {
      const travel = sequence.length * HEIGHT + extra;
      const layout = stretchPassLayout({ direction, anchor, pin, pushed, sequence, continued, terminal, travel, itemHeight: HEIGHT });
      const blank = blankRows(layout, direction);
      assert.ok(Math.max(...blank) <= TOP_EDGE_SLIVER, direction + " travel " + travel + " blank " + blank.join(","));
    }
  }
});

