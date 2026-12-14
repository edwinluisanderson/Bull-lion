import { cacheLife } from "next/cache";

import { backupChartUrl, BACKUP_FEED_NAME, readChartQuote } from "@/lib/backup-feed";
import { METAL_CATALOG, SAMPLE_STAMP, type MetalSpec } from "@/lib/metals";
import {
  metalQuote,
  priceBookNote,
  samplePriceBook,
  type MetalQuote,
  type PriceBook,
  type QuoteOrigin,
} from "@/lib/price-book";

const GOLD_API = "https://api.gold-api.com/price";

/**
 * Live spot book. Gold API real-time prices need no key.
 * The result is cached for 30 seconds on the server (`revalidate`), held on the
 * client for 5 minutes (`stale`), and dropped after an hour without traffic.
 */
export async function getPriceBook(): Promise<PriceBook> {
  "use cache";
  cacheLife({
    stale: 5 * 60,
    revalidate: 30,
    expire: 60 * 60,
  });

  try {
    return await loadPriceBook();
  } catch (error) {
    console.error("Spot feed failed, using the sample card.", error);
    return samplePriceBook();
  }
}

async function loadPriceBook(): Promise<PriceBook> {
  const settled = await Promise.all(METAL_CATALOG.map((spec) => fetchMetalOrBackup(spec)));

  const liveCount = settled.filter((row) => row.origin !== "sample").length;
  if (liveCount === 0) return samplePriceBook();

  const metals = settled.map((row) => row.quote);
  const fetchedAt = latestStamp(metals);
  return {
    source: liveCount === metals.length ? "live" : "partial",
    fetchedAt,
    note: priceBookNote(
      settled.map((row) => ({ name: row.quote.name, origin: row.origin })),
      BACKUP_FEED_NAME,
    ),
    metals,
  };
}

async function fetchMetalOrBackup(spec: MetalSpec): Promise<{ quote: MetalQuote; origin: QuoteOrigin }> {
  try {
    return { quote: await fetchMetal(spec), origin: "gold" };
  } catch (error) {
    console.error(`Gold API ${spec.symbol} failed.`, error);
  }

  try {
    return { quote: await fetchBackupMetal(spec), origin: "backup" };
  } catch (error) {
    console.error(`Backup feed ${spec.symbol} failed.`, error);
  }

  return {
    quote: metalQuote(spec, spec.sampleQuotedPrice, SAMPLE_STAMP, true),
    origin: "sample",
  };
}

async function fetchBackupMetal(spec: MetalSpec): Promise<MetalQuote> {
  const url = backupChartUrl(spec);
  if (!url) throw new Error(`No backup symbol for ${spec.symbol}`);

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "Bull-lion/1.0",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    throw new Error(`Backup feed ${spec.symbol} responded ${response.status}`);
  }

  const quote = readChartQuote(await response.json());
  if (!quote) {
    throw new Error(`Backup feed ${spec.symbol} did not return a price`);
  }

  return metalQuote(spec, quote.price, quote.updatedAt, false);
}

async function fetchMetal(spec: MetalSpec): Promise<MetalQuote> {
  const response = await fetch(`${GOLD_API}/${spec.symbol}`, {
    headers: {
      Accept: "application/json",
      "User-Agent": "Bull-lion/1.0",
    },
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    throw new Error(`Gold API ${spec.symbol} responded ${response.status}`);
  }

  const payload: unknown = await response.json();
  const price = readPrice(payload);
  if (price == null) {
    throw new Error(`Gold API ${spec.symbol} did not return a price`);
  }

  return metalQuote(spec, price, readUpdatedAt(payload), false);
}

function readPrice(payload: unknown): number | null {
  if (!payload || typeof payload !== "object") return null;
  const price = (payload as { price?: unknown }).price;
  if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) return null;
  return price;
}

function readUpdatedAt(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const updatedAt = (payload as { updatedAt?: unknown }).updatedAt;
  if (typeof updatedAt !== "string") return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(updatedAt)) return null;
  return updatedAt;
}

function latestStamp(metals: MetalQuote[]): string {
  let latest = "";
  for (const metal of metals) {
    if (!metal.updatedAt || metal.fallback) continue;
    if (latest === "" || metal.updatedAt > latest) latest = metal.updatedAt;
  }
  return latest || SAMPLE_STAMP;
}
