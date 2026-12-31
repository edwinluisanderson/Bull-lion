import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  DISPLAY_CURRENCIES,
  SETTINGS_DEFAULTS,
  SETTINGS_STORAGE_KEY,
  clampVolume,
  isDisplayCurrency,
  pullKeepsSame,
} from "@/lib/app-settings";
import { PLATE_SLIDE_MS } from "@/lib/info-plate";
import { convertUsd, fxIsUsdFallback, parseFxPayload, usdFallbackBook } from "@/lib/fx-rates";
import { currencyCoastTarget, currencyDrumStep } from "@/lib/currency-drum";
import { COMMON_CURRENCIES, WORLD_CURRENCIES, currencyDrumOrder, currencyDrumStops, currencyForLocale } from "@/lib/world-currencies";
import { currencyDrumLabel, currencyMark } from "@/lib/format";
import {
  SETTINGS_DELETE_RED,
  SETTINGS_ORANGE,
  SETTINGS_PACK_ICE,
  SETTINGS_ROW_H,
  SETTINGS_ROW_W,
  settingsPlateOutline,
} from "@/lib/settings-plate";
import { APP_PREVIEW_VERSION, APP_VERSION, PREVIEW_ROUND, appVersionBadge } from "@/lib/version";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
const header = readFileSync(new URL("../components/header-nameplate.tsx", import.meta.url), "utf8");
const tray = readFileSync(new URL("../components/settings-tray.tsx", import.meta.url), "utf8");
const hint = readFileSync(new URL("../components/steam-hint.tsx", import.meta.url), "utf8");
const snap = readFileSync(new URL("../components/page-snap.tsx", import.meta.url), "utf8");
const tune = readFileSync(new URL("../components/reel-tune-panel.tsx", import.meta.url), "utf8");

test("v8.18 preview badge uses round 23", () => {
  assert.equal(APP_VERSION, "v8.19");
  assert.equal(PREVIEW_ROUND, 13);
  assert.equal(APP_PREVIEW_VERSION, "v8.19-13");
  assert.equal(appVersionBadge("preview"), "v8.19-13");
  assert.equal(appVersionBadge("production"), "v8.19");
  assert.equal(appVersionBadge(""), "v8.19");
});

test("settings defaults, volume clamp, and currency list", () => {
  assert.deepEqual(SETTINGS_DEFAULTS, {
    volume: 100,
    currency: "USD",
    haptics: true,
    zoom: false,
    lefty: false,
    random: false,
  });
  assert.equal(SETTINGS_STORAGE_KEY, "bull-lion:settings-v818");
  assert.equal(clampVolume(-4), 0);
  assert.equal(clampVolume(140), 100);
  assert.equal(clampVolume(42.4), 42);
  assert.equal(pullKeepsSame(SETTINGS_DEFAULTS), true);
  assert.equal(pullKeepsSame({ ...SETTINGS_DEFAULTS, random: true }), false);
  assert.ok(DISPLAY_CURRENCIES.length >= 160);
  assert.equal(WORLD_CURRENCIES.length, DISPLAY_CURRENCIES.length);
  assert.equal(isDisplayCurrency("EUR"), true);
  assert.equal(isDisplayCurrency("BRL"), true);
  assert.equal(isDisplayCurrency("BTC"), false);
  assert.equal(currencyForLocale("en-US"), "USD");
  assert.equal(currencyForLocale("ja-JP"), "JPY");
  const stops = currencyDrumStops("USD");
  assert.deepEqual(stops[0], { code: "USD", section: 1 });
  assert.equal(stops[1]?.section, 2);
  assert.deepEqual(
    stops.filter((stop) => stop.section === 2).map((stop) => stop.code),
    [...COMMON_CURRENCIES].filter((code) => code !== "USD").sort(),
  );
  assert.equal(stops.filter((stop) => stop.section === 3).length, WORLD_CURRENCIES.length);
  assert.equal(stops.filter((stop) => stop.section === 3 && stop.code === "USD").length, 1);
  assert.ok(currencyDrumOrder("BRL")[0] === "BRL");
  assert.equal(currencyMark("USD"), "$");
  assert.equal(currencyMark("EUR"), "€");
  assert.equal(currencyDrumLabel("USD"), "USD $");
  assert.equal(currencyDrumLabel("ZWL"), "ZWL Z$");
  assert.equal(currencyDrumLabel("ZWL").includes("ZWL ZWL"), false);
  assert.equal(currencyDrumLabel("AED"), "AED د.إ");
  assert.equal(currencyDrumLabel("AWG"), "AWG ƒ");
  assert.equal(currencyDrumLabel("CHF"), "CHF Fr");
  assert.equal(currencyDrumLabel("XAF"), "XAF FCFA");
  assert.equal(currencyDrumLabel("BBD"), "BBD Bds$");
  assert.equal(currencyDrumLabel("UZS"), "UZS so'm");
  assert.equal(currencyDrumLabel("XCG"), "XCG Cg");
  for (const code of WORLD_CURRENCIES) {
    const mark = currencyMark(code);
    const label = currencyDrumLabel(code);
    assert.ok(mark.length > 0, code);
    assert.notEqual(mark, code, code);
    assert.notEqual(label, code, label);
    assert.notEqual(label, `${code} ${code}`, label);
    assert.equal(label, `${code} ${mark}`);
    assert.equal(label.includes("\n"), false, label);
  }
});

test("currency drum rolls continuously and snaps to a detent", () => {
  assert.equal(currencyDrumStep(2, 28), 1);
  assert.equal(currencyCoastTarget(4.2, 0, 12), 4);
  assert.ok(currencyCoastTarget(4, 1.2, 40) > 4);
  assert.equal(currencyDrumStops()[0]?.section, 1);
});

test("fx payload parse, conversion, and USD fallback", () => {
  const book = parseFxPayload({
    result: "success",
    rates: { USD: 1, EUR: 0.9, GBP: 0.8, CAD: 1.3, AUD: 1.5, JPY: 150, CHF: 0.88, MXN: 17, COP: 4000 },
  });
  assert.ok(book);
  assert.equal(convertUsd(10, "EUR", book!), 9);
  assert.equal(convertUsd(10, "USD", book!), 10);
  const fallback = usdFallbackBook("2026-12-27");
  assert.equal(fxIsUsdFallback(fallback), true);
  assert.equal(convertUsd(25, "EUR", fallback), 25);
  assert.equal(parseFxPayload({ result: "error", rates: {} }), null);
});

test("settings tray shell, rows, and scrap-plate cleanup", () => {
  assert.equal(PLATE_SLIDE_MS, 350);
  assert.equal(SETTINGS_ORANGE, "#FF8E25");
  assert.equal(SETTINGS_PACK_ICE, "#6ebbe8");
  assert.equal(SETTINGS_DELETE_RED, "#B5121B");
  assert.equal(SETTINGS_ROW_W, 103.1);
  assert.equal(SETTINGS_ROW_H, 88.25);
  assert.match(settingsPlateOutline({ w: 320, h: 560, cx: 260, scale: 1 }), /A25\.50 25\.50/);
  assert.match(tray, /delete-open-unlit\.png/);
  assert.match(tray, /delete-open-glow\.png/);
  assert.match(css, /delete-open-pulse 1\.8s ease-in-out infinite/);
  assert.match(tray, /knob-champagne-collar\.png/);
  assert.match(tray, /sw-on\.png/);
  assert.match(tray, /sw-off\.png/);
  assert.match(tray, /fog-flange\.png/);
  assert.match(tray, /delete-porthole\.png/);
  assert.match(tray, /settings-knob-ticks/);
  assert.match(tray, /LONG_PRESS_MS/);
  assert.match(tray, /liftVolumeKnob/);
  assert.match(css, /\.settings-knob\.is-popped/);
  assert.match(css, /\.settings-knob\.is-popped \.settings-knob-face/);
  assert.match(css, /@media \(min-width: 361px\)/);
  assert.match(css, /padding: 14px 8px 8px/);
  assert.match(css, /@media \(max-height: 720px\)/);
  assert.match(css, /\.settings-knob, \.settings-knob-ticks \{ width: 108px; height: 108px; \}/);
  assert.match(tray, /playVolumeLockClick/);
  assert.match(tray, /settings-knob-face/);
  assert.match(tray, /settings-fog-puff/);
  assert.match(tray, /length: 12/);
  assert.match(tray, /passive: false/);
  assert.match(tray, /currencyDrumLabel/);
  assert.match(css, /\.settings-fog \{[^}]*overflow:\s*visible/);
  assert.match(css, /\.settings-fog-puff span \{[^}]*filter:\s*blur/);
  assert.match(css, /settings-fog-puff 850ms/);
  assert.match(tray, /cancelHaptics/);
  assert.match(tray, /currencyDrumStops/);
  assert.match(header, /setInfoStowed\(true\)/);
  const openBlock = header.slice(header.indexOf("function toggleSettings"), header.indexOf("function restoreInfoRaised"));
  const dockedOpen = openBlock.slice(openBlock.indexOf("afterPlateSlide"), openBlock.indexOf("settingsOpenRef.current = false"));
  assert.match(dockedOpen, /setInfoStowed\(true\)/);
  assert.ok(openBlock.indexOf("setSettingsOpen(true)") < openBlock.indexOf("afterPlateSlide"));
  assert.ok(openBlock.indexOf("setInfoStowed(false)") < openBlock.indexOf("setSettingsDocked(false)"));
  assert.match(header, /scrollLogo\(traySlideMs\(\)\)/);
  assert.match(header, /scrollPageTo\(savedScroll\.current/);
  assert.match(tray, /preloadDeleteOpenArt/);
  assert.match(tray, /delete-open-unlit\.png/);
  assert.match(css, /\.settings-delete-open\.is-open/);
  const lock = readFileSync(new URL("./settings-scroll-lock.ts", import.meta.url), "utf8");
  assert.match(lock, /1 - \(1 - progress\) \*\* 3/);
  assert.match(lock, /setInterval\(step, 16\)/);
  assert.match(lock, /armSettingsScrollGuard/);
  assert.equal(header.includes("window.scrollTo(0, 0)"), false);
  assert.match(header, /hp-logo-coin/);
  assert.match(lock, /position = "fixed"/);
  assert.match(lock, /touchmove/);
  assert.match(lock, /settings-drum, \.settings-knob/);
  const lever = readFileSync(new URL("./lever-sound.ts", import.meta.url), "utf8");
  assert.equal(lever.includes("navigator.vibrate"), false);
  assert.match(lever, /hapticsEnabled/);
  const haptics = readFileSync(new URL("./haptics.ts", import.meta.url), "utf8");
  assert.match(haptics, /export function cancelHaptics/);
  assert.equal(tray.includes("settings-knob-dimple"), false);
  assert.match(tray, /settings-delete-bezel/);
  assert.equal(tray.includes("settings-beacon"), false);
  assert.equal(tray.includes("Next currency"), false);
  assert.equal(tray.includes("Previous currency"), false);
  assert.match(css, /\.settings-porthole\.is-open \{[^}]*transform:/);
  assert.equal(/\.settings-porthole\.is-open \{[^}]*pointer-events:\s*none/.test(css), false);
  assert.match(header, /<SettingsTray /);
  assert.match(header, /PLATE_SLIDE_MS/);
  assert.match(header, /enamel="iron"/);
  assert.match(tray, /SETTINGS/);
  assert.equal(tray.includes("WARNING"), false);
  assert.match(tray, /VOLUME/);
  assert.match(tray, /CURRENCY/);
  assert.match(tray, /HAPTICS/);
  assert.match(tray, /ZOOM/);
  assert.match(tray, /LEFTY/);
  assert.match(tray, /RANDOM/);
  assert.ok(tray.indexOf("HAPTICS") < tray.indexOf("ZOOM"));
  assert.ok(tray.indexOf("ZOOM") < tray.indexOf("LEFTY"));
  assert.ok(tray.indexOf("LEFTY") < tray.indexOf("RANDOM"));
  assert.match(tray, /MACHINE FINISH · RESERVED/);
  assert.match(tray, /FOG RESET/);
  assert.match(tray, /DELETE ALL/);
  assert.match(tray, /resetSteamHint/);
  assert.match(tray, /CLEAR_STACK_EVENT/);
  assert.match(css, /\.settings-tray \{[^}]*transform:\s*scale\(var\(--settings-unscale, 1\)\) translateY\(110%\)/);
  assert.match(css, /\.settings-tray\.is-docked \{[^}]*transform:\s*scale\(var\(--settings-unscale, 1\)\) translateY\(0\)/);
  assert.match(css, /#FF8E25/);
  assert.match(css, /#B5121B/);
  assert.match(css, /html\[data-lefty="1"\] \.mk-unit \{[^}]*flex-direction:\s*row-reverse/);
  assert.equal(machine.includes('className="scrap-dock"'), false);
  assert.equal(machine.includes("SteamHintReset"), false);
  assert.equal(machine.includes("scrap-clear"), false);
  assert.equal(machine.includes("scrap-same"), false);
  assert.equal(machine.includes("Delete all cards"), false);
  assert.equal(machine.includes("Temporary workspace"), false);
  assert.match(tune, /Master/);
  assert.match(hint, /Reset fog hint/);
  assert.match(snap, /pageZoomEnabled/);
  assert.match(machine, /subscribeAppSettings/);
  assert.match(machine, /pullKeepsSame/);
});

test("every currency has a mark and a prefix or suffix side", async () => {
  const { currencySide, CURRENCY_SIDE } = await import("@/lib/currency-symbols");
  const { layoutWheels, tokenizeWheelValue } = await import("@/lib/melt-wheels");
  for (const code of WORLD_CURRENCIES) {
    assert.ok(currencySide(code) === "prefix" || currencySide(code) === "suffix", code);
    assert.equal(CURRENCY_SIDE[code], currencySide(code));
  }
  assert.equal(currencySide("USD"), "prefix");
  assert.equal(currencySide("BRL"), "prefix");
  assert.equal(currencySide("CHF"), "prefix");
  assert.equal(currencySide("PLN"), "suffix");
  assert.equal(currencySide("SEK"), "suffix");
  assert.equal(currencySide("RON"), "suffix");
  assert.equal(currencySide("XOF"), "suffix");
  assert.equal(currencySide("VND"), "suffix");
  assert.deepEqual(tokenizeWheelValue("R$1,234").slice(0, 1), ["R$"]);
  assert.deepEqual(tokenizeWheelValue("1,234kr").slice(-1), ["kr"]);
  assert.equal(layoutWheels("R$1,234").filter(Boolean).join("|"), "R$|1|,|2|3|4");
  assert.equal(layoutWheels("1,234zł").filter(Boolean).join("|"), "1|,|2|3|4|zł");
});
