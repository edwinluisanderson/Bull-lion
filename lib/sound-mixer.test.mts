import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, test } from "node:test";

import {
  MIXER_CHANNELS,
  MIXER_CONTROLS,
  MIXER_DEFAULTS,
  MIXER_GAIN_MAX,
  MIXER_PERCENT_MAX,
  MIXER_STORAGE_KEY,
  MIXER_STORAGE_VERSION,
  clampMixerGain,
  clampMixerPercent,
  defaultMixerPercents,
  mixerBus,
  mixerControlGain,
  percentToGain,
  readMixerPercents,
  resetMixerForTests,
  setMixerPercent,
  sliderToGainMultiplier,
} from "@/lib/sound-mixer";

type Gain = {
  gain: { value: number };
  links: object[];
  connect: (target: object) => Gain;
};

class FakeAudio {
  destination = {};
  gains: Gain[] = [];

  createGain(): Gain {
    const node: Gain = {
      gain: { value: 1 },
      links: [],
      connect(target: object) {
        node.links.push(target);
        return node;
      },
    };
    this.gains.push(node);
    return node;
  }
}

const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window");

function installWindow(): { storage: Map<string, string>; throwOnGet: { current: boolean }; throwOnSet: { current: boolean } } {
  const data = new Map<string, string>();
  const flags = { throwOnGet: { current: false }, throwOnSet: { current: false } };
  const store = {
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
    getItem(key: string) {
      if (flags.throwOnGet.current) throw new Error("blocked");
      return data.has(key) ? (data.get(key) as string) : null;
    },
    key() {
      return null;
    },
    removeItem(key: string) {
      data.delete(key);
    },
    setItem(key: string, value: string) {
      if (flags.throwOnSet.current) throw new Error("full");
      data.set(key, String(value));
    },
  };
  const host = globalThis as typeof globalThis & { window?: typeof globalThis };
  if (!host.window) {
    Object.defineProperty(host, "window", { configurable: true, writable: true, value: host });
  }
  Object.defineProperty(host.window ?? host, "localStorage", {
    configurable: true,
    writable: true,
    value: store,
  });
  return { storage: data, ...flags };
}

afterEach(() => {
  resetMixerForTests();
  if (windowDescriptor) Object.defineProperty(globalThis, "window", windowDescriptor);
  else delete (globalThis as { window?: unknown }).window;
});

test("every control defaults to 100%, which is unity gain", () => {
  const levels = defaultMixerPercents();
  assert.deepEqual(
    [...MIXER_CHANNELS],
    [
      "ratchet",
      "freewheel",
      "landingTick",
      "grayStopTick",
      "stretchPops",
      "leverTick",
      "leverSnap",
      "shutter",
      "coins",
      "lockStart",
      "lockMiddle",
      "lockEnd",
      "deleteClunk",
      "deleteHorn",
      "boardLiftPop",
      "flaps",
      "downloadTick",
      "pageScrollClicks",
    ],
  );
  assert.equal(MIXER_CONTROLS.length, 21);
  assert.equal(levels.master, 100);
  assert.equal(levels.ratchet, 46);
  assert.equal(levels.freewheel, 13);
  assert.equal(levels.ratchetLowPass, 0);
  assert.equal(levels.freewheelLowPass, 40);
  assert.deepEqual(readMixerPercents(), levels);
  for (const channel of MIXER_CHANNELS) assert.equal(mixerControlGain(channel, levels), 1);
  assert.equal(mixerControlGain("master", levels), 1);
  assert.equal(percentToGain(0), 0);
  assert.equal(sliderToGainMultiplier(levels.ratchet, MIXER_DEFAULTS.ratchet), 1);
});

test("percents clamp to 0–200 and gains clamp to 0–2", () => {
  assert.equal(MIXER_PERCENT_MAX, 100);
  assert.equal(MIXER_GAIN_MAX, 32);
  assert.equal(clampMixerPercent(0), 0);
  assert.equal(clampMixerPercent(100), 100);
  assert.equal(clampMixerPercent(200), 100);
  assert.equal(clampMixerPercent(37), 37);
  assert.equal(clampMixerPercent(-0.1), 0);
  assert.equal(clampMixerPercent(140), 100);
  assert.equal(clampMixerPercent(240), 100);
  assert.equal(clampMixerPercent(Number.NaN), 100);
  assert.equal(clampMixerPercent(Number.POSITIVE_INFINITY), 100);
  assert.equal(clampMixerGain(0), 0);
  assert.equal(clampMixerGain(1), 1);
  assert.equal(clampMixerGain(2), 2);
  assert.equal(clampMixerGain(0.25), 0.25);
  assert.equal(clampMixerGain(-0.2), 0);
  assert.equal(clampMixerGain(1.5), 1.5);
  assert.equal(clampMixerGain(2.5), 2.5);
  assert.equal(clampMixerGain(Number.NaN), 1);
  assert.equal(percentToGain(100), 1);
  assert.equal(percentToGain(0), 0);
  assert.ok(percentToGain(50) < 1);
});

test("levels persist in localStorage and survive a reload", () => {
  const { storage } = installWindow();
  assert.equal(readMixerPercents().master, 100);

  setMixerPercent("master", 80);
  setMixerPercent("ratchet", 0);
  setMixerPercent("flaps", -15);
  setMixerPercent("leverTick", 240);
  setMixerPercent("master", 200);
  setMixerPercent("coins", 35);
  setMixerPercent("stretchPops", 12);
  setMixerPercent("ratchetLowPass", 20);
  setMixerPercent("freewheelLowPass", 45);

  const stored = JSON.parse(storage.get(MIXER_STORAGE_KEY) as string) as {
    v: number;
    values: Record<string, number>;
  };
  assert.equal(stored.v, MIXER_STORAGE_VERSION);
  assert.equal(stored.values.master, 100);
  assert.equal(stored.values.ratchet, 0);
  assert.equal(stored.values.flaps, 0);
  assert.equal(stored.values.leverTick, 100);
  assert.equal(stored.values.coins, 35);
  assert.equal(stored.values.stretchPops, 12);
  assert.equal(stored.values.ratchetLowPass, 20);
  assert.equal(stored.values.freewheelLowPass, 45);

  resetMixerForTests();
  const reloaded = readMixerPercents();
  assert.equal(reloaded.master, 100);
  assert.equal(reloaded.ratchet, 0);
  assert.equal(reloaded.flaps, 0);
  assert.equal(reloaded.leverTick, 100);
  assert.equal(mixerControlGain("ratchet", reloaded), 0);
  assert.equal(reloaded.coins, 35);
  assert.equal(reloaded.stretchPops, 12);
});

test("missing or malformed storage stays at 100% and out-of-range fields clamp", () => {
  const installed = installWindow();
  assert.deepEqual(readMixerPercents(), defaultMixerPercents());

  installed.storage.set(MIXER_STORAGE_KEY, "{");
  resetMixerForTests();
  assert.deepEqual(readMixerPercents(), defaultMixerPercents());

  installed.storage.set(MIXER_STORAGE_KEY, "null");
  resetMixerForTests();
  assert.deepEqual(readMixerPercents(), defaultMixerPercents());

  installed.storage.set(MIXER_STORAGE_KEY, "[]");
  resetMixerForTests();
  assert.deepEqual(readMixerPercents(), defaultMixerPercents());

  installed.storage.set(
    MIXER_STORAGE_KEY,
    JSON.stringify({
      v: MIXER_STORAGE_VERSION,
      values: { master: 150, ratchet: -4, flaps: "nope", leverTick: "40", coins: 35, stretchPops: 250, extra: 1 },
    }),
  );
  resetMixerForTests();
  const loaded = readMixerPercents();
  assert.equal(loaded.master, 100);
  assert.equal(loaded.ratchet, 0);
  assert.equal(loaded.flaps, MIXER_DEFAULTS.flaps);
  assert.equal(loaded.leverTick, 40);
  assert.equal(loaded.coins, 35);
  assert.equal(loaded.stretchPops, 100);

  installed.throwOnGet.current = true;
  resetMixerForTests();
  assert.deepEqual(readMixerPercents(), defaultMixerPercents());
  installed.throwOnGet.current = false;

  installed.throwOnSet.current = true;
  assert.equal(setMixerPercent("coins", 20).coins, 20);
  assert.equal(readMixerPercents().coins, 20);
});

test("an older six-key mix keeps the matching names and starts the new channels at 100%", () => {
  const { storage } = installWindow();
  storage.set(
    MIXER_STORAGE_KEY,
    JSON.stringify({ master: 80, reels: 20, flaps: 30, leverLock: 10, coins: 40, popsAlarm: 50 }),
  );
  assert.deepEqual(readMixerPercents(), defaultMixerPercents());
  storage.set(
    "bull-lion-sound-mixer",
    JSON.stringify({ master: 80, reels: 20, flaps: 30, leverLock: 10, coins: 40, popsAlarm: 50 }),
  );
  resetMixerForTests();
  assert.deepEqual(readMixerPercents(), defaultMixerPercents());
});

test("the seven channel gains feed one master gain into the destination", () => {
  const fake = new FakeAudio();
  const ctx = fake as unknown as AudioContext;
  setMixerPercent("ratchet", 40);
  setMixerPercent("master", 50);

  const channels = Object.fromEntries(
    MIXER_CHANNELS.map((channel) => [channel, mixerBus(ctx, channel) as unknown as Gain]),
  ) as Record<(typeof MIXER_CHANNELS)[number], Gain>;
  const master = channels.ratchet.links[0] as Gain;
  assert.equal(MIXER_CHANNELS.length, 18);
  for (const channel of MIXER_CHANNELS) {
    assert.equal(channels[channel].links.length, 1);
    assert.equal(channels[channel].links[0], master);
    assert.notEqual(channels[channel].links[0], fake.destination);
  }
  assert.deepEqual(master.links, [fake.destination]);
  assert.equal(fake.gains.filter((node) => node.links.includes(fake.destination)).length, 1);

  assert.equal(channels.ratchet.gain.value, mixerControlGain("ratchet"));
  assert.equal(master.gain.value, mixerControlGain("master"));
  assert.equal(channels.coins.gain.value, 1);

  setMixerPercent("ratchet", 10);
  setMixerPercent("master", 100);
  assert.equal(master.gain.value, 1);
  setMixerPercent("master", 0);
  setMixerPercent("stretchPops", 25);
  assert.equal(channels.ratchet.gain.value, mixerControlGain("ratchet"));
  assert.equal(master.gain.value, 0);
  assert.equal(channels.stretchPops.gain.value, mixerControlGain("stretchPops"));
  assert.equal(channels.coins.gain.value, 1);
  assert.deepEqual(master.links, [fake.destination]);

  mixerBus(ctx, "ratchet");
  assert.equal(channels.ratchet.links.length, 1);
  assert.equal(fake.gains.filter((node) => node.links.includes(fake.destination)).length, 1);
});

test("a level chosen before the context exists is on the gain when the bus is built", () => {
  setMixerPercent("coins", 0);
  setMixerPercent("flaps", 75);
  const fake = new FakeAudio();
  const coins = mixerBus(fake as unknown as AudioContext, "coins") as unknown as Gain;
  const flaps = mixerBus(fake as unknown as AudioContext, "flaps") as unknown as Gain;
  const master = coins.links[0] as Gain;
  assert.equal(coins.gain.value, 0);
  assert.equal(flaps.gain.value, mixerControlGain("flaps"));
  assert.equal(master.gain.value, 1);
  assert.equal(master.links[0], fake.destination);
});

test("sound files reach the speakers only through the mixer", () => {
  const libDir = new URL(".", import.meta.url);
  const sources = readdirSync(libDir).filter((name) => name.endsWith(".ts"));
  assert.ok(sources.includes("sound-mixer.ts"));
  for (const name of sources) {
    const source = readFileSync(new URL(name, libDir), "utf8");
    if (name === "sound-mixer.ts") {
      assert.match(source, /master\.connect\(ctx\.destination\)/);
      continue;
    }
    assert.equal(source.includes(".destination"), false, name);
  }

  const routed: Record<string, string> = {
    "reel-click.ts": "ratchet",
    "flap-sound.ts": "flaps",
    "lever-sound.ts": "leverTick",
    "lock-sound.ts": "lockStart",
    "spin-overlay.ts": "coins",
    "stretch-pop.ts": "stretchPops",
    "delete-alarm.ts": "deleteHorn",
  };
  for (const [name, channel] of Object.entries(routed)) {
    const source = readFileSync(new URL(name, libDir), "utf8");
    if (name === "reel-click.ts") {
      assert.match(source, /mixerBus\(ctx, channel\)/);
      continue;
    }
    if (name === "lock-sound.ts") {
      assert.match(source, /mixerBus\(ctx, lockChannel\(cue\)\)/);
      continue;
    }
    assert.match(source, new RegExp(`mixerBus\\(ctx, "${channel}"\\)`), name);
  }

  const pops = readFileSync(new URL("./stretch-pop.ts", import.meta.url), "utf8");
  const alarm = readFileSync(new URL("./delete-alarm.ts", import.meta.url), "utf8");
  assert.match(pops, /gain\.gain\.value = STRETCH_POP_GAIN/);
  assert.match(pops, /dry\.gain\.value = STRETCH_POP_GAIN/);
  assert.match(pops, /STRETCH_POP_GAIN \* tap\.gain/);
  assert.match(alarm, /gain\.gain\.value = DELETE_AHOOGA_GAIN/);
});

test("the scrap plate stacks the eight sliders under the button row", () => {
  const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
  const mixerUi = readFileSync(new URL("../components/sound-mixer.tsx", import.meta.url), "utf8");
  const tune = readFileSync(new URL("../components/reel-tune-panel.tsx", import.meta.url), "utf8");
  const snap = readFileSync(new URL("../components/page-snap.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const panel = machine.slice(machine.indexOf('className="stack-plate"'));
  const dock = machine.indexOf('className="scrap-dock"');
  const mixer = panel.indexOf("<SoundMixer");
  assert.equal(dock, -1);
  assert.equal(mixer, -1);
  assert.match(tune, /<SoundMixer/);
  assert.equal(machine.includes("localStorage"), false);

  assert.match(mixerUi, /label="Master"/);
  assert.match(mixerUi, /aria-label=\{label\}/);
  assert.match(mixerUi, /htmlFor=\{inputId\}/);
  assert.match(mixerUi, /type="range"/);
  assert.match(mixerUi, /min=\{0\}/);
  assert.match(mixerUi, /max=\{MIXER_PERCENT_MAX\}/);
  assert.match(mixerUi, /onPointerUp/);
  assert.match(mixerUi, /onPointerCancel/);
  assert.match(mixerUi, /onBlur/);
  assert.match(mixerUi, /mixerPreview\(\)\.cancel\(\)/);
  assert.match(snap, /HANDLED_DRAG = "[^"]*input\[type='range'\]/);
  assert.match(css, /\.sound-mixer input\[type="range"\] \{[^}]*width:\s*100%/);
  assert.match(css, /\.sound-mixer input\[type="range"\] \{[^}]*touch-action:\s*none/);
});
