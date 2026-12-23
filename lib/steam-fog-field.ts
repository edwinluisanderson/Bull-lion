/** Distance-field fog clear. Origins bloom first; metal rims linger. */

export type FogKind = "melt" | "reels";

export type FogField = {
  width: number;
  height: number;
  /** Per-pixel clear cost. Higher values linger longer. */
  cost: Float32Array;
  maxCost: number;
  bloomCost: number;
  midCost: number;
  rimCost: number;
};

function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

function hash(ix: number, iy: number, seed: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = fade(x - x0);
  const fy = fade(y - y0);
  const a = hash(x0, y0, seed);
  const b = hash(x0 + 1, y0, seed);
  const c = hash(x0, y0 + 1, seed);
  const d = hash(x0 + 1, y0 + 1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Medium-scale fBm. Feature size is about 1/3 to 1/2 of one reel symbol. */
export function fogFbm(x: number, y: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let octave = 0; octave < 4; octave += 1) {
    sum += valueNoise(x * freq, y * freq, seed + octave * 19) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function originDistance(kind: FogKind, x: number, y: number, width: number, height: number): number {
  const cy = height * 0.5;
  const horizontal = Math.abs(y - cy);
  if (kind === "melt") return horizontal;
  const reel = width / 3;
  const vertical = Math.min(
    Math.abs(x - reel * 0.5),
    Math.abs(x - reel * 1.5),
    Math.abs(x - reel * 2.5),
  );
  return Math.min(horizontal, vertical);
}

function borderPenalty(kind: FogKind, x: number, y: number, width: number, height: number): number {
  const edge = Math.min(x, y, width - 1 - x, height - 1 - y);
  const span = Math.max(8, Math.min(width, height) * 0.16);
  const near = Math.max(0, 1 - edge / span);
  const corner = Math.max(0, 1 - Math.hypot(Math.min(x, width - 1 - x), Math.min(y, height - 1 - y)) / (span * 1.35));
  let penalty = near * near * (kind === "melt" ? 0.42 : 0.34) + corner * 0.18;
  if (kind === "melt") {
    // Glass-over-metal overlap is the last thin frame to clear.
    const overlap = Math.max(6, height * 0.16);
    const rim = Math.min(y, height - 1 - y, x, width - 1 - x);
    if (rim < overlap) penalty += 0.55 * (1 - rim / overlap);
  }
  return penalty;
}

export function buildFogField(width: number, height: number, kind: FogKind): FogField {
  const cost = new Float32Array(width * height);
  const feature = Math.max(10, (kind === "reels" ? width / 3 : height) * 0.42);
  let maxCost = 0.0001;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dist = originDistance(kind, x + 0.5, y + 0.5, width, height);
      const noise = (fogFbm(x / feature, y / feature, kind === "melt" ? 3 : 11) - 0.5) * feature * 0.85;
      const value = Math.max(0, dist + noise) + borderPenalty(kind, x, y, width, height) * Math.max(width, height) * 0.22;
      cost[y * width + x] = value;
      if (value > maxCost) maxCost = value;
    }
  }
  const bins = 256;
  const hist = new Uint32Array(bins);
  for (let i = 0; i < cost.length; i += 1) {
    const bin = Math.min(bins - 1, Math.floor((cost[i]! / maxCost) * (bins - 1)));
    hist[bin] += 1;
  }
  const at = (p: number) => {
    const target = Math.floor((cost.length - 1) * p);
    let seen = 0;
    for (let bin = 0; bin < bins; bin += 1) {
      seen += hist[bin]!;
      if (seen > target) return (bin / (bins - 1)) * maxCost;
    }
    return maxCost;
  };
  return {
    width,
    height,
    cost,
    maxCost,
    bloomCost: at(0.34),
    midCost: at(0.62),
    rimCost: at(0.93),
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.min(1, Math.max(0, t));
}

/** Threshold in cost units: fast origin bloom, then a slow linger on the metal rim. */
export function fogThreshold(field: FogField, elapsedMs: number, durationMs: number): number {
  if (elapsedMs <= 0) return -1;
  const t = Math.min(durationMs, elapsedMs);
  if (t < 650) return lerp(0, field.bloomCost, t / 650);
  if (t < 1200) return lerp(field.bloomCost, field.midCost, (t - 650) / 550);
  if (t < 2000) return lerp(field.midCost, field.rimCost, (t - 1200) / 800);
  return lerp(field.rimCost, field.maxCost + field.maxCost * 0.08, (t - 2000) / Math.max(1, durationMs - 2000));
}

export function fogAlpha(cost: number, threshold: number, feather: number): number {
  const edge0 = threshold - feather;
  const edge1 = threshold + feather;
  if (cost >= edge1) return 1;
  if (cost <= edge0) return 0;
  const u = (cost - edge0) / Math.max(0.0001, edge1 - edge0);
  return u * u * (3 - 2 * u);
}
