import { CURRENCY_MARK, displayCurrency, formatDisplayMoney, formatWheelMoney } from "@/lib/format";
import { convertUsd } from "@/lib/fx-rates";
import { presentMoney } from "@/lib/melt-abbrev";

function convertUsdSafe(value: number): number {
  return convertUsd(value);
}

/** Fixed odometer. The ones place is always the last wheel. */
export const WHEEL_COUNT = 11;
/** Whole dollars. $99,999,999 fills every wheel; anything past that abbreviates on the wheels. */
export const MELT_WHEEL_MAX = 99_999_999;
/**
 * $999.95B. The next mark is T, and these drums have no T face,
 * so the row reads OVER from here on.
 */
export const MELT_WHEEL_BILLION_CUTOFF = 999_950_000_000;
/** Rightmost wheel leads. Each wheel to its left waits another 55ms. */
export const STAGGER_MS = 55;
/** Settle past the face, in em, then come back. */
export const OVERSHOOT_EM = 0.14;
/** Curve 3. A neighbour one step away is about 0.48 of the front height. */
export const WHEEL_STEP_DEG = 61.3;

/**
 * Faces around the drum. Two spare blanks sit above the blank face.
 * A 9 sits above 0, and a 0 sits below 9. Suffix marks follow the last 0
 * so the digit neighbours stay put.
 */
const SUFFIX_GLYPHS = [".", "K", "M", "B", "O", "V", "E", "R"] as const;

export const ODOMETER_STRIP = [
  "",
  "",
  "",
  "$",
  ",",
  "9",
  "0",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "0",
  ...SUFFIX_GLYPHS,
  "€",
  "£",
  "¥",
  "₣",
] as const;

/** First "0" on the digit run. Free-spin loops 0 through 9 from here. */
export const DIGIT_SPIN_START = 6;
export const DIGIT_SPIN_SPAN = 10;

/** Cent sign. The last wheel lands on this face when the melt is under $1. */
export const CENT_MARK = "¢";
/**
 * Where the last wheel inserts ¢ and a blank: immediately after the digit 9.
 * The shared strip keeps 0 below 9 so the other drums do not change.
 */
export const CENT_INSERT_AT = DIGIT_SPIN_START + DIGIT_SPIN_SPAN;

export const CENT_WHEEL_STRIP: readonly string[] = [
  ...ODOMETER_STRIP.slice(0, CENT_INSERT_AT),
  CENT_MARK,
  "",
  ...ODOMETER_STRIP.slice(CENT_INSERT_AT),
];

/** The ones drum carries ¢. Every drum to its left keeps the shared strip. */
export function wheelStrip(slot: number, count = WHEEL_COUNT): readonly string[] {
  return slot === count - 1 ? CENT_WHEEL_STRIP : ODOMETER_STRIP;
}

/** Design size of one drum. IBM Plex Mono's "0" is 0.6em, plus 0.14em of side pad. */
export const MELT_WHEEL_FONT_REM = 1.62;
export const MELT_WHEEL_CH = 0.6;
export const MELT_WHEEL_SIDE_EM = 0.14;
export const MELT_WHEEL_HEIGHT_EM = 2.1;
/** Plate side padding given back so the 11th drum fits without shrinking the glyphs. */
export const MELT_PLATE_PAD_TRIM_PX = 5;
/** A couple of pixels beside the plate. The rest stays outside the cabinet ring. */
export const MELT_STACK_TRIM_PX = 2;
export const MELT_BEZEL_PAD_X_PX = 5;
export const MELT_BEZEL_PAD_Y_PX = 10;
export const MELT_GLASS_INSET_PX = 16;
export const MELT_BEZEL_HEIGHT_REM = 4.8;
/** Glass rivet: 20px box sitting 0.5px in from the glass corner. */
export const MELT_RIVET_REACH_PX = 20.5;
export const CABINET_RING_PX = 11;

/** Ones drum, faces per second. Each drum to the left is geared down. */
export const FREE_SPIN_ONES_FACES_PER_S = 12;
export const FREE_SPIN_GEAR = 0.86;

export type MeltWheelPhase = "idle" | "track" | "free";

export type MeltWheelRun = {
  phase: MeltWheelPhase;
  /** Glyph in each slot. Frozen for the whole free-spin. */
  glyphs: string[];
  /** Digit drums that are free-spinning. Blanks, the dollar, and commas stay put. */
  spinning: boolean[];
};

export type MeltWheelFace = {
  /** What the drums show. */
  text: string;
  wheels: string[];
  /** True when `text` is not the exact whole-dollar figure. */
  rounded: boolean;
  /** Exact whole dollars, including when the drums abbreviate. */
  exact: string;
  /** Amber bulb. Lit only while the drums are showing a rounded figure. */
  bulb: boolean;
};

export type DominoLock = {
  start: number;
  dest: number;
  overshoot: number;
  delayMs: number;
  durationMs: number;
  /** The drum keeps rolling forward onto a digit instead of reversing. */
  forward: boolean;
};

export function odometerCell(char: string): number {
  if (char === "") return 2;
  if (char === "$") return 3;
  if (char === "€" || char === "£" || char === "¥" || char === "₣") {
    const at = ODOMETER_STRIP.indexOf(char);
    return at >= 0 ? at : 2;
  }
  if (char === ",") return 4;
  if (char >= "0" && char <= "9") return DIGIT_SPIN_START + Number(char);
  const suffix = SUFFIX_GLYPHS.indexOf(char as (typeof SUFFIX_GLYPHS)[number]);
  if (suffix >= 0) return 17 + suffix;
  return 2;
}

/**
 * Cell on the strip this slot paints. Suffix faces on the last wheel sit
 * two cards later, past ¢ and the blank that follows it.
 */
export function wheelCell(char: string, slot: number, count = WHEEL_COUNT): number {
  const strip = wheelStrip(slot, count);
  if (char === CENT_MARK) {
    const at = strip.indexOf(CENT_MARK);
    return at >= 0 ? at : odometerCell("");
  }
  const base = odometerCell(char);
  if (strip === CENT_WHEEL_STRIP && base >= CENT_INSERT_AT) {
    return base + (CENT_WHEEL_STRIP.length - ODOMETER_STRIP.length);
  }
  return base;
}

export function odometerNeighbours(char: string): { above: string; below: string } {
  const index = odometerCell(char);
  return {
    above: ODOMETER_STRIP[index - 1] ?? "",
    below: ODOMETER_STRIP[index + 1] ?? "",
  };
}

/** A drum that shows 0–9. The dollar, commas, and blanks are not number wheels. */
export function isMeltDigit(glyph: string): boolean {
  return glyph >= "0" && glyph <= "9";
}

const WHEEL_MARKS = [...new Set(Object.values(CURRENCY_MARK))].sort((a, b) => b.length - a.length);

/** Split a money face so a multi-letter currency mark stays on one wheel. */
export function tokenizeWheelValue(value: string): string[] {
  if (value === "—" || value === "") return [];
  let rest = value;
  let prefix = "";
  let suffix = "";
  for (const mark of WHEEL_MARKS) {
    if (mark && rest.startsWith(mark) && rest.length > mark.length) {
      prefix = mark;
      rest = rest.slice(mark.length);
      break;
    }
  }
  if (!prefix) {
    for (const mark of WHEEL_MARKS) {
      if (mark && rest.endsWith(mark) && rest.length > mark.length) {
        suffix = mark;
        rest = rest.slice(0, rest.length - mark.length);
        break;
      }
    }
  }
  const chars = [...rest].filter((char) => /[0-9$,.KMBVERO¢€£¥₣]/.test(char));
  return [...(prefix ? [prefix] : []), ...chars, ...(suffix ? [suffix] : [])];
}

/** Right-locked slots. Unused wheels on the left stay blank. The row never recentres. */
export function layoutWheels(value: string, count = WHEEL_COUNT): string[] {
  const chars = tokenizeWheelValue(value);
  const len = Math.min(chars.length, count);
  const shown = chars.slice(chars.length - len);
  const start = count - len;
  return Array.from({ length: count }, (_, index) => (index >= start && index < start + len ? (shown[index - start] ?? "") : ""));
}

export function clampMeltDollars(value: number): number {
  if (!Number.isFinite(value)) return value;
  return Math.min(MELT_WHEEL_MAX, Math.max(0, Math.round(value)));
}

/** Nearest cent. Half a cent rounds away from zero. Under 100 stays in cents mode. */
export function nearestMeltCents(value: number): number {
  if (!Number.isFinite(value)) return Number.NaN;
  return Math.round(Math.max(0, value) * 100);
}

/** The wheels, the amber bulb, and the exact figure behind a tap. */
export function meltWheelFace(value: number): MeltWheelFace {
  if (!Number.isFinite(value)) {
    return { text: "—", wheels: layoutWheels("—"), rounded: false, exact: "—", bulb: false };
  }
  const currency = displayCurrency();
  if (currency !== "USD") {
    const converted = Math.max(0, Math.round(convertUsdSafe(value)));
    const exact = formatDisplayMoney(value);
    const text = formatWheelMoney(value);
    if (converted <= MELT_WHEEL_MAX) {
      return { text, wheels: layoutWheels(text), rounded: false, exact, bulb: false };
    }
    if (converted >= MELT_WHEEL_BILLION_CUTOFF) {
      return { text: "OVER", wheels: layoutWheels("OVER"), rounded: true, exact, bulb: true };
    }
    const fit = presentMoney(value, WHEEL_COUNT);
    const fitted = fit.text.includes("T") ? "OVER" : fit.text;
    return { text: fitted, wheels: layoutWheels(fitted), rounded: true, exact: fit.exact, bulb: true };
  }
  const cents = nearestMeltCents(value);
  if (cents < 100) {
    const text = `${cents}${CENT_MARK}`;
    return { text, wheels: layoutWheels(text), rounded: false, exact: text, bulb: false };
  }
  const dollars = Math.max(0, Math.round(value));
  const exact = formatDisplayMoney(dollars);
  if (dollars <= MELT_WHEEL_MAX) {
    return { text: exact, wheels: layoutWheels(exact), rounded: false, exact, bulb: false };
  }
  if (dollars >= MELT_WHEEL_BILLION_CUTOFF) {
    return { text: "OVER", wheels: layoutWheels("OVER"), rounded: true, exact, bulb: true };
  }
  const fit = presentMoney(dollars, WHEEL_COUNT);
  const text = fit.text.includes("T") ? "OVER" : fit.text;
  return {
    text,
    wheels: layoutWheels(text),
    rounded: true,
    exact: fit.exact,
    bulb: true,
  };
}

/** The string the wheels show. Past eleven places, K / M / B, then OVER from $999.95B. */
export function meltWheelLabel(value: number): string {
  return meltWheelFace(value).text;
}

/** True when the wheels are showing an abbreviation and the amber bulb is lit. */
export function meltPlateRounded(value: number): boolean {
  return meltWheelFace(value).rounded;
}

/** Delay before wheel `slot` starts. Slot 0 is the left end and waits the longest. */
export function wheelStaggerMs(slot: number, count = WHEEL_COUNT): number {
  return (count - 1 - slot) * STAGGER_MS;
}

/** Longer trips take longer. Distance is in drum faces. */
export function wheelDurationMs(distance: number): number {
  return 460 + Math.abs(distance) * 42;
}

export function meltWheelEm(): number {
  return MELT_WHEEL_CH + MELT_WHEEL_SIDE_EM * 2;
}

/** Width of the drum row at `fontPx`, including the hairline between drums. */
export function meltRowPx(fontPx: number, count = WHEEL_COUNT): number {
  return count * meltWheelEm() * fontPx + Math.max(0, count - 1);
}

export function meltStackMarginPx(rootPx: number): number {
  return Math.max(0, 0.9 * rootPx - MELT_STACK_TRIM_PX);
}

export function meltPlatePadPx(rootPx: number): number {
  return Math.max(0, 0.6 * rootPx - MELT_PLATE_PAD_TRIM_PX);
}

/** Inline size of the bezel's content box, which is the drum row's room. */
export function meltBezelContentPx(viewport: number, rootPx: number): number {
  const column = Math.min(viewport, 390) - 2 * 0.85 * rootPx;
  const figure = column - 2 * meltStackMarginPx(rootPx) - 2 * meltPlatePadPx(rootPx);
  const bezel = figure - 2 * MELT_GLASS_INSET_PX;
  return bezel - 2 * MELT_BEZEL_PAD_X_PX;
}

/** Glyph size that fills the bezel and never exceeds the design size. */
export function fittedMeltFontPx(viewport: number, rootPx: number): number {
  const content = meltBezelContentPx(viewport, rootPx);
  const fit = (content - (WHEEL_COUNT - 1)) / (WHEEL_COUNT * meltWheelEm());
  return Math.min(MELT_WHEEL_FONT_REM * rootPx, fit);
}

/**
 * The v6.6 row: ten drums, full plate padding, and the 9.2 container divisor.
 * The eleventh drum must not render smaller than this.
 */
export function legacyMeltFontPx(viewport: number, rootPx: number): number {
  const column = Math.min(viewport, 390) - 2 * 0.85 * rootPx;
  const figure = column - 2 * 0.9 * rootPx - 2 * 0.6 * rootPx;
  const content = figure - 2 * MELT_GLASS_INSET_PX - 2 * 10;
  return Math.min(MELT_WHEEL_FONT_REM * rootPx, content / 9.2);
}

/** Space between the bottom of a drum and the glass rivet. Positive means they do not meet. */
export function wheelRivetGapPx(viewport: number, rootPx: number): number {
  const font = fittedMeltFontPx(viewport, rootPx);
  const bezelH = MELT_BEZEL_HEIGHT_REM * rootPx;
  const contentH = bezelH - 2 * MELT_BEZEL_PAD_Y_PX;
  const wheelH = MELT_WHEEL_HEIGHT_EM * font;
  const fromBezelEdge = Math.max(0, (contentH - wheelH) / 2) + MELT_BEZEL_PAD_Y_PX;
  return fromBezelEdge - (MELT_RIVET_REACH_PX - MELT_GLASS_INSET_PX);
}

export function createMeltWheelRun(value: string): MeltWheelRun {
  const glyphs = layoutWheels(value);
  return { phase: "idle", glyphs, spinning: glyphs.map(() => false) };
}

/**
 * Free-spin keeps the drums that were already lit and ignores intermediate prices.
 * A drag (`track`) or a settle (`idle`) follows `value` immediately.
 */
export function advanceMeltWheels(run: MeltWheelRun, phase: MeltWheelPhase, value: string): MeltWheelRun {
  if (phase === "free") {
    if (run.phase === "free") return run;
    return {
      phase,
      glyphs: run.glyphs.slice(),
      spinning: run.glyphs.map((glyph) => isMeltDigit(glyph)),
    };
  }
  const glyphs = layoutWheels(value);
  return { phase, glyphs, spinning: glyphs.map(() => false) };
}

/** Any fast flick or lever pull frees the drums. A drag alone keeps them on the live price. */
export function meltWheelMotion(reels: readonly { moving: boolean; cruising: boolean }[]): MeltWheelPhase {
  if (reels.some((reel) => reel.cruising)) return "free";
  if (reels.some((reel) => reel.moving)) return "track";
  return "idle";
}

/** Armed by a fast flick or a lever pull, and cleared when that reel goes idle or is dragged. */
export function meltCruise(input: { phase: "idle" | "drag" | "coast" | "snap" | "script" | "ice"; armed: boolean }): boolean {
  if (!input.armed) return false;
  return input.phase !== "idle" && input.phase !== "drag";
}

/** Faces per second. The ones place is fastest. Each slot to its left is slower. */
export function freeSpinFacesPerSec(slot: number, count = WHEEL_COUNT): number {
  const fromRight = Math.max(0, count - 1 - slot);
  return FREE_SPIN_ONES_FACES_PER_S * FREE_SPIN_GEAR ** fromRight;
}

/** Fold a free-spin position back onto the 0–9 run. */
export function wrapFreeSpin(position: number): number {
  const offset = position - DIGIT_SPIN_START;
  const wrapped = ((offset % DIGIT_SPIN_SPAN) + DIGIT_SPIN_SPAN) % DIGIT_SPIN_SPAN;
  return DIGIT_SPIN_START + wrapped;
}

/** One free-spin step. The position only increases, then wraps on the digit run. */
export function advanceFreeSpin(position: number, slot: number, dtSec: number, count = WHEEL_COUNT): number {
  return wrapFreeSpin(position + freeSpinFacesPerSec(slot, count) * dtSec);
}

/**
 * Cascade brake. The ones drum stops first. A drum that was free-spinning
 * rolls forward onto its digit. A new digit rolls in from blank, and a drum
 * that is no longer needed rolls back to blank.
 */
export function dominoLock(from: number, cell: number, slot: number, wasSpinning: boolean, count = WHEEL_COUNT): DominoLock {
  const start = wasSpinning ? wrapFreeSpin(from) : from;
  const digit = cell >= DIGIT_SPIN_START && cell < DIGIT_SPIN_START + DIGIT_SPIN_SPAN;
  const forward = wasSpinning && digit && cell < start - 1e-6;
  const dest = forward ? cell + DIGIT_SPIN_SPAN : cell;
  const direction = dest >= start ? 1 : -1;
  const distance = Math.abs(dest - start);
  return {
    start,
    dest,
    overshoot: dest + direction * OVERSHOOT_EM,
    delayMs: wheelStaggerMs(slot, count),
    durationMs: wheelDurationMs(distance),
    forward,
  };
}

/** Drum position while a domino lock eases. `progress` is 0 at the start and 1 on the face. */
export function dominoShown(
  progress: number,
  lock: DominoLock,
  easeIn: (t: number) => number,
  easeSettle: (t: number) => number,
): number {
  const t = Math.min(1, Math.max(0, progress));
  const raw = t < 0.78
    ? lock.start + (lock.overshoot - lock.start) * easeIn(t / 0.78)
    : lock.overshoot + (lock.dest - lock.overshoot) * easeSettle((t - 0.78) / 0.22);
  return lock.forward ? wrapFreeSpin(raw) : raw;
}
