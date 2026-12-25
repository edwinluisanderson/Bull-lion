import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { afterEach, test } from "node:test";

import { DOWNLOAD_SOUND_SECONDS, DOWNLOAD_SOUND_URL } from "@/lib/download-sound";
import { PREVIEW_INTERVAL_MS } from "@/lib/mixer-preview";
import {
  MIXER_GROUPS,
  mixerControlGain,
  readMixerPercents,
  resetMixerForTests,
  setMixerPercent,
} from "@/lib/sound-mixer";
import { APP_PREVIEW_VERSION, APP_VERSION, PREVIEW_ROUND, appVersionBadge } from "@/lib/version";

const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");
const hint = readFileSync(new URL("../components/steam-hint.tsx", import.meta.url), "utf8");
const mixer = readFileSync(new URL("./sound-mixer.ts", import.meta.url), "utf8");
const preview = readFileSync(new URL("./mixer-preview.ts", import.meta.url), "utf8");
const download = readFileSync(new URL("./download-sound.ts", import.meta.url), "utf8");
const preload = readFileSync(new URL("./sound-preload.ts", import.meta.url), "utf8");
const credits = readFileSync(new URL("../public/sounds/download-credits.txt", import.meta.url), "utf8");
const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const soundPath = new URL("../public/sounds/09-hiss-rollers-real-chaching.mp3", import.meta.url);

const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window");

function installWindow(): void {
  const data = new Map<string, string>();
  const store = {
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
    getItem(key: string) {
      return data.has(key) ? (data.get(key) as string) : null;
    },
    key() {
      return null;
    },
    removeItem(key: string) {
      data.delete(key);
    },
    setItem(key: string, value: string) {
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
}

afterEach(() => {
  resetMixerForTests();
  if (windowDescriptor) Object.defineProperty(globalThis, "window", windowDescriptor);
  else delete (globalThis as { window?: unknown }).window;
});

test("v8.12 preview badge uses round 3", () => {
  assert.equal(APP_VERSION, "v8.14");
  assert.equal(PREVIEW_ROUND, 11);
  assert.equal(APP_PREVIEW_VERSION, "v8.14-11");
  assert.equal(appVersionBadge("preview"), "v8.14-11");
  assert.equal(appVersionBadge("production"), "v8.14");
  assert.equal(appVersionBadge(""), "v8.14");
});

test("the download clip and CC0 credit file are in public/sounds", () => {
  assert.equal(existsSync(soundPath), true);
  const bytes = readFileSync(soundPath);
  assert.equal(bytes.byteLength, 29668);
  assert.equal(createHash("sha256").update(bytes).digest("hex"), "22d3212bc9cbdfaeb5cac04f84c5b9d88c46e01a2b57a1ee3554c70fab04f8df");
  assert.equal(
    credits,
    [
      "09-hiss-rollers-real-chaching (wav/mp3)",
      "- Front section (pneumatic hiss + metal rollers): synthesized by Muse for Edwin Anderson, Dec 24, 2026.",
      '- Cha-ching section: "Cash Register Fake.wav" by CapsLok, CC0 1.0 (public domain dedication), via Freesound / slapalert.com. Commercial use allowed, no attribution required.',
      "- License: https://creativecommons.org/publicdomain/zero/1.0/",
      "",
    ].join("\n"),
  );
  assert.equal(DOWNLOAD_SOUND_URL, "/sounds/09-hiss-rollers-real-chaching.mp3");
  assert.equal(DOWNLOAD_SOUND_SECONDS, 3.63);
  assert.match(download, /decodeSoundClip/);
  assert.match(download, /mixerBus\(ctx, "downloadTick"\)/);
  assert.match(preload, /DOWNLOAD_SOUND_URL/);
  assert.match(preload, /loadDownloadSound/);
});

test("the Download slider label, preview, and mix follow Master and mute", () => {
  const board = MIXER_GROUPS.find((group) => group.id === "board");
  assert.ok(board);
  assert.equal(board?.label, "Board & Navigation");
  assert.deepEqual(
    board?.rows.find((row) => row.id === "downloadTick"),
    { id: "downloadTick", label: "Download" },
  );
  assert.equal(mixer.includes('label: "Download tick"'), false);
  assert.match(preview, /playDownloadSoundPreview\(\)/);
  assert.equal(preview.includes("playDownloadTickPreview"), false);
  assert.ok(DOWNLOAD_SOUND_SECONDS * 1000 < PREVIEW_INTERVAL_MS.downloadTick);
  assert.match(download, /playDownloadSoundPreview/);
  assert.match(download, /ctx\.resume\(\)/);

  installWindow();
  resetMixerForTests();
  assert.equal(readMixerPercents().downloadTick, 55);
  assert.equal(mixerControlGain("downloadTick"), 1);
  setMixerPercent("downloadTick", 0);
  assert.equal(mixerControlGain("downloadTick"), 0);
  setMixerPercent("downloadTick", 55);
  setMixerPercent("master", 0);
  assert.equal(mixerControlGain("master"), 0);
  assert.equal(mixerControlGain("downloadTick"), 1);
});

test("downloadStack plays the new clip for every tray pick", () => {
  const pick = table.slice(table.indexOf("function downloadStack"), table.indexOf("function pinReorderScroll"));
  assert.match(pick, /unlockDownloadSound\(\)/);
  assert.match(pick, /playDownloadSound\(\)/);
  assert.equal(pick.includes('playSwipeTone("detent")'), false);
  assert.equal(pick.includes("await "), false);
  assert.equal(pick.includes(".then("), false);
  assert.match(table, /from "@\/lib\/download-sound"/);
});

test("steam-hint loads Finger Paint by primary family and rebakes on loadingdone", () => {
  assert.match(hint, /raw\.split\(","\)\[0\]\.trim\(\)/);
  assert.match(hint, /document\.fonts\.load\(`400 29px \$\{primary\}`, HINT_SAMPLE\)/);
  assert.match(hint, /const HINT_SAMPLE = "start there spin these pull that"/);
  assert.match(hint, /document\.fonts\.check\(`400 29px \$\{primary\}`, HINT_SAMPLE\)/);
  assert.match(hint, /addEventListener\("loadingdone"/);
  assert.match(hint, /removeEventListener\("loadingdone"/);
  assert.match(hint, /artCache\.delete/);
  assert.equal(hint.includes("document.fonts.load(`400 29px ${family}`)"), false);
});

test("scrap-plate actions stack in order with the v8.12-2 wording", () => {
  const dock = machine.slice(machine.indexOf('className="scrap-dock"'), machine.indexOf("</div>", machine.indexOf('className="scrap-dock"')));
  assert.ok(dock.indexOf("<SteamHintReset />") < dock.indexOf('className="scrap-clear"'));
  assert.ok(dock.indexOf('className="scrap-clear"') < dock.indexOf('className="scrap-same"'));
  assert.match(hint, /Reset fog hint/);
  assert.match(dock, /Delete all cards/);
  assert.match(dock, /pullSame \? "Pull lever: Keep same" : "Pull lever: Random"/);
  assert.match(dock, /window\.dispatchEvent\(new Event\(CLEAR_STACK_EVENT\)\)/);
  assert.match(dock, /setPullSame\(\(same\) => !same\)/);
  assert.match(css, /\.scrap-dock \{[^}]*flex-direction:\s*column/);
  assert.match(css, /\.scrap-dock \{[^}]*align-items:\s*stretch/);
  assert.match(css, /\.scrap-clear,\s*\.scrap-same \{[^}]*width:\s*100%/);
  assert.match(css, /\.scrap-reset \{[^}]*width:\s*100%/);
  assert.match(css, /\.scrap-reset \{[^}]*min-height:\s*44px/);
});

test("scrap plate carries a silver nameplate and temporary-workspace subtitle", () => {
  const dock = machine.slice(machine.indexOf('className="scrap-dock"'), machine.indexOf("</div>", machine.indexOf('className="scrap-dock"')));
  assert.ok(dock.indexOf('label="Scrap Plate"') < dock.indexOf("Temporary workspace."));
  assert.ok(dock.indexOf("Temporary workspace.") < dock.indexOf("<SteamHintReset />"));
  assert.match(dock, /<SilverNameTag className="scrap-plate-tag" label="Scrap Plate" \/>/);
  assert.match(dock, /className="scrap-plate-note"/);
  assert.match(css, /\.scrap-plate-tag \{[^}]*height:\s*20px/);
  assert.match(css, /\.scrap-plate-tag \{[^}]*align-self:\s*center/);
  assert.match(css, /\.scrap-plate-note \{[^}]*font-style:\s*italic/);
  assert.match(css, /\.scrap-plate-note \{[^}]*text-align:\s*center/);
});
