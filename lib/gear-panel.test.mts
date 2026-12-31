import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("the scrap plate is blank wood under the machine", () => {
  const cabinet = machine.slice(machine.indexOf('className="cabinet"'), machine.indexOf('className="stack-plate"'));
  const panel = machine.slice(machine.indexOf('className="stack-plate"'));
  assert.equal(cabinet.includes("<Gear"), false);
  assert.equal(panel.includes("<Gear"), false);
  assert.equal(panel.includes("gear-panel-bg"), false);
  assert.equal(panel.includes("RollingPrice"), false);
  assert.equal(panel.includes("scrap-readout"), false);
  assert.equal(panel.includes('className="scrap-clear"'), false);
  assert.equal(panel.includes('className="scrap-same"'), false);
  assert.equal(panel.includes("SteamHintReset"), false);
  const tray = readFileSync(new URL("../components/settings-tray.tsx", import.meta.url), "utf8");
  assert.match(tray, /DELETE ALL/);
  assert.match(tray, /FOG RESET/);
  assert.match(tray, /RANDOM/);
  assert.match(css, /\.gear-panel \{[^}]*border-radius:\s*var\(--cabinet-radius\)/);
  assert.match(css, /\.nameplate \{[^}]*border-radius:\s*14px/);
  assert.match(css, /\.nameplate \{[^}]*inset 0 1px 0 rgba\(255, 255, 255, 0\.7\)/);
  assert.equal(css.includes(".melt-plate::after"), false);
  assert.match(css, /--cabinet-ring:[^;]*inset 0 0 0 11px #3a2416/);
  assert.match(
    css,
    /\.cabinet::after,\s*\.gear-panel::after \{[^}]*box-shadow:\s*var\(--cabinet-ring\)/,
  );
  assert.match(css, /\.cabinet::after,\s*\.gear-panel::after \{[^}]*border-radius:\s*var\(--cabinet-radius\)/);
  assert.match(css, /\.pull-handle \{[^}]*z-index:\s*8/);
  assert.match(css, /\.cabinet::after \{[^}]*z-index:\s*7/);
  assert.match(css, /\.gear-panel::after \{[^}]*z-index:\s*9/);
  assert.match(css, /\.gear-panel > \.rivet \{[^}]*z-index:\s*6/);
  assert.equal(machine.includes('className="scrap-dock"'), false, "scrap-plate rivets are gone");
  const cabinetOpen = machine.slice(machine.indexOf('className="cabinet"'), machine.indexOf("<HeaderNameplate"));
  assert.equal(cabinetOpen.includes('className="rivet" data-corner="tl"'), false, "the four cabinet corner hex bolts are gone");
  assert.equal(cabinetOpen.includes('className="rivet" data-corner="br"'), false, "the four cabinet corner hex bolts are gone");
  assert.match(cabinet, /className="rivet frame-rivet"/, "the window-frame fasteners stay");
  assert.match(css, /\.cabinet-gears \{[^}]*min-height:\s*calc\(36px \+ 2\.05rem\)/);
});
