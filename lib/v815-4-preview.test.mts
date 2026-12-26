import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const header = readFileSync(new URL("../components/header-nameplate.tsx", import.meta.url), "utf8");
const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");
const snap = readFileSync(new URL("../components/page-snap.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("touch pointerenter does not press the coins, and button touch releases the rest pin", () => {
  assert.match(header, /event\.pointerType === "touch" \|\| event\.pointerType === "pen"\) return/);
  assert.match(table, /event\.pointerType === "touch" \|\| event\.pointerType === "pen"\) return/);
  assert.match(snap, /closest\("button"\)/);
  assert.match(snap, /wasPinned && !fromButton/);
  assert.match(snap, /focusin/);
  assert.match(css, /\.melt-exact-hit \{[^}]*touch-action:\s*pan-y/);
  assert.match(css, /\.rounded-lamp \{[^}]*touch-action:\s*pan-y/);
});
