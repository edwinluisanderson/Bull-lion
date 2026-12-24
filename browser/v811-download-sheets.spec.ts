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
  { title: "CSV", detail: "Basic text file with comma-separated values", ext: "(.csv)" },
  { title: "EXCEL", detail: "Spreadsheet used by Office and Google Drive", ext: "(.xlsx)" },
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
      const title = node.querySelector(".plate-name");
      const dash = node.querySelector(".plate-dash");
      const line = node.querySelector(".plate-line");
      const ext = node.querySelector(".plate-ext");
      if (
        !(title instanceof HTMLElement) ||
        !(dash instanceof HTMLElement) ||
        !(line instanceof HTMLElement) ||
        !(ext instanceof HTMLElement)
      ) {
        return null;
      }
      const titleStyle = getComputedStyle(title);
      const lineStyle = getComputedStyle(line);
      const extStyle = getComputedStyle(ext);
      const plateStyle = getComputedStyle(node);
      const plateBox = node.getBoundingClientRect();
      const lineRects = [...line.getClientRects()];
      const lineBox = lineRects.at(-1) ?? line.getBoundingClientRect();
      const extBox = ext.getBoundingClientRect();
      const padRight = Number.parseFloat(plateStyle.paddingRight) || 0;
      return {
        title: title.textContent,
        dash: dash.textContent,
        detail: line.textContent,
        ext: ext.textContent,
        titleSize: titleStyle.fontSize,
        titleFamily: titleStyle.fontFamily,
        titleTransform: titleStyle.textTransform,
        lineSize: lineStyle.fontSize,
        extWeight: extStyle.fontWeight,
        extPosition: extStyle.position,
        background: plateStyle.backgroundImage,
        opacity: plateStyle.opacity,
        cursor: plateStyle.cursor,
        disabled: node.hasAttribute("disabled"),
        plateHeight: plateBox.height,
        plateRight: plateBox.right,
        padRight,
        lineRight: lineBox.right,
        lineBottom: lineBox.bottom,
        extLeft: extBox.left,
        extRight: extBox.right,
        extBottom: extBox.bottom,
        plateBottom: plateBox.bottom,
      };
    }),
  );

  expect(look.every((entry) => entry != null)).toBe(true);
  for (const [index, plate] of PLATES.entries()) {
    const entry = look[index];
    expect(entry?.title?.toUpperCase()).toBe(plate.title);
    expect(entry?.dash).toBe("\u00A0- ");
    expect(entry?.detail).toBe(plate.detail);
    expect(entry?.ext).toBe(` ${plate.ext}`);
    expect(entry?.titleSize).toBe("18px");
    expect(entry?.titleFamily.toLowerCase()).toContain("cinzel");
    expect(entry?.titleTransform).toBe("uppercase");
    expect(entry?.lineSize).toBe("15px");
    expect(Number(entry?.extWeight)).toBeGreaterThanOrEqual(700);
    expect(entry?.background).toContain("linear-gradient");
    expect(entry?.opacity).toBe("1");
    expect(entry?.cursor).toBe("pointer");
    expect(entry?.disabled).toBe(false);
    expect(entry?.plateHeight ?? 0).toBeGreaterThan(60);
    expect(entry?.plateHeight ?? 0).toBeLessThan(78);
    expect(entry?.extPosition).toBe("absolute");
    expect((entry?.plateRight ?? 0) - (entry?.extRight ?? 0)).toBeGreaterThanOrEqual((entry?.padRight ?? 12) - 1.5);
    expect((entry?.plateRight ?? 0) - (entry?.extRight ?? 0)).toBeLessThanOrEqual((entry?.padRight ?? 12) + 1.5);
    expect((entry?.extLeft ?? 0) - (entry?.lineRight ?? 0)).toBeGreaterThanOrEqual(4);
    expect(Math.abs((entry?.extBottom ?? 0) - (entry?.lineBottom ?? 0))).toBeLessThanOrEqual(2);
  }

  const lineCounts = await plates.evaluateAll((nodes) =>
    nodes.map((node) => {
      const tops: number[] = [];
      const copy = node.querySelector(".plate-copy");
      const walker = document.createTreeWalker(copy ?? node, NodeFilter.SHOW_TEXT);
      let current = walker.nextNode();
      while (current) {
        const text = current.textContent ?? "";
        if (text.trim()) {
          const range = document.createRange();
          range.selectNodeContents(current);
          for (const rect of range.getClientRects()) {
            if (rect.width > 0 && rect.height > 0) tops.push(rect.top);
          }
        }
        current = walker.nextNode();
      }
      tops.sort((a, b) => a - b);
      let lines = 0;
      let last = Number.NEGATIVE_INFINITY;
      for (const top of tops) {
        if (top - last > 12) {
          lines += 1;
          last = top;
        }
      }
      return lines;
    }),
  );
  for (const count of lineCounts) {
    expect(count).toBe(2);
  }

  const extRights = look.map((entry) => entry?.extRight ?? 0);
  for (const right of extRights) {
    expect(Math.abs(right - (extRights[0] ?? 0))).toBeLessThanOrEqual(1.5);
  }
});

test("narrow phones keep bold extensions inline so titles never collide", async ({ page }) => {
  await seedStack(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await openDownload(page);

  const plates = page.locator("button.drop-plate");
  await expect(plates).toHaveCount(4);
  const look = await plates.evaluateAll((nodes) =>
    nodes.map((node) => {
      const title = node.querySelector(".plate-name");
      const dash = node.querySelector(".plate-dash");
      const line = node.querySelector(".plate-line");
      const ext = node.querySelector(".plate-ext");
      if (
        !(title instanceof HTMLElement) ||
        !(dash instanceof HTMLElement) ||
        !(line instanceof HTMLElement) ||
        !(ext instanceof HTMLElement)
      ) {
        return null;
      }
      const titleBox = title.getBoundingClientRect();
      const dashBox = dash.getBoundingClientRect();
      const extStyle = getComputedStyle(ext);
      const rectsOf = (node: Element) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return [...range.getClientRects()].filter((rect) => rect.width > 0 && rect.height > 0);
      };
      const overlaps = (a: DOMRect, b: DOMRect) =>
        a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
      const extRects = rectsOf(ext);
      const copyRects = [...rectsOf(title), ...rectsOf(dash), ...rectsOf(line)];
      return {
        title: title.textContent,
        dash: dash.textContent,
        detail: line.textContent,
        ext: ext.textContent,
        extWeight: extStyle.fontWeight,
        extDisplay: extStyle.display,
        extPosition: extStyle.position,
        titleTop: titleBox.top,
        dashTop: dashBox.top,
        overlap: copyRects.some((copy) => extRects.some((extRect) => overlaps(copy, extRect))),
      };
    }),
  );
  expect(look.every((entry) => entry != null)).toBe(true);
  for (const [index, plate] of PLATES.entries()) {
    const entry = look[index];
    expect(entry?.dash).toBe("\u00A0- ");
    expect(entry?.ext).toBe(` ${plate.ext}`);
    expect(entry?.detail?.endsWith(` ${plate.ext}`)).toBe(false);
    expect(Number(entry?.extWeight)).toBeGreaterThanOrEqual(700);
    expect(entry?.extDisplay).toBe("inline");
    expect(entry?.extPosition).toBe("static");
    expect(Math.abs((entry?.dashTop ?? 0) - (entry?.titleTop ?? 0))).toBeLessThanOrEqual(8);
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
  expect(stack).toMatch(/<c r="F3"><f>[^<]+<\/f><v>[0-9.]+<\/v><\/c>/);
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
  expect(PREVIEW_ROUND).toBe(3);
  await expect(page.locator(".app-version")).toHaveText(APP_VERSION);
  await expect(page.locator(".app-version")).toHaveText("v8.11");
});
