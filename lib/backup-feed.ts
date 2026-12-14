import type { MetalSpec } from "@/lib/metals";

/**
 * Second price source, used only after Gold API fails for a metal.
 * Yahoo Finance chart quotes for the front-month contracts. No key.
 * GC, SI, PL, and PA are USD per troy ounce. HG copper is USD per pound,
 * the same units this app already stores.
 */
export const BACKUP_FEED_NAME = "Yahoo Finance";

export const BACKUP_CHART_URL = "https://query1.finance.yahoo.com/v8/finance/chart";

/** Catalog symbol to the Yahoo chart symbol. */
const CHART_SYMBOLS: Record<string, string> = {
  XAU: "GC=F",
  XAG: "SI=F",
  XPT: "PL=F",
  XPD: "PA=F",
  HG: "HG=F",
};

export function chartSymbolFor(symbol: string): string | null {
  return CHART_SYMBOLS[symbol] ?? null;
}

export function backupChartUrl(spec: MetalSpec): string | null {
  const symbol = chartSymbolFor(spec.symbol);
  if (!symbol) return null;
  return `${BACKUP_CHART_URL}/${symbol}?interval=1d&range=1d`;
}

export type ChartQuote = {
  price: number;
  /** ISO time of the exchange print, used as the quote's fetch stamp. */
  updatedAt: string;
};

/** Pull a positive price and its exchange time out of a Yahoo chart payload. */
export function readChartQuote(payload: unknown): ChartQuote | null {
  if (!payload || typeof payload !== "object") return null;
  const chart = (payload as { chart?: unknown }).chart;
  if (!chart || typeof chart !== "object") return null;
  const result = (chart as { result?: unknown }).result;
  if (!Array.isArray(result) || result.length === 0) return null;
  const first = result[0];
  if (!first || typeof first !== "object") return null;
  const meta = (first as { meta?: unknown }).meta;
  if (!meta || typeof meta !== "object") return null;
  const price = (meta as { regularMarketPrice?: unknown }).regularMarketPrice;
  if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) return null;
  const time = (meta as { regularMarketTime?: unknown }).regularMarketTime;
  if (typeof time !== "number" || !Number.isFinite(time) || time <= 0) return null;
  const updatedAt = new Date(time * 1000).toISOString();
  if (!Number.isFinite(Date.parse(updatedAt))) return null;
  return { price, updatedAt };
}
