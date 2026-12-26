import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");

test("an empty-stack Download button lets touches pass through", () => {
  assert.match(table, /disabled=\{downloadLines\.length === 0\}/);
  assert.match(css, /\.stack-download:disabled \{[^}]*pointer-events:\s*none/);
  assert.match(css, /\.stack-download:disabled \{[^}]*opacity:\s*1/);
  const active = css.match(/\.stack-download \{[^}]*\}/)?.[0] ?? "";
  assert.equal(active.includes("pointer-events"), false);
});
