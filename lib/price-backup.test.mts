import assert from "node:assert/strict";
import test from "node:test";

import { METAL_CATALOG } from "@/lib/metals";
import {
  PRICE_BACKUP_KEY,
  bookAfterCheck,
  isCompletePriceBook,
  readPriceBackup,
  savePriceBackup,
  type KeyValueStore,
} from "@/lib/price-backup";
import { samplePriceBook, type PriceBook } from "@/lib/price-book";

function memoryStore(): KeyValueStore & { raw: () => string | null } {
  const values = new Map<string, string>();
  return {
    getItem(key) {
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      values.set(key, value);
    },
    raw() {
      return values.get(PRICE_BACKUP_KEY) ?? null;
    },
  };
}

function liveBook(fetchedAt: string, goldPrice = 4100): PriceBook {
  const sample = samplePriceBook();
  return {
    source: "live",
    fetchedAt,
    note: sample.note,
    metals: sample.metals.map((metal) =>
      metal.symbol === "XAU"
        ? { ...metal, quotedPrice: goldPrice, fallback: false, updatedAt: fetchedAt }
        : { ...metal, fallback: false, updatedAt: fetchedAt },
    ),
  };
}

test("a failed check shows the saved price and the time that price was fetched", () => {
  const savedAt = "2026-12-14T15:04:00.000Z";
  const saved = liveBook(savedAt, 4321);
  const store = memoryStore();
  savePriceBackup(store, saved);
  const restored = readPriceBackup(store);
  assert.equal(restored?.fetchedAt, savedAt);
  assert.equal(restored?.metals.find((metal) => metal.symbol === "XAU")?.quotedPrice, 4321);

  const shown = bookAfterCheck(samplePriceBook(), samplePriceBook(), restored);
  assert.equal(shown.gotPrice, false);
  assert.equal(shown.book.fetchedAt, savedAt);
  assert.equal(shown.book.metals.find((metal) => metal.symbol === "XAU")?.quotedPrice, 4321);
  assert.notEqual(shown.book.fetchedAt, samplePriceBook().fetchedAt);
});

test("with nothing saved, a failed check keeps the workshop card", () => {
  const sample = samplePriceBook();
  const shown = bookAfterCheck(sample, null, null);
  assert.equal(shown.gotPrice, false);
  assert.equal(shown.book.source, "sample");
  assert.equal(shown.book.fetchedAt, sample.fetchedAt);
  assert.equal(isCompletePriceBook(sample), false);

  const store = memoryStore();
  savePriceBackup(store, sample);
  assert.equal(store.raw(), null);
  assert.equal(readPriceBackup(store), null);
});

test("a good check replaces the saved book and a later failure keeps that newer stamp", () => {
  const older = liveBook("2026-12-14T10:00:00.000Z", 4000);
  const newer = liveBook("2026-12-14T18:30:00.000Z", 4555);
  const store = memoryStore();
  savePriceBackup(store, older);

  const checked = bookAfterCheck(older, newer, readPriceBackup(store));
  assert.equal(checked.gotPrice, true);
  assert.equal(checked.book.fetchedAt, "2026-12-14T18:30:00.000Z");
  savePriceBackup(store, checked.book);

  const failed = bookAfterCheck(checked.book, samplePriceBook(), readPriceBackup(store));
  assert.equal(failed.gotPrice, false);
  assert.equal(failed.book.fetchedAt, "2026-12-14T18:30:00.000Z");
  assert.equal(failed.book.metals.find((metal) => metal.symbol === "XAU")?.quotedPrice, 4555);
});

test("a saved book has to include every metal the catalog uses", () => {
  const book = liveBook("2026-12-14T12:00:00.000Z");
  const dropped: PriceBook = {
    ...book,
    metals: book.metals.filter((metal) => metal.symbol !== "HG"),
  };
  const store = memoryStore();
  store.setItem(PRICE_BACKUP_KEY, JSON.stringify(dropped));
  assert.equal(readPriceBackup(store), null);
  assert.equal(METAL_CATALOG.length, 5);

  store.setItem(PRICE_BACKUP_KEY, "{");
  assert.equal(readPriceBackup(store), null);
});

test("a partial book fills missing metals from the save without moving the check time", () => {
  const saved = liveBook("2026-12-13T08:00:00.000Z", 3900);
  const savedCopper = 5.55;
  const withCopper: PriceBook = {
    ...saved,
    metals: saved.metals.map((metal) =>
      metal.symbol === "HG" ? { ...metal, quotedPrice: savedCopper } : metal,
    ),
  };
  const incoming = liveBook("2026-12-14T19:00:00.000Z", 4200);
  const partial: PriceBook = {
    ...incoming,
    source: "partial",
    metals: incoming.metals.map((metal) =>
      metal.symbol === "HG" ? { ...metal, fallback: true, quotedPrice: 6.3, updatedAt: null } : metal,
    ),
  };
  const shown = bookAfterCheck(samplePriceBook(), partial, withCopper);
  assert.equal(shown.gotPrice, true);
  assert.equal(shown.book.fetchedAt, "2026-12-14T19:00:00.000Z");
  assert.equal(shown.book.source, "live");
  assert.equal(shown.book.metals.find((metal) => metal.symbol === "XAU")?.quotedPrice, 4200);
  assert.equal(shown.book.metals.find((metal) => metal.symbol === "HG")?.quotedPrice, savedCopper);
  assert.equal(shown.book.metals.find((metal) => metal.symbol === "HG")?.fallback, false);
});
