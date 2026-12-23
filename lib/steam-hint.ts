/** First-visit steam-fog hint. Remembered on this device after the first reel touch or handle pull. */
export const STEAM_HINT_KEY = "bull-lion:steam-hint-dismissed";

/** Patchy evaporation lasts this long, then the overlays unmount. */
export const STEAM_HINT_CLEAR_MS = 2500;

export type SteamHintPhase = "boot" | "fogged" | "clearing" | "gone";

let phase: SteamHintPhase = "boot";
const listeners = new Set<() => void>();
let clearTimer: ReturnType<typeof setTimeout> | 0 = 0;
let clearStartedAt = 0;

function emit(): void {
  for (const listener of listeners) listener();
}

function store(): Storage | null {
  try {
    const root = globalThis as typeof globalThis & { localStorage?: Storage };
    return root.localStorage ?? null;
  } catch {
    return null;
  }
}

function readDismissed(): boolean {
  try {
    return store()?.getItem(STEAM_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

function writeDismissed(dismissed: boolean): void {
  try {
    if (dismissed) store()?.setItem(STEAM_HINT_KEY, "1");
    else store()?.removeItem(STEAM_HINT_KEY);
  } catch {
    /* Storage is optional. The hint still clears for this visit. */
  }
}

export function steamHintPhase(): SteamHintPhase {
  return phase;
}

/** Elapsed clear time survives overlay remounts while the reels are moving. */
export function steamHintClearElapsed(now = typeof performance === "undefined" ? 0 : performance.now()): number {
  if (phase !== "clearing" || clearStartedAt <= 0) return 0;
  return Math.max(0, now - clearStartedAt);
}

export function subscribeSteamHint(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Read storage after mount so the server HTML and the first client paint match. */
export function hydrateSteamHint(): void {
  if (phase !== "boot") return;
  phase = readDismissed() ? "gone" : "fogged";
  emit();
}

export function dismissSteamHint(): void {
  if (phase !== "fogged") return;
  writeDismissed(true);
  phase = "clearing";
  clearStartedAt = typeof performance === "undefined" ? 0 : performance.now();
  emit();
  clearTimeout(clearTimer);
  clearTimer = setTimeout(() => {
    if (phase !== "clearing") return;
    phase = "gone";
    emit();
  }, STEAM_HINT_CLEAR_MS);
}

export function resetSteamHint(): void {
  clearTimeout(clearTimer);
  clearStartedAt = 0;
  writeDismissed(false);
  phase = "fogged";
  emit();
}

/** Test helper: forget the in-memory phase so the next hydrate reads storage again. */
export function resetSteamHintRuntime(): void {
  clearTimeout(clearTimer);
  clearStartedAt = 0;
  phase = "boot";
}
