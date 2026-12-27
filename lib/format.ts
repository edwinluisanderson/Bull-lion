import { readAppSettings, type DisplayCurrency } from "@/lib/app-settings";
import { convertUsd, fxIsUsdFallback, readFxBook } from "@/lib/fx-rates";
import { TROY_OUNCE_GRAMS } from "@/lib/value";

/** Compact marks the melt wheels and drum can paint. */
export const CURRENCY_MARK: Record<DisplayCurrency, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  CAD: "$",
  AUD: "$",
  JPY: "¥",
  CHF: "₣",
  MXN: "$",
  COP: "$",
};

let displayMoneyLive = false;

/** Hold converted faces until after hydration so the first paint stays on USD. */
export function armDisplayMoney(): void {
  displayMoneyLive = true;
}

const NICE_TROY_OUNCES = [0.1, 0.25, 0.5, 1, 5, 10];

export function formatUsd(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const absolute = Math.abs(value);
  const digits = absolute > 0 && absolute < 1 ? 4 : 2;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

/** Nearest whole dollar, with grouping and no cents. */
export function formatWholeDollars(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

const ZERO_DECIMAL: ReadonlySet<DisplayCurrency> = new Set(["JPY", "COP"]);

export function displayCurrency(): DisplayCurrency {
  if (!displayMoneyLive || typeof window === "undefined") return "USD";
  const settings = readAppSettings();
  if (settings.currency !== "USD" && fxIsUsdFallback(readFxBook())) return "USD";
  return settings.currency;
}

/** Wheel face: one mark plus grouped whole units, so the drums can show the symbol. */
export function formatWheelMoney(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const currency = displayCurrency();
  if (currency === "USD") return formatWholeDollars(value);
  const converted = Math.round(convertUsd(value, currency));
  const grouped = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(converted);
  return `${CURRENCY_MARK[currency]}${grouped}`;
}

/** Whole units in the Settings currency, with local grouping. USD keeps the locked dollar face. */
export function formatDisplayMoney(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const currency = displayCurrency();
  if (currency === "USD") return formatWholeDollars(value);
  const converted = convertUsd(value, currency);
  const digits = 0;
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Math.round(converted));
}

/** Melt announcement with cents when the figure is under a unit. */
export function formatDisplayUsd(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const currency = displayCurrency();
  if (currency === "USD") return formatUsd(value);
  const converted = convertUsd(value, currency);
  const absolute = Math.abs(converted);
  const digits = ZERO_DECIMAL.has(currency) ? 0 : absolute > 0 && absolute < 1 ? 4 : 2;
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(converted);
}

export function formatTroyOunces(grams: number): string {
  const ounces = grams / TROY_OUNCE_GRAMS;
  for (const nice of NICE_TROY_OUNCES) {
    if (Math.abs(ounces - nice) < 1e-8) {
      const label = Number.isInteger(nice) ? nice.toFixed(0) : String(nice);
      return `${label} oz t`;
    }
  }
  return `${ounces.toFixed(6)} oz t`;
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** Format an ISO timestamp without `Date`, so server and client render the same UTC stamp. */
export function formatStamp(iso: string | null): string {
  if (!iso) return "time unknown";
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso);
  if (!match) return "time unknown";
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return "time unknown";
  return `${match[4]}:${match[5]} UTC · ${Number(match[3])} ${month} ${match[1]}`;
}
