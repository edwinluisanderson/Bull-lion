import { expect, test, type Page } from "@playwright/test";

import { APP_VERSION, PREVIEW_ROUND } from "../lib/version";

const STACK = [
  {
    id: "line-gold-1",
    symbol: "XAU",
    mark: "Au",
    weightLabel: "1 oz",
    grams: 31.1034768,
    qty: 1,
    description: "Gold 1 oz",
  },
];

const PLATES = [
  { title: "CSV", detail: "Text file with comma-separated values", ext: "(.csv)" },
  { title: "EXCEL", detail: "Spreadsheet for Office and Google Drive", ext: "(.xlsx)" },
  { title: "OPENDOCUMENT", detail: "Spreadsheet for LibreOffice and more", ext: "(.ods)" },
  { title: "GOOGLE SHEETS", detail: "Live prices updated about every hour", ext: "(.xlsx)" },
] as const;

async function seedStack(page: Page) {
  await page.addInitScript((lines) => {
    localStorage.setItem("bull-lion-stack", JSON.stringify(lines));
  }, STACK);
}

async function openDownload(page: Page) {
  const coin = page.getByRole("button", { name: "Download My Stack" });
  await coin.scrollIntoViewIfNeeded();
  await expect(coin).toBeEnabled();
  await coin.click();
  await expect(page.getByRole("dialog", { name: "Download My Stack" })).toBeVisible();
  await expect(page.locator(".stack-export.is-docked")).toBeVisible();
  await page.waitForTimeout(450);
}

function unzipStored(bytes: Buffer): Map<string, string> {
  const files = new Map<string, string>();
  let offset = 0;
  while (offset + 30 <= bytes.length) {
    const signature = bytes.readUInt32LE(offset);
    if (signature !== 0x04034b50) break;
    const size = bytes.readUInt32LE(offset + 18);
    const nameLen = bytes.readUInt16LE(offset + 26);
    const extraLen = bytes.readUInt16LE(offset + 28);
    const name = bytes.subarray(offset + 30, offset + 30 + nameLen).toString("utf8");
    const start = offset + 30 + nameLen + extraLen;
    files.set(name, bytes.subarray(start, start + size).toString("utf8"));
    offset = start + size;
  }
  return files;
}

test("the Download tray shows File name and four matching live plates", async ({ page }) => {
  await seedStack(page);
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await openDownload(page);

  await expect(page.getByText("File name", { exact: true })).toBeVisible();
  await expect(page.getByText("Name your file", { exact: true })).toHaveCount(0);
  await expect(page.getByText("COMING SOON")).toHaveCount(0);
  await expect(page.getByText("Coming soon")).toHaveCount(0);
  await expect(page.locator(".drop-plate.is-soon")).toHaveCount(0);
  await expect(page.locator("button.drop-plate", { hasText: /^Google Drive$/ })).toHaveCount(0);
  await expect(page.locator(".plate-name", { hasText: /^Google Drive$/ })).toHaveCount(0);

  const plates = page.locator("button.drop-plate");
  await expect(plates).toHaveCount(4);

  const look = await plates.evaluateAll((nodes) =>
    nodes.map((node) => {
      const row = node.querySelector(".plate-row");
      const title = node.querySelector(".plate-name");
      const line = node.querySelector(".plate-line");
      const ext = node.querySelector(".plate-ext");
      if (
        !(row instanceof HTMLElement) ||
        !(title instanceof HTMLElement) ||
        !(line instanceof HTMLElement) ||
        !(ext instanceof HTMLElement)
      ) {
        return null;
      }
      const titleStyle = getComputedStyle(title);
      const lineStyle = getComputedStyle(line);
      const extStyle = getComputedStyle(ext);
      const rowStyle = getComputedStyle(row);
      const plateStyle = getComputedStyle(node);
      const plateBox = node.getBoundingClientRect();
      const titleBox = title.getBoundingClientRect();
      const lineBox = line.getBoundingClientRect();
      const extBox = ext.getBoundingClientRect();
      const padRight = Number.parseFloat(plateStyle.paddingRight) || 0;
      return {
        title: title.textContent,
        detail: line.textContent,
        ext: ext.textContent,
        titleSize: titleStyle.fontSize,
        titleFamily: titleStyle.fontFamily,
        titleTransform: titleStyle.textTransform,
        lineSize: lineStyle.fontSize,
        lineWrap: lineStyle.textWrap,
        extWeight: extStyle.fontWeight,
        extWhiteSpace: extStyle.whiteSpace,
        rowDisplay: rowStyle.display,
        rowJustify: rowStyle.justifyContent,
        background: plateStyle.backgroundImage,
        opacity: plateStyle.opacity,
        cursor: plateStyle.cursor,
        disabled: node.hasAttribute("disabled"),
        plateHeight: plateBox.height,
        plateRight: plateBox.right,
        padRight,
        titleTop: titleBox.top,
        extTop: extBox.top,
        lineTop: lineBox.top,
        lineHeight: lineBox.height,
        extRight: extBox.right,
        titleRight: titleBox.right,
        extLeft: extBox.left,
      };
    }),
  );

  expect(look.every((entry) => entry != null)).toBe(true);
  for (const [index, plate] of PLATES.entries()) {
    const entry = look[index];
    expect(entry?.title?.toUpperCase()).toBe(plate.title);
    expect(entry?.detail).toBe(plate.detail);
    expect(entry?.ext).toBe(plate.ext);
    expect(entry?.titleSize).toBe("18px");
    expect(entry?.titleFamily.toLowerCase()).toContain("cinzel");
    expect(entry?.titleTransform).toBe("uppercase");
    expect(entry?.lineSize).toBe("15px");
    expect(entry?.lineWrap).toBe("wrap");
    expect(Number(entry?.extWeight)).toBeGreaterThanOrEqual(700);
    expect(entry?.extWhiteSpace).toBe("nowrap");
    expect(entry?.rowDisplay).toBe("flex");
    expect(entry?.rowJustify).toBe("space-between");
    expect(entry?.background).toContain("linear-gradient");
    expect(entry?.opacity).toBe("1");
    expect(entry?.cursor).toBe("pointer");
    expect(entry?.disabled).toBe(false);
    expect(entry?.plateHeight ?? 0).toBeGreaterThan(52);
    expect(entry?.plateHeight ?? 0).toBeLessThan(68);
    expect((entry?.plateRight ?? 0) - (entry?.extRight ?? 0)).toBeGreaterThanOrEqual((entry?.padRight ?? 12) - 1.5);
    expect((entry?.plateRight ?? 0) - (entry?.extRight ?? 0)).toBeLessThanOrEqual((entry?.padRight ?? 12) + 1.5);
    expect((entry?.extLeft ?? 0) - (entry?.titleRight ?? 0)).toBeGreaterThan(4);
    expect((entry?.lineTop ?? 0) - (entry?.titleTop ?? 0)).toBeGreaterThan(8);
    expect(entry?.lineHeight ?? 0).toBeLessThan(24);
  }

  const heights = look.map((entry) => entry?.plateHeight ?? 0);
  for (const height of heights) {
    expect(Math.abs(height - (heights[0] ?? 0))).toBeLessThanOrEqual(1.5);
  }
  const extRights = look.map((entry) => entry?.extRight ?? 0);
  for (const right of extRights) {
    expect(Math.abs(right - (extRights[0] ?? 0))).toBeLessThanOrEqual(1.5);
  }
});

test("narrow phones keep row 1 titles and extensions on one line", async ({ page }) => {
  await seedStack(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await openDownload(page);

  const plates = page.locator("button.drop-plate");
  await expect(plates).toHaveCount(4);
  const look = await plates.evaluateAll((nodes) =>
    nodes.map((node) => {
      const title = node.querySelector(".plate-name");
      const ext = node.querySelector(".plate-ext");
      const line = node.querySelector(".plate-line");
      if (!(title instanceof HTMLElement) || !(ext instanceof HTMLElement) || !(line instanceof HTMLElement)) {
        return null;
      }
      const titleBox = title.getBoundingClientRect();
      const extBox = ext.getBoundingClientRect();
      const extStyle = getComputedStyle(ext);
      return {
        title: title.textContent,
        ext: ext.textContent,
        extWeight: extStyle.fontWeight,
        titleTop: titleBox.top,
        extTop: extBox.top,
        titleRight: titleBox.right,
        extLeft: extBox.left,
        overlap:
          titleBox.left < extBox.right &&
          titleBox.right > extBox.left &&
          titleBox.top < extBox.bottom &&
          titleBox.bottom > extBox.top,
      };
    }),
  );
  expect(look.every((entry) => entry != null)).toBe(true);
  for (const [index, plate] of PLATES.entries()) {
    const entry = look[index];
    expect(entry?.ext).toBe(plate.ext);
    expect(Number(entry?.extWeight)).toBeGreaterThanOrEqual(700);
    expect(Math.abs((entry?.extTop ?? 0) - (entry?.titleTop ?? 0))).toBeLessThanOrEqual(6);
    expect((entry?.extLeft ?? 0) - (entry?.titleRight ?? 0)).toBeGreaterThan(2);
    expect(entry?.overlap).toBe(false);
  }
});

test("the three reels stay on one row at 412 and 320", async ({ page }) => {
  await page.goto("/");
  for (const width of [412, 320]) {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 915 });
    await page.getByRole("slider", { name: "Metal reel" }).scrollIntoViewIfNeeded();
    const reelRow = await page.evaluate(() => {
      const labels = ["Metal reel", "Weight reel", "Count reel"].map((name) => {
        const node = document.querySelector(`[aria-label="${name}"]`);
        return node instanceof HTMLElement ? node.getBoundingClientRect() : null;
      });
      if (labels.some((box) => box == null)) return null;
      return labels.map((box) => ({ y: box!.y }));
    });
    expect(reelRow, `reel boxes at ${width}px`).toBeTruthy();
    expect(Math.abs((reelRow?.[0]?.y ?? 0) - (reelRow?.[2]?.y ?? 99)), `reels share a row at ${width}px`).toBeLessThan(4);
  }
});

test("spot-csv is a public live CSV of the five metals", async ({ request }) => {
  const response = await request.get("/api/spot-csv");
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toContain("text/csv");
  expect(response.headers()["cache-control"]).toContain("public");
  expect(response.headers()["cache-control"]).toContain("s-maxage=300");
  const body = await response.text();
  expect(body.startsWith("\uFEFF")).toBe(false);
  const rows = body.trim().split(/\r?\n/);
  expect(rows[0]).toBe("Metal,USD per troy oz");
  expect(rows.slice(1).map((row) => row.split(",")[0])).toEqual([
    "Gold",
    "Silver",
    "Platinum",
    "Palladium",
    "Copper",
  ]);
  for (const row of rows.slice(1)) {
    expect(Number(row.split(",")[1])).toBeGreaterThan(0);
  }
});

test("Google Sheets downloads a live IMPORTDATA workbook from this origin", async ({ page }) => {
  await seedStack(page);
  await page.goto("/");
  await openDownload(page);

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /Google Sheets/i }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename().endsWith(".xlsx")).toBe(true);
  const path = await download.path();
  expect(path).toBeTruthy();
  const { readFileSync } = await import("node:fs");
  const zip = unzipStored(readFileSync(path!));
  const origin = new URL(page.url()).origin;
  const stack = zip.get("xl/worksheets/sheet1.xml") ?? "";
  const live = zip.get("xl/worksheets/sheet2.xml") ?? "";
  expect(stack).toContain("Tip: In Google Drive, click File → Save as Google Sheets for live hourly prices.");
  expect(live).toContain(`IMPORTDATA(&quot;${origin}/api/spot-csv&quot;)`);
  expect(live).not.toContain("_xlfn.");
  expect(stack).not.toContain("_xlfn.");
  expect(stack).toMatch(/<c r="G3"><f>[^<]+<\/f><v>[0-9.]+<\/v><\/c>/);
  expect(stack).toContain("Live Spot Prices");
});

test("CSV Excel and OpenDocument stay frozen without IMPORTDATA", async ({ page }) => {
  await seedStack(page);
  await page.goto("/");
  const { readFileSync } = await import("node:fs");

  for (const name of [/^CSV/i, /^Excel/i, /^OpenDocument/i]) {
    await expect(page.getByRole("dialog", { name: "Download My Stack" })).toHaveCount(0);
    await page.waitForTimeout(800);
    await openDownload(page);
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name }).click();
    const download = await downloadPromise;
    const path = await download.path();
    expect(path).toBeTruthy();
    const bytes = readFileSync(path!);
    const text = bytes.toString("utf8");
    expect(text.includes("IMPORTDATA")).toBe(false);
    if (download.suggestedFilename().endsWith(".csv")) {
      expect(text).toContain("Gold 1 oz");
    } else {
      const zip = unzipStored(bytes);
      const sheet = zip.get("xl/worksheets/sheet1.xml") ?? zip.get("content.xml") ?? "";
      expect(sheet.includes("IMPORTDATA")).toBe(false);
      expect(sheet.includes("<f>")).toBe(false);
    }
    await expect(page.getByRole("dialog", { name: "Download My Stack" })).toHaveCount(0);
  }
});

test("local and CI keep the clean v8.11 badge", async ({ page }) => {
  await page.goto("/");
  expect(PREVIEW_ROUND).toBe(11);
  await expect(page.locator(".app-version")).toHaveText(APP_VERSION);
  await expect(page.locator(".app-version")).toHaveText("v8.14");
});
