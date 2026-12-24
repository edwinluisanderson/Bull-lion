import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { METAL_CATALOG } from "@/lib/metals";
import { samplePriceBook } from "@/lib/price-book";
import {
  LIVE_SPOT_SHEET_NAME,
  SHEETS_LIVE_TIP,
  SPOT_CSV_FALLBACK_ORIGIN,
  spotCsvOrigin,
  spotCsvUrl,
  stackExport,
  stackExportChoices,
} from "@/lib/stack-export";
import { SPOT_CSV_CACHE_CONTROL, SPOT_CSV_COLUMNS, SPOT_CSV_CONTENT_TYPE, spotPricesToCsv } from "@/lib/spot-csv";
import { APP_PREVIEW_VERSION, APP_VERSION, PREVIEW_ROUND, appVersionBadge } from "@/lib/version";
import type { StackLine } from "@/lib/stack-board";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const list = readFileSync(new URL("../components/download-list.tsx", import.meta.url), "utf8");
const table = readFileSync(new URL("../components/stack-table.tsx", import.meta.url), "utf8");
const route = readFileSync(new URL("../app/api/spot-csv/route.ts", import.meta.url), "utf8");

const gold: StackLine = {
  id: "line-gold-1",
  symbol: "XAU",
  mark: "Au",
  weightLabel: "1 oz",
  grams: 31.1034768,
  qty: 1,
  description: "Gold 1 oz",
};

function unzipStored(bytes: Uint8Array): Map<string, string> {
  const files = new Map<string, string>();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  while (offset + 30 <= bytes.length) {
    const signature = view.getUint32(offset, true);
    if (signature !== 0x04034b50) break;
    const method = view.getUint16(offset + 8, true);
    const size = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 30, offset + 30 + nameLen));
    const start = offset + 30 + nameLen + extraLen;
    assert.equal(method, 0, `${name} is stored`);
    files.set(name, new TextDecoder().decode(bytes.subarray(start, start + size)));
    offset = start + size;
  }
  return files;
}

test("v8.11 preview badge uses round 3", () => {
  assert.equal(APP_VERSION, "v8.11");
  assert.equal(PREVIEW_ROUND, 3);
  assert.equal(APP_PREVIEW_VERSION, "v8.11-3");
  assert.equal(appVersionBadge("preview"), "v8.11-3");
  assert.equal(appVersionBadge("production"), "v8.11");
  assert.equal(appVersionBadge(""), "v8.11");
});

test("the public spot CSV lists all five metals in troy-ounce USD", () => {
  const csv = spotPricesToCsv(samplePriceBook());
  const rows = csv.trim().split("\n");
  assert.equal(csv.startsWith("\uFEFF"), false);
  assert.deepEqual(rows[0]?.split(","), [...SPOT_CSV_COLUMNS]);
  assert.deepEqual(
    rows.slice(1).map((row) => row.split(",")[0]),
    METAL_CATALOG.map((spec) => spec.name),
  );
  assert.equal(rows.length, 6);
  for (const row of rows.slice(1)) {
    const price = Number(row.split(",")[1]);
    assert.equal(Number.isFinite(price) && price > 0, true, row);
  }
  const copper = samplePriceBook().metals.find((metal) => metal.symbol === "HG");
  assert.ok(copper);
  assert.notEqual(copper!.quotedUnit, "ozt");
  assert.match(csv, new RegExp(`Copper,${Number(copper!.usdPerTroyOz.toFixed(4))}`));
});

test("the spot CSV route is public, cached, and plain text", () => {
  assert.match(route, /getPriceBook\(/);
  assert.match(route, /spotPricesToCsv\(/);
  assert.match(route, /SPOT_CSV_CONTENT_TYPE/);
  assert.match(route, /SPOT_CSV_CACHE_CONTROL/);
  assert.equal(SPOT_CSV_CONTENT_TYPE, "text/csv; charset=utf-8");
  assert.equal(SPOT_CSV_CACHE_CONTROL, "public, s-maxage=300, stale-while-revalidate=600");
  assert.equal(route.includes("cookies("), false);
  assert.equal(route.includes("authorization"), false);
});

test("the Download tray has four matching live plates and the File name label", () => {
  assert.deepEqual(
    stackExportChoices().map((choice) => choice.label),
    ["CSV", "Excel", "OpenDocument", "Google Sheets"],
  );
  assert.deepEqual(
    stackExportChoices().map((choice) => choice.detail),
    [
      "Basic text file with comma-separated values",
      "Spreadsheet used by Office and Google Drive",
      "Spreadsheet for LibreOffice and more",
      "Live prices updated about every hour",
    ],
  );
  assert.deepEqual(
    stackExportChoices().map((choice) => choice.extension),
    ["csv", "xlsx", "ods", "xlsx"],
  );
  assert.match(list, /File name/);
  assert.equal(list.includes("Name your file"), false);
  assert.equal(list.includes("Google Drive"), false);
  assert.equal(list.includes("Coming soon"), false);
  assert.equal(list.includes("is-soon"), false);
  assert.equal(list.includes("SHEETS_LIVE_CHOICE"), false);
  assert.equal(list.includes("Coming soon"), false);
  assert.match(list, /stackExportChoices\(\)\.map/);
  assert.match(list, /className="plate-dash">\{"\\u00A0- "\}<\/span>/);
  assert.match(list, /className="plate-ext">\{\` \(\.\$\{choice\.extension\}\)\`\}<\/span>/);
  assert.match(css, /\.plate-name \{[^}]*font-size:\s*18px/);
  assert.match(css, /\.plate-name \{[^}]*text-transform:\s*uppercase/);
  assert.match(css, /\.plate-name \{[^}]*Cinzel/);
  assert.match(css, /\.plate-line \{[^}]*font-size:\s*15px/);
  assert.match(css, /\.plate-ext \{[^}]*font-weight:\s*700/);
  assert.match(css, /\.drop-plate \{[^}]*text-wrap:\s*balance/);
  assert.match(css, /\.plate-name \{[^}]*display:\s*inline/);
  assert.match(css, /\.plate-line \{[^}]*display:\s*inline/);
  assert.match(css, /@media \(min-width:\s*390px\) \{[\s\S]*\.plate-ext \{[^}]*position:\s*absolute/);
  assert.match(css, /@media \(min-width:\s*390px\) \{[\s\S]*\.plate-ext \{[^}]*right:\s*12px/);
  assert.match(css, /@media \(min-width:\s*390px\) \{[\s\S]*\.plate-ext \{[^}]*bottom:\s*8px/);
  assert.equal(/@media \(min-width:\s*390px\) \{[\s\S]*float:\s*right/.test(css), false);
  assert.equal(css.includes(".drop-plate.is-soon"), false);
  assert.equal(css.includes(".plate-tag"), false);
  assert.match(table, /stackExport\(kind, downloadLines, quotesRef\.current, new Date\(\), name\)/);
});

test("Google Sheets origin prefers the current host and falls back to bull-lion.app", () => {
  assert.equal(spotCsvOrigin("https://bull-lion.vercel.app"), "https://bull-lion.vercel.app");
  assert.equal(spotCsvOrigin("https://bull-lion-git-preview.vercel.app/"), "https://bull-lion-git-preview.vercel.app");
  assert.equal(spotCsvUrl("http://127.0.0.1:3000"), "http://127.0.0.1:3000/api/spot-csv");
  assert.equal(spotCsvOrigin(""), SPOT_CSV_FALLBACK_ORIGIN);
  assert.equal(spotCsvOrigin(null), SPOT_CSV_FALLBACK_ORIGIN);
  assert.equal(spotCsvOrigin("null"), SPOT_CSV_FALLBACK_ORIGIN);
  assert.equal(spotCsvUrl(), `${SPOT_CSV_FALLBACK_ORIGIN}/api/spot-csv`);
});

test("Google Sheets workbooks import live spots without an _xlfn prefix", () => {
  const file = stackExport(
    "sheets",
    [gold],
    [{ symbol: "XAU", usdPerTroyOz: 3760.55 }],
    new Date(2026, 11, 23),
    "Vault",
    "https://bull-lion.vercel.app",
  );
  assert.equal(file.filename, "Bull-lion - Vault.xlsx");
  assert.equal(file.bytes[0], 0x50);
  assert.equal(file.bytes[1], 0x4b);
  const zip = unzipStored(file.bytes);
  const workbook = zip.get("xl/workbook.xml") ?? "";
  const stack = zip.get("xl/worksheets/sheet1.xml") ?? "";
  const live = zip.get("xl/worksheets/sheet2.xml") ?? "";
  assert.match(workbook, /sheet name="My Stack"/);
  assert.match(workbook, new RegExp(`sheet name="${LIVE_SPOT_SHEET_NAME}"`));
  assert.match(stack, new RegExp(SHEETS_LIVE_TIP.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(live, /IMPORTDATA\(&quot;https:\/\/bull-lion\.vercel\.app\/api\/spot-csv&quot;\)/);
  assert.equal(live.includes("_xlfn."), false);
  assert.equal(stack.includes("_xlfn."), false);
  assert.match(stack, /INDEX\('Live Spot Prices'!\$B\$2:\$B\$6,MATCH\(&quot;Gold&quot;/);
  assert.match(stack, /<c r="F3"><f>[^<]+<\/f><v>3760\.55<\/v><\/c>/);
  assert.match(stack, /<c r="G3"><f>IF\(F3=&quot;&quot;,&quot;&quot;,F3\*E3\/31\.1034768\*C3\)<\/f><v>3760\.55<\/v><\/c>/);
  assert.match(stack, /<c r="G4"><f>SUM\(G3:G3\)<\/f><v>3760\.55<\/v><\/c>/);
});

test("Google Sheets falls back to bull-lion.app when origin is missing", () => {
  const file = stackExport("sheets", [gold], [{ symbol: "XAU", usdPerTroyOz: 3760.55 }]);
  const live = unzipStored(file.bytes).get("xl/worksheets/sheet2.xml") ?? "";
  assert.match(live, /IMPORTDATA\(&quot;https:\/\/bull-lion\.app\/api\/spot-csv&quot;\)/);
});

test("CSV, Excel, and OpenDocument stay frozen snapshots", () => {
  const quotes = [{ symbol: "XAU", usdPerTroyOz: 3760.55 }];
  const csv = new TextDecoder().decode(stackExport("csv", [gold], quotes).bytes);
  const xlsx = unzipStored(stackExport("xlsx", [gold], quotes).bytes).get("xl/worksheets/sheet1.xml") ?? "";
  const ods = new TextDecoder().decode(stackExport("ods", [gold], quotes).bytes);
  assert.match(csv, /3760\.55/);
  assert.equal(csv.includes("IMPORTDATA"), false);
  assert.match(xlsx, /3760\.55/);
  assert.equal(xlsx.includes("IMPORTDATA"), false);
  assert.equal(xlsx.includes("<f>"), false);
  assert.match(ods, /3760\.55/);
  assert.equal(ods.includes("IMPORTDATA"), false);
});
