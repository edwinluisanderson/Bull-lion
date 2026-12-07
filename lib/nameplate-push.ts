// The My Stack nameplate gets pushed taller by the Download panel. G is the gap from the top of the "My Stack"
// lettering to the top edge of the nameplate. Once the panel's top edge comes within G of the BOTTOM of the
// lettering, the lettering rides up so exactly G stays between its bottom and the panel's top edge, and it
// carries the plate's top section (top edge, rounded top corners, top screws) up by the same amount. The coin
// and its socket never move. All lengths are CSS pixels, measured from the head's vertical centre, which is also
// the docked panel's top edge and the coin's centre.

/** How the plate's sides grow: a sleeve slides out like a drawer, or the plate itself stretches. */
export const PUSH_STYLE = "stretch" as "telescope" | "stretch";

/** The lettering's ink (Rye 30px, descender included) reaches this far above the head's centre. */
export const INK_ABOVE_CENTER = 13;
/** ...and this far below it. */
export const INK_BELOW_CENTER = 18;
/** Height of the top section that rises with the lettering. It holds the top screws (7 to 21px). */
export const PUSH_CAP_H = 26;
/** Push distance over which the lip's seam and shadow fade in, so a closed plate shows no seam. */
export const PUSH_SEAM_PX = 4;

/** G for a head of height `head`: the lettering's top sits G below the plate's top edge. */
export function lettersGap(head: number): number {
  return head / 2 - INK_ABOVE_CENTER;
}

/** The push when the panel is docked, with its top edge at the head's centre. */
export function pushMax(head: number): number {
  return lettersGap(head) + INK_BELOW_CENTER;
}

/** The push for a panel whose own slide offset is `slide` px below its docked place (0 when docked). */
export function pushFor(head: number, slide: number): number {
  return Math.max(0, pushMax(head) - slide);
}
