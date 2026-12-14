/** A successful live check this fresh stays green. */
export const LIVE_WIRE_GREEN_MS = 30 * 60 * 1000;

/** Older than green, up to this age, is yellow. Beyond it the lamp is red. */
export const LIVE_WIRE_YELLOW_MS = 2 * 60 * 60 * 1000;

/** How often the lamp re-reads the clock so a fresh check can age without a reload. */
export const LIVE_WIRE_TICK_MS = 45_000;

/**
 * Consecutive failed price checks before the words switch to "Live Wire Down".
 * One failure is "Live Wire Lag". A success goes back to "Live Wire".
 */
export const LIVE_WIRE_DOWN_AFTER = 3;

/**
 * The year (and its separator) drops at this viewport width and below.
 * 360px is the rail's CSS breakpoint: it covers the 320px phone and leaves
 * the year in place at 412px.
 */
export const LIVE_WIRE_YEAR_DROP_MAX_PX = 360;

export type LiveWireState = "green" | "yellow" | "red";

/** Words on the rail. Independent of the bulb color. */
export type FeedStatus = "live" | "lag" | "down";

/**
 * Lamp tint from the last successful live spot check.
 * Sample or fallback prices, and a missing or unreadable stamp, are red.
 * Exactly 30 minutes is still green. Exactly 2 hours is still yellow.
 */
export function liveWireState(
  lastCheckedAt: string | null,
  now: number,
  isSample: boolean,
): LiveWireState {
  if (isSample) return "red";
  if (!lastCheckedAt) return "red";
  const checked = Date.parse(lastCheckedAt);
  if (!Number.isFinite(checked)) return "red";
  const age = now - checked;
  if (age <= LIVE_WIRE_GREEN_MS) return "green";
  if (age <= LIVE_WIRE_YELLOW_MS) return "yellow";
  return "red";
}

/** Title-case rail words for the feed. Cinzel draws the lowercase as small caps. */
export function liveWireLabel(status: FeedStatus): string {
  if (status === "lag") return "Live Wire Lag";
  if (status === "down") return "Live Wire Down";
  return "Live Wire";
}

/** One failed check is Lag. {@link LIVE_WIRE_DOWN_AFTER} in a row is Down. A price resets the count. */
export function nextFeedFailures(failures: number, gotPrice: boolean): number {
  if (gotPrice) return 0;
  return Math.max(0, failures) + 1;
}

export function feedStatusForFailures(failures: number): FeedStatus {
  if (failures >= LIVE_WIRE_DOWN_AFTER) return "down";
  if (failures >= 1) return "lag";
  return "live";
}

export type LiveWireStampParts = {
  time: string;
  /** Month and day in the device locale, without the year. */
  date: string;
  /** Separator plus the 2-digit year, such as "/26". Empty when the date has no trailing year. */
  year: string;
};

function plainSpace(value: string): string {
  return value.replace(/[\u202f\u00a0]/g, " ");
}

/**
 * Time and numeric date in the device's local zone and locale.
 * No time zone is passed to `Intl`, so the clock is local rather than UTC.
 */
export function liveWireStampParts(iso: string | null, locale?: string): LiveWireStampParts | null {
  if (!iso) return null;
  const when = new Date(iso);
  if (!Number.isFinite(when.getTime())) return null;
  const time = plainSpace(
    new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(when),
  );
  const date = plainSpace(
    new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "numeric",
      year: "2-digit",
    }).format(when),
  );
  const match = /^(.*[\/.\-])(\d{2})$/.exec(date);
  if (!match?.[1] || !match[2]) return { time, date, year: "" };
  return {
    time,
    date: match[1].slice(0, -1),
    year: match[1].slice(-1) + match[2],
  };
}

/** Full rail stamp. At {@link LIVE_WIRE_YEAR_DROP_MAX_PX} and below, the year is left off. */
export function formatLiveWireStamp(iso: string | null, locale: string | undefined, width: number): string {
  const parts = liveWireStampParts(iso, locale);
  if (!parts) return "time unknown";
  const year = width <= LIVE_WIRE_YEAR_DROP_MAX_PX ? "" : parts.year;
  return `${parts.time} · ${parts.date}${year}`;
}
