import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { coinButtonSvg, svgElementIds } from "@/lib/coin-button";
import {
  CHAMFER_PX,
  COIN_GAP,
  COIN_PX,
  GEAR_COIN,
  HEADER_TAGLINE,
  HEADER_TITLE,
  INFO_COIN,
  LOGO_BOX,
  LOGO_R,
  LOGO_SRC,
  PLAQUE_H,
  PLAQUE_W,
  SIDE_R,
  headerNotches,
  headerPlaqueSvg,
  wingSvg,
} from "@/lib/header-plate";
import { APP_VERSION } from "@/lib/version";

const header = readFileSync(new URL("../components/header-nameplate.tsx", import.meta.url), "utf8");
const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

const info = coinButtonSvg({ v: "D", g: "info", color: "emerald", lit: true, id: "hp-info", px: 44 });
const gear = coinButtonSvg({ v: "D", g: "gear", color: "emerald", lit: true, id: "hp-gear", px: 44 });
const down = coinButtonSvg({ v: "D", g: "down", color: "emerald", lit: true, id: "stack-down", px: 44 });
const downOff = coinButtonSvg({ v: "D", g: "down", color: "emerald", lit: false, id: "stack-down", px: 44 });

test("Wave 2 ships as v6.9 with the notched Bull-lion.app nameplate", () => {
  assert.match(APP_VERSION, /^v\d+\.\d+(\.\d+)?$/);
  assert.equal(HEADER_TITLE, "Bull-lion.app");
  assert.equal(HEADER_TAGLINE, "The whimsical bullion spot calculator");
  assert.match(header, /\{HEADER_TITLE\}/);
  assert.match(header, /\{HEADER_TAGLINE\}/);
  assert.equal(LOGO_SRC, "/bull-lion-coin-gold.png");
  assert.match(header, /src=\{LOGO_SRC\}/);
  assert.deepEqual(LOGO_BOX, { left: 92, top: 10, width: 150 });
  assert.match(machine, /<HeaderNameplate \/>/);
  assert.equal(machine.includes("bullion-logo.png"), false);

  assert.equal(PLAQUE_W, 326);
  assert.equal(PLAQUE_H, 120);
  assert.equal(COIN_GAP, 3.5);
  assert.equal(CHAMFER_PX, 3.4);
  assert.equal(LOGO_R + COIN_GAP, 78.5);
  assert.equal(SIDE_R + COIN_GAP, 25.5);
  const notches = headerNotches();
  assert.deepEqual(
    notches.map((notch) => notch.id),
    ["nl", "ni", "ng"],
  );
  assert.equal(notches[0].cx, 163);
  assert.equal(notches[0].cy, 85.6 - 138);
  assert.equal(notches[0].r, 78.5);
  assert.deepEqual(notches[1], { id: "ni", cx: 52, cy: 0, r: 25.5 });
  assert.deepEqual(notches[2], { id: "ng", cx: 274, cy: 0, r: 25.5 });

  const plaque = headerPlaqueSvg();
  assert.match(plaque, /width="326" height="120"/);
  assert.match(plaque, /stroke-width="3.4"/);
  for (const notch of notches) {
    assert.ok(plaque.includes(`cx="${notch.cx}" cy="${notch.cy}" r="${notch.r}"`), notch.id);
  }
  assert.match(header, /data-corner="tl"/);
  assert.match(header, /data-corner="tr"/);
  assert.match(header, /data-corner="bl"/);
  assert.match(header, /data-corner="br"/);
  assert.match(css, /\.hp-fit > \.rivet\[data-corner="tl"\],\s*\.hp-fit > \.rivet\[data-corner="bl"\] \{ left: 3\.5px; \}/);
  assert.match(css, /font-size:\s*39px/);
  assert.match(css, /@container plate \(max-width: 250px\) \{\s*\.melt-plate \.plate-title \{\s*font-size:\s*22px;/);
  assert.match(css, /\.hp-fit > \.rivet \{[^}]*width:\s*21px/);
  assert.match(css, /--hp-plate-w: calc\(100cqw - 2 \* var\(--hp-inset\)\)/);
  assert.match(css, /\.melt-stack \{[^}]*calc\(0\.9rem - 2px\)/);
  assert.match(wingSvg(20, true), /scaleX\(-1\)/);
  assert.match(wingSvg(20, false), /scaleX\(1\)/);
  assert.match(css, /\.hp-title \{[^}]*letter-spacing:\s*0;/);
  assert.match(css, /\.hp-fit > \.rivet\[data-corner="tl"\],\s*\.hp-fit > \.rivet\[data-corner="tr"\] \{ top: calc\(var\(--hp-plaque-top\) \+ 37\.962px \* var\(--hp-s\) - 10\.5px\); \}/);
  assert.match(css, /\.hp-title \{[^}]*color:\s*#140c04/);
  assert.match(css, /\.hp-tag \{[^}]*font-size:\s*14\.25px/);
  assert.match(css, /\.hp-tag \{[^}]*color:\s*#0d0803/);
  assert.match(css, /\.melt-plate \.plate-title \{[^}]*font-size:\s*30px/);
});

test("Info and Settings sit in the nameplate and Download stays on My Stack", () => {
  assert.equal(COIN_PX, 44);
  assert.deepEqual(INFO_COIN, { left: 34, top: 116 });
  assert.deepEqual(GEAR_COIN, { right: 34, top: 116 });
  assert.match(header, /aria-label="Operator's Manual"/);
  assert.match(header, /className=\{`hp-coin assay-info\$\{infoPointer \? ` \$\{COIN_PRESS_CLASS\}` : ""\}\$\{infoIce \? " is-ice" : ""\}\$\{infoRaised \? " is-raised" : ""\}`\}/);
  assert.match(header, /<CoinFace v="D" g="info" color="emerald" lit id="hp-info" px=\{COIN_PX\} \/>/);
  assert.match(header, /aria-label="Settings"/);
  assert.match(header, /className=\{`hp-coin hp-settings\$\{gearStowed \? " is-stowed" : ""\}\$\{gearPressed \|\| settingsPointer \? ` \$\{COIN_PRESS_CLASS\}` : ""\}\$\{settingsRaised \? " is-raised" : ""\}`\}/);
  assert.match(header, /<CoinFace v="D" g="gear" color="emerald" lit id="hp-gear" px=\{COIN_PX\} \/>/);
  assert.match(header, /type="button"/);
  assert.equal(machine.includes("assay-info"), false);
  assert.equal(machine.includes("Operator's Manual"), false);

  const panel = machine.slice(machine.indexOf('className="gear-panel"'));
  assert.equal(panel.includes("assay-info"), false);
  assert.equal(panel.includes("hp-coin"), false);

  assert.match(table, /aria-label="Download My Stack"/);
  assert.match(table, /<CoinFace v="D" g="down" color="emerald" lit=\{downloadLines\.length > 0\} id="stack-down" px=\{44\} \/>/);
  assert.match(table, /disabled=\{downloadLines\.length === 0\}/);
  assert.match(css, /\.hp-coin:focus-visible,\s*\.stack-download:focus-visible \{[^}]*outline:\s*2px solid #f0d78c/);
  assert.match(css, /\.stack-download \{[^}]*width:\s*44px/);
  assert.match(css, /\.stack-download \{[^}]*height:\s*44px/);
  assert.match(css, /\.coin-face svg,\s*\.hp-coin svg,\s*\.stack-download svg \{[^}]*width:\s*44px/);
  assert.match(css, /\.stack-download:disabled \{[^}]*opacity:\s*1/);
  assert.match(css, /height:\s*calc\(274px \* var\(--hp-s\)\)/);
  assert.match(css, /--stack-hole: 25\.5px/);
  assert.match(css, /--stack-chamfer: 3\.4px/);
  assert.match(css, /right: calc\(var\(--stack-cut-from-right\) - 22px\)/);
  assert.equal(css.includes("drop-shadow(0 0 5px"), false);
});

test("the three Option D coins keep unique ids and the 24k crystal colors", () => {
  assert.match(info, /#3f9f7a/);
  assert.match(info, /#2a8f68/);
  assert.match(gear, /#1f7a56/);
  assert.match(gear, /#a9dcc6/);
  assert.equal(gear.includes("#ff8e25"), false);
  assert.equal(gear.includes("#ffe066"), false);
  assert.match(down, /#3f9f7a/);
  assert.match(down, /#2a8f68/);
  assert.match(downOff, /#8f877a/);
  assert.match(downOff, /#4a443c/);
  assert.match(downOff, /#241f1a/);
  assert.match(downOff, /filter="url\(#stack-downfrost\)"/);
  assert.equal(downOff.includes("#3f9f7a"), false);

  for (const svg of [info, gear, down, downOff]) {
    assert.match(svg, /#f7dc82/);
    assert.match(svg, /#e3b447/);
    assert.equal(svg.includes("#fbe7a0"), false);
    assert.match(svg, /0 0 0 0 \.72 {2}0 0 0 0 \.36/);
    assert.match(svg, /translate\(0 1\.4\)/);
    assert.equal(svg.includes('fill="url(#hp-infohalo)"'), false);
    assert.equal(svg.includes('fill="url(#hp-gearhalo)"'), false);
    assert.equal(svg.includes('fill="url(#stack-downhalo)"'), false);
    const ids = svgElementIds(svg);
    assert.equal(new Set(ids).size, ids.length, ids.filter((id, index) => ids.indexOf(id) !== index).join(","));
  }

  const together = [info, gear, down, headerPlaqueSvg(), wingSvg(38, true), wingSvg(38, false)].join("");
  const ids = svgElementIds(together);
  const dupes = ids.filter((id, index) => ids.indexOf(id) !== index);
  assert.deepEqual(dupes, []);
  for (const id of ids) assert.ok(id.startsWith("hp-") || id.startsWith("stack-down"), id);
});
