import assert from "node:assert/strict";
import test from "node:test";

import { REEL_ITEM_HEIGHT } from "@/lib/metals";
import { paintReelWindow, reelWindowRows, type ReelWindowItem } from "@/lib/reel-window";
import { alignDevicePixel, faceTop } from "@/lib/stretch";

const FACES: ReelWindowItem[] = ["×1", "×2", "×5", "×10", "×20", "×25", "×50", "×100", "×500"].map(
  (mark) => ({ mark, detail: "count" }),
);

function renderPath(shown: number, items: ReelWindowItem[], dpr = 1) {
  const count = items.length;
  const base = Math.floor(shown);
  const fraction = shown - base;
  return [-2, -1, 0, 1, 2, 3].flatMap((offset) => {
    const index = ((base + offset) % count + count) % count;
    const item = items[index];
    if (!item) return [];
    return [
      {
        offset,
        index,
        mark: item.mark,
        detail: item.detail,
        y: alignDevicePixel(faceTop(offset - fraction, REEL_ITEM_HEIGHT), dpr),
      },
    ];
  });
}

test("the direct paint matches the render on both sides of a stop, including below zero", () => {
  const stops = [0, 0.001, -0.001, 0.2, 0.95, 1, -0.05, -0.5, -1, -1.2, -2.05, 3.2, 4, 8.999];
  for (const shown of stops) {
    const painted = reelWindowRows({ shown, items: FACES, devicePixelRatio: 2.625 });
    const rendered = renderPath(shown, FACES, 2.625);
    assert.equal(painted.length, rendered.length, `rows at ${shown}`);
    for (let i = 0; i < painted.length; i += 1) {
      assert.equal(painted[i].offset, rendered[i].offset);
      assert.equal(painted[i].index, rendered[i].index, `face at ${shown} offset ${painted[i].offset}`);
      assert.equal(painted[i].mark, rendered[i].mark);
      assert.equal(painted[i].y, rendered[i].y, `y at ${shown} offset ${painted[i].offset}`);
    }
  }
});

test("a downward step off a stop slides the centered face with the finger", () => {
  for (const start of [0, 1, 4, -1, -2]) {
    const before = reelWindowRows({ shown: start, items: FACES });
    const after = reelWindowRows({ shown: start - 10 / REEL_ITEM_HEIGHT, items: FACES });
    const centered = before.find((row) => row.offset === 0);
    const moved = after.find((row) => row.index === centered?.index);
    assert.ok(centered && moved, `missing face at ${start}`);
    assert.equal(moved.mark, centered.mark);
    assert.ok(moved.y > centered.y, `${centered.mark} at ${start} went to ${moved.y}`);
    assert.ok(Math.abs(moved.y - (centered.y + 10)) < 20, `${centered.mark} jumped to ${moved.y}`);
  }
  const before = reelWindowRows({ shown: 0, items: FACES });
  const after = reelWindowRows({ shown: 10 / REEL_ITEM_HEIGHT, items: FACES });
  const centered = before.find((row) => row.offset === 0);
  const moved = after.find((row) => row.index === centered?.index);
  assert.ok(centered && moved);
  assert.ok(moved.y < centered.y, `upward drag went to ${moved?.y}`);
  assert.equal(moved.mark, "×1");
});

test("painting the slots reassigns the face when the floor changes", () => {
  const slots = new Map<number, FakeSymbol>();
  for (const offset of [-2, -1, 0, 1, 2, 3]) slots.set(offset, fakeSymbol(offset));
  const viewport = {
    querySelector(selector: string) {
      const match = /data-offset="(-?\d+)"/.exec(selector);
      return match ? slots.get(Number(match[1])) ?? null : null;
    },
  };
  paintReelWindow(viewport, { shown: 0, items: FACES });
  const center = slots.get(0);
  assert.equal(center?.querySelector(".symbol-mark")?.textContent, "×1");
  const atRest = /,\s*(-?[\d.]+)px/.exec(center?.style.transform ?? "");
  assert.ok(atRest && Math.abs(Number(atRest[1]) - 86) < 1);

  paintReelWindow(viewport, { shown: -10 / REEL_ITEM_HEIGHT, items: FACES });
  const still = [...slots.values()].find((slot) => slot.querySelector(".symbol-mark")?.textContent === "×1");
  const y = Number(/,\s*(-?[\d.]+)px/.exec(still?.style.transform ?? "")?.[1]);
  assert.ok(y > 90 && y < 110, `×1 painted at ${y}`);
  assert.equal(slots.get(0)?.querySelector(".symbol-mark")?.textContent, "×500");
});

type FakeSymbol = {
  style: { transform: string; filter: string };
  textContent: string | null;
  querySelector(selector: string): FakeSymbol | null;
};

function fakeSymbol(offset: number): FakeSymbol {
  const mark: FakeSymbol = { style: { transform: "", filter: "" }, textContent: "", querySelector: () => null };
  const detail: FakeSymbol = { style: { transform: "", filter: "" }, textContent: "", querySelector: () => null };
  const plate: FakeSymbol = { style: { transform: "", filter: "" }, textContent: "", querySelector: () => null };
  const symbol: FakeSymbol = {
    style: { transform: "", filter: "" },
    textContent: "",
    querySelector(selector: string) {
      if (selector === ".symbol-mark") return mark;
      if (selector === ".symbol-detail") return detail;
      if (selector === ".symbol-plate") return plate;
      return null;
    },
  };
  void offset;
  return symbol;
}
