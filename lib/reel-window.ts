import { cylinderPose } from "@/lib/drum";
import { REEL_ITEM_HEIGHT } from "@/lib/metals";
import { alignDevicePixel, faceTop, REEL_WINDOW_OFFSETS } from "@/lib/stretch";

/** A face the reel strip can show in one window slot. */
export type ReelWindowItem = {
  mark: string;
  detail: string;
  disabled?: boolean;
  tint?: string;
};

/** One painted row. `offset` 0 is the floor stop's slot, not the payline. */
export type ReelWindowRow = {
  offset: number;
  index: number;
  mark: string;
  detail: string;
  disabled: boolean;
  tint?: string;
  y: number;
  scaleY: number;
  brightness: number;
};

function mod(value: number, count: number): number {
  if (count <= 0) return 0;
  return ((value % count) + count) % count;
}

/**
 * Rows the cylinder paints for `shown`.
 * The floor of the position picks the face in each slot. The fraction only
 * slides that face. A downward step off an integer moves the floor back by
 * one, so the face that was centered is now in the slot below it.
 */
export function reelWindowRows(input: {
  shown: number;
  items: ReelWindowItem[];
  devicePixelRatio?: number;
  /** Payline text when the centered slot shows a custom value. */
  centerOverride?: { mark: string; detail: string } | null;
}): ReelWindowRow[] {
  const count = input.items.length;
  const base = Math.floor(input.shown);
  const fraction = input.shown - base;
  const ratio = input.devicePixelRatio;
  const dpr = ratio != null && Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
  const rows: ReelWindowRow[] = [];
  for (const offset of REEL_WINDOW_OFFSETS) {
    const index = mod(base + offset, count);
    const item = input.items[index];
    if (!item) continue;
    const pose = cylinderPose(offset - fraction);
    const override = offset === 0 ? input.centerOverride : null;
    rows.push({
      offset,
      index,
      mark: override?.mark ?? item.mark,
      detail: override?.detail ?? item.detail,
      disabled: Boolean(item.disabled),
      tint: item.tint,
      y: alignDevicePixel(faceTop(offset - fraction, REEL_ITEM_HEIGHT), dpr),
      scaleY: pose.scaleY,
      brightness: pose.brightness,
    });
  }
  return rows;
}

type ReelWindowNode = {
  style: { transform: string; filter: string };
  textContent: string | null;
  querySelector(selector: string): ReelWindowNode | null;
};

/**
 * Write the strip onto the slots already in the DOM.
 * Each slot keeps its `data-offset`. The face in that slot changes when the
 * floor changes, in the same paint as the transform.
 */
export function paintReelWindow(
  viewport: { querySelector(selector: string): unknown },
  input: {
    shown: number;
    items: ReelWindowItem[];
    devicePixelRatio?: number;
    centerOverride?: { mark: string; detail: string } | null;
  },
): void {
  for (const row of reelWindowRows(input)) {
    const symbol = viewport.querySelector(`.symbol[data-offset="${row.offset}"]`) as ReelWindowNode | null;
    if (!symbol) continue;
    symbol.style.transform = `translate3d(0, ${row.y}px, 0) scaleY(${row.scaleY})`;
    const mark = symbol.querySelector(".symbol-mark");
    const detail = symbol.querySelector(".symbol-detail");
    if (mark) mark.textContent = row.mark;
    if (detail) detail.textContent = row.detail;
    const plate = symbol.querySelector(".symbol-plate");
    if (plate) plate.style.filter = `brightness(${row.brightness})`;
  }
}
