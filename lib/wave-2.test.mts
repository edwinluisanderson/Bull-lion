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

const info = coinButtonSvg({ v: "D", g: "info", color: "amber", lit: true, id: "hp-info", px: 44 });
const gear = coinButtonSvg({ v: "D", g: "gear", color: "yellow", lit: true, id: "hp-gear", px: 44 });
const down = coinButtonSvg({ v: "D", g: "down", color: "ice", lit: true, id: "stack-down", px: 44 });
const downOff = coinButtonSvg({ v: "D", g: "down", color: "ice", lit: false, id: "stack-down", px: 44 });

test("Wave 2 ships as v6.9-r1 with the notched Bull-lion.app nameplate", () => {
  assert.equal(APP_VERSION, "v6.9-r1");
  assert.equal(HEADER_TITLE, "Bull-lion.app");
  assert.equal(HEADER_TAGLINE, "The bullion spot price calculator");
  assert.match(header, /\{HEADER_TITLE\}/);
  assert.match(header, /\{HEADER_TAGLINE\}/);
  assert.equal(LOGO_SRC, "/bull-lion-coin.png");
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
  assert.match(header, /className="hp-rv is-tl"/);
  assert.match(header, /className="hp-rv is-tr"/);
  assert.match(header, /className="hp-rv is-bl"/);
  assert.match(header, /className="hp-rv is-br"/);
  assert.match(css, /\.hp-rv\.is-tl \{ left: 9px; top: 50px; \}/);
  assert.match(css, /\.hp-rv\.is-br \{ right: 9px; bottom: 7px; \}/);
  assert.match(wingSvg(38, true), /scaleX\(-1\)/);
  assert.match(wingSvg(38, false), /scaleX\(1\)/);
});

test("Info and Settings sit in the nameplate and Download stays on My Stack", () => {
  assert.equal(COIN_PX, 44);
  assert.deepEqual(INFO_COIN, { left: 34, top: 116 });
  assert.deepEqual(GEAR_COIN, { right: 34, top: 116 });
  assert.match(header, /aria-label="Operator's Manual"/);
  assert.match(header, /className="hp-coin assay-info"/);
  assert.match(header, /<CoinFace v="D" g="info" color="amber" lit id="hp-info" px=\{COIN_PX\} \/>/);
  assert.match(header, /aria-label="Settings"/);
  assert.match(header, /className="hp-coin hp-settings"/);
  assert.match(header, /<CoinFace v="D" g="gear" color="yellow" lit id="hp-gear" px=\{COIN_PX\} \/>/);
  assert.match(header, /type="button"/);
  assert.equal(machine.includes("assay-info"), false);
  assert.equal(machine.includes("Operator's Manual"), false);

  const panel = machine.slice(machine.indexOf('className="gear-panel"'));
  assert.equal(panel.includes("assay-info"), false);
  assert.equal(panel.includes("hp-coin"), false);

  assert.match(table, /aria-label="Download My Stack"/);
  assert.match(table, /<CoinFace v="D" g="down" color="ice" lit=\{downloadLines\.length > 0\} id="stack-down" px=\{44\} \/>/);
  assert.match(table, /disabled=\{downloadLines\.length === 0\}/);
  assert.match(css, /\.hp-coin:focus-visible,\s*\.stack-download:focus-visible \{[^}]*outline:\s*2px solid #f0d78c/);
  assert.match(css, /\.stack-download \{[^}]*width:\s*44px/);
  assert.match(css, /\.stack-download \{[^}]*height:\s*44px/);
  assert.match(css, /\.coin-face svg,\s*\.hp-coin svg,\s*\.stack-download svg \{[^}]*width:\s*44px/);
  assert.match(css, /\.stack-download:disabled \{[^}]*opacity:\s*1/);
  assert.match(css, /height:\s*calc\(var\(--hp-art-h\) \* min\(1, 100cqw \/ var\(--hp-art-w\)\)\)/);
  assert.equal(css.includes("drop-shadow(0 0 5px"), false);
});

test("the three Option D coins keep unique ids and the 24k crystal colors", () => {
  assert.match(info, /#ffb84d/);
  assert.match(info, /#ff922b/);
  assert.match(gear, /#ffe066/);
  assert.match(gear, /#ffd43b/);
  assert.match(down, /#74d8ff/);
  assert.match(down, /#38bdf8/);
  assert.match(downOff, /#8f877a/);
  assert.match(downOff, /#4a443c/);
  assert.match(downOff, /#241f1a/);
  assert.match(downOff, /filter="url\(#stack-downfrost\)"/);
  assert.equal(downOff.includes("#74d8ff"), false);

  for (const svg of [info, gear, down, downOff]) {
    assert.match(svg, /#f2c878/);
    assert.match(svg, /#d8943d/);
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
