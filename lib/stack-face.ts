import { presentMoney, type MoneyFit } from "@/lib/melt-abbrev";
import { FLAP_DETAIL, FLAP_G, FLAP_KG, FLAP_OZ, flapMoney, flapText, padFlap } from "@/lib/split-flap";

/** Flat paint for the double-wide metal cell. No sheen. */
export type MetalTone = "gold" | "silver" | "platinum" | "palladium" | "copper";

const METAL_TONE: Record<string, MetalTone> = {
  AU: "gold",
  AG: "silver",
  PT: "platinum",
  PD: "palladium",
  CU: "copper",
};

export function metalTone(mark: string): MetalTone {
  return METAL_TONE[mark.trim().toUpperCase()] ?? "silver";
}

const WEIGHT_UNIT_FACE: Record<string, string> = {
  g: FLAP_G,
  kg: FLAP_KG,
  oz: FLAP_OZ,
};

/**
 * The reel's weight, packed onto the description row.
 * The space before the unit is always dropped, whether or not the row is tight.
 * The unit itself is one flap: "12.5 g" becomes 12.5 plus the g face.
 */
export function compactWeight(label: string): string {
  const clean = label.trim().replace(/\s+/g, " ");
  const match = /^(.*?)\s+(g|kg|oz)$/i.exec(clean);
  if (!match) return flapText(clean.replaceAll(" ", ""));
  const amount = flapText(match[1] ?? "");
  const unit = WEIGHT_UNIT_FACE[(match[2] ?? "").toLowerCase()] ?? "";
  return `${amount}${unit}`;
}

/** A trailing purity mark, such as 90% or 99.9%. The rest of the line is the editable name. */
const TRAILING_PURITY = /^(.*?)(?:\s+)(\d+(?:\.\d+)?%)$/;

export function splitDetailWords(description: string): { words: string; purity: string } {
  const clean = flapText(description).trim();
  const match = TRAILING_PURITY.exec(clean);
  if (!match) return { words: clean, purity: "" };
  return { words: (match[1] ?? "").trim(), purity: match[2] ?? "" };
}

export type FlapSpan = { start: number; length: number };

export type DetailLayout = {
  weight: string;
  /** Name flaps that fit. Longer stored text stays in `descriptionSource`. */
  description: string;
  descriptionSource: string;
  purity: string;
  /** Flaps left for the name after the metal cell, weight, purity, and their gaps. */
  descriptionCap: number;
  weightSpan: FlapSpan | null;
  leadGap: FlapSpan | null;
  descriptionSpan: FlapSpan | null;
  tailGap: FlapSpan | null;
  puritySpan: FlapSpan | null;
  row: string;
};

function take(col: { at: number }, length: number): FlapSpan | null {
  if (length <= 0) return null;
  const start = col.at;
  col.at += length;
  return { start, length };
}

/** Flaps left for the name after this weight, the purity, and the gaps between them. */
function nameRoom(weight: string, purity: string, width: number): number {
  const separators = (weight ? 1 : 0) + (purity ? 1 : 0);
  return Math.max(0, width - [...weight].length - [...purity].length - separators);
}

/**
 * Tenth-ounce weights paint as 1/10 plus the oz flap.
 * They become 0.1 plus that same flap only when 1/10oz and the rest of the
 * line would be cut off on the 16-column grid (2 metal columns plus this row).
 */
export function fittedWeight(weightLabel: string, description: string, width = FLAP_DETAIL): string {
  const preferred = compactWeight(weightLabel);
  const tenth = /^1\/10\s+oz$/i.test(weightLabel.trim().replace(/\s+/g, " "));
  if (!tenth) return preferred;
  const { words, purity } = splitDetailWords(description);
  if ([...words].length <= nameRoom(preferred, purity, width)) return preferred;
  return compactWeight("0.1 oz");
}

/**
 * Flaps the name may use on the 14-column detail row.
 * Weight, a gap, the name, a gap, and the purity share that row.
 * The 2-column metal cell is already outside it, so 16 columns is the ceiling.
 * The oz face counts as one flap.
 */
export function descriptionCap(weightLabel: string, description: string, width = FLAP_DETAIL): number {
  const weight = fittedWeight(weightLabel, description, width);
  const { purity } = splitDetailWords(description);
  return nameRoom(weight, purity, width);
}

/** Keep a typed or pasted name inside the flap budget. */
export function clampDescription(value: string, cap: number): string {
  if (cap <= 0) return "";
  return [...flapText(value)].slice(0, Math.max(0, cap)).join("");
}

/** Put the locked purity back on a name the editor just committed. */
export function composeDescription(words: string, purity: string, cap: number): string {
  const name = clampDescription(words, cap);
  if (!purity) return name;
  return name ? `${name} ${purity}` : purity;
}

/**
 * Save an edit without throwing away a stored name that was already longer than the row.
 * An unchanged field keeps that stored line. A real edit is capped and keeps the purity.
 */
export function commitDescription(original: string, typed: string, cap: number): string {
  const { words, purity } = splitDetailWords(original);
  const shown = [...words].slice(0, cap).join("");
  const next = clampDescription(typed, cap);
  if (next === shown && [...words].length > cap) return flapText(original).trim();
  return composeDescription(next, purity, cap);
}

export function detailLayout(
  weightLabel: string,
  description: string,
  width = FLAP_DETAIL,
  purityMark = "",
): DetailLayout {
  const weight = fittedWeight(weightLabel, description, width);
  const split = splitDetailWords(description);
  const words = split.words;
  const purity = purityMark || split.purity;
  const cap = nameRoom(weight, purity, width);
  const shown = [...words].slice(0, cap).join("");
  const col = { at: 1 };
  const weightSpan = take(col, [...weight].length);
  const leadGap = weight ? take(col, 1) : null;
  const descriptionSpan = cap > 0 ? take(col, cap) : null;
  const tailGap = purity && cap > 0 ? take(col, 1) : null;
  const puritySpan = take(col, [...purity].length);
  const pieces = [weight, shown, purity].filter((part) => part.length > 0);
  return {
    weight,
    description: shown,
    descriptionSource: words,
    purity,
    descriptionCap: cap,
    weightSpan,
    leadGap,
    descriptionSpan,
    tailGap,
    puritySpan,
    row: padFlap(pieces.join(" "), width),
  };
}

/** Weight token, then the description, on the 14 flaps after the metal cell. */
export function cardDetail(weightLabel: string, description: string, width = FLAP_DETAIL): string {
  return detailLayout(weightLabel, description, width).row;
}

function takeCompact(col: { at: number }, length: number): FlapSpan | null {
  if (length <= 0) return null;
  const start = col.at;
  col.at += length;
  return { start, length };
}

/**
 * My Stack row 1 matches the customizable board: compact weight, the editable
 * name padded so purity stays on the right, and purity with no leading dot.
 */
export function cardRowLayout(
  weightLabel: string,
  description: string,
  purityMark: string,
  width = FLAP_DETAIL,
): DetailLayout {
  const weight = compactWeight(weightLabel);
  const purityRaw = flapText(purityMark).replace(/\s+/g, "");
  const purityFace = purityRaw.startsWith(".") ? purityRaw.slice(1) : purityRaw;
  const words = flapText(description).trim();
  const cap = Math.max(0, width - [...weight].length - [...purityFace].length);
  const shown = [...words].slice(0, cap).join("");
  const col = { at: 1 };
  const weightSpan = takeCompact(col, [...weight].length);
  const descriptionSpan = cap > 0 ? takeCompact(col, cap) : null;
  const puritySpan = takeCompact(col, [...purityFace].length);
  return {
    weight,
    description: shown,
    descriptionSource: words,
    purity: purityFace,
    descriptionCap: cap,
    weightSpan,
    leadGap: null,
    descriptionSpan,
    tailGap: null,
    puritySpan,
    row: padFlap(`${weight}${shown.padEnd(cap, " ")}${purityFace}`, width),
  };
}

/** Quantity on the left, melt on the right, blanks between them. */
export function cardBottom(qty: number, melt: string, width = FLAP_DETAIL): string {
  const left = flapText(String(Math.max(0, Math.round(qty))));
  const right = flapMoney(melt);
  if (left.length + right.length > width) {
    const room = Math.max(0, width - right.length);
    return `${left.slice(0, room)}${right}`.slice(-width).padStart(width, " ");
  }
  return `${left}${" ".repeat(width - left.length - right.length)}${right}`;
}

/** The bottom row of a card. The melt abbreviates when the quantity leaves too little room. */
export function cardMoneyRow(qty: number, melt: number | null, width = FLAP_DETAIL): MoneyFit & { text: string } {
  const left = String(Math.max(0, Math.round(qty)));
  const room = Math.max(1, width - [...left].length - (left ? 1 : 0));
  const money = presentMoney(melt, room);
  return { ...money, text: cardBottom(qty, money.text, width) };
}
