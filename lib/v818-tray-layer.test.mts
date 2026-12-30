import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const header = readFileSync(new URL("../components/header-nameplate.tsx", import.meta.url), "utf8");
const tune = readFileSync(new URL("../components/reel-tune-panel.tsx", import.meta.url), "utf8");
const speeds = readFileSync(new URL("../lib/edit-speeds.ts", import.meta.url), "utf8");

test("Settings tray mounts in the header stage and matches Info stacking", () => {
  const stage = header.slice(header.indexOf('className="A-stage"'), header.indexOf('className="A-plaque"'));
  assert.match(stage, /<SettingsTray /);
  assert.match(stage, /<AssayPanel /);
  assert.equal(header.includes('html[data-settings-open="1"] .A-plaque'), false);
  assert.equal(css.includes('html[data-settings-open="1"] .A-plaque {\n  z-index: 6;'), false);
  assert.equal(css.includes('html[data-settings-open="1"] .A-stage {\n  z-index: 8;'), false);
  assert.match(css, /\.settings-tray \{[^}]*z-index:\s*7/);
  assert.match(css, /\.hp-crest\.is-settings-open \.hp-settings \{[^}]*z-index:\s*8/);
  assert.match(css, /\.hp-crest\.is-settings-open \.hp-fit > \.rivet \{[^}]*visibility:\s*hidden/);
  assert.match(css, /\.hp-crest\.is-info-open \.hp-fit > \.rivet \{[^}]*visibility:\s*hidden/);
});

test("Tray slide speed is one shared setting for every tray", () => {
  assert.match(tune, /Tray slide speed/);
  assert.match(tune, /aria-label="Tray slide speed"/);
  assert.match(speeds, /traySlideMs/);
  assert.match(header, /traySlideMs\(/);
  assert.match(header, /scrollLogo\(traySlideMs\(\)\)/);
});
