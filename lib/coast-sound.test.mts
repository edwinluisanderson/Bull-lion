import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { ReelTuneDock } from "@/components/reel-tune-panel";
import {
  COAST_SOUND_DEFAULTS,
  COAST_SOUND_MODES,
  COAST_SOUND_VOLUME_DEFAULT,
  HAND_DRAG_IDLE_MS,
  clampCoastSoundMode,
  clampCoastSoundTone,
  clampCoastSoundTune,
  clampCoastSoundVolume,
  coastSoundGain,
  coastToneFrequency,
  COAST_SOUND_TONE_DEFAULT,
  dragRatchetSilent,
  fingerFlickCoastLive,
  freeCoastSoundActive,
  layerCoastLive,
  loudRatchetPass,
  playFreeCoastPass,
  softCoastPass,
  readStoredCoastSound,
  stepCoastSoundTone,
  stepCoastSoundVolume,
} from "@/lib/coast-sound";
import { coastMuffleFilter, resetCoastToneForTests, setCoastTonePercent } from "@/lib/coast-tone";
import { APP_PREVIEW_VERSION, APP_VERSION, PREVIEW_ROUND, appVersionBadge } from "@/lib/version";
import { FLAP_MAX_PER_WINDOW, FLAP_WINDOW_MS, nextFlapSound, playReelCoastFlap, resetFlapSoundForTests } from "@/lib/flap-sound";
import {
  COAST_SOUND_URLS,
  FORTUNE_CLIP_URLS,
  FREEWHEEL_FADE_S,
  FREEWHEEL_LOOP_URL,
  FREEWHEEL_RATE_MAX,
  FREEWHEEL_RATE_MIN,
  FREEWHEEL_GAIN,
  FREEWHEEL_TICK_GAIN,
  FREEWHEEL_TICK_HIGHPASS_HZ,
  FREEWHEEL_TICK_HIGHPASS_Q,
  FREEWHEEL_TICK_RATE_MAX,
  FREEWHEEL_TICK_RATE_MIN,
  FREEWHEEL_TICK_URLS,
  FREEWHEEL_TICK_VOL_MAX,
  FREEWHEEL_TICK_VOL_MIN,
  createFreewheelVoice,
  fortunePlaybackRate,
  freewheelPlaybackRate,
  freewheelTickGain,
  freewheelTickPlaybackRate,
  pickFortuneIndex,
  playFortuneTick,
  playFreewheelTick,
  resetCoastWheelSoundsForTests,
  setCoastWheelBuffersForTests,
} from "@/lib/freewheel-sound";
import { resetReelClickForTests } from "@/lib/reel-click";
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
import { setSpinSoundEnabledForTests } from "@/lib/spin-overlay";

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
  pullFreeSpin: false,
  flickCoastLeft: 1.2,
  fingerBraking: false,
};

type FakeParam = {
  value: number;
  cancelScheduledValues(): void;
  setValueAtTime(value: number): void;
  linearRampToValueAtTime(value: number, time: number): void;
  setTargetAtTime(value: number): void;
};

class FakeAudio {
  state: AudioContextState = "running";
  currentTime = 0;
  destination = {};
  starts = 0;
  stops = 0;
  loops = 0;
  rates: number[] = [];
  gains: number[] = [];
  buffers: Array<object | null> = [];
  ramps: Array<{ value: number; time: number }> = [];
  sources: Array<{ loop: boolean; buffer: object | null; stop(): void }> = [];

  resume() {
    this.state = "running";
    return Promise.resolve();
  }

  createGain = () => {
    const gain: FakeParam = {
      value: 1,
      cancelScheduledValues() {},
      setValueAtTime(value: number) {
        gain.value = value;
      },
      linearRampToValueAtTime: (value: number, time: number) => {
        this.ramps.push({ value, time });
        gain.value = value;
      },
      setTargetAtTime(value: number) {
        gain.value = value;
      },
    };
    return { gain, connect() {} };
  };

  filters: Array<{ type: string; frequency: number; Q: number }> = [];

  createBiquadFilter = () => {
    const filter = {
      type: "",
      Q: { value: 0 },
      frequency: { value: 20000 },
      connect() {},
    };
    this.filters.push({
      get type() {
        return filter.type;
      },
      get frequency() {
        return filter.frequency.value;
      },
      get Q() {
        return filter.Q.value;
      },
    } as { type: string; frequency: number; Q: number });
    return filter;
  };

  createBufferSource = () => {
    const source = {
      buffer: null as object | null,
      loop: false,
      gainNode: null as { value: number } | null,
      playbackRate: {
        value: 1,
        setTargetAtTime(value: number) {
          source.playbackRate.value = value;
        },
      },
      connect(node?: { gain?: { value: number } }) {
        source.gainNode = node?.gain ?? null;
      },
      start: () => {
        this.starts += 1;
        this.rates.push(source.playbackRate.value);
        this.gains.push(source.gainNode?.value ?? -1);
        this.buffers.push(source.buffer);
        if (source.loop) this.loops += 1;
      },
      stop: () => {
        this.stops += 1;
      },
    };
    this.sources.push(source);
    return source;
  };
}

function installAudio() {
  const fake = new FakeAudio();
  const host = globalThis as typeof globalThis & {
    window?: typeof globalThis;
    AudioContext?: new () => FakeAudio;
    document?: { visibilityState: string; addEventListener?: typeof document.addEventListener };
  };
  Object.defineProperty(host, "window", { configurable: true, writable: true, value: host });
  Object.defineProperty(host, "AudioContext", {
    configurable: true,
    writable: true,
    value: function AudioContext() {
      return fake;
    },
  });
  Object.defineProperty(host, "document", {
    configurable: true,
    value: {
      visibilityState: "visible",
      addEventListener() {},
    },
  });
  resetReelClickForTests();
  resetCoastWheelSoundsForTests();
  setCoastWheelBuffersForTests({ id: "loop" } as unknown as AudioBuffer, [
    { id: 1 } as unknown as AudioBuffer,
    { id: 2 } as unknown as AudioBuffer,
    { id: 3 } as unknown as AudioBuffer,
    { id: 4 } as unknown as AudioBuffer,
    { id: 5 } as unknown as AudioBuffer,
    { id: 6 } as unknown as AudioBuffer,
  ], [
    { id: "t1" } as unknown as AudioBuffer,
    { id: "t2" } as unknown as AudioBuffer,
    { id: "t3" } as unknown as AudioBuffer,
    { id: "t4" } as unknown as AudioBuffer,
    { id: "t5" } as unknown as AudioBuffer,
    { id: "t6" } as unknown as AudioBuffer,
    { id: "t7" } as unknown as AudioBuffer,
    { id: "t8" } as unknown as AudioBuffer,
    { id: "t9" } as unknown as AudioBuffer,
  ]);
  setSpinSoundEnabledForTests(true);
  return fake;
}

test("free-coast sound defaults to freewheel ticks, Layer, and 10% volume", () => {
  resetReelTune(null);
  assert.deepEqual([...COAST_SOUND_MODES], ["freewheel-ticks", "freewheel", "fortune", "flap", "dull", "silent"]);
  assert.equal(COAST_SOUND_DEFAULTS.coastSoundMode, "freewheel-ticks");
  assert.equal(COAST_SOUND_DEFAULTS.coastSoundVolume, 10);
  assert.equal(COAST_SOUND_DEFAULTS.coastSoundMix, "layer");
  assert.equal(COAST_SOUND_DEFAULTS.coastSoundTone, 40);
  assert.equal(COAST_SOUND_TONE_DEFAULT, 40);
  assert.equal(COAST_SOUND_VOLUME_DEFAULT, 10);
  assert.deepEqual(getCoastSoundTune(), COAST_SOUND_DEFAULTS);
  assert.equal(clampCoastSoundVolume(-4), 0);
  assert.equal(clampCoastSoundVolume(140), 100);
  assert.equal(clampCoastSoundVolume(37), 35);
  assert.equal(clampCoastSoundVolume("nope"), 10);
  assert.equal(stepCoastSoundVolume(COAST_SOUND_DEFAULTS, 1).coastSoundVolume, 15);
  assert.equal(coastSoundGain(0.34, 100), 0.34);
  assert.equal(coastSoundGain(0.34, 10), 0.34 * 0.1);
  assert.equal(coastSoundGain(0.22, 10), 0.22 * 0.1);
  assert.equal(coastSoundGain(0.34, 0), 0);
  assert.ok(Math.abs(coastSoundGain(FREEWHEEL_TICK_GAIN, 10) - 0.034) < 1e-12);
  assert.equal(clampCoastSoundMode("nope"), "freewheel-ticks");
  assert.equal(clampCoastSoundMode("freewheel"), "freewheel");
  assert.equal(clampCoastSoundMode("fortune"), "fortune");
  assert.equal(clampCoastSoundMode("flap"), "flap");
  assert.equal(clampCoastSoundMode("dull"), "dull");
  assert.equal(clampCoastSoundMode("silent"), "silent");
  assert.equal(clampCoastSoundTone(-4), 0);
  assert.equal(clampCoastSoundTone(140), 100);
  assert.equal(clampCoastSoundTone(37), 35);
  assert.equal(clampCoastSoundTone("nope"), 40);
  assert.equal(stepCoastSoundTone(COAST_SOUND_DEFAULTS, 1).coastSoundTone, 45);
  assert.equal(coastToneFrequency(0), 19000);
  assert.equal(coastToneFrequency(40), 3000);
  assert.equal(coastToneFrequency(100), 850);
  assert.ok(coastToneFrequency(20) > coastToneFrequency(40));
  assert.ok(coastToneFrequency(40) > coastToneFrequency(80));
});

test("preview builds show the round on the version badge", () => {
  assert.equal(APP_VERSION, "v8.8");
  assert.equal(PREVIEW_ROUND, 12);
  assert.equal(APP_PREVIEW_VERSION, "v8.8-12");
  assert.equal(appVersionBadge("preview"), "v8.8-12");
  assert.equal(appVersionBadge("production"), "v8.8");
  assert.equal(appVersionBadge(""), "v8.8");
});

test("free-coast voices pass through a low-pass that follows Tone / Muffle", () => {
  const fake = installAudio();
  resetCoastToneForTests();
  try {
    setCoastTonePercent(40);
    const destination = { connect() {} } as unknown as AudioNode;
    const filter = coastMuffleFilter(fake as unknown as BaseAudioContext, destination) as unknown as {
      type: string;
      frequency: { value: number };
    };
    assert.equal(filter.type, "lowpass");
    assert.equal(filter.frequency.value, 3000);
    setCoastTonePercent(100);
    assert.equal(filter.frequency.value, 850);
    setCoastTonePercent(0);
    assert.equal(filter.frequency.value, 19000);
    assert.equal(playFreewheelTick(18, 10, () => 0, 1), true);
    assert.equal(fake.filters.some((entry) => entry.type === "lowpass"), true);
  } finally {
    resetCoastToneForTests();
    resetCoastWheelSoundsForTests();
    resetReelClickForTests();
    setSpinSoundEnabledForTests(true);
  }
});

test("soft free-coast sound stays on during free spin and stops when braking engages", () => {
  assert.equal(freeCoastSoundActive(fastCoast), true);
  assert.equal(freeCoastSoundActive({ ...fastCoast, flickCoastLeft: 0 }), false);
  assert.equal(freeCoastSoundActive({ ...fastCoast, flickCoastLeft: -0.01 }), false);
  assert.equal(freeCoastSoundActive({ ...fastCoast, fingerBraking: true }), false);
  assert.equal(freeCoastSoundActive({ ...fastCoast, pullClock: true, pullFreeSpin: true }), true);
  assert.equal(freeCoastSoundActive({ ...fastCoast, pullClock: true, pullFreeSpin: false }), false);
  assert.equal(freeCoastSoundActive({ ...fastCoast, phase: "drag" }), false);
  assert.equal(freeCoastSoundActive({ ...fastCoast, phase: "snap" }), false);
  assert.equal(freeCoastSoundActive({ ...fastCoast, phase: "script" }), false);
  assert.equal(
    fingerFlickCoastLive({ phase: "coast", pullClock: false, flickReleased: true, fingerBraking: false }),
    true,
  );
  assert.equal(
    fingerFlickCoastLive({ phase: "drag", pullClock: false, flickReleased: true, fingerBraking: true }),
    true,
  );
  assert.equal(
    freeCoastSoundActive({
      phase: "drag",
      pullClock: false,
      pullFreeSpin: false,
      flickCoastLeft: 0,
      fingerBraking: true,
    }),
    false,
  );
  assert.equal(
    fingerFlickCoastLive({ phase: "coast", pullClock: true, flickReleased: true, fingerBraking: false }),
    true,
  );
  assert.equal(
    fingerFlickCoastLive({ phase: "idle", pullClock: false, flickReleased: true, fingerBraking: false }),
    false,
  );
});

test("Layer plays the soft coast sound on a hand drag and every turning reel", () => {
  assert.equal(
    layerCoastLive({
      phase: "drag",
      pullClock: false,
      flickReleased: false,
      fingerBraking: false,
      handTurning: true,
    }),
    true,
  );
  assert.equal(
    layerCoastLive({
      phase: "drag",
      pullClock: false,
      flickReleased: false,
      fingerBraking: false,
      handTurning: false,
    }),
    false,
  );
  assert.equal(softCoastPass({ mix: "layer", freeCoastActive: false, layerLive: true }), true);
  assert.equal(softCoastPass({ mix: "swap", freeCoastActive: false, layerLive: true }), false);
  assert.equal(softCoastPass({ mix: "swap", freeCoastActive: true, layerLive: false }), true);
  assert.equal(loudRatchetPass({ phase: "drag", fingerBraking: false, freeCoastActive: false }), false);
  assert.equal(
    layerCoastLive({
      phase: "coast",
      pullClock: false,
      flickReleased: true,
      fingerBraking: false,
      handTurning: false,
    }),
    true,
  );
  assert.equal(
    layerCoastLive({
      phase: "coast",
      pullClock: true,
      flickReleased: true,
      fingerBraking: false,
      handTurning: false,
    }),
    true,
  );
  assert.equal(
    layerCoastLive({
      phase: "idle",
      pullClock: false,
      flickReleased: false,
      fingerBraking: false,
      handTurning: false,
    }),
    false,
  );
  assert.equal(
    layerCoastLive({
      phase: "snap",
      pullClock: false,
      flickReleased: true,
      fingerBraking: false,
      handTurning: false,
    }),
    true,
  );
});

test("touch, drag, and free spin stay off the loud ratchet, and nudges keep it", () => {
  assert.equal(dragRatchetSilent("drag", false), true);
  assert.equal(dragRatchetSilent("drag", true), false);
  assert.equal(dragRatchetSilent("coast", false), false);
  assert.equal(loudRatchetPass({ phase: "drag", fingerBraking: false, freeCoastActive: false }), false);
  assert.equal(loudRatchetPass({ phase: "drag", fingerBraking: true, freeCoastActive: false }), true);
  const launch = freeCoastSoundActive({
    phase: "coast",
    pullClock: false,
    pullFreeSpin: false,
    flickCoastLeft: 3,
    fingerBraking: false,
  });
  assert.equal(launch, true);
  assert.equal(loudRatchetPass({ phase: "coast", fingerBraking: false, freeCoastActive: launch }), false);
  const braking = freeCoastSoundActive({
    phase: "coast",
    pullClock: false,
    pullFreeSpin: false,
    flickCoastLeft: 0,
    fingerBraking: false,
  });
  assert.equal(braking, false);
  assert.equal(loudRatchetPass({ phase: "coast", fingerBraking: false, freeCoastActive: braking }), true);
  const nudge = freeCoastSoundActive({
    phase: "coast",
    pullClock: false,
    pullFreeSpin: false,
    flickCoastLeft: 0,
    fingerBraking: false,
  });
  assert.equal(nudge, false);
  assert.equal(loudRatchetPass({ phase: "coast", fingerBraking: false, freeCoastActive: nudge }), true);
  assert.equal(loudRatchetPass({ phase: "snap", fingerBraking: false, freeCoastActive: false }), true);
});

test("a mid-drag hold clears the hand-turn flag after a short idle, and the ratchet follows the brake", () => {
  assert.equal(HAND_DRAG_IDLE_MS >= 100 && HAND_DRAG_IDLE_MS <= 120, true);
  const reel = readFileSync(new URL("../components/reel.tsx", import.meta.url), "utf8");
  assert.match(reel, /HAND_DRAG_IDLE_MS/);
  assert.match(reel, /function armHandIdle\(/);
  assert.match(reel, /function clearHandIdle\(/);
  assert.match(reel, /function pullIsFreeSpinning\(/);
  assert.match(reel, /pullFreeSpinning\(/);
  assert.equal(reel.includes("pullRatchetHeld"), false);
  assert.equal(reel.includes("coastSoundMinSpeed"), false);
  assert.equal(
    freeCoastSoundActive({
      phase: "coast",
      pullClock: true,
      pullFreeSpin: true,
      flickCoastLeft: 0,
      fingerBraking: false,
    }),
    true,
  );
  assert.equal(
    loudRatchetPass({ phase: "coast", fingerBraking: false, freeCoastActive: true }),
    false,
  );
});

test("a handle pull freewheels during free spin and returns the ratchet once braking engages", () => {
  const spinning = {
    phase: "coast",
    pullClock: true,
    pullFreeSpin: true,
    flickCoastLeft: 0,
    fingerBraking: false,
  };
  assert.equal(freeCoastSoundActive(spinning), true);
  assert.equal(loudRatchetPass({ phase: "coast", fingerBraking: false, freeCoastActive: true }), false);
  assert.equal(
    fingerFlickCoastLive({ phase: "coast", pullClock: true, flickReleased: true, fingerBraking: false }),
    true,
  );
  const pullBrake = { ...spinning, pullFreeSpin: false };
  assert.equal(freeCoastSoundActive(pullBrake), false);
  assert.equal(loudRatchetPass({ phase: "coast", fingerBraking: false, freeCoastActive: false }), true);
  assert.equal(
    fingerFlickCoastLive({ phase: "coast", pullClock: true, flickReleased: true, fingerBraking: false }),
    true,
  );
  assert.equal(
    freeCoastSoundActive({ ...spinning, phase: "drag", fingerBraking: true }),
    false,
  );
  assert.equal(
    fingerFlickCoastLive({ phase: "drag", pullClock: false, flickReleased: true, fingerBraking: true }),
    true,
  );
  assert.equal(loudRatchetPass({ phase: "drag", fingerBraking: true, freeCoastActive: false }), true);
  assert.equal(
    fingerFlickCoastLive({ phase: "idle", pullClock: false, flickReleased: false, fingerBraking: false }),
    false,
  );
});

test("coast sound tune survives storage, ignores older payloads, and Reset restores it", () => {
  const storage = memoryStorage();
  try {
    setCoastSoundTune({ coastSoundMode: "silent", coastSoundVolume: 50, coastSoundMix: "swap", coastSoundTone: 70 }, storage);
    setReelTune({ still: 12 }, storage);
    assert.equal(getCoastSoundTune().coastSoundMode, "silent");
    assert.equal(getCoastSoundTune().coastSoundVolume, 50);
    assert.equal(getCoastSoundTune().coastSoundMix, "swap");
    assert.equal(getCoastSoundTune().coastSoundTone, 70);
    const again = hydrateReelTune(storage);
    assert.equal(again.still, 12);
    assert.equal(getCoastSoundTune().coastSoundMode, "silent");
    assert.equal(getCoastSoundTune().coastSoundVolume, 50);
    assert.equal(getCoastSoundTune().coastSoundMix, "swap");
    assert.equal(getCoastSoundTune().coastSoundTone, 70);
    setCoastSoundTune({ coastSoundMode: "fortune" }, storage);
    hydrateReelTune(storage);
    assert.equal(getCoastSoundTune().coastSoundMode, "fortune");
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
    assert.equal(clamped.coastSoundMode, "freewheel-ticks");
    assert.equal("coastSoundMinSpeed" in clamped, false);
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
  const wheel = readFileSync(new URL("./freewheel-sound.ts", import.meta.url), "utf8");
  assert.match(reel, /freeCoastSoundActive\(/);
  assert.match(reel, /coastTune\.coastSoundMix === "layer"/);
  assert.match(reel, /layerCoastLive\(/);
  assert.match(reel, /if \(!coasting\) flickReleased = false/);
  assert.match(reel, /loudRatchetPass\(\{ phase, fingerBraking, freeCoastActive: active \}\)/);
  assert.match(reel, /layerCoastLive\(/);
  assert.match(reel, /softCoastPass\(/);
  assert.match(reel, /handTurning/);
  assert.match(reel, /pullClock = true;\n      flickReleased = true;/);
  assert.equal(reel.includes("pullClock = false;\n      flickReleased = false;"), false);
  assert.match(reel, /playReelClick\(audioSpin, false, false, false\)/);
  assert.match(reel, /if \(detent\.sound\) \{/);
  assert.match(reel, /playReelClick\(audioSpin, false, false, false\)/);
  assert.match(reel, /playSettledLanding\(\)/);
  assert.match(reel, /createFreewheelVoice\(\)/);
  assert.match(reel, /freewheelVoice\.dispose\(\)/);
  assert.match(reel, /syncFreewheelLoop\(\)/);
  assert.match(reel, /pullClock/);
  assert.match(reel, /flickCoastLeft/);
  assert.match(reel, /fingerBraking/);
  assert.match(coast, /playReelClick\(audioSpin, true, false, false, scale, true\)/);
  assert.match(coast, /coastSoundTone/);
  assert.match(coast, /playReelCoastFlap\(undefined, scale\)/);
  assert.match(coast, /playFortuneTick\(scale\)/);
  assert.match(coast, /playFreewheelTick\(speed, minSpeed, Math.random, scale\)/);
  assert.match(coast, /mode === "silent" \|\| mode === "freewheel"/);
  assert.match(flap, /export function playReelCoastFlap/);
  assert.match(flap, /nextFlapSound\(gate, now\)/);
  const play = flap.slice(flap.indexOf("export function playReelCoastFlap"), flap.indexOf("function startFlapTick"));
  assert.match(play, /spinSoundEnabled\(\)/);
  assert.match(play, /pageVisibility\(\) !== "visible"/);
  assert.equal(play.includes("flippingFlapsAudible"), false);
  assert.match(wheel, /loop = true/);
  assert.match(wheel, /FREEWHEEL_FADE_S/);
  assert.match(wheel, /visibilitychange/);
  assert.match(wheel, /reelSpinBus\(ctx\)/);
  assert.match(wheel, /highpass\.type = "highpass"/);
  assert.match(wheel, /FREEWHEEL_TICK_HIGHPASS_HZ/);
  assert.equal(FREEWHEEL_TICK_HIGHPASS_HZ, 650);
  assert.equal(FREEWHEEL_TICK_HIGHPASS_Q, 0.7);
  assert.equal(FREEWHEEL_GAIN, 0.22);
  assert.equal(FREEWHEEL_FADE_S, 0.025);
  assert.equal(existsSync(new URL("../public/sounds/freewheel-loop.mp3", import.meta.url)), true);
  for (const url of FORTUNE_CLIP_URLS) {
    assert.equal(existsSync(new URL(`../public${url}`, import.meta.url)), true, url);
  }
  assert.equal(FREEWHEEL_LOOP_URL, "/sounds/freewheel-loop.mp3");
  for (const url of FREEWHEEL_TICK_URLS) {
    assert.equal(existsSync(new URL(`../public${url}`, import.meta.url)), true, url);
  }
  assert.deepEqual([...COAST_SOUND_URLS], [FREEWHEEL_LOOP_URL, ...FORTUNE_CLIP_URLS, ...FREEWHEEL_TICK_URLS]);
  const credits = readFileSync(new URL("../public/sounds/flap-credits.txt", import.meta.url), "utf8");
  assert.match(credits, /Split Flap Display by ngruber/);
  assert.match(credits, /Bicycle Wheel Freewheeling/);
  assert.match(credits, /Spinning Fortune Wheel/);
  assert.match(credits, /freewheel-tick-01\.wav through freewheel-tick-09\.wav/);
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

test("freewheel pitch glides with speed and fortune ticks stay near unity", () => {
  assert.equal(freewheelPlaybackRate(12, 12), FREEWHEEL_RATE_MIN);
  assert.equal(freewheelPlaybackRate(42, 12), FREEWHEEL_RATE_MAX);
  assert.equal(freewheelPlaybackRate(80, 12), FREEWHEEL_RATE_MAX);
  assert.equal(freewheelPlaybackRate(0, 12), FREEWHEEL_RATE_MIN);
  const mid = freewheelPlaybackRate(27, 12, 42);
  assert.ok(mid > FREEWHEEL_RATE_MIN && mid < FREEWHEEL_RATE_MAX);
  assert.equal(fortunePlaybackRate(() => 0), 0.95);
  assert.equal(fortunePlaybackRate(() => 1), 1.05);
  assert.equal(pickFortuneIndex(6, 2, () => 0.2) === 2, false);
  assert.equal(freewheelTickPlaybackRate(12, 12), FREEWHEEL_TICK_RATE_MIN);
  assert.equal(freewheelTickPlaybackRate(42, 12), FREEWHEEL_TICK_RATE_MAX);
  assert.equal(freewheelTickPlaybackRate(80, 12), FREEWHEEL_TICK_RATE_MAX);
  assert.equal(freewheelTickPlaybackRate(0, 12), FREEWHEEL_TICK_RATE_MIN);
  const tickMid = freewheelTickPlaybackRate(27, 12, 42);
  assert.ok(tickMid > FREEWHEEL_TICK_RATE_MIN && tickMid < FREEWHEEL_TICK_RATE_MAX);
  assert.equal(freewheelTickGain(() => 0), FREEWHEEL_TICK_GAIN * FREEWHEEL_TICK_VOL_MIN);
  assert.equal(freewheelTickGain(() => 1), FREEWHEEL_TICK_GAIN * FREEWHEEL_TICK_VOL_MAX);
});

test("freewheel ticks overlap, skip a back-to-back repeat, and follow speed and volume", () => {
  const fake = installAudio();
  try {
    let roll = 0;
    const random = () => {
      roll += 0.17;
      return roll % 1;
    };
    assert.equal(playFreewheelTick(12, 12, () => 0, 1), true);
    assert.equal(playFreewheelTick(42, 12, () => 0, 1), true);
    assert.equal(fake.filters.some((filter) => filter.type === "highpass" && filter.frequency === 650 && filter.Q === 0.7), true);
    assert.equal(playFreewheelTick(20, 12, () => 0, 0), false);
    assert.equal(playFreewheelTick(20, 12, () => 1, 0.35), true);
    assert.ok(fake.gains.at(-1)! <= FREEWHEEL_TICK_GAIN * 0.35 + 1e-9);
    assert.equal(fake.starts, 3);
    assert.equal(fake.sources[0]?.loop, false);
    assert.equal(fake.sources[1]?.loop, false);
    assert.notEqual(fake.buffers[0], fake.buffers[1]);
    assert.equal(fake.rates[0], FREEWHEEL_TICK_RATE_MIN);
    assert.equal(fake.rates[1], FREEWHEEL_TICK_RATE_MAX);
    assert.ok(fake.gains[0]! >= FREEWHEEL_TICK_GAIN * FREEWHEEL_TICK_VOL_MIN - 1e-9);
    assert.ok(fake.gains[0]! <= FREEWHEEL_TICK_GAIN * FREEWHEEL_TICK_VOL_MAX + 1e-9);
    const seen: Array<object | null> = [];
    for (let i = 0; i < 12; i += 1) {
      assert.equal(playFreewheelTick(20, 12, random), true);
      seen.push(fake.buffers.at(-1) ?? null);
    }
    for (let i = 1; i < seen.length; i += 1) assert.notEqual(seen[i], seen[i - 1]);
    assert.equal(fake.starts, 15);
    playFreeCoastPass("freewheel-ticks", true, 18, 12);
    assert.equal(fake.starts, 16);
  } finally {
    resetCoastWheelSoundsForTests();
    resetReelClickForTests();
    setSpinSoundEnabledForTests(true);
  }
});

test("Layer keeps freewheel ticks and the loop alive through a finger brake", async () => {
  const fake = installAudio();
  const voice = createFreewheelVoice();
  try {
    assert.equal(
      fingerFlickCoastLive({ phase: "drag", pullClock: false, flickReleased: true, fingerBraking: true }),
      true,
    );
    assert.equal(
      freeCoastSoundActive({
        phase: "drag",
        pullClock: false,
        pullFreeSpin: false,
        flickCoastLeft: 0,
        fingerBraking: true,
      }),
      false,
    );
    voice.update({ active: true, speed: 18, minSpeed: 12, maxSpeed: 42, gain: 0.077 });
    assert.equal(voice.playing(), true);
    voice.update({ active: true, speed: 8, minSpeed: 12, maxSpeed: 42, gain: 0.077 });
    assert.equal(voice.playing(), true);
    assert.equal(fake.loops, 1);
    assert.equal(playFreewheelTick(8, 12, () => 0, 0.35), true);
    assert.equal(fake.starts, 2);
    voice.update({ active: false, speed: 0, minSpeed: 12, maxSpeed: 42, gain: 0.077 });
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(voice.playing(), false);
  } finally {
    voice.dispose();
    resetCoastWheelSoundsForTests();
    resetReelClickForTests();
    setSpinSoundEnabledForTests(true);
  }
});

test("each reel owns a freewheel loop that fades in, follows speed, and stops cleanly", async () => {
  const fake = installAudio();
  const metal = createFreewheelVoice();
  const weight = createFreewheelVoice();
  try {
    metal.update({ active: true, speed: 12, minSpeed: 12, maxSpeed: 42 });
    weight.update({ active: true, speed: 42, minSpeed: 12, maxSpeed: 42 });
    assert.equal(metal.playing(), true);
    assert.equal(weight.playing(), true);
    assert.equal(fake.loops, 2);
    assert.equal(fake.starts, 2);
    assert.ok(fake.ramps.some((ramp) => ramp.value > 0));
    assert.equal(fake.rates[0], FREEWHEEL_RATE_MIN);
    assert.equal(fake.rates[1], FREEWHEEL_RATE_MAX);
    metal.update({ active: true, speed: 42, minSpeed: 12, maxSpeed: 42 });
    assert.equal(fake.sources[0]?.loop, true);
    metal.update({ active: false, speed: 8, minSpeed: 12, maxSpeed: 42 });
    assert.ok(fake.ramps.some((ramp) => ramp.value === 0));
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(metal.playing(), false);
    assert.equal(weight.playing(), true);
    weight.stop();
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(weight.playing(), false);
    metal.update({ active: true, speed: 20, minSpeed: 12, maxSpeed: 42 });
    assert.equal(metal.playing(), true);
    setSpinSoundEnabledForTests(false);
    metal.update({ active: true, speed: 20, minSpeed: 12, maxSpeed: 42 });
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(metal.playing(), false);
    setSpinSoundEnabledForTests(true);
    metal.update({ active: true, speed: 20, minSpeed: 12, maxSpeed: 42 });
    metal.dispose();
    weight.dispose();
    assert.equal(metal.playing(), false);
    assert.equal(weight.playing(), false);
    assert.equal(playFortuneTick(), true);
  } finally {
    metal.dispose();
    weight.dispose();
    resetCoastWheelSoundsForTests();
    resetReelClickForTests();
    setSpinSoundEnabledForTests(true);
  }
});

test("the Tune panel shows six free-coast modes and no min-speed slider", () => {
  const collapsed = renderToStaticMarkup(
    createElement(ReelTuneDock, {
      open: true,
      tune: REEL_TUNE_DEFAULTS,
      coast: COAST_SOUND_DEFAULTS,
      onToggle() {},
      onTune() {},
      onReset() {},
    }),
  );
  assert.match(collapsed, /aria-label="Coast sound"/);
  assert.match(collapsed, /aria-expanded="false"/);
  assert.match(collapsed, /aria-controls="reel-tune-coast-body"/);
  assert.match(collapsed, /Freewheel ticks · Layer · 10%/);
  assert.equal(collapsed.includes("Freewheel ticks · Layer · 10% ·"), false);
  assert.match(collapsed, />▾</);
  assert.equal(collapsed.includes("Free-coast sound"), false);
  assert.equal(collapsed.includes("Coast sound volume"), false);
  assert.equal(collapsed.includes("reel-tune-coast-volume"), false);
  const html = renderToStaticMarkup(
    createElement(ReelTuneDock, {
      open: true,
      coastOpen: true,
      tune: REEL_TUNE_DEFAULTS,
      coast: COAST_SOUND_DEFAULTS,
      onToggle() {},
      onTune() {},
      onReset() {},
    }),
  );
  assert.match(html, /aria-label="Coast sound"/);
  assert.match(html, /aria-expanded="true"/);
  assert.match(html, />▴</);
  assert.match(html, /Free-coast sound/);
  assert.match(html, /Freewheel ticks/);
  assert.match(html, /Freewheel loop/);
  assert.match(html, /Fortune wheel/);
  assert.match(html, /Split-flap/);
  assert.match(html, /Muffled pawl/);
  assert.match(html, /Silent/);
  assert.match(html, /Coast mix/);
  assert.match(html, /Layer/);
  assert.match(html, /Swap/);
  assert.match(html, /Coast sound volume/);
  assert.match(html, /Tone \/ Muffle/);
  assert.match(html, /reel-tune-coast-tone/);
  assert.match(html, /Default 10/);
  assert.match(html, /Default 40/);
  assert.match(html, /Default Layer/);
  assert.equal(html.includes("Coast sound min speed"), false);
  assert.equal(html.includes("reel-tune-coast-min-speed"), false);
  assert.match(html, /type="range"/);
  assert.match(html, /Default Freewheel ticks/);
  assert.match(html, /aria-pressed="true"[^>]*>Freewheel ticks</);
  const fortune = renderToStaticMarkup(
    createElement(ReelTuneDock, {
      open: true,
      coastOpen: true,
      tune: REEL_TUNE_DEFAULTS,
      coast: { ...COAST_SOUND_DEFAULTS, coastSoundMode: "fortune" },
      onToggle() {},
      onTune() {},
      onReset() {},
    }),
  );
  assert.match(fortune, /aria-pressed="true"[^>]*>Fortune wheel</);
  const silent = renderToStaticMarkup(
    createElement(ReelTuneDock, {
      open: true,
      coastOpen: true,
      tune: REEL_TUNE_DEFAULTS,
      coast: { ...COAST_SOUND_DEFAULTS, coastSoundMode: "silent" },
      onToggle() {},
      onTune() {},
      onReset() {},
    }),
  );
  assert.match(silent, />Silent</);
  assert.equal(clampCoastSoundTune({ coastSoundMode: "dull" }).coastSoundMode, "dull");
});
