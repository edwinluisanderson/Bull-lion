import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  DRUM_BOT,
  DRUM_R,
  DRUM_TOP,
  GRATE_BAR_W,
  GRATE_BORDER,
  GRATE_SLOT_COUNT,
  GRATE_SLOT_W,
  PILOT_SLOTS,
  SPHERE_CLEAR,
  SPHERE_R,
  STACK_COIN_PX,
  STACK_CORNER_MOCKUP,
  dynoLevel,
  dynoReach,
  mockupPx,
} from "@/lib/furnace";
import { APP_VERSION, PREVIEW_ROUND } from "@/lib/version";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");
const grate = readFileSync(new URL("../components/furnace-grate.tsx", import.meta.url), "utf8");
const tubes = readFileSync(new URL("../components/tesla-tubes.tsx", import.meta.url), "utf8");
const sound = readFileSync(new URL("../lib/furnace-sound.ts", import.meta.url), "utf8");

test("v8.19 furnace geometry matches Pass 11 mockup scale", () => {
  assert.equal(APP_VERSION, "v8.19");
  assert.equal(PREVIEW_ROUND, 2);
  assert.equal(GRATE_SLOT_COUNT, 11);
  assert.equal(GRATE_SLOT_W, 61);
  assert.equal(GRATE_BAR_W, 28);
  assert.equal(GRATE_BORDER, 22);
  assert.deepEqual([...PILOT_SLOTS], [3, 6, 9]);
  assert.equal(DRUM_R, 54);
  assert.equal(DRUM_TOP, 3388);
  assert.equal(DRUM_BOT, 3496);
  assert.equal(SPHERE_R, 8.5);
  assert.equal(SPHERE_CLEAR, 3.5);
  assert.equal(STACK_CORNER_MOCKUP, 33);
  assert.equal(STACK_COIN_PX, 44);
  assert.equal(mockupPx(33, 1070 / 3), 11);
  assert.equal(dynoLevel(0), 0);
  assert.equal(dynoReach(0), 0);
  assert.ok(dynoReach(0.2) < dynoReach(1));
  assert.equal(dynoReach(1), 1);
});

test("cabinet bolts and scrap plate are gone, My Stack mounts to the cabinet", () => {
  const cabinetOpen = machine.slice(machine.indexOf('className="cabinet"'), machine.indexOf("<HeaderNameplate"));
  assert.equal(cabinetOpen.includes('className="rivet" data-corner="tl"'), false);
  assert.equal(cabinetOpen.includes('className="rivet" data-corner="br"'), false);
  assert.equal(machine.includes('className="scrap-dock"'), false);
  assert.equal(machine.includes("Scrap Plate"), false);
  assert.equal(machine.includes("Temporary workspace."), false);
  assert.equal(machine.includes('className="gear-panel"'), false);
  const cabinet = machine.indexOf('className="cabinet"');
  const stack = machine.indexOf('className="stack-plate"');
  assert.ok(cabinet > 0 && cabinet < stack);
  assert.match(machine, /<TeslaTubes spin=\{reelSpin\} \/>/);
  assert.match(machine, /<FurnaceGrate>/);
  assert.match(css, /\.stack-plate \{[^}]*margin-top:\s*-2px/);
  assert.match(css, /border-radius:\s*11px 11px 14px 14px/);
});

test("standby Upload coin mirrors Download on the left of My Stack", () => {
  assert.match(table, /className="stack-upload"/);
  assert.match(table, /aria-label="Upload My Stack"/);
  assert.match(table, /data-upload-standby="1"/);
  assert.match(table, /<CoinFace v="D" g="up" color="emerald" lit=\{false\} id="stack-up" px=\{44\} \/>/);
  assert.match(table, /<CoinFace v="D" g="down" color="emerald" lit=\{downloadLines\.length > 0\} id="stack-down" px=\{44\} \/>/);
  assert.match(css, /\.stack-upload \{[^}]*width:\s*44px/);
  assert.match(css, /\.stack-upload \{[^}]*left:\s*calc\(var\(--stack-cut-from-left\) - 22px\)/);
});

test("unified grate, pilots, roller, and Tesla dynos are wired", () => {
  assert.match(grate, /unified-grate\.png/);
  assert.match(css, /\.cabinet > \.cabinet-gears \{[^}]*height:\s*0/);
  assert.match(css, /\.furnace-trough \.desc-board-label \{[^}]*min-width:\s*96%/);
  assert.match(grate, /data-grate-slots=\{GRATE_SLOT_COUNT\}/);
  assert.match(grate, /data-forge-roller/);
  assert.match(grate, /PILOT_SLOTS/);
  assert.match(tubes, /data-tesla-tubes/);
  assert.match(tubes, /dynoLevel/);
  assert.match(css, /\.tesla-tubes \{[^}]*grid-template-columns:\s*repeat\(3/);
  assert.match(css, /\.furnace-flame\[data-grate-slot="11"\]/);
  assert.match(sound, /playFurnaceRoar/);
  assert.match(sound, /mixerBus/);
  assert.match(table, /publishForge\(\{ phase: "docking"/);
  assert.match(table, /phase: "melting"/);
  assert.match(table, /phase: "saving"/);
  assert.match(table, /phase: "canceling"/);
  assert.match(table, /playFurnaceRoar/);
});
