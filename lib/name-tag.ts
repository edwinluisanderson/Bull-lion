/**
 * Antique-silver S3 name tags (v6.5-r1).
 * The plate is 20px. A 1px etched line sits 1px in from the outer edge.
 * A 4px screw sits 1px inside that line, so its outer edge is 3px from the plate.
 */

export const NAME_TAG_HEIGHT_PX = 20;
export const NAME_TAG_FONT_PX = 13;
export const NAME_TAG_TRACK_EM = 0.06;
export const NAME_TAG_SCREW_PX = 4;
export const NAME_TAG_BORDER_INSET_PX = 1;
export const NAME_TAG_BORDER_PX = 1;
export const NAME_TAG_SCREW_GAP_PX = 1;
/** Right padding. The left side adds the tracking on top of one extra pixel. */
export const NAME_TAG_PAD_RIGHT_PX = 6;
export const NAME_TAG_PAD_LEFT_PX = 7;
export const GLASS_OVERLAP_PX = 16;

export const NAME_TAGS = ["Melt Price", "METAL", "WEIGHT", "STACK"] as const;
export type NameTagLabel = (typeof NAME_TAGS)[number];

/** Eight distinct slot angles. The head stays upright; only the slot turns. */
const SLOT_DEG = [18, -37, 64, -12, -71, 29, 47, -54] as const;

export function screwOuterInsetPx(): number {
  return NAME_TAG_BORDER_INSET_PX + NAME_TAG_BORDER_PX + NAME_TAG_SCREW_GAP_PX;
}

export function screwSlotDeg(label: string, side: "left" | "right"): number {
  const index = NAME_TAGS.indexOf(label as NameTagLabel);
  const at = (index < 0 ? 0 : index) * 2 + (side === "right" ? 1 : 0);
  return SLOT_DEG[at] ?? SLOT_DEG[0];
}

/**
 * Top of the melt tag relative to the top of the glass.
 * A 20px tag on a 16px overlap rises 2px above the glass and dips 2px into the bezel.
 */
export function meltTagTopPx(tagHeight = NAME_TAG_HEIGHT_PX, overlap = GLASS_OVERLAP_PX): number {
  return (overlap - tagHeight) / 2;
}
