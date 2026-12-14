import assert from "node:assert/strict";
import test from "node:test";

import { BACKUP_FEED_NAME, chartSymbolFor, readChartQuote } from "@/lib/backup-feed";
import { METAL_CATALOG } from "@/lib/metals";
import { priceBookNote } from "@/lib/price-book";

test("the backup chart covers every metal in the same units the catalog quotes", () => {
  assert.equal(BACKUP_FEED_NAME, "Yahoo Finance");
  assert.deepEqual(
    METAL_CATALOG.map((metal) => chartSymbolFor(metal.symbol)),
    ["GC=F", "SI=F", "PL=F", "PA=F", "HG=F"],
  );
  assert.equal(chartSymbolFor("BTC"), null);
});

test("a Yahoo chart payload yields a positive price and an ISO exchange time", () => {
  const quote = readChartQuote({
    chart: {
      result: [
        {
          meta: {
            regularMarketPrice: 5.315,
            regularMarketTime: 1797276967,
          },
        },
      ],
    },
  });
  assert.equal(quote?.price, 5.315);
  assert.equal(quote?.updatedAt, new Date(1797276967 * 1000).toISOString());
  assert.equal(readChartQuote({ chart: { result: [{ meta: { regularMarketPrice: 0 } }] } }), null);
  assert.equal(readChartQuote(null), null);
  assert.equal(readChartQuote({ chart: { result: [] } }), null);
});

test("the price note names the backup feed only when Gold API missed", () => {
  const live = priceBookNote(
    [
      { name: "Gold", origin: "gold" },
      { name: "Copper", origin: "gold" },
    ],
    BACKUP_FEED_NAME,
  );
  assert.match(live, /Gold API/);
  assert.equal(live.includes(BACKUP_FEED_NAME), false);

  const backup = priceBookNote(
    METAL_CATALOG.map((metal) => ({ name: metal.name, origin: "backup" as const })),
    BACKUP_FEED_NAME,
  );
  assert.match(backup, /Yahoo Finance/);
  assert.match(backup, /every metal/);
});
