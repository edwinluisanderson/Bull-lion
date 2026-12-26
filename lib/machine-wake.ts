"use client";

import { useSyncExternalStore } from "react";

import { SHUTTER_ROLL_MS, type ShutterPhase } from "@/lib/brass-shutter";
import { prefersReducedMotion } from "@/lib/coin-press";
import { playShutterOpen } from "@/lib/shutter-sound";

let phase: ShutterPhase = "closed";
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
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

/** First lever pull or reel gesture. Does not re-render the slot machine or reels. */
export function wakeMachine(): void {
  if (phase !== "closed") return;
  playShutterOpen();
  if (typeof window !== "undefined" && prefersReducedMotion()) {
    phase = "open";
    emit();
    return;
  }
  phase = "rolling";
  emit();
  window.setTimeout(() => {
    phase = "open";
    emit();
  }, SHUTTER_ROLL_MS);
}

export function useShutterPhase(): ShutterPhase {
  return useSyncExternalStore(subscribeShutter, getShutterPhase, () => "closed");
}

export function resetMachineWakeForTests(): void {
  phase = "closed";
  listeners.clear();
}
