/**
 * Daily USD exchange rates for the Settings currency drum.
 * A failed or offline fetch falls back to the last cached day, then to USD.
 */

import { type DisplayCurrency, readAppSettings } from "@/lib/app-settings";
import { WORLD_CURRENCIES, isDisplayCurrency } from "@/lib/world-currencies";

export const FX_STORAGE_KEY = "bull-lion:fx-rates-v818";
export const FX_SOURCE_URL = "https://open.er-api.com/v6/latest/USD";

export type FxBook = {
  day: string;
  rates: Partial<Record<DisplayCurrency, number>> & { USD: number };
};

const FALLBACK_RATES: FxBook["rates"] = { USD: 1 };

let cached: FxBook | null = null;
let inflight: Promise<FxBook> | null = null;
const listeners = new Set<() => void>();

function todayStamp(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function storage(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function asRate(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

export function usdFallbackBook(day = todayStamp()): FxBook {
  return { day, rates: { ...FALLBACK_RATES } };
}

export function parseFxPayload(payload: unknown, day = todayStamp()): FxBook | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as { rates?: unknown; result?: unknown };
  if (record.result != null && record.result !== "success") return null;
  if (!record.rates || typeof record.rates !== "object") return null;
  const source = record.rates as Record<string, unknown>;
  const rates: FxBook["rates"] = { USD: 1 };
  let quoted = 0;
  for (const code of WORLD_CURRENCIES) {
    if (code === "USD") continue;
    const rate = asRate(source[code]);
    if (rate == null) continue;
    rates[code] = rate;
    quoted += 1;
  }
  if (quoted === 0 && asRate(source.USD) == null && source.EUR == null) return null;
  if (quoted === 0) return null;
  return { day, rates };
}

function readStoredBook(): FxBook | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(FX_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FxBook>;
    if (!parsed || typeof parsed.day !== "string" || !parsed.rates) return null;
    return parseFxPayload({ result: "success", rates: parsed.rates }, parsed.day);
  } catch {
    return null;
  }
}

function writeStoredBook(book: FxBook): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(FX_STORAGE_KEY, JSON.stringify(book));
  } catch {
    /* Cache is optional. */
  }
}

function emit(): void {
  for (const listener of listeners) listener();
}

export function readFxBook(): FxBook {
  if (cached) return cached;
  cached = readStoredBook() ?? usdFallbackBook();
  return cached;
}

export function subscribeFxBook(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function convertUsd(
  amount: number,
  currency: DisplayCurrency = typeof window === "undefined" ? "USD" : readAppSettings().currency,
  book = readFxBook(),
): number {
  if (!Number.isFinite(amount)) return Number.NaN;
  if (currency === "USD") return amount;
  const rate = fxRateFor(currency, book);
  if (!(rate > 0) || (rate === 1 && fxIsUsdFallback(book))) return amount;
  return amount * rate;
}

export function fxRateFor(currency: DisplayCurrency, book = readFxBook()): number {
  if (currency === "USD") return 1;
  const rate = book.rates[currency];
  return rate && rate > 0 ? rate : 1;
}

/** True when the book is the identity fallback, so the machine stays on USD. */
export function fxIsUsdFallback(book = readFxBook()): boolean {
  const codes = Object.keys(book.rates);
  if (codes.length === 0) return true;
  return codes.every((code) => !isDisplayCurrency(code) || book.rates[code] === 1 || code === "USD" && book.rates.USD === 1);
}

async function fetchFxBook(): Promise<FxBook> {
  const day = todayStamp();
  try {
    const response = await fetch("/api/fx", { cache: "no-store" });
    if (!response.ok) throw new Error("fx http");
    const parsed = parseFxPayload(await response.json(), day);
    if (!parsed) throw new Error("fx parse");
    cached = parsed;
    writeStoredBook(parsed);
    emit();
    return parsed;
  } catch {
    const stored = readStoredBook();
    cached = stored ?? usdFallbackBook(day);
    emit();
    return cached;
  }
}

/** Load today's rates, using the daily cache when it is still fresh. */
export function hydrateFxRates(): Promise<FxBook> {
  const day = todayStamp();
  const stored = readStoredBook();
  if (stored && stored.day === day && !fxIsUsdFallback(stored)) {
    cached = stored;
    emit();
    return Promise.resolve(stored);
  }
  if (!inflight) {
    inflight = fetchFxBook().finally(() => {
      inflight = null;
    });
  }
  return inflight;
}

export function resetFxRuntime(): void {
  cached = null;
  inflight = null;
}
