import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { ReelTuneDock } from "@/components/reel-tune-panel";
import {
  COAST_SOUND_DEFAULTS,
  COAST_SOUND_MIN_SPEED_DEFAULT,
  clampCoastSoundMinSpeed,
  clampCoastSoundMode,
  clampCoastSoundTune,
  freeCoastSoundActive,
  playFreeCoastPass,
  readStoredCoastSound,
  stepCoastSoundMinSpeed,
} from "@/lib/coast-sound";
import { FLAP_MAX_PER_WINDOW, FLAP_WINDOW_MS, nextFlapSound, playReelCoastFlap, resetFlapSoundForTests } from "@/lib/flap-sound";
import {
  REEL_TUNE_DEFAULTS,
  REEL_TUNE_STORAGE_KEY,
  type TuneStorage,
  getCoastSoundTune,
  hydrateReelTune,
  resetReelTune,
  setCoastSoundTune,
  setReelTune,
} from "@/lib/reel-tune";

function memoryStorage(): TuneStorage & { dump(): string | null } {
  let raw: string | null = null;
  return {
    getItem(key: string) {
      return key === REEL_TUNE_STORAGE_KEY ? raw : null;
    },
    setItem(key: string, value: string) {
      if (key === REEL_TUNE_STORAGE_KEY) raw = value;
    },
    removeItem(key: string) {
      if (key === REEL_TUNE_STORAGE_KEY) raw = null;
    },
    dump() {
      return raw;
    },
  };
}

const fastCoast = {
  phase: "coast",
  pullClock: false,
  flickCoastLeft: 1.2,
  fingerBraking: false,
  speed: 24,
  minSpeed: 18,
};

test("free-coast sound defaults to split-flap at 18 faces/sec", () => {
  resetReelTune(null);
  assert.equal(COAST_SOUND_DEFAULTS.coastSoundMode, "flap");
  assert.equal(COAST_SOUND_DEFAULTS.coastSoundMinSpeed, 18);
  assert.equal(COAST_SOUND_MIN_SPEED_DEFAULT, 18);
  assert.deepEqual(getCoastSoundTune(), COAST_SOUND_DEFAULTS);
  assert.equal(clampCoastSoundMode("nope"), "flap");
  assert.equal(clampCoastSoundMode("dull"), "dull");
  assert.equal(clampCoastSoundMode("silent"), "silent");
  assert.equal(clampCoastSoundMinSpeed(-4), 0);
  assert.equal(clampCoastSoundMinSpeed(31), 30);
  assert.equal(clampCoastSoundMinSpeed(17.4), 17);
  assert.equal(clampCoastSoundMinSpeed("nope"), 18);
  assert.equal(stepCoastSoundMinSpeed(COAST_SOUND_DEFAULTS, 1).coastSoundMinSpeed, 19);
  assert.equal(stepCoastSoundMinSpeed({ ...COAST_SOUND_DEFAULTS, coastSoundMinSpeed: 0 }, -1).coastSoundMinSpeed, 0);
  assert.equal(stepCoastSoundMinSpeed({ ...COAST_SOUND_DEFAULTS, coastSoundMinSpeed: 30 }, 1).coastSoundMinSpeed, 30);
});

test("soft free-coast sound needs a fast finger flick with no brake and no pull", () => {
  assert.equal(freeCoastSoundActive(fastCoast), true);
  assert.equal(freeCoastSoundActive({ ...fastCoast, speed: -18 }), true);
  assert.equal(freeCoastSoundActive({ ...fastCoast, speed: 17.9 }), false);
  assert.equal(freeCoastSoundActive({ ...fastCoast, speed: 18 }), true);
  assert.equal(freeCoastSoundActive({ ...fastCoast, minSpeed: 0, speed: 0 }), true);
  assert.equal(freeCoastSoundActive({ ...fastCoast, flickCoastLeft: 0 }), false);
  assert.equal(freeCoastSoundActive({ ...fastCoast, flickCoastLeft: -0.01 }), false);
  assert.equal(freeCoastSoundActive({ ...fastCoast, fingerBraking: true }), false);
  assert.equal(freeCoastSoundActive({ ...fastCoast, pullClock: true }), false);
  assert.equal(freeCoastSoundActive({ ...fastCoast, phase: "drag" }), false);
  assert.equal(freeCoastSoundActive({ ...fastCoast, phase: "snap" }), false);
  assert.equal(freeCoastSoundActive({ ...fastCoast, phase: "script" }), false);
});

test("coast sound tune survives storage, ignores older payloads, and Reset restores it", () => {
  const storage = memoryStorage();
  try {
    setCoastSoundTune({ coastSoundMode: "silent", coastSoundMinSpeed: 9 }, storage);
    setReelTune({ still: 12 }, storage);
    assert.equal(getCoastSoundTune().coastSoundMode, "silent");
    assert.equal(getCoastSoundTune().coastSoundMinSpeed, 9);
    const again = hydrateReelTune(storage);
    assert.equal(again.still, 12);
    assert.equal(getCoastSoundTune().coastSoundMode, "silent");
    assert.equal(getCoastSoundTune().coastSoundMinSpeed, 9);
    assert.deepEqual(readStoredCoastSound(null), COAST_SOUND_DEFAULTS);
    assert.deepEqual(readStoredCoastSound("not json"), COAST_SOUND_DEFAULTS);
    assert.deepEqual(
      readStoredCoastSound(JSON.stringify({ v: 3, values: { coastSoundMode: "dull", coastSoundMinSpeed: 4 } })),
      COAST_SOUND_DEFAULTS,
    );
    const omitted = readStoredCoastSound(JSON.stringify({ v: 4, values: { still: 14 } }));
    assert.deepEqual(omitted, COAST_SOUND_DEFAULTS);
    const clamped = readStoredCoastSound(
      JSON.stringify({ v: 4, values: { coastSoundMode: "loud", coastSoundMinSpeed: 99 } }),
    );
    assert.equal(clamped.coastSoundMode, "flap");
    assert.equal(clamped.coastSoundMinSpeed, 30);
    const restored = resetReelTune(storage);
    assert.deepEqual(restored, REEL_TUNE_DEFAULTS);
    assert.deepEqual(getCoastSoundTune(), COAST_SOUND_DEFAULTS);
    assert.equal(storage.dump(), null);
  } finally {
    resetReelTune(storage);
  }
});

test("the reel uses the free-coast gate and keeps the loud ratchet, landing, and pull paths", () => {
  const reel = readFileSync(new URL("../components/reel.tsx", import.meta.url), "utf8");
  const coast = readFileSync(new URL("./coast-sound.ts", import.meta.url), "utf8");
  const flap = readFileSync(new URL("./flap-sound.ts", import.meta.url), "utf8");
  assert.match(reel, /freeCoastSoundActive\(/);
  assert.match(reel, /playFreeCoastPass\(coastTune\.coastSoundMode, audioSpin\)/);
  assert.match(reel, /if \(detent\.sound\) \{/);
  assert.match(reel, /playReelClick\(audioSpin, false, false, false\)/);
  assert.match(reel, /playSettledLanding\(\)/);
  assert.match(reel, /pullClock/);
  assert.match(reel, /flickCoastLeft/);
  assert.match(reel, /fingerBraking/);
  assert.match(coast, /playReelClick\(audioSpin, true, false, false\)/);
  assert.match(coast, /playReelCoastFlap\(\)/);
  assert.match(coast, /if \(mode === "silent"\) return/);
  assert.match(flap, /export function playReelCoastFlap/);
  assert.match(flap, /nextFlapSound\(gate, now\)/);
  const play = flap.slice(flap.indexOf("export function playReelCoastFlap"), flap.indexOf("function startFlapTick"));
  assert.match(play, /spinSoundEnabled\(\)/);
  assert.match(play, /pageVisibility\(\) !== "visible"/);
  assert.equal(play.includes("flippingFlapsAudible"), false);
});

test("free-coast flap ticks keep the 2-per-45ms throttle", () => {
  resetFlapSoundForTests();
  const previousDocument = globalThis.document;
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { visibilityState: "visible" },
  });
  try {
    assert.equal(FLAP_MAX_PER_WINDOW, 2);
    assert.equal(FLAP_WINDOW_MS, 45);
    const first = nextFlapSound({ stamp: 0, count: 0 }, 10);
    assert.equal(first.play, true);
    const second = nextFlapSound(first.gate, 12);
    assert.equal(second.play, true);
    const third = nextFlapSound(second.gate, 14);
    assert.equal(third.play, false);
    playReelCoastFlap(10);
    playReelCoastFlap(12);
    assert.equal(playReelCoastFlap(14), false);
    assert.equal(typeof playFreeCoastPass, "function");
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: { visibilityState: "hidden" },
    });
    resetFlapSoundForTests();
    assert.equal(playReelCoastFlap(80), false);
  } finally {
    resetFlapSoundForTests();
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: previousDocument,
    });
  }
});

test("the Tune panel shows the free-coast sound switch and min-speed slider", () => {
  const html = renderToStaticMarkup(
    createElement(ReelTuneDock, {
      open: true,
      tune: REEL_TUNE_DEFAULTS,
      coast: COAST_SOUND_DEFAULTS,
      onToggle() {},
      onTune() {},
      onReset() {},
    }),
  );
  assert.match(html, /Free-coast sound/);
  assert.match(html, /Split-flap/);
  assert.match(html, /Muffled pawl/);
  assert.match(html, /Silent/);
  assert.match(html, /Coast sound min speed/);
  assert.match(html, /type="range"/);
  assert.match(html, /min="0"/);
  assert.match(html, /max="30"/);
  assert.match(html, /Default 18/);
  assert.match(html, /Default Split-flap/);
  assert.match(html, /aria-pressed="true"/);
  const dull = renderToStaticMarkup(
    createElement(ReelTuneDock, {
      open: true,
      tune: REEL_TUNE_DEFAULTS,
      coast: { coastSoundMode: "dull", coastSoundMinSpeed: 7 },
      onToggle() {},
      onTune() {},
      onReset() {},
    }),
  );
  assert.match(dull, /value="7"/);
  assert.match(dull, /aria-pressed="true"[^>]*>Muffled pawl</);
  const silent = renderToStaticMarkup(
    createElement(ReelTuneDock, {
      open: true,
      tune: REEL_TUNE_DEFAULTS,
      coast: { coastSoundMode: "silent", coastSoundMinSpeed: 0 },
      onToggle() {},
      onTune() {},
      onReset() {},
    }),
  );
  assert.match(silent, /value="0"/);
  assert.match(silent, />Silent</);
  assert.equal(clampCoastSoundTune({ coastSoundMode: "dull", coastSoundMinSpeed: 22 }).coastSoundMode, "dull");
});
