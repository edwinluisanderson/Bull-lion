import { parsePriceBook, type PriceBook } from "@/lib/price-book";

/** Last complete live book on this device. The Nov 12 card is never written here. */
export const PRICE_BACKUP_KEY = "bull-lion-price-backup";

export type KeyValueStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export function browserPriceStore(): KeyValueStore | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

/** A book that actually carries a market price, not the workshop card. */
export function hasLiveMetal(book: PriceBook): boolean {
  return book.source !== "sample" && book.metals.some((metal) => !metal.fallback);
}

/** Every metal came from a feed, so the book is safe to keep as the last good price. */
export function isCompletePriceBook(book: PriceBook): boolean {
  return book.source !== "sample" && book.metals.every((metal) => !metal.fallback);
}

export function savePriceBackup(store: KeyValueStore, book: PriceBook): void {
  if (!isCompletePriceBook(book)) return;
  try {
    store.setItem(PRICE_BACKUP_KEY, JSON.stringify(book));
  } catch {
    /* Private mode and quota failures leave the previous save in place. */
  }
}

export function readPriceBackup(store: KeyValueStore): PriceBook | null {
  let raw: string | null = null;
  try {
    raw = store.getItem(PRICE_BACKUP_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = parsePriceBook(JSON.parse(raw));
    if (!parsed || !isCompletePriceBook(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function fillFromSaved(incoming: PriceBook, saved: PriceBook | null): PriceBook {
  if (!saved) return incoming;
  if (!incoming.metals.some((metal) => metal.fallback)) return incoming;
  const prior = new Map(saved.metals.map((metal) => [metal.symbol, metal]));
  const metals = incoming.metals.map((metal) => {
    if (!metal.fallback) return metal;
    const kept = prior.get(metal.symbol);
    if (!kept || kept.fallback) return metal;
    return kept;
  });
  return {
    ...incoming,
    source: metals.some((metal) => metal.fallback) ? "partial" : "live",
    metals,
  };
}

function firstComplete(books: Array<PriceBook | null>): PriceBook | null {
  for (const book of books) {
    if (book && isCompletePriceBook(book)) return book;
  }
  return null;
}

/**
 * What the glass should show after one check.
 * A failed check keeps the last complete book (the one on the glass, then the
 * one saved on the device) and only then the workshop card. The saved book's
 * `fetchedAt` is the time that price was fetched.
 */
export function bookAfterCheck(
  current: PriceBook,
  incoming: PriceBook | null,
  saved: PriceBook | null,
): { book: PriceBook; gotPrice: boolean } {
  if (incoming && hasLiveMetal(incoming)) {
    return { book: fillFromSaved(incoming, saved), gotPrice: true };
  }
  const kept = firstComplete([current, saved]);
  if (kept) return { book: kept, gotPrice: false };
  return { book: incoming ?? current, gotPrice: false };
}
