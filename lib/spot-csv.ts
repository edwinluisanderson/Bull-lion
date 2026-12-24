import { METAL_CATALOG } from "@/lib/metals";
import type { MetalQuote, PriceBook } from "@/lib/price-book";

/** Header Google Sheets IMPORTDATA reads as the first spilled row. */
export const SPOT_CSV_COLUMNS = ["Metal", "USD per troy oz"] as const;

export const SPOT_CSV_CACHE_CONTROL = "public, s-maxage=300, stale-while-revalidate=600";

export const SPOT_CSV_CONTENT_TYPE = "text/csv; charset=utf-8";

function csvNumber(value: number): string {
  if (!Number.isFinite(value)) return "";
  return String(Number(value.toFixed(4)));
}

function quoteFor(metals: readonly MetalQuote[], symbol: string): MetalQuote | undefined {
  return metals.find((entry) => entry.symbol === symbol);
}

/**
 * Plain CSV of live USD spot prices per troy ounce for Gold, Silver, Platinum, Palladium, and Copper.
 * No BOM: Google Sheets IMPORTDATA reads this more reliably without one.
 */
export function spotPricesToCsv(book: Pick<PriceBook, "metals">): string {
  const rows = [
    SPOT_CSV_COLUMNS.join(","),
    ...METAL_CATALOG.map((spec) => {
      const quote = quoteFor(book.metals, spec.symbol);
      const price = quote && Number.isFinite(quote.usdPerTroyOz) ? csvNumber(quote.usdPerTroyOz) : "";
      return `${spec.name},${price}`;
    }),
  ];
  return `${rows.join("\n")}\n`;
}
