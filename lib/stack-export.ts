import { linePurityFactor, linePurityLabel } from "@/lib/purity-haggle";
import { rowMelt, type StackLine } from "@/lib/stack-board";
import { STACK_CSV_COLUMNS, stackToCsv, type StackCsvQuote } from "@/lib/stack-csv";
import { exportFilename } from "@/lib/export-name";
import { METAL_CATALOG } from "@/lib/metals";
import { TROY_OUNCE_GRAMS } from "@/lib/value";
import { textFile, zipStored } from "@/lib/zip-store";

export type StackExportKind = "csv" | "xlsx" | "ods" | "sheets";

export type StackExport = {
  id: StackExportKind;
  label: string;
  extension: string;
  detail: string;
  filename: string;
  mime: string;
  bytes: Uint8Array;
};

const EXPORTS: readonly { id: StackExportKind; label: string; extension: string; detail: string; mime: string }[] = [
  {
    id: "csv",
    label: "CSV",
    extension: "csv",
    detail: "Text file with comma-separated values",
    mime: "text/csv;charset=utf-8",
  },
  {
    id: "xlsx",
    label: "Excel",
    extension: "xlsx",
    detail: "Spreadsheet for Office and Google Drive",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  },
  {
    id: "ods",
    label: "OpenDocument",
    extension: "ods",
    detail: "Spreadsheet for LibreOffice and more",
    mime: "application/vnd.oasis.opendocument.spreadsheet",
  },
  {
    id: "sheets",
    label: "Google Sheets",
    extension: "xlsx",
    detail: "Live prices updated about every hour",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  },
];

/** Production custom domain used when `window.location.origin` is missing. */
export const SPOT_CSV_FALLBACK_ORIGIN = "https://bull-lion.app";

export const SHEETS_LIVE_TIP =
  "Tip: In Google Drive, click File → Save as Google Sheets for live hourly prices.";

export const LIVE_SPOT_SHEET_NAME = "Live Spot Prices";

function quoteFor(quotes: readonly StackCsvQuote[], symbol: string): number | null {
  const quote = quotes.find((entry) => entry.symbol === symbol);
  return quote && Number.isFinite(quote.usdPerTroyOz) ? quote.usdPerTroyOz : null;
}

function lineMeltUsd(spot: number | null, line: StackLine): number | null {
  return rowMelt(spot, line.grams, line.qty, linePurityFactor(line));
}

function money(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "";
  return String(Number(value.toFixed(2)));
}

function metalName(symbol: string): string | null {
  return METAL_CATALOG.find((entry) => entry.symbol === symbol)?.name ?? null;
}

/** Origin for the public spot CSV. Preview hosts use their own origin; missing origin falls back to bull-lion.app. */
export function spotCsvOrigin(origin?: string | null): string {
  const candidates = [origin, typeof window !== "undefined" ? window.location?.origin : ""];
  for (const candidate of candidates) {
    const trimmed = candidate?.trim() ?? "";
    if (!trimmed || trimmed === "null") continue;
    try {
      const url = new URL(trimmed);
      if (url.protocol === "http:" || url.protocol === "https:") return url.origin;
    } catch {
      // Try the next candidate, then the production fallback.
    }
  }
  return SPOT_CSV_FALLBACK_ORIGIN;
}

export function spotCsvUrl(origin?: string | null): string {
  return `${spotCsvOrigin(origin)}/api/spot-csv`;
}

/** One row per card, then a Total row. Figures stay exact. Nothing is abbreviated. */
export function stackSheetRows(lines: readonly StackLine[], quotes: readonly StackCsvQuote[]): string[][] {
  const body = lines.map((line) => {
    const spot = quoteFor(quotes, line.symbol);
    const melt = lineMeltUsd(spot, line);
    return [
      line.mark,
      line.description,
      String(Math.round(line.qty)),
      line.weightLabel,
      String(line.grams),
      linePurityLabel(line),
      spot == null ? "" : String(spot),
      money(melt),
    ];
  });
  const quantity = lines.reduce((sum, line) => sum + Math.round(line.qty), 0);
  const meltTotal = lines.reduce((sum, line) => {
    const melt = lineMeltUsd(quoteFor(quotes, line.symbol), line);
    return sum + (melt == null ? 0 : Math.round(melt * 100) / 100);
  }, 0);
  return [[...STACK_CSV_COLUMNS], ...body, ["Total", "", String(quantity), "", "", "", "", money(meltTotal)]];
}

function xml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function colLetter(column: number): string {
  return String.fromCharCode(65 + column);
}

function sheetXml(rows: readonly (readonly string[])[]): string {
  const body = rows
    .map((row, rowIndex) => {
      const cells = row
        .map((value, column) => {
          const ref = `${colLetter(column)}${rowIndex + 1}`;
          const numeric = value !== "" && /^-?\d+(\.\d+)?$/.test(value);
          if (numeric) return `<c r="${ref}"><v>${value}</v></c>`;
          return `<c r="${ref}" t="inlineStr"><is><t>${xml(value)}</t></is></c>`;
        })
        .join("");
      return `<row r="${rowIndex + 1}">${cells}</row>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

type SheetCell =
  | { kind: "text"; value: string }
  | { kind: "number"; value: string }
  | { kind: "formula"; formula: string; cached: string; cachedKind: "number" | "text" | "empty" };

function formulaCell(ref: string, cell: Extract<SheetCell, { kind: "formula" }>): string {
  const formula = xml(cell.formula);
  if (cell.cachedKind === "number" && cell.cached !== "") {
    return `<c r="${ref}"><f>${formula}</f><v>${xml(cell.cached)}</v></c>`;
  }
  if (cell.cachedKind === "text" && cell.cached !== "") {
    return `<c r="${ref}" t="str"><f>${formula}</f><v>${xml(cell.cached)}</v></c>`;
  }
  return `<c r="${ref}"><f>${formula}</f></c>`;
}

function liveSheetXml(rows: readonly (readonly SheetCell[])[]): string {
  const body = rows
    .map((row, rowIndex) => {
      const cells = row
        .map((cell, column) => {
          const ref = `${colLetter(column)}${rowIndex + 1}`;
          if (cell.kind === "formula") return formulaCell(ref, cell);
          if (cell.kind === "number") return `<c r="${ref}"><v>${cell.value}</v></c>`;
          return `<c r="${ref}" t="inlineStr"><is><t>${xml(cell.value)}</t></is></c>`;
        })
        .join("");
      return `<row r="${rowIndex + 1}">${cells}</row>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

function workbookZip(rows: readonly (readonly string[])[]): Uint8Array {
  return zipStored([
    textFile(
      "[Content_Types].xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`,
    ),
    textFile(
      "_rels/.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    ),
    textFile(
      "xl/workbook.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="My Stack" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    textFile(
      "xl/_rels/workbook.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`,
    ),
    textFile("xl/worksheets/sheet1.xml", sheetXml(rows)),
  ]);
}

function liveSpotFormula(url: string): string {
  return `IMPORTDATA("${url}")`;
}

function liveSpotLookup(name: string): string {
  return `IFERROR(INDEX('${LIVE_SPOT_SHEET_NAME}'!$B$2:$B$6,MATCH("${name}",'${LIVE_SPOT_SHEET_NAME}'!$A$2:$A$6,0)),"")`;
}

function sheetsStackRows(
  lines: readonly StackLine[],
  quotes: readonly StackCsvQuote[],
): SheetCell[][] {
  const header: SheetCell[] = STACK_CSV_COLUMNS.map((value) => ({ kind: "text", value }));
  const body: SheetCell[][] = lines.map((line, index) => {
    const row = index + 3;
    const spot = quoteFor(quotes, line.symbol);
    const melt = lineMeltUsd(spot, line);
    const purity = linePurityFactor(line);
    const name = metalName(line.symbol);
    const spotCell: SheetCell =
      name == null
        ? { kind: "text", value: spot == null ? "" : String(spot) }
        : {
            kind: "formula",
            formula: liveSpotLookup(name),
            cached: spot == null ? "" : String(spot),
            cachedKind: spot == null ? "empty" : "number",
          };
    const meltCell: SheetCell =
      name == null
        ? { kind: melt == null ? "text" : "number", value: money(melt) }
        : {
            kind: "formula",
            formula: `IF(G${row}="","",G${row}*E${row}/${TROY_OUNCE_GRAMS}*C${row}*${purity})`,
            cached: money(melt),
            cachedKind: melt == null ? "empty" : "number",
          };
    return [
      { kind: "text", value: line.mark },
      { kind: "text", value: line.description },
      { kind: "number", value: String(Math.round(line.qty)) },
      { kind: "text", value: line.weightLabel },
      { kind: "number", value: String(line.grams) },
      { kind: "text", value: linePurityLabel(line) },
      spotCell,
      meltCell,
    ];
  });
  const quantity = lines.reduce((sum, line) => sum + Math.round(line.qty), 0);
  const meltTotal = lines.reduce((sum, line) => {
    const melt = lineMeltUsd(quoteFor(quotes, line.symbol), line);
    return sum + (melt == null ? 0 : Math.round(melt * 100) / 100);
  }, 0);
  const lastDataRow = Math.max(3, lines.length + 2);
  const totalFormula = lines.length === 0 ? "0" : `SUM(H3:H${lastDataRow})`;
  const total: SheetCell[] = [
    { kind: "text", value: "Total" },
    { kind: "text", value: "" },
    { kind: "number", value: String(quantity) },
    { kind: "text", value: "" },
    { kind: "text", value: "" },
    { kind: "text", value: "" },
    { kind: "text", value: "" },
    lines.length === 0
      ? { kind: "number", value: money(meltTotal) || "0" }
      : {
          kind: "formula",
          formula: totalFormula,
          cached: money(meltTotal) || "0",
          cachedKind: "number",
        },
  ];
  return [[{ kind: "text", value: SHEETS_LIVE_TIP }], header, ...body, total];
}

function sheetsWorkbookZip(lines: readonly StackLine[], quotes: readonly StackCsvQuote[], origin?: string | null): Uint8Array {
  const url = spotCsvUrl(origin);
  const stackRows = sheetsStackRows(lines, quotes);
  const liveRows: SheetCell[][] = [
    [
      {
        kind: "formula",
        formula: liveSpotFormula(url),
        cached: "Metal",
        cachedKind: "text",
      },
    ],
  ];
  return zipStored([
    textFile(
      "[Content_Types].xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`,
    ),
    textFile(
      "_rels/.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    ),
    textFile(
      "xl/workbook.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="My Stack" sheetId="1" r:id="rId1"/><sheet name="${LIVE_SPOT_SHEET_NAME}" sheetId="2" r:id="rId2"/></sheets>
<calcPr fullCalcOnLoad="1"/></workbook>`,
    ),
    textFile(
      "xl/_rels/workbook.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
</Relationships>`,
    ),
    textFile("xl/worksheets/sheet1.xml", liveSheetXml(stackRows)),
    textFile("xl/worksheets/sheet2.xml", liveSheetXml(liveRows)),
  ]);
}

function odsZip(rows: readonly (readonly string[])[]): Uint8Array {
  const table = rows
    .map((row) => {
      const cells = row
        .map((value) => {
          const numeric = value !== "" && /^-?\d+(\.\d+)?$/.test(value);
          if (numeric) return `<table:table-cell office:value-type="float" office:value="${value}"><text:p>${value}</text:p></table:table-cell>`;
          return `<table:table-cell office:value-type="string"><text:p>${xml(value)}</text:p></table:table-cell>`;
        })
        .join("");
      return `<table:table-row>${cells}</table:table-row>`;
    })
    .join("");
  const content = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0">
<office:body><office:spreadsheet><table:table table:name="My Stack">${table}</table:table></office:spreadsheet></office:body>
</office:document-content>`;
  return zipStored([
    textFile("mimetype", "application/vnd.oasis.opendocument.spreadsheet"),
    textFile(
      "META-INF/manifest.xml",
      `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0">
<manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/>
<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
</manifest:manifest>`,
    ),
    textFile("content.xml", content),
  ]);
}

/**
 * Previous coming-soon plate copy. The live tray no longer renders this choice;
 * the export stays so existing Download tray tests can still import the symbol.
 */
export const SHEETS_LIVE_CHOICE = {
  label: "Google Sheets",
  tag: "Coming soon",
  detail: "Prices update about every hour. Other files keep today's prices.",
} as const;

export type StackExportChoice = { id: StackExportKind; label: string; detail: string; extension: string };

export function stackExportChoices(): readonly StackExportChoice[] {
  return EXPORTS.map(({ id, label, detail, extension }) => ({ id, label, detail, extension }));
}

/** A downloadable file. CSV, Excel, and OpenDocument keep frozen prices. Sheets stays live through IMPORTDATA. */
export function stackExport(
  kind: StackExportKind,
  lines: readonly StackLine[],
  quotes: readonly StackCsvQuote[],
  date = new Date(),
  name = "",
  origin?: string | null,
): StackExport {
  const spec = EXPORTS.find((entry) => entry.id === kind) ?? EXPORTS[0];
  if (!spec) throw new Error("missing export");
  const rows = stackSheetRows(lines, quotes);
  const bytes =
    spec.id === "csv"
      ? new TextEncoder().encode(stackToCsv(lines, quotes))
      : spec.id === "ods"
        ? odsZip(rows)
        : spec.id === "sheets"
          ? sheetsWorkbookZip(lines, quotes, origin)
          : workbookZip(rows);
  return {
    id: spec.id,
    label: spec.label,
    extension: spec.extension,
    detail: spec.detail,
    filename: exportFilename(name, spec.extension, date),
    mime: spec.mime,
    bytes,
  };
}
