import { WEIGHTS, type WeightSpec } from "@/lib/metals";
import { meltValue } from "@/lib/value";

/** True when this size, at the given piece count, is worth at least 1¢. Under 1¢ stays gray. */
export function weightShowsDollars(
  usdPerTroyOz: number,
  grams: number,
  pieces = 1,
): boolean {
  if (!Number.isFinite(usdPerTroyOz) || usdPerTroyOz <= 0) return false;
  if (!Number.isFinite(pieces) || pieces <= 0) return false;
  return meltValue(usdPerTroyOz, grams, pieces) >= 0.01;
}

/**
 * Closest affordable stop by grams. Ties keep the heavier stop.
 * If every stop is under 1¢, the current index stays.
 */
export function nearestAffordableWeightIndex(
  weights: readonly WeightSpec[],
  currentIndex: number,
  usdPerTroyOz: number,
  pieces = 1,
): number {
  const current = weights[currentIndex] ?? weights[0];
  if (!current) return 0;
  if (weightShowsDollars(usdPerTroyOz, current.grams, pieces)) return currentIndex;

  let best = currentIndex;
  let bestDistance = Number.POSITIVE_INFINITY;
  weights.forEach((weight, index) => {
    if (!weightShowsDollars(usdPerTroyOz, weight.grams, pieces)) return;
    const distance = Math.abs(weight.grams - current.grams);
    const heavierTie = distance === bestDistance && weight.grams > (weights[best]?.grams ?? 0);
    if (distance < bestDistance || heavierTie) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}

/**
 * Nearest offered count by piece distance.
 * An exact tie keeps the higher count. The previous distance comparison did
 * the same (`pieces > best`), and a stretch release prefers the higher stop too.
 * If nothing is offered, the highest count is the fallback.
 */
export function nearestOfferedCountIndex(
  counts: readonly number[],
  currentIndex: number,
  isOffered: (pieces: number) => boolean,
): number {
  if (counts.length === 0) return 0;
  const current = counts[currentIndex] ?? counts[0] ?? 0;
  const offered = counts
    .map((pieces, index) => ({ pieces, index }))
    .filter((entry) => isOffered(entry.pieces));
  if (offered.length === 0) return counts.length - 1;
  const selected = counts[currentIndex];
  if (selected !== undefined && isOffered(selected)) return currentIndex;
  return offered.reduce((best, entry) => {
    const distance = Math.abs(entry.pieces - current);
    const bestDistance = Math.abs(best.pieces - current);
    if (distance < bestDistance || (distance === bestDistance && entry.pieces > best.pieces)) return entry;
    return best;
  }).index;
}

/**
 * Piece-count stop to show for this weight.
 * The nearest count worth at least 1¢. A tie keeps the higher count.
 * If no count reaches 1¢, the highest count is the fallback.
 */
export function nearestAffordableCountIndex(
  counts: readonly number[],
  currentIndex: number,
  grams: number,
  usdPerTroyOz: number,
): number {
  return nearestOfferedCountIndex(counts, currentIndex, (pieces) =>
    weightShowsDollars(usdPerTroyOz, grams, pieces),
  );
}

export function affordableWeightIds(usdPerTroyOz: number, pieces = 1): string[] {
  return WEIGHTS.filter((weight) => weightShowsDollars(usdPerTroyOz, weight.grams, pieces)).map(
    (weight) => weight.id,
  );
}
