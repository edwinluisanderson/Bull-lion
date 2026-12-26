"use client";

import { useSyncExternalStore } from "react";

import { SHUTTER_ROLL_MS, type ShutterPhase } from "@/lib/brass-shutter";
import { prefersReducedMotion } from "@/lib/coin-press";
import { playShutterOpen, resetShutterSound } from "@/lib/shutter-sound";
import { STEAM_HINT_KEY, subscribeSteamHint, steamHintPhase } from "@/lib/steam-hint";

let phase: ShutterPhase = "closed";
let hydrated = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function fogDismissed(): boolean {
  try {
    return globalThis.localStorage?.getItem(STEAM_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

function rememberAwake(): void {
  try {
    globalThis.localStorage?.setItem(STEAM_HINT_KEY, "1");
  } catch {
    /* Storage is optional. The shutter still opens for this visit. */
  }
}

function markDocumentAwake(awake: boolean): void {
  if (typeof document === "undefined") return;
  if (awake) document.documentElement.setAttribute("data-shutter-awake", "1");
  else document.documentElement.removeAttribute("data-shutter-awake");
}

export function getShutterPhase(): ShutterPhase {
  return phase;
}

export function subscribeShutter(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Returning visits that already cleared the fog start open, with no wake-up clip. */
export function hydrateMachineWake(): void {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  subscribeSteamHint(() => {
    if (steamHintPhase() !== "fogged") return;
    if (phase === "closed") return;
    phase = "closed";
    resetShutterSound();
    markDocumentAwake(false);
    emit();
  });
  if (!fogDismissed()) return;
  phase = "open";
  markDocumentAwake(true);
  emit();
}

/** First lever pull or reel gesture. Does not re-render the slot machine or reels. */
export function wakeMachine(): void {
  if (phase !== "closed") return;
  rememberAwake();
  playShutterOpen();
  if (typeof window !== "undefined" && prefersReducedMotion()) {
    phase = "open";
    markDocumentAwake(true);
    emit();
    return;
  }
  phase = "rolling";
  emit();
  window.setTimeout(() => {
    phase = "open";
    emit();
    window.setTimeout(() => {
      if (phase !== "open") return;
      markDocumentAwake(true);
    }, 600);
  }, SHUTTER_ROLL_MS);
}

export function useShutterPhase(): ShutterPhase {
  return useSyncExternalStore(subscribeShutter, getShutterPhase, () => "closed");
}

export function resetMachineWakeForTests(): void {
  phase = "closed";
  hydrated = false;
  listeners.clear();
}
