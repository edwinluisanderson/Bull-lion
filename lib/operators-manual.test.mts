import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { APP_VERSION } from "@/lib/version";

const dialog = readFileSync(new URL("../components/assay-dialog.tsx", import.meta.url), "utf8").replace(/\s+/g, " ");
const machine = readFileSync(new URL("../components/slot-machine.tsx", import.meta.url), "utf8");
const header = readFileSync(new URL("../components/header-nameplate.tsx", import.meta.url), "utf8").replace(/\s+/g, " ");

test("the info dialog is the Operator's Manual and the tag is v6.9", () => {
  assert.match(APP_VERSION, /^v\d+\.\d+(\.\d+)?$/);
  assert.equal(dialog.includes("Assay notes"), false);
  assert.equal(machine.includes("Assay notes"), false);
  assert.match(dialog, /aria-label="The Bull-lion Operator's Manual"/);
  assert.ok(dialog.includes('<span className="info-plate-name">Bull-lion.app</span>'));
  assert.ok(dialog.includes("<span className=\"info-plate-sub\">{\"Operator's Manual\"}</span>"));
  assert.equal(dialog.includes("AssayInfoIcon"), false, "the little i icon is gone");
  assert.ok(dialog.includes("<em>{\"Est. 2026. No refunds on gold you don't actually own.\"}</em>"));
  assert.match(header, /aria-label="Operator's Manual"/);
  assert.match(header, /className=\{`hp-coin assay-info\$\{infoPointer \? ` \$\{COIN_PRESS_CLASS\}` : ""\}\$\{infoIce \? " is-ice" : ""\}\$\{infoRaised \? " is-raised" : ""\}`\}/);
  assert.equal(machine.includes("assay-info"), false);

  const steps = [
    ["1. Choose thy metal.", "Spin the first reel. Gold, silver, platinum, palladium, or copper for the humble."],
    [
      "2. Weigh thy treasure.",
      "Spin the second reel to the weight of one piece. Grams, troy ounces, or kilos — the machine doesn't judge.",
    ],
    [
      "3. Count thy hoard.",
      "Spin the third reel. Missing a weight or a number? Press and hold the weight or quantity reel to fill in any missing number you might need. Give the reel a spin to clear them. You can even go past 100. Show-off.",
    ],
    ["4. Behold the melt plate.", "That's what your stack is worth if you melted it down. Please don't melt it down."],
    ["5. Pull the lever to stack it.", "That's how your treasure goes onto My Stack. Pull hard. The lion respects commitment."],
    [
      "6. Manage My Stack.",
      "Every pull drops a flop board onto the pile. Swipe right to toss one, swipe left to rewrite history, or press and hold to lift and reorder your hoard. Your stack lives on this device—download a copy anytime to keep a backup.",
    ],
    [
      "7. Mind the Live Wire.",
      "The light shows how old the price is. Green means 30 minutes or less, amber means from 30 minutes up to 2 hours, and red means older than 2 hours. The words are separate and show the feed. Live Wire means the last check got a price. Live Wire Lag means that check failed and the machine is trying again. Live Wire Down means three checks in a row failed, so you are seeing the last price saved on this device. If Gold API is quiet, a second free feed is asked before that saved price. The old workshop card is only used when nothing has been saved.",
    ],
  ];
  for (const [title, body] of steps) {
    assert.match(dialog, new RegExp(`<h3>${title}</h3>`));
    assert.ok(dialog.includes(body), body);
  }

  assert.match(dialog, /<h3>The fine print<\/h3>/);
  assert.ok(
    dialog.includes(
      "Pure metal at spot price only. Dealers, taxes, and your uncle's opinion not included. Prices supplied by Gold API, not by the lion.",
    ),
  );
  assert.match(
    dialog,
    /<strong>Final warning:<\/strong> This machine contains hidden tricks\. Poke things\. Hold things\. The lion is watching\./,
  );
  const scrollStart = dialog.indexOf("info-plate-scroll");
  const creditAt = dialog.indexOf("info-plate-credit");
  assert.ok(creditAt > scrollStart, "the credit sits after the reading well");
  assert.equal(dialog.slice(scrollStart, creditAt).includes("Winged Creations"), false);
  assert.equal(dialog.match(/Built by Winged Creations/g)?.length, 1);
  assert.equal(dialog.match(/Hecho con cariño/g)?.length, 1);
  assert.equal(dialog.includes("Built by Winged Creations."), false);
  assert.equal(dialog.includes("Hecho con cariño."), false);
});
