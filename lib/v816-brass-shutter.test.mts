import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  MELT_CONTROLS_MARGIN_TOP_PX,
  SHUTTER_HANDLE_THICKNESS_PX,
  SHUTTER_HANDLE_WIDTH_AT_393,
  SHUTTER_ROLL_MS,
  SHUTTER_SLOT_WIDTH_AT_393,
  SHUTTER_SOUND_BYTES,
  SHUTTER_SOUND_SHA256,
  SHUTTER_SOUND_URL,
  SHUTTER_STRIP_PX,
  SHUTTER_BOTTOM_EXTEND_PX,
  shutterCoverHeight,
  shutterHandleWidth,
  shutterIsBlocking,
  shutterSlotWidth,
} from "@/lib/brass-shutter";
import { APP_PREVIEW_VERSION, APP_VERSION, PREVIEW_ROUND, appVersionBadge } from "@/lib/version";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
const shutter = readFileSync(new URL("../components/brass-shutter.tsx", import.meta.url), "utf8");
const header = readFileSync(new URL("../components/header-nameplate.tsx", import.meta.url), "utf8");
const wake = readFileSync(new URL("./machine-wake.ts", import.meta.url), "utf8");
const readout = readFileSync(new URL("../components/readout.tsx", import.meta.url), "utf8");
const sound = readFileSync(new URL("./shutter-sound.ts", import.meta.url), "utf8");
const audio = readFileSync(new URL("../public/audio/shutter-open.mp3", import.meta.url));

test("v8.16 preview badge uses round 10", () => {
  assert.equal(APP_VERSION, "v8.16");
  assert.equal(PREVIEW_ROUND, 10);
  assert.equal(APP_PREVIEW_VERSION, "v8.16-10");
  assert.equal(appVersionBadge("preview"), "v8.16-10");
  assert.equal(appVersionBadge("production"), "v8.16");
  assert.equal(appVersionBadge(""), "v8.16");
});

test("the cold-load shutter covers the melt knobs until the first wake", () => {
  assert.equal(SHUTTER_ROLL_MS, 2500);
  assert.equal(SHUTTER_STRIP_PX, 20);
  assert.equal(MELT_CONTROLS_MARGIN_TOP_PX, 46.6);
  assert.equal(SHUTTER_SLOT_WIDTH_AT_393, 288.4);
  assert.equal(SHUTTER_HANDLE_WIDTH_AT_393, 72);
  assert.equal(SHUTTER_HANDLE_THICKNESS_PX, 6.3);
  assert.equal(shutterSlotWidth(338.03125), 288.4);
  assert.equal(shutterHandleWidth(338.03125), 72);
  assert.ok(Math.abs(shutterSlotWidth(268.03125) - 288.4 * (268.03125 / 338.03125)) < 1e-9);
  assert.equal(SHUTTER_BOTTOM_EXTEND_PX, 6);
  assert.equal(shutterCoverHeight(100, 320), 226);
  assert.equal(shutterIsBlocking("closed"), true);
  assert.equal(shutterIsBlocking("rolling"), true);
  assert.equal(shutterIsBlocking("open"), false);
  assert.match(css, /\.melt-controls \{[\s\S]*margin-top:\s*46\.6px;/);
  assert.match(css, /\.melt-shutter-band \{[^}]*height:\s*20px;/);
  assert.match(css, /\.brass-shutter \{[^}]*touch-action:\s*pan-y;/);
  assert.match(css, /\.brass-shutter\.is-closed,[\s\S]*pointer-events:\s*auto;/);
  assert.match(css, /\.brass-shutter-slats::after/);
  assert.match(css, /\.brass-shutter-rail \{[^}]*border-radius:\s*3\.6px;/);
  assert.match(css, /\.melt-shutter-slot \{[^}]*border-radius:\s*3\.6px;/);
  assert.equal(css.includes("brightness(0.7)"), false);
  assert.match(css, /html\[data-shutter-awake="1"\]/);
  assert.match(wake, /STEAM_HINT_KEY/);
  assert.match(wake, /hydrateMachineWake/);
  assert.match(machine, /wakeMachine\(\)/);
  assert.match(machine, /<BrassShutter \/>/);
  assert.match(machine, /<HeaderNameplate \/>/);
  assert.match(wake, /useSyncExternalStore/);
  assert.match(readout, /melt-shutter-slot/);
  assert.match(shutter, /data-shutter=\{phase\}/);
  assert.match(header, /useShutterPhase/);
  assert.match(header, /<BullLionLids awake=\{awake\} \/>/);
});

test("the CC0 rolling-shutter clip is the approved 2.54s file and honors mute", () => {
  assert.equal(SHUTTER_SOUND_URL, "/audio/shutter-open.mp3");
  assert.equal(audio.byteLength, SHUTTER_SOUND_BYTES);
  assert.equal(createHash("sha256").update(audio).digest("hex"), SHUTTER_SOUND_SHA256);
  assert.match(sound, /mixerControlGain\("master"\)/);
  assert.match(sound, /spinSoundEnabled\(\)/);
  assert.match(sound, /playShutterOpen/);
  assert.match(wake, /playShutterOpen\(\)/);
  assert.match(machine, /loadShutterSound\(\)/);
});

test("fog reset clears the shutter sound latch and keeps the decoded clip", () => {
  assert.match(sound, /export function resetShutterSound\(\)/);
  assert.match(sound, /played = false/);
  assert.match(sound, /voice\.stop\(\)/);
  assert.equal(sound.includes("buffer = null"), true);
  const reset = sound.slice(sound.indexOf("export function resetShutterSound"));
  const resetBody = reset.slice(0, reset.indexOf("export function resetShutterSoundForTests"));
  assert.equal(resetBody.includes("buffer = null"), false);
  assert.match(wake, /resetShutterSound\(\)/);
});

test("fog reset cancels the roll-up and dock timers", () => {
  assert.match(wake, /clearWakeTimers/);
  assert.match(wake, /window\.clearTimeout\(rollTimer\)/);
  assert.match(wake, /window\.clearTimeout\(dockTimer\)/);
  assert.match(wake, /closeMachineWake\(\)/);
});
