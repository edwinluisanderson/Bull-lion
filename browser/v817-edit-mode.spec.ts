import { expect, test, type Page } from "@playwright/test";
import { inflateSync } from "node:zlib";

import { APP_VERSION } from "../lib/version";

function icyPixelsInClimbGap(png: Buffer, box?: { x: number; y: number; width: number; height: number }): number {
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const idat: Buffer[] = [];
  let offset = 8;
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString("ascii");
    if (type === "IDAT") idat.push(png.subarray(offset + 8, offset + 8 + length));
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const colorType = png[25];
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const rows: Buffer[] = [];
  let src = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[src]!;
    src += 1;
    const row = Buffer.from(raw.subarray(src, src + stride));
    src += stride;
    const prev = rows[y - 1];
    for (let i = 0; i < stride; i += 1) {
      const left = i >= bpp ? row[i - bpp]! : 0;
      const up = prev ? prev[i]! : 0;
      const upLeft = prev && i >= bpp ? prev[i - bpp]! : 0;
      if (filter === 1) row[i] = (row[i]! + left) & 255;
      else if (filter === 2) row[i] = (row[i]! + up) & 255;
      else if (filter === 3) row[i] = (row[i]! + Math.floor((left + up) / 2)) & 255;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        row[i] = (row[i]! + (pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft)) & 255;
      }
    }
    rows.push(row);
  }
  const left = Math.max(0, Math.floor(box?.x ?? 0));
  const top = Math.max(0, Math.floor(box?.y ?? 0));
  const right = Math.min(width, Math.ceil((box?.x ?? 0) + (box?.width ?? width)));
  const bottom = Math.min(height, Math.ceil((box?.y ?? 0) + (box?.height ?? height)));
  let icy = 0;
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const i = x * bpp;
      const r = rows[y]![i]!;
      const g = rows[y]![i + 1]!;
      const b = rows[y]![i + 2]!;
      if (b > 140 && g > 110 && b > r + 40 && g > r + 20) icy += 1;
    }
  }
  return icy;
}

type ClimbImage = { width: number; height: number; bpp: number; rows: Buffer[] };

function decodeClimbPng(png: Buffer): ClimbImage {
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const idat: Buffer[] = [];
  let offset = 8;
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString("ascii");
    if (type === "IDAT") idat.push(png.subarray(offset + 8, offset + 8 + length));
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = png[25] === 6 ? 4 : 3;
  const stride = width * bpp;
  const rows: Buffer[] = [];
  let src = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[src]!;
    src += 1;
    const row = Buffer.from(raw.subarray(src, src + stride));
    src += stride;
    const prev = rows[y - 1];
    for (let i = 0; i < stride; i += 1) {
      const left = i >= bpp ? row[i - bpp]! : 0;
      const up = prev ? prev[i]! : 0;
      const upLeft = prev && i >= bpp ? prev[i - bpp]! : 0;
      if (filter === 1) row[i] = (row[i]! + left) & 255;
      else if (filter === 2) row[i] = (row[i]! + up) & 255;
      else if (filter === 3) row[i] = (row[i]! + Math.floor((left + up) / 2)) & 255;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        row[i] = (row[i]! + (pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft)) & 255;
      }
    }
    rows.push(row);
  }
  return { width, height, bpp, rows };
}

function cropClimbTemplate(img: ClimbImage, box: { x: number; y: number; width: number; height: number }) {
  const rows: Buffer[] = [];
  for (let y = 0; y < box.height; y += 1) {
    const row = img.rows[box.y + y];
    if (!row) throw new Error("template outside frame");
    rows.push(row.subarray(box.x * img.bpp, (box.x + box.width) * img.bpp));
  }
  return { width: box.width, height: box.height, rows };
}

function matchClimbTemplateY(
  img: ClimbImage,
  templ: { width: number; height: number; rows: Buffer[] },
  x: number,
  y0: number,
  y1: number,
) {
  let bestY = y0;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let y = y0; y <= y1; y += 1) {
    let err = 0;
    let n = 0;
    for (let ty = 0; ty < templ.height; ty += 2) {
      const row = img.rows[y + ty];
      const templRow = templ.rows[ty];
      if (!row || !templRow) {
        err = Number.POSITIVE_INFINITY;
        break;
      }
      for (let tx = 0; tx < templ.width; tx += 3) {
        const si = (x + tx) * img.bpp;
        const ti = tx * img.bpp;
        err += Math.abs(row[si]! - templRow[ti]!) + Math.abs(row[si + 1]! - templRow[ti + 1]!) + Math.abs(row[si + 2]! - templRow[ti + 2]!);
        n += 1;
      }
    }
    const score = n ? err / n : Number.POSITIVE_INFINITY;
    if (score < bestScore) {
      bestScore = score;
      bestY = y;
    }
  }
  return { y: bestY, score: bestScore };
}

const STACK = [
  { id: "line-gold-1", symbol: "XAU", mark: "Au", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Gold 1 oz" },
  { id: "line-silver-1", symbol: "XAG", mark: "Ag", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Silver 1 oz" },
  { id: "line-plat-1", symbol: "XPT", mark: "Pt", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Plat 1 oz" },
];

async function seedStack(page: Page, lines: Array<(typeof STACK)[number] & { purity?: number }> = STACK) {
  await page.addInitScript((rows) => {
    localStorage.setItem("bull-lion-stack", JSON.stringify(rows));
  }, lines);
}

async function swipeEdit(page: Page, card = page.locator(".stack-swipe").first()) {
  await page.locator(".split-stack").scrollIntoViewIfNeeded();
  await card.evaluate((node) => node.scrollIntoView({ block: "center" }));
  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  const point = await card.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const y = rect.top + rect.height / 2;
    for (const frac of [0.92, 0.84, 0.7, 0.55, 0.38]) {
      const x = rect.left + rect.width * frac;
      const el = document.elementFromPoint(x, y);
      if (
        el &&
        !el.closest("input, textarea, .stack-key, .stack-edit, .stack-lock, .stack-metal, .stack-swipe-delete, .stack-swipe-edit")
      ) {
        return { x, y };
      }
    }
    return { x: rect.left + rect.width * 0.92, y };
  });
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x - 96, point.y, { steps: 6 });
  await page.mouse.up();
  try {
    await expect(card).toHaveClass(/is-edit/, { timeout: 1500 });
  } catch {
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await page.mouse.move(point.x - 96, point.y, { steps: 6 });
    await page.mouse.up();
    await expect(card).toHaveClass(/is-edit/, { timeout: 4000 });
  }
}

test("local badge stays v8.17", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".app-version")).toHaveText(APP_VERSION);
  await expect(page.locator(".app-version")).toHaveText("v8.17");
});

test("the 14-flap description board sits under the dyno tubes and autofills until typed", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  const board = page.locator("[data-desc-board]");
  await expect(board).toBeVisible();
  await expect(page.locator(".desc-board-label")).toHaveText("CUSTOMIZABLE DESCRIPTION");
  const order = await page.evaluate(() => {
    const reels = document.querySelector(".playfield");
    const tubes = document.querySelector(".cabinet-gears");
    const flop = document.querySelector("[data-desc-board]");
    if (!(reels instanceof HTMLElement) || !(tubes instanceof HTMLElement) || !(flop instanceof HTMLElement)) return null;
    return {
      reels: reels.getBoundingClientRect().top,
      tubes: tubes.getBoundingClientRect().top,
      flop: flop.getBoundingClientRect().top,
      flaps: flop.querySelectorAll(".flap-tile").length,
    };
  });
  expect(order).not.toBeNull();
  expect(order!.tubes).toBeGreaterThan(order!.reels);
  expect(order!.flop).toBeGreaterThan(order!.tubes);
  expect(order!.flaps).toBe(14);

  await expect(board).toHaveAttribute("data-custom", "false");
  await board.locator(".desc-board-trough").click();
  const key = board.locator(".desc-board-key");
  await key.focus();
  for (const ch of ["E", "A", "G", "L", "E"]) await key.press(ch);
  await expect(board).toHaveAttribute("data-custom", "true");
  await expect(board).toHaveAttribute("data-desc-text", "EAGLE");
  for (let i = 0; i < 8; i += 1) await key.press("Backspace");
  await expect(board).toHaveAttribute("data-desc-text", "");
  await key.evaluate((node) => (node as HTMLInputElement).blur());
  await expect(board).toHaveAttribute("data-custom", "false");
  await expect(board).toHaveAttribute("data-desc-text", "GOLD");
});

for (const view of [
  { width: 412, height: 915 },
  { width: 320, height: 640 },
]) {
  test(`reels stay on one row with no horizontal overflow at ${view.width}x${view.height}`, async ({ page }) => {
    await page.setViewportSize(view);
    await page.goto("/");
    await page.getByRole("slider", { name: "Metal reel" }).waitFor();
    const layout = await page.evaluate(() => {
      const labels = ["Metal reel", "Weight reel", "Count reel"].map((name) => {
        const node = document.querySelector(`[aria-label="${name}"]`);
        if (!(node instanceof HTMLElement)) return null;
        const box = node.getBoundingClientRect();
        return { y: box.y, h: box.height };
      });
      return {
        labels,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      };
    });
    expect(layout.overflow).toBe(false);
    expect(layout.labels.every(Boolean)).toBe(true);
    const tops = layout.labels.map((entry) => entry!.y);
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(2);
  });
}

test("swipe-left reveals the Edit Quill and resting cards stay untappable", async ({ page }) => {
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const card = page.locator(".stack-swipe").first();
  await expect(card.locator(".stack-swipe-edit")).toBeHidden();
  await swipeEdit(page, card);
  await expect(card).toHaveClass(/is-edit/);
  await expect(page.getByRole("button", { name: "Edit Gold 1 oz" })).toBeVisible();
});

for (const view of [
  { width: 412, height: 915 },
  { width: 320, height: 640 },
]) {
  test(`card #2 reverse-feed docks slot #1 flush and covers the original quill at ${view.width}x${view.height}`, async ({ page }) => {
    await page.setViewportSize(view);
    await seedStack(page);
    await page.goto("/");
    await page.locator(".stack-swipe").nth(1).waitFor();
    const silver = page.locator('[data-swipe-id="line-silver-1"]');
    await swipeEdit(page, silver);
    const silverEdit = silver.getByRole("button", { name: "Edit Silver 1 oz" });
    await expect(silverEdit).toBeVisible();
    await silverEdit.click();
    await expect(page.locator("html")).toHaveAttribute("data-quill-seen", "1");
    await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
    await expect(page.locator("html")).not.toHaveAttribute("data-quill-held", "1");
    await expect(silver.locator(".stack-swipe-edit")).toBeHidden();
    const dock = await page.evaluate(() => {
      const head = document.querySelector(".split-stack-head");
      const first = document.querySelector(".stack-swipe");
      const wellHost = document.querySelector(".split-edit-well");
      const firstWell = wellHost;
      const firstQuill = wellHost?.querySelector(".stack-swipe-edit");
      const gold = document.querySelector('[data-swipe-id="line-gold-1"]');
      if (!(head instanceof HTMLElement) || !(first instanceof HTMLElement)) return null;
      return {
        gap: (wellHost instanceof HTMLElement ? wellHost.getBoundingClientRect().top : first.getBoundingClientRect().top) - head.getBoundingClientRect().bottom,
        goldVisible: gold instanceof HTMLElement && gold.getBoundingClientRect().height > 40 && getComputedStyle(gold).opacity !== "0" && (gold.textContent || "").includes("Gold"),
        wait: wellHost instanceof HTMLElement,
        well: firstWell instanceof HTMLElement ? getComputedStyle(firstWell).display : "none",
        quill: firstQuill instanceof HTMLElement ? getComputedStyle(firstQuill).display : "none",
        tuck: (() => {
          const feeding = document.querySelector(".stack-swipe.is-feed-editing .stack-swipe-window");
          if (!(feeding instanceof HTMLElement) || !(head instanceof HTMLElement)) return null;
          const face = feeding.getBoundingClientRect();
          return face.bottom <= head.getBoundingClientRect().bottom + 4;
        })(),
      };
    });
    expect(dock).not.toBeNull();
    expect(Math.abs(dock!.gap)).toBeLessThan(3);
    expect(dock!.wait).toBe(true);
    expect(dock!.well).toBe("block");
    expect(dock!.quill).not.toBe("none");
    expect(dock!.goldVisible).toBe(true);
    expect(dock!.tuck).toBe(true);
    await expect(page.locator(".cabinet")).not.toHaveAttribute("data-edit-phase", "idle");
    await expect(page.locator(".pull-ball")).toHaveAttribute("data-save", "true");
    await expect(page.locator(".save-word")).toHaveText("SAVE");
    await expect(page.locator("[data-desc-board]")).toHaveClass(/is-editing/);
  });
}

test("SAVE updates the edited card and Cancel restores the original", async ({ page }) => {
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  await page.locator("[data-desc-board] .desc-board-trough").click();
  await page.locator(".desc-board-key").focus();
  await page.keyboard.type("EA");
  const ball = page.locator(".pull-ball");
  await ball.scrollIntoViewIfNeeded();
  await expect(ball).toHaveAttribute("data-save", "true");
  const box = await ball.boundingBox();
  if (!box) throw new Error("missing save ball");
  const pullPx = Math.min(340, Math.max(220, (page.viewportSize()?.height ?? 915) - (box.y + box.height) - 8));
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + pullPx, { steps: 14 });
  await page.mouse.up();
  if ((await page.locator(".split-stack").getAttribute("data-edit-phase")) === "editing") {
    await ball.focus();
    await page.keyboard.press("Enter");
  }
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("bull-lion-stack") ?? "[]"));
  expect(saved[0].description.toUpperCase()).not.toBe("GOLD 1 OZ");
  expect(saved[0].description.toUpperCase()).toMatch(/E/);

  await page.locator(".split-stack").scrollIntoViewIfNeeded();
  const edited = page.locator(".stack-swipe").first();
  await swipeEdit(page, edited);
  await edited.locator(".stack-swipe-edit").click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  const tuckedTop = await page.locator(".stack-swipe.is-feed-editing .stack-swipe-window").evaluate((node) => node.getBoundingClientRect().top);
  const canceling = page.locator(".split-stack").evaluate((node) => new Promise<string>((resolve) => {
    const seen = () => {
      const phase = node.getAttribute("data-edit-phase") ?? "";
      if (phase === "canceling" || phase === "saving") resolve(phase);
    };
    const observer = new MutationObserver(seen);
    observer.observe(node, { attributes: true, attributeFilter: ["data-edit-phase"] });
    seen();
  }));
  await page.locator(".stack-swipe.is-wait-well .stack-swipe-edit").click();
  expect(await canceling).toMatch(/canceling|saving/);
  const earlyTop = await page.locator(".stack-swipe").first().locator(".stack-swipe-window").evaluate((node) => node.getBoundingClientRect().top);
  await page.waitForTimeout(500);
  const laterTop = await page.locator(".stack-swipe").first().locator(".stack-swipe-window").evaluate((node) => node.getBoundingClientRect().top);
  expect(Math.max(earlyTop, laterTop)).toBeGreaterThan(tuckedTop + 20);
  expect(laterTop).toBeGreaterThanOrEqual(earlyTop - 1);
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  const canceled = await page.evaluate(() => JSON.parse(localStorage.getItem("bull-lion-stack") ?? "[]"));
  expect(canceled[0].description).toBe(saved[0].description);
});

test("Cancel after editing card #2 leaves that card at slot #1 with its original values", async ({ page }) => {
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").nth(1).waitFor();
  const silver = page.locator('[data-swipe-id="line-silver-1"]');
  await swipeEdit(page, silver);
  await silver.getByRole("button", { name: "Edit Silver 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  await page.locator(".split-edit-well.is-wait-well .stack-swipe-edit").click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  const order = await page.evaluate(() => JSON.parse(localStorage.getItem("bull-lion-stack") ?? "[]"));
  expect(order[0].id).toBe("line-silver-1");
  expect(order[0].description).toBe("Silver 1 oz");
  expect(order[1].id).toBe("line-gold-1");
});

for (const view of [
  { width: 412, height: 915 },
  { width: 320, height: 640 },
]) {
  test(`Cancel quill tap exits Edit Mode at ${view.width}x${view.height}`, async ({ page }) => {
    await page.setViewportSize(view);
    await seedStack(page);
    await page.goto("/");
    await page.locator(".stack-swipe").first().waitFor();
    const gold = page.locator('[data-swipe-id="line-gold-1"]');
    await swipeEdit(page, gold);
    await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
    await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
    const quill = page.locator(".stack-swipe.is-wait-well .stack-swipe-edit");
    await expect(quill).toBeVisible();
    const hit = await quill.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const el = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return el instanceof Element ? el.closest(".stack-swipe-edit") === node : false;
    });
    expect(hit).toBe(true);
    await quill.click();
    await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  });

  test(`Cancel quill touch exits Edit Mode at ${view.width}x${view.height}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: view, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await seedStack(page);
    await page.goto("/");
    await page.locator(".stack-swipe").first().waitFor();
    const gold = page.locator('[data-swipe-id="line-gold-1"]');
    await swipeEdit(page, gold);
    await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
    await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
    const quill = page.locator(".stack-swipe.is-wait-well .stack-swipe-edit");
    await expect.poll(async () => page.locator(".pull-ball").evaluate((node) => {
      const ball = node.getBoundingClientRect();
      return ball.top >= 0 && ball.bottom <= window.innerHeight;
    })).toBe(true);
    const box = await quill.boundingBox();
    if (!box) throw new Error("missing cancel quill");
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
    await context.close();
  });
}

test("saved custom description renders on the My Stack card", async ({ page }) => {
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  const board = page.locator("[data-desc-board]");
  await board.locator(".desc-board-trough").click();
  const key = board.locator(".desc-board-key");
  await key.focus();
  for (const ch of ["S", "A", "V", "E", "D"]) await key.press(ch);
  await expect(board).toHaveAttribute("data-desc-text", "SAVED");
  const ball = page.locator(".pull-ball");
  await ball.scrollIntoViewIfNeeded();
  await ball.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  await expect(gold).toContainText("SAVED");
});

test("Edit Mode first keypress replaces autofill and Cancel restores reel autofill", async ({ page }) => {
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  const board = page.locator("[data-desc-board]");
  await expect(board).toHaveAttribute("data-custom", "false");
  const key = board.locator(".desc-board-key");
  await key.focus();
  await key.press("T");
  await expect(board).toHaveAttribute("data-desc-text", "T");
  await page.locator(".stack-swipe.is-wait-well .stack-swipe-edit").click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  await expect(board).toHaveAttribute("data-desc-text", /GOLD|SILVER|PLATINUM|PALLADIUM|COPPER/);
  await expect(board).toHaveAttribute("data-custom", "false");
});

test("page load reports no negative circle radius", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (/attribute r: A negative value/i.test(msg.text())) errors.push(msg.text());
  });
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});

for (const view of [
  { width: 412, height: 915 },
  { width: 320, height: 640 },
]) {
  test(`card #2 waiting well shows the Cancel quill at ${view.width}x${view.height}`, async ({ page }) => {
    await page.setViewportSize(view);
    await seedStack(page);
    await page.goto("/");
    await page.locator(".stack-swipe").nth(1).waitFor();
    const silver = page.locator('[data-swipe-id="line-silver-1"]');
    await swipeEdit(page, silver);
    await silver.getByRole("button", { name: "Edit Silver 1 oz" }).click();
    await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
    const quill = page.locator(".split-edit-well.is-wait-well .qb-quill");
    await expect(quill).toBeVisible();
    const box = await quill.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(8);
    expect(box!.height).toBeGreaterThan(8);
    const svg = page.locator(".split-edit-well.is-wait-well .qb-quill svg");
    await expect(svg).toBeVisible();
    const svgBox = await svg.boundingBox();
    expect(svgBox).not.toBeNull();
    expect(svgBox!.width).toBeGreaterThan(8);
    expect(svgBox!.height).toBeGreaterThan(8);
  });
}

async function sampleCardExit(page: Page, id: string) {
  return page.evaluate((cardId) => new Promise<{
    tops: number[];
    idleClasses: string[];
    goldVisible: boolean[];
    phases: string[];
  }>((resolve) => {
    const tops: number[] = [];
    const idleClasses: string[] = [];
    const goldVisible: boolean[] = [];
    const phases: string[] = [];
    let sawExit = false;
    let idleFrames = 0;
    const tick = () => {
      const phase = document.querySelector(".split-stack")?.getAttribute("data-edit-phase") ?? "";
      const card = document.querySelector(`[data-swipe-id="${cardId}"]`);
      const gold = document.querySelector('[data-swipe-id="line-gold-1"]');
      if (phase === "canceling" || phase === "saving") sawExit = true;
      if (card instanceof HTMLElement) {
        tops.push(card.getBoundingClientRect().top);
        phases.push(phase);
        if (phase === "idle" && sawExit) idleClasses.push(card.className);
      }
      if (gold instanceof HTMLElement && (phase === "canceling" || phase === "saving")) {
        const style = getComputedStyle(gold);
        goldVisible.push(gold.getBoundingClientRect().height > 40 && style.visibility !== "hidden" && style.opacity !== "0" && (gold.textContent || "").includes("Gold"));
      }
      if (sawExit && phase === "idle") idleFrames += 1;
      if (idleFrames >= 2 || tops.length > 300) resolve({ tops, idleClasses, goldVisible, phases });
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), id);
}

function assertNoUpwardJump(tops: number[], phases: string[]) {
  let dropped = false;
  let floor = Number.POSITIVE_INFINITY;
  let start = Number.POSITIVE_INFINITY;
  for (let i = 0; i < tops.length; i++) {
    const top = tops[i]!;
    if (phases[i] !== "canceling" && phases[i] !== "saving" && phases[i] !== "idle") continue;
    if (start === Number.POSITIVE_INFINITY) start = top;
    if (!dropped && top >= start + 4) dropped = true;
    if (dropped) {
      expect(top).toBeGreaterThanOrEqual(floor - 2);
      floor = Math.max(floor, top);
    } else {
      floor = Math.max(floor === Number.POSITIVE_INFINITY ? top : floor, top);
    }
  }
  if (!dropped) {
    for (let i = 0; i < tops.length; i++) {
      if (phases[i] !== "canceling" && phases[i] !== "saving" && phases[i] !== "idle") continue;
      expect(tops[i]!).toBeGreaterThanOrEqual(start - 2);
    }
  }
}

test("card #2 Cancel exit keeps card #1 visible and does not flash upward", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").nth(1).waitFor();
  const silver = page.locator('[data-swipe-id="line-silver-1"]');
  await swipeEdit(page, silver);
  await silver.getByRole("button", { name: "Edit Silver 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  const sampling = sampleCardExit(page, "line-silver-1");
  await page.locator(".split-edit-well.is-wait-well .stack-swipe-edit").click();
  const sample = await sampling;
  expect(sample.idleClasses.length).toBeGreaterThan(0);
  expect(sample.idleClasses[0]).not.toMatch(/is-raised/);
  expect(sample.idleClasses[0]).not.toMatch(/is-edit-mode/);
  expect(sample.goldVisible.length).toBeGreaterThan(0);
  expect(sample.goldVisible.every(Boolean)).toBe(true);
  assertNoUpwardJump(sample.tops, sample.phases);
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  await expect(page.locator(".stack-swipe").first()).toHaveAttribute("data-swipe-id", "line-silver-1");
  await expect(page.locator('[data-swipe-id="line-gold-1"]')).toBeVisible();
});

test("card #2 Save exit keeps card #1 visible and does not flash upward", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").nth(1).waitFor();
  const silver = page.locator('[data-swipe-id="line-silver-1"]');
  await swipeEdit(page, silver);
  await silver.getByRole("button", { name: "Edit Silver 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  const sampling = sampleCardExit(page, "line-silver-1");
  const ball = page.locator(".pull-ball");
  await ball.scrollIntoViewIfNeeded();
  await ball.focus();
  await page.keyboard.press("Enter");
  const sample = await sampling;
  expect(sample.idleClasses.length).toBeGreaterThan(0);
  expect(sample.idleClasses[0]).not.toMatch(/is-raised/);
  expect(sample.idleClasses[0]).not.toMatch(/is-edit-mode/);
  expect(sample.goldVisible.length).toBeGreaterThan(0);
  expect(sample.goldVisible.every(Boolean)).toBe(true);
  assertNoUpwardJump(sample.tops, sample.phases);
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
});

async function blankFlapBars(page: Page) {
  return page.evaluate(() => {
    const flaps = [...document.querySelectorAll(".desc-board-text .flap-tile")];
    return flaps.flatMap((flap, index) => {
      const glyph = (flap.textContent || "").replace(/\s+/g, "");
      if (glyph) return [];
      const style = getComputedStyle(flap);
      const before = getComputedStyle(flap, "::before");
      const after = getComputedStyle(flap, "::after");
      const bright = (value: string) => /rgb\(\s*(2[0-4]\d|25[0-5])\s*,\s*(2[0-4]\d|25[0-5])\s*,\s*(2[0-4]\d|25[0-5])/.test(value);
      const tallBar = (pseudo: CSSStyleDeclaration) => {
        const width = parseFloat(pseudo.width);
        const height = parseFloat(pseudo.height);
        return width > 0 && width <= 3 && height >= 8 && (bright(pseudo.backgroundColor) || bright(pseudo.backgroundImage) || bright(pseudo.borderColor));
      };
      const outlined = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0 && bright(style.outlineColor);
      const activeCursor = flap.classList.contains("is-cursor") && flap.closest(".desc-board")?.classList.contains("is-focused");
      if (tallBar(before) || tallBar(after) || (!activeCursor && (outlined || flap.classList.contains("is-cursor")))) return [index];
      return [];
    });
  });
}

test("blank description flaps stay free of stray vertical bars", async ({ page }) => {
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  const board = page.locator("[data-desc-board]");
  await board.locator(".desc-board-trough").click();
  const key = board.locator(".desc-board-key");
  await key.focus();
  await key.press("A");
  await key.press("B");
  await expect(board).toHaveAttribute("data-desc-text", "AB");
  expect(await blankFlapBars(page)).toEqual([]);
  await page.locator(".stack-swipe.is-wait-well .stack-swipe-edit").click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  expect(await blankFlapBars(page)).toEqual([]);

  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  await board.locator(".desc-board-trough").click();
  await key.focus();
  await key.press("C");
  await expect(board).toHaveAttribute("data-desc-text", "C");
  expect(await blankFlapBars(page)).toEqual([]);
  const ball = page.locator(".pull-ball");
  await ball.scrollIntoViewIfNeeded();
  await ball.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  expect(await blankFlapBars(page)).toEqual([]);
});

test("lifted card scales up with a shadow above card #1", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").nth(1).waitFor();
  const silver = page.locator('[data-swipe-id="line-silver-1"]');
  await swipeEdit(page, silver);
  const liftedPromise = page.evaluate(() => new Promise<{ scale: number; shadow: string }>((resolve) => {
    let best = 1;
    let shadow = "none";
    const started = performance.now();
    const tick = () => {
      const stack = document.querySelector(".split-stack");
      const phase = stack?.getAttribute("data-edit-phase") ?? "";
      const win = document.querySelector('[data-swipe-id="line-silver-1"] .stack-swipe-window');
      const lifted = stack?.classList.contains("is-reordering") && document.querySelector('[data-swipe-id="line-silver-1"]')?.classList.contains("is-lifted");
      if (win instanceof HTMLElement && lifted) {
        const style = getComputedStyle(win);
        const next = style.transform === "none" ? 1 : new DOMMatrix(style.transform).a;
        if (next > best) best = next;
        if (style.boxShadow !== "none") shadow = style.boxShadow;
        else if (style.filter !== "none") shadow = style.filter;
      }
      if ((best > 1.01 && shadow !== "none") || phase === "editing" || performance.now() - started > 6000) resolve({ scale: best, shadow });
      else requestAnimationFrame(tick);
    };
    tick();
  }));
  await silver.getByRole("button", { name: "Edit Silver 1 oz" }).click();
  const lifted = await liftedPromise;
  expect(lifted.scale).toBeGreaterThan(1.01);
  expect(lifted.shadow).not.toBe("none");
  const lift = await page.evaluate(() => {
    const card = document.querySelector('[data-swipe-id="line-silver-1"]');
    const gold = document.querySelector('[data-swipe-id="line-gold-1"]');
    const win = card?.querySelector(".stack-swipe-window");
    const goldWin = gold?.querySelector(".stack-swipe-window");
    if (!(card instanceof HTMLElement) || !(gold instanceof HTMLElement) || !(win instanceof HTMLElement) || !(goldWin instanceof HTMLElement)) return null;
    return {
      z: Number(getComputedStyle(win).zIndex),
      goldZ: Number(getComputedStyle(goldWin).zIndex) || 0,
      goldOpacity: getComputedStyle(gold).opacity,
      goldVisible: gold.getBoundingClientRect().height > 40 && (gold.textContent || "").includes("Gold"),
    };
  });
  expect(lift).not.toBeNull();
  expect(lift!.z).toBeGreaterThan(lift!.goldZ);
  expect(lift!.goldOpacity).toBe("1");
  expect(lift!.goldVisible).toBe(true);
});

test("Cancel never reveals the Delete hazard stripes", async ({ page }) => {
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  const seen = page.evaluate(() => new Promise<boolean>((resolve) => {
    const bad = () => {
      const phase = document.querySelector(".split-stack")?.getAttribute("data-edit-phase");
      if (phase !== "canceling") return false;
      const nodes = [...document.querySelectorAll(".stack-swipe-delete, .stack-swipe-plate, .delete-amber")];
      return nodes.some((node) => {
        if (!(node instanceof HTMLElement)) return false;
        const style = getComputedStyle(node);
        const box = node.getBoundingClientRect();
        return style.visibility !== "hidden" && style.display !== "none" && style.opacity !== "0" && box.width > 2 && box.height > 2;
      });
    };
    const start = performance.now();
    const tick = () => {
      if (bad()) {
        resolve(true);
        return;
      }
      const phase = document.querySelector(".split-stack")?.getAttribute("data-edit-phase");
      if (phase === "idle" || performance.now() - start > 2000) resolve(false);
      else requestAnimationFrame(tick);
    };
    tick();
  }));
  await page.locator(".stack-swipe.is-wait-well .stack-swipe-edit").click();
  expect(await seen).toBe(false);
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
});

for (const view of [
  { width: 412, height: 915 },
  { width: 320, height: 640 },
]) {
  test(`editing scroll keeps the SAVE ball in view at ${view.width}x${view.height}`, async ({ page }) => {
    await page.setViewportSize(view);
    await seedStack(page);
    await page.goto("/");
    await page.locator(".stack-swipe").first().waitFor();
    const gold = page.locator('[data-swipe-id="line-gold-1"]');
    await swipeEdit(page, gold);
    await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
    await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
    await expect.poll(async () => page.locator(".pull-ball").evaluate((node) => {
      const box = node.getBoundingClientRect();
      return box.top >= 0 && box.bottom <= window.innerHeight;
    })).toBe(true);
    const ball = await page.locator(".pull-ball").evaluate((node) => {
      const box = node.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom, height: window.innerHeight };
    });
    expect(ball.top).toBeGreaterThanOrEqual(0);
    expect(ball.bottom).toBeLessThanOrEqual(ball.height);
    await expect(page.locator(".playfield")).toBeVisible();
    await expect(page.locator("[data-desc-board]")).toBeVisible();
  });
}

test("mock-glow stays off at rest", async ({ page }) => {
  await seedStack(page);
  await page.goto("/");
  const glow = await page.locator(".stack-swipe").first().evaluate((node) => {
    const well = node.querySelector(".mock-glow");
    return well instanceof HTMLElement ? getComputedStyle(well).display : "missing";
  });
  expect(glow).toBe("none");
});

test("card #2 waiting well is a full-width crystal cavity with a brass bezel", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").nth(1).waitFor();
  const silver = page.locator('[data-swipe-id="line-silver-1"]');
  await swipeEdit(page, silver);
  await silver.getByRole("button", { name: "Edit Silver 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  const well = await page.evaluate(() => {
    const host = document.querySelector(".split-edit-well.is-wait-well");
    const plate = host?.querySelector(".mock-plate");
    const slot = host?.querySelector(".mock-slot");
    const cavity = host?.querySelector(".qz");
    const svg = cavity?.querySelector("svg");
    const glow = host?.querySelector(".mock-glow");
    const quill = host?.querySelector(".stack-swipe-edit");
    if (!(host instanceof HTMLElement) || !(plate instanceof HTMLElement) || !(slot instanceof HTMLElement) || !(cavity instanceof HTMLElement) || !(svg instanceof SVGElement) || !(glow instanceof HTMLElement) || !(quill instanceof HTMLElement)) {
      return null;
    }
    const hostBox = host.getBoundingClientRect();
    const cavityBox = cavity.getBoundingClientRect();
    const svgBox = svg.getBoundingClientRect();
    const quillBox = quill.getBoundingClientRect();
    return {
      plate: getComputedStyle(plate).display,
      glow: getComputedStyle(glow).display,
      hostW: hostBox.width,
      cavityW: cavityBox.width,
      svgW: svgBox.width,
      quillRight: hostBox.right - quillBox.right,
      quillW: quillBox.width,
      haze: getComputedStyle(host).backgroundImage,
    };
  });
  expect(well).not.toBeNull();
  expect(well!.plate).toBe("block");
  expect(well!.glow).toBe("block");
  expect(well!.cavityW).toBeGreaterThan(well!.hostW * 0.85);
  expect(well!.svgW).toBeGreaterThan(well!.hostW * 0.85);
  expect(well!.quillW).toBeGreaterThan(24);
  expect(well!.quillW).toBeLessThan(well!.hostW * 0.35);
  expect(well!.quillRight).toBeLessThan(16);
  expect(well!.haze).toBe("none");
});

test("Android input, change, Unidentified, and composition type without doubling", async ({ page }) => {
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  const board = page.locator("[data-desc-board]");
  const key = board.locator(".desc-board-key");
  await key.click();
  await expect(board).toHaveAttribute("data-custom", "false");

  await key.evaluate((node) => {
    const input = node as HTMLInputElement;
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Unidentified", bubbles: true }));
    input.value = "T";
    input.dispatchEvent(new InputEvent("input", { bubbles: true, data: "T", inputType: "insertText" }));
  });
  await expect(board).toHaveAttribute("data-desc-text", "T");

  await key.evaluate((node) => {
    const input = node as HTMLInputElement;
    input.value = "I";
    input.dispatchEvent(new InputEvent("input", { bubbles: true, data: "I", inputType: "insertText" }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(board).toHaveAttribute("data-desc-text", "TI");

  await key.evaluate((node) => {
    const input = node as HTMLInputElement;
    input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true, data: "" }));
    input.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "N" }));
  });
  await expect(board).toHaveAttribute("data-desc-text", "TIN");

  await key.press("Y");
  await expect(board).toHaveAttribute("data-desc-text", "TINY");
  await key.press("Backspace");
  await expect(board).toHaveAttribute("data-desc-text", "TIN");
});

test("deeper cards take longer to climb than card #2", async ({ page }) => {
  const stack = [
    { id: "line-gold-1", symbol: "XAU", mark: "Au", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Gold 1 oz" },
    { id: "line-silver-1", symbol: "XAG", mark: "Ag", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Silver 1 oz" },
    { id: "line-plat-1", symbol: "XPT", mark: "Pt", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Plat 1 oz" },
    { id: "line-pall-1", symbol: "XPD", mark: "Pd", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Pall 1 oz" },
  ];

  async function climbMs(id: string, editName: string) {
    await seedStack(page, stack);
    await page.goto("/");
    await page.locator(".stack-swipe").nth(3).waitFor();
    const card = page.locator(`[data-swipe-id="${id}"]`);
    await swipeEdit(page, card);
    const started = Date.now();
    await card.getByRole("button", { name: editName }).click();
    await expect(page.locator(".split-stack")).toHaveClass(/is-reordering/);
    await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle");
    await expect(page.locator(".stack-swipe").first()).toHaveAttribute("data-swipe-id", id, { timeout: 20000 });
    await expect(page.locator(".split-stack")).not.toHaveClass(/is-reordering/);
    const climb = Date.now() - started;
    await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
    return { elapsed: Date.now() - started, climb };
  }

  const near = await climbMs("line-silver-1", "Edit Silver 1 oz");
  const deep = await climbMs("line-pall-1", "Edit Pall 1 oz");
  expect(near.elapsed).toBeGreaterThan(900);
  expect(deep.elapsed).toBeGreaterThan(900);
  expect(deep.climb).toBeGreaterThan(near.climb);
});

test("slot #4 climb glides one slot at a time and keeps passed cards readable", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await seedStack(page, [
    { id: "line-gold-1", symbol: "XAU", mark: "Au", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Gold 1 oz" },
    { id: "line-silver-1", symbol: "XAG", mark: "Ag", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Silver 1 oz" },
    { id: "line-plat-1", symbol: "XPT", mark: "Pt", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Plat 1 oz" },
    { id: "line-pall-1", symbol: "XPD", mark: "Pd", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Pall 1 oz" },
  ]);
  await page.goto("/");
  await page.locator(".stack-swipe").nth(3).waitFor();
  const pall = page.locator('[data-swipe-id="line-pall-1"]');
  await swipeEdit(page, pall);
  await pall.getByRole("button", { name: "Edit Pall 1 oz" }).click();
  const samples: { t: number; pallTop: number; readable: number; brass: string; lifted: boolean; reordering: boolean }[] = [];
  const started = Date.now();
  await expect(page.locator(".split-stack")).toHaveClass(/is-reordering/);
  while (Date.now() - started < 8000) {
    const sample = await page.evaluate(() => {
      const face = (id: string) => {
        const card = document.querySelector(`[data-swipe-id="${id}"]`);
        const win = card?.querySelector(".stack-swipe-window");
        const text = (win?.textContent || "").replace(/\s+/g, "");
        return { top: win instanceof HTMLElement ? win.getBoundingClientRect().top : 0, text };
      };
      const frame = document.querySelector(".window-frame");
      const stack = document.querySelector(".split-stack");
      const climber = document.querySelector('[data-swipe-id="line-pall-1"]');
      return {
        pallTop: face("line-pall-1").top,
        readable: ["line-gold-1", "line-silver-1", "line-plat-1", "line-pall-1"].filter((id) => face(id).text.length > 2).length,
        brass: frame instanceof HTMLElement ? getComputedStyle(frame).boxShadow : "",
        lifted: climber?.classList.contains("is-lifted") ?? false,
        reordering: stack?.classList.contains("is-reordering") ?? false,
      };
    });
    samples.push({ t: Date.now() - started, ...sample });
    if (!sample.reordering) break;
    await page.waitForTimeout(120);
  }
  const climbing = samples.filter((sample) => sample.reordering);
  expect(climbing.some((sample) => sample.readable === 4)).toBe(true);
  expect(climbing.every((sample) => sample.readable >= 3)).toBe(true);
  expect(climbing.every((sample) => sample.lifted)).toBe(true);
  const early = climbing.find((sample) => sample.t >= 200 && sample.t <= 450);
  const mid = climbing.find((sample) => sample.t >= 700 && sample.t <= 1000);
  expect(early && mid ? early.pallTop - mid.pallTop : 0).toBeGreaterThan(20);
  expect(climbing.every((sample) => !/110,\s*187,\s*232|pack-ice|6ebbe8/i.test(sample.brass))).toBe(true);
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  const seated = await page.locator('[data-swipe-id="line-pall-1"] .stack-swipe-window').evaluate((node) => node.getBoundingClientRect().top);
  expect(seated).toBeGreaterThan(0);
  await page.locator(".split-edit-well.is-wait-well .stack-swipe-edit").click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  await expect(page.locator(".stack-swipe").first()).toHaveAttribute("data-swipe-id", "line-pall-1");
});

test("locked gold ends leave nine editable flaps for 1 oz and 24K", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  const board = page.locator("[data-desc-board]");
  await expect(board).toBeVisible();
  await expect(board.locator('.desc-board-weight[data-locked="weight"] .flap-tile')).toHaveCount(2);
  await expect(board.locator(".desc-board-text .flap-tile")).toHaveCount(9);
  await expect(board.locator(".desc-board-purity .flap-tile")).toHaveCount(3);
  await expect(board.locator(".desc-board-gap")).toHaveCount(0);
  await expect(board).toHaveAttribute("data-desc-cap", "9");
  await expect(board).toHaveAttribute("data-desc-purity", "24K");
  await expect.poll(async () => board.locator(".desc-board-purity .flap-top span").evaluateAll((nodes) => nodes.map((node) => node.textContent || "").join(""))).toBe("24K");
  const ends = await page.evaluate(() => {
    const weight = document.querySelector(".desc-board-weight");
    const purity = document.querySelector(".desc-board-purity");
    const text = document.querySelector(".desc-board-text");
    if (!(weight instanceof HTMLElement) || !(purity instanceof HTMLElement) || !(text instanceof HTMLElement)) return null;
    const purityText = [...purity.querySelectorAll(".flap-top span")].map((node) => node.textContent || "").join("");
    return {
      purityText,
      weightRight: weight.getBoundingClientRect().right,
      textLeft: text.getBoundingClientRect().left,
      textRight: text.getBoundingClientRect().right,
      purityLeft: purity.getBoundingClientRect().left,
    };
  });
  expect(ends).not.toBeNull();
  expect(ends!.purityText).toMatch(/2+4+K+/);
  expect(ends!.purityText.includes(".")).toBe(false);
  expect(ends!.textLeft - ends!.weightRight).toBeLessThan(4);
  expect(ends!.purityLeft - ends!.textRight).toBeLessThan(4);
});

async function stepReel(page: Page, name: string, steps: number) {
  const reel = page.getByRole("slider", { name });
  await reel.focus();
  for (let i = 0; i < steps; i += 1) await reel.press("ArrowDown");
}

async function boardFlaps(page: Page) {
  return page.locator("[data-desc-board]").evaluate((board) => ({
    total: board.querySelectorAll(".flap-tile").length,
    weight: board.querySelectorAll('[data-locked="weight"] .flap-tile').length,
    middle: board.querySelectorAll(".desc-board-text .flap-tile").length,
    purity: board.querySelectorAll('[data-locked="purity"] .flap-tile').length,
    cap: board.getAttribute("data-desc-cap"),
    weightLabel: board.getAttribute("data-desc-weight"),
    purityLabel: board.getAttribute("data-desc-purity"),
    middleFaces: [...board.querySelectorAll(".desc-board-text .flap-top span")].map((node) => node.textContent || "").join(""),
    purityFaces: [...board.querySelectorAll('[data-locked="purity"] .flap-top span')].map((node) => node.textContent || "").join(""),
  }));
}

test("10 oz boards keep 14 flaps with no blank tile before purity", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await page.getByRole("slider", { name: "Weight reel" }).waitFor();
  await stepReel(page, "Weight reel", 3);
  await expect(page.locator("[data-desc-board]")).toHaveAttribute("data-desc-weight", /10/);
  await expect(page.locator("[data-desc-board]")).toHaveAttribute("data-desc-cap", "8");
  await expect.poll(async () => (await boardFlaps(page)).total).toBe(14);
  let gold = await boardFlaps(page);
  expect(gold.weight).toBe(3);
  expect(gold.middle).toBe(8);
  expect(gold.purity).toBe(3);
  expect(gold.purityLabel).toBe("24K");

  const board = page.locator("[data-desc-board]");
  await board.locator(".desc-board-trough").click();
  const key = board.locator(".desc-board-key");
  await key.focus();
  for (const ch of ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"]) await key.press(ch);
  await expect(board).toHaveAttribute("data-desc-text", "ABCDEFGH");
  await expect.poll(async () => (await boardFlaps(page)).middleFaces).toBe("ABCDEFGH");
  gold = await boardFlaps(page);
  expect(gold.total).toBe(14);
  expect(gold.middle).toBe(8);
  expect(gold.purityFaces).toBe("24K");

  await stepReel(page, "Metal reel", 1);
  await expect(board).toHaveAttribute("data-desc-purity", "999");
  await expect(board).toHaveAttribute("data-desc-cap", "8");
  await expect.poll(async () => (await boardFlaps(page)).total).toBe(14);
  const silver = await boardFlaps(page);
  expect(silver.weight).toBe(3);
  expect(silver.middle).toBe(8);
  expect(silver.purity).toBe(3);
  expect(silver.purityLabel).toBe("999");
  expect(silver.purityFaces).toBe("999");
});

test("SOVEREIGN stays intact on the new My Stack card and the board resets after the pull", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await page.locator(".brass-shutter").waitFor();
  const board = page.locator("[data-desc-board]");
  await board.locator(".desc-board-trough").click();
  const key = board.locator(".desc-board-key");
  await key.focus();
  for (const ch of ["S", "O", "V", "E", "R", "E", "I", "G", "N"]) await key.press(ch);
  await expect(board).toHaveAttribute("data-desc-text", "SOVEREIGN");
  const ball = page.locator(".pull-ball");
  await ball.scrollIntoViewIfNeeded();
  const box = await ball.boundingBox();
  if (!box) throw new Error("missing pull ball");
  const pullPx = Math.min(340, Math.max(220, (page.viewportSize()?.height ?? 915) - (box.y + box.height) - 8));
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + pullPx, { steps: 14 });
  await page.mouse.up();
  await expect(page.locator(".stack-swipe").first()).toBeVisible({ timeout: 15000 });
  await expect(board).toHaveAttribute("data-custom", "false", { timeout: 20000 });
  await expect(board).not.toHaveAttribute("data-desc-text", "SOVEREIGN");
  await expect.poll(async () => page.locator(".stack-swipe").first().evaluate((card) => {
    const faces = (root: Element | null) => [...(root?.querySelectorAll(".flap-top span") ?? [])].map((node) => node.textContent || "").join("");
    return faces(card.querySelector(".stack-edit"));
  })).toBe("SOVEREIGN");
  const readRow = () => page.locator(".stack-swipe").first().evaluate((card) => {
    const faces = (root: Element | null) => [...(root?.querySelectorAll(".flap-top span") ?? [])].map((node) => node.textContent || "").join("");
    return {
      weight: faces(card.querySelector('.stack-lock[data-fixed="weight"]')),
      purity: faces(card.querySelector('.stack-lock[data-fixed="purity"]')),
      name: faces(card.querySelector(".stack-edit")),
      gaps: card.querySelectorAll('.stack-lock[data-fixed="gap"]').length,
    };
  });
  await expect.poll(async () => {
    const row = await readRow();
    const unit = row.weight.endsWith("oz") || row.weight.endsWith("g") || row.weight.endsWith("kg");
    return row.name === "SOVEREIGN" && unit && /^(?:\d+K|\d{3,4})$/.test(row.purity) && row.gaps === 0;
  }).toBe(true);
  const row = await readRow();
  expect(row.gaps).toBe(0);
  expect(row.name).toBe("SOVEREIGN");
  expect(row.weight.endsWith("oz") || row.weight.endsWith("g") || row.weight.endsWith("kg")).toBe(true);
  expect(row.purity.includes(".")).toBe(false);
  expect(row.purity).toMatch(/^(?:\d+K|\d{3,4})$/);
});

test("edit climb keeps Pack-Ice wells visible under lifted and shifted cards", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await seedStack(page, [
    { id: "line-gold-1", symbol: "XAU", mark: "Au", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Gold 1 oz" },
    { id: "line-silver-1", symbol: "XAG", mark: "Ag", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Silver 1 oz" },
    { id: "line-plat-1", symbol: "XPT", mark: "Pt", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Plat 1 oz" },
    { id: "line-pall-1", symbol: "XPD", mark: "Pd", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Pall 1 oz" },
  ]);
  await page.goto("/");
  await page.locator(".stack-swipe").nth(3).waitFor();
  const pall = page.locator('[data-swipe-id="line-pall-1"]');
  await swipeEdit(page, pall);
  await pall.getByRole("button", { name: "Edit Pall 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveClass(/is-reordering/, { timeout: 4000 });
  await expect(page.locator(".stack-swipe.is-hole")).toHaveCount(1, { timeout: 4000 });
  const climb = await page.evaluate(() => {
    const hole = document.querySelector(".stack-swipe.is-hole");
    const readable = ["line-gold-1", "line-silver-1", "line-plat-1", "line-pall-1"].every((id) => {
      const win = document.querySelector(`[data-swipe-id="${id}"] .stack-swipe-window`);
      return ((win?.textContent || "").replace(/\s+/g, "")).length > 2;
    });
    return { hole: hole?.getAttribute("data-swipe-id") ?? "", readable, phase: document.querySelector(".split-stack")?.getAttribute("data-edit-phase") ?? "" };
  });
  expect(climb.hole).not.toBe("");
  expect(climb.readable).toBe(true);
  expect(climb.phase).toBe("idle");
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
});

test("Edit Mode waits for a description tap, then marks the active flap", async ({ page }) => {
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  expect(await page.evaluate(() => document.activeElement?.classList.contains("desc-board-key") ?? false)).toBe(false);
  const board = page.locator("[data-desc-board]");
  await board.locator(".desc-board-trough").click();
  await expect(board).toHaveClass(/is-focused/);
  await expect(board.locator(".desc-board-text .flap-tile.is-cursor")).toHaveCount(1);
  const outline = await board.locator(".desc-board-text .flap-tile.is-cursor").evaluate((node) => getComputedStyle(node).outlineStyle);
  expect(outline).not.toBe("none");
});

test("SAVE lettering uses the same curved Cinzel weight as PULL", async ({ page }) => {
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const pull = await page.locator(".pull-word").evaluate((node) => {
    const path = node.querySelector("path");
    return path ? getComputedStyle(path).strokeWidth : "";
  });
  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".pull-ball")).toHaveAttribute("data-save", "true", { timeout: 20000 });
  const save = await page.locator(".save-word").evaluate((node) => ({
    weight: node.getAttribute("font-weight"),
    size: Number(node.getAttribute("font-size")),
    curved: node.querySelector("textPath") != null,
    family: node.getAttribute("font-family") ?? "",
    stroke: node.getAttribute("stroke-width"),
  }));
  expect(save.weight).toBe("700");
  expect(save.size).toBeGreaterThanOrEqual(28);
  expect(save.curved).toBe(true);
  expect(save.family).toMatch(/Cinzel/);
  expect(save.stroke).toBe("6");
  expect(pull).not.toBe("");
});

test("editing a stretched weight parks that stop on the reel and SAVE keeps it", async ({ page }) => {
  await seedStack(page, [
    { id: "line-stretch-1", symbol: "XAU", mark: "Au", weightLabel: "3 oz", grams: 93.3104304, qty: 3, description: "Gold 3 oz" },
  ]);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const card = page.locator('[data-swipe-id="line-stretch-1"]');
  await swipeEdit(page, card);
  await page.getByRole("button", { name: "Edit Gold 3 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  await expect(page.getByRole("slider", { name: "Weight reel" })).toHaveAttribute("aria-valuetext", /3 oz/, { timeout: 10000 });
  const ball = page.locator(".pull-ball");
  await ball.scrollIntoViewIfNeeded();
  await ball.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("bull-lion-stack") ?? "[]"));
  expect(saved[0].weightLabel).toMatch(/3/);
  expect(saved[0].grams).toBeGreaterThan(90);
});

test("Edit Mode reel stage glows Pack-Ice evenly on all four inner edges", async ({ page }) => {
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  const glow = await page.locator(".reel-stage").evaluate((node) => {
    const before = getComputedStyle(node, "::before");
    const frame = document.querySelector(".window-frame");
    const stage = getComputedStyle(node);
    return {
      shadow: before.boxShadow,
      zIndex: before.zIndex,
      pointerEvents: before.pointerEvents,
      background: stage.backgroundImage,
      frame: frame instanceof HTMLElement ? getComputedStyle(frame).boxShadow : "",
    };
  });
  expect(glow.shadow.includes("inset")).toBe(true);
  expect(glow.shadow).toMatch(/125,\s*211,\s*252/);
  expect(glow.shadow).toMatch(/186,\s*230,\s*253/);
  expect(Number(glow.zIndex)).toBeGreaterThanOrEqual(8);
  expect(glow.pointerEvents).toBe("none");
  expect(glow.background).not.toMatch(/10,\s*36,\s*51|6,\s*20,\s*28/);
  expect(glow.frame).not.toMatch(/110,\s*187,\s*232|6ebbe8|pack-ice/i);
});

async function settledDescription(page: Page) {
  await expect.poll(async () => page.locator("[data-desc-board]").evaluate((board) => {
    const text = board.getAttribute("data-desc-text") ?? "";
    const faces = [...board.querySelectorAll(".desc-board-text .flap-top span")].map((node) => node.textContent || "").join("");
    const flipping = document.getAnimations().some((anim) => {
      const target = anim.effect && "target" in anim.effect ? anim.effect.target : null;
      return target instanceof Element && target.closest(".desc-board-text") != null && anim.playState === "running";
    });
    return text.length > 0 && faces === text && !flipping;
  })).toBe(true);
}

async function reelSpinHold(page: Page, spin: () => Promise<void>) {
  const board = page.locator("[data-desc-board]");
  await settledDescription(page);
  const before = await board.evaluate((node) => ({
    text: node.getAttribute("data-desc-text") ?? "",
    faces: [...node.querySelectorAll(".desc-board-text .flap-top span")].map((face) => face.textContent || "").join(""),
  }));
  const pending = spin();
  const started = Date.now();
  let sawMotion = false;
  let updatedAfterSettle = false;
  while (Date.now() - started < 10000) {
    const sample = await page.evaluate(() => {
      const boardNode = document.querySelector("[data-desc-board]");
      const moving = [...document.querySelectorAll(".reel-column")].some((reel) => reel.getAttribute("data-moving") === "true");
      const flipping = document.getAnimations().some((anim) => {
        const target = anim.effect && "target" in anim.effect ? anim.effect.target : null;
        return target instanceof Element && target.closest(".desc-board-text") != null && anim.playState === "running";
      });
      return {
        moving,
        flipping,
        text: boardNode?.getAttribute("data-desc-text") ?? "",
        faces: [...(boardNode?.querySelectorAll(".desc-board-text .flap-top span") ?? [])].map((face) => face.textContent || "").join(""),
      };
    });
    if (sample.moving) {
      sawMotion = true;
      expect(sample.text).toBe(before.text);
      expect(sample.faces).toBe(before.faces);
      expect(sample.flipping).toBe(false);
    } else if (sawMotion && !sample.moving) {
      const metal = await page.locator('[aria-label="Metal reel"]').getAttribute("aria-valuetext");
      const landed = (metal ?? "").split(" ").slice(1).join(" ").toUpperCase();
      if (!landed || sample.text === landed || sample.text !== before.text) {
        updatedAfterSettle = sample.text === landed || sample.text !== before.text;
        if (updatedAfterSettle) break;
      }
    }
    await page.waitForTimeout(40);
  }
  await pending;
  expect(sawMotion).toBe(true);
  expect(updatedAfterSettle).toBe(true);
}

test("description flaps hold still while a reel is spinning", async ({ page }) => {
  await page.goto("/");
  await page.locator("[data-desc-board]").waitFor();
  const metal = page.getByRole("slider", { name: "Metal reel" });
  await metal.focus();
  await reelSpinHold(page, () => metal.press("ArrowDown"));

  await seedStack(page, [
    { id: "line-pall-1", symbol: "XPD", mark: "Pd", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Palladium" },
  ]);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const pall = page.locator('[data-swipe-id="line-pall-1"]');
  await swipeEdit(page, pall);
  await page.getByRole("button", { name: "Edit Palladium" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  await metal.focus();
  await reelSpinHold(page, () => metal.press("ArrowDown"));
});

test("description flaps hold still during a reel drag and a handle pull", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await page.locator("[data-desc-board]").waitFor();
  const reel = page.locator('[data-testid="reel-metal"]');
  await reelSpinHold(page, async () => {
    const box = await reel.boundingBox();
    if (!box) throw new Error("missing metal reel");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.45);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.45 - 130, { steps: 8 });
    await page.mouse.up();
  });
  await page.goto("/");
  await page.locator(".brass-shutter").waitFor();
  const opener = page.locator(".pull-ball");
  await opener.scrollIntoViewIfNeeded();
  const openBox = await opener.boundingBox();
  if (!openBox) throw new Error("missing pull ball");
  await page.mouse.move(openBox.x + openBox.width / 2, openBox.y + openBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(openBox.x + openBox.width / 2, openBox.y + openBox.height / 2 + 260, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", "open", { timeout: 20000 });
  await settledDescription(page);
  const ball = page.locator(".pull-ball");
  await ball.scrollIntoViewIfNeeded();
  await reelSpinHold(page, async () => {
    const box = await ball.boundingBox();
    if (!box) throw new Error("missing pull ball");
    const pullPx = Math.min(340, Math.max(220, (page.viewportSize()?.height ?? 915) - (box.y + box.height) - 8));
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + pullPx, { steps: 14 });
    await page.mouse.up();
  });
});

test("description cursor is a 4-sided Pack-Ice box synced to tap, type, and backspace", async ({ page }) => {
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  const board = page.locator("[data-desc-board]");
  await board.locator(".desc-board-trough").click();
  await expect(board).toHaveClass(/is-focused/);
  const cursor = board.locator(".desc-board-text .flap-tile.is-cursor");
  await expect(cursor).toHaveCount(1);
  const box = await cursor.evaluate((node) => {
    const style = getComputedStyle(node);
    return {
      outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth,
      outlineColor: style.outlineColor,
      shadow: style.boxShadow,
    };
  });
  expect(box.outlineStyle).not.toBe("none");
  expect(parseFloat(box.outlineWidth)).toBeGreaterThanOrEqual(2);
  expect(box.outlineColor).toMatch(/125,\s*211,\s*252|186,\s*230,\s*253/);
  expect(box.shadow).toMatch(/125,\s*211,\s*252|224,\s*242,\s*254/);

  await page.keyboard.type("EA");
  await expect(board).toHaveAttribute("data-desc-text", "EA");
  await settledDescription(page);
  await expect(board.locator(".desc-board-text")).toHaveAttribute("data-cursor", "2");
  const caret = await page.locator(".desc-board-key").evaluate((node) => {
    const field = node as HTMLInputElement;
    return { start: field.selectionStart, end: field.selectionEnd };
  });
  expect(caret.start).toBe(2);
  expect(caret.end).toBe(2);

  await board.scrollIntoViewIfNeeded();
  await settledDescription(page);
  const flapBox = await board.locator(".desc-board-text .flap-tile").nth(1).evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  });
  if (!(flapBox.width > 0 && flapBox.height > 0)) throw new Error("missing description flap");
  await page.mouse.click(flapBox.x + flapBox.width / 2, flapBox.y + flapBox.height / 2);
  await expect(board.locator(".desc-board-text")).toHaveAttribute("data-cursor", "1");
  await page.keyboard.type("X");
  await expect(board).toHaveAttribute("data-desc-text", "EX");
  await expect(board.locator(".desc-board-text")).toHaveAttribute("data-cursor", "2");

  await page.keyboard.press("Backspace");
  await expect(board).toHaveAttribute("data-desc-text", "E");
  await expect(board.locator(".desc-board-text")).toHaveAttribute("data-cursor", "1");
  await page.keyboard.press("Backspace");
  await expect(board).toHaveAttribute("data-desc-text", "");
  await expect(board.locator(".desc-board-text")).toHaveAttribute("data-cursor", "0");
});

test("CUSTOMIZABLE DESCRIPTION Edit Mode uses the reel Pack-Ice inner glow", async ({ page }) => {
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  const glow = await page.evaluate(() => {
    const trough = document.querySelector(".desc-board-trough");
    const stage = document.querySelector(".reel-stage");
    if (!(trough instanceof HTMLElement) || !(stage instanceof HTMLElement)) return null;
    return {
      trough: getComputedStyle(trough, "::after").boxShadow,
      reel: getComputedStyle(stage, "::before").boxShadow,
    };
  });
  expect(glow).not.toBeNull();
  expect(glow?.trough).toMatch(/125,\s*211,\s*252/);
  expect(glow?.trough).toMatch(/186,\s*230,\s*253/);
  expect(glow?.reel).toMatch(/125,\s*211,\s*252/);
  expect(glow?.trough.includes("inset")).toBe(true);
});

test("description focus adds bottom scroll slack and blur removes it", async ({ page }) => {
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  await page.locator("[data-desc-board] .desc-board-trough").click();
  await expect.poll(async () => page.evaluate(() => document.documentElement.classList.contains("is-desc-keyboard"))).toBe(true);
  const slack = await page.evaluate(() => Number.parseFloat(getComputedStyle(document.documentElement).paddingBottom));
  expect(slack).toBeGreaterThanOrEqual(280);
  await page.locator(".desc-board-key").evaluate((node) => (node as HTMLInputElement).blur());
  await expect.poll(async () => page.evaluate(() => document.documentElement.classList.contains("is-desc-keyboard"))).toBe(false);
  const cleared = await page.evaluate(() => Number.parseFloat(getComputedStyle(document.documentElement).paddingBottom) || 0);
  expect(cleared).toBeLessThan(8);
});

test("SAVE handle pull spins the reels before releasing the saved card", async ({ page }) => {
  test.setTimeout(120000);
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  const before = await page.locator('[aria-label="Weight reel"]').getAttribute("aria-valuetext");
  const ball = page.locator(".pull-ball");
  await ball.scrollIntoViewIfNeeded();
  await ball.focus();
  await page.keyboard.press("Enter");
  await expect.poll(async () => page.locator(".reel-column").evaluateAll((nodes) => nodes.some((node) => node.getAttribute("data-moving") === "true"))).toBe(true);
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing");
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("bull-lion-stack") ?? "[]"));
  expect(saved).toHaveLength(3);
  expect(saved[0].weightLabel).toBeTruthy();
  expect(before).toBeTruthy();
});

type TravelSample = {
  phase: string;
  windowZ: number;
  slotZ: number;
  opacity: number;
  overlap: boolean;
  cardInFront: boolean;
  headerOnTop: boolean;
  cardTop: number;
  wellTop: number;
  wellBottom: number;
};

async function startTravelRecorder(page: Page) {
  await page.evaluate(() => {
    const host = window as unknown as { __travelSamples: TravelSample[]; __travelStop?: boolean };
    host.__travelSamples = [];
    host.__travelStop = false;
    const read = (): TravelSample | null => {
      const phase = document.querySelector(".split-stack")?.getAttribute("data-edit-phase") ?? "";
      const feed = document.querySelector(".stack-swipe.is-feed");
      const windowNode = feed?.querySelector(".stack-swipe-window");
      const slot = feed?.querySelector(".mock-slot") ?? document.querySelector(".stack-swipe.is-wait-well .mock-slot");
      const head = document.querySelector(".split-stack-head");
      if (!(windowNode instanceof HTMLElement) || !(slot instanceof HTMLElement) || !(head instanceof HTMLElement)) return null;
      const face = feed?.querySelector(".stack-card") ?? windowNode;
      const card = face.getBoundingClientRect();
      const well = slot.getBoundingClientRect();
      const header = head.getBoundingClientRect();
      const left = Math.max(card.left, well.left);
      const right = Math.min(card.right, well.right);
      const top = Math.max(card.top, well.top);
      const bottom = Math.min(card.bottom, well.bottom);
      const x = (left + right) / 2;
      const y = (top + bottom) / 2;
      const previousPointer = slot.style.pointerEvents;
      slot.style.pointerEvents = "auto";
      const hit = document.elementFromPoint(x, y);
      slot.style.pointerEvents = previousPointer;
      const headerHit = document.elementFromPoint(header.left + header.width / 2, header.top + header.height / 2);
      const cardOpacity = face instanceof HTMLElement ? Number(getComputedStyle(face).opacity) : 0;
      return {
        phase,
        windowZ: Number(getComputedStyle(windowNode).zIndex),
        slotZ: Number(getComputedStyle(slot).zIndex),
        opacity: Math.min(Number(getComputedStyle(windowNode).opacity), cardOpacity),
        overlap: right - left > 8 && bottom - top > 8,
        cardInFront: Boolean(hit && windowNode.contains(hit)),
        headerOnTop: Boolean(headerHit && head.contains(headerHit)),
        cardTop: card.top,
        wellTop: well.top,
        wellBottom: well.bottom,
      };
    };
    const tick = () => {
      if (host.__travelStop) return;
      const sample = read();
      if (sample) host.__travelSamples.push(sample);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

async function stopTravelRecorder(page: Page) {
  return page.evaluate(() => {
    const host = window as unknown as { __travelSamples: TravelSample[]; __travelStop?: boolean };
    host.__travelStop = true;
    return host.__travelSamples ?? [];
  });
}

function midTravel(samples: TravelSample[], phase: string) {
  const moving = samples.filter((sample) => sample.phase === phase && sample.overlap && sample.cardTop < sample.wellTop - 8);
  moving.sort((a, b) => Math.abs(a.cardTop - (a.wellTop - 30)) - Math.abs(b.cardTop - (b.wellTop - 30)));
  return moving[0] ?? null;
}

test("tuck and save keep the sliding card in front of the crystal well", async ({ page }) => {
  test.setTimeout(120000);
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await startTravelRecorder(page);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  const tuckFrames = await stopTravelRecorder(page);
  const tuck = midTravel(tuckFrames, "tuck");
  expect(tuck).not.toBeNull();
  expect(tuck!.phase).toBe("tuck");
  expect(tuck!.windowZ).toBeGreaterThan(tuck!.slotZ);
  expect(tuck!.opacity).toBeGreaterThanOrEqual(0.9);
  expect(tuck!.overlap).toBe(true);
  expect(tuck!.cardInFront).toBe(true);
  expect(tuck!.headerOnTop).toBe(true);
  expect(tuck!.cardTop).toBeLessThan(tuck!.wellTop + 8);
  expect(tuck!.cardTop).toBeGreaterThan(tuck!.wellTop - 80);

  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  const ball = page.locator(".pull-ball");
  await ball.scrollIntoViewIfNeeded();
  await ball.focus();
  await startTravelRecorder(page);
  await page.keyboard.press("Enter");
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  const saving = midTravel(await stopTravelRecorder(page), "saving");
  expect(saving).not.toBeNull();
  expect(saving!.phase).toBe("saving");
  expect(saving!.windowZ).toBeGreaterThan(saving!.slotZ);
  expect(saving!.opacity).toBeGreaterThanOrEqual(0.9);
  expect(saving!.overlap).toBe(true);
  expect(saving!.cardInFront).toBe(true);
  expect(saving!.headerOnTop).toBe(true);
});

async function startExitRecorder(page: Page) {
  await page.evaluate(() => {
    const host = window as unknown as {
      __exitSamples: { phase: string; top: number; headerBottom: number }[];
      __exitStop?: boolean;
    };
    host.__exitSamples = [];
    host.__exitStop = false;
    const read = () => {
      const phase = document.querySelector(".split-stack")?.getAttribute("data-edit-phase") ?? "";
      const win = document.querySelector('[data-swipe-id="line-gold-1"] .stack-swipe-window');
      const head = document.querySelector(".split-stack-head");
      if (!(win instanceof HTMLElement) || !(head instanceof HTMLElement)) return;
      host.__exitSamples.push({
        phase,
        top: win.getBoundingClientRect().top,
        headerBottom: head.getBoundingClientRect().bottom,
      });
    };
    const tick = () => {
      if (host.__exitStop) return;
      read();
      requestAnimationFrame(tick);
    };
    const timer = window.setInterval(() => {
      if (host.__exitStop) {
        window.clearInterval(timer);
        return;
      }
      read();
    }, 32);
    requestAnimationFrame(tick);
  });
}

async function stopExitRecorder(page: Page) {
  return page.evaluate(() => {
    const host = window as unknown as {
      __exitSamples: { phase: string; top: number; headerBottom: number }[];
      __exitStop?: boolean;
    };
    host.__exitStop = true;
    return host.__exitSamples ?? [];
  });
}

function assertSlidesDownFromHeader(samples: { phase: string; top: number; headerBottom: number }[], phase: "canceling" | "saving") {
  const exit = samples.filter((sample) => sample.phase === phase);
  expect(exit.length).toBeGreaterThanOrEqual(4);
  expect(exit[0]!.top).toBeLessThan(exit[0]!.headerBottom);
  const distinct = new Set(exit.map((sample) => Math.round(sample.top)));
  expect(distinct.size).toBeGreaterThanOrEqual(3);
  for (let index = 1; index < exit.length; index += 1) {
    expect(exit[index]!.top).toBeGreaterThanOrEqual(exit[index - 1]!.top - 1.5);
  }
  expect(exit[exit.length - 1]!.top).toBeGreaterThan(exit[0]!.top + 20);
  const slotTop = exit[exit.length - 1]!.top;
  expect(Math.abs(exit[0]!.top - slotTop)).toBeGreaterThan(20);
}

test("canceling and saving slide the tucked card down onto slot #1", async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 412, height: 915 });
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  await page.locator(".split-stack").scrollIntoViewIfNeeded();
  await startExitRecorder(page);
  await page.locator(".stack-swipe.is-wait-well .stack-swipe-edit").click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  assertSlidesDownFromHeader(await stopExitRecorder(page), "canceling");

  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  const ball = page.locator(".pull-ball");
  await ball.scrollIntoViewIfNeeded();
  await ball.focus();
  await startExitRecorder(page);
  await page.keyboard.press("Enter");
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  assertSlidesDownFromHeader(await stopExitRecorder(page), "saving");
});

async function watchEditPhases(page: Page) {
  await page.evaluate(() => {
    const host = window as unknown as { __phaseMarks: { phase: string; at: number }[]; __phaseObs?: MutationObserver };
    host.__phaseMarks = [];
    const mark = () => {
      const phase = document.documentElement.dataset.editPhase
        || document.querySelector(".split-stack")?.getAttribute("data-edit-phase")
        || "";
      const last = host.__phaseMarks.at(-1);
      if (!last || last.phase !== phase) host.__phaseMarks.push({ phase, at: performance.now() });
    };
    host.__phaseObs?.disconnect();
    host.__phaseObs = new MutationObserver(mark);
    host.__phaseObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-edit-phase"] });
    const stack = document.querySelector(".split-stack");
    if (stack) host.__phaseObs.observe(stack, { attributes: true, attributeFilter: ["data-edit-phase", "class"] });
    mark();
  });
}

async function readEditPhases(page: Page) {
  return page.evaluate(() => {
    const host = window as unknown as { __phaseMarks: { phase: string; at: number }[]; __phaseObs?: MutationObserver };
    host.__phaseObs?.disconnect();
    return host.__phaseMarks;
  });
}

function phaseSpan(marks: { phase: string; at: number }[], phase: string, next: string) {
  const start = marks.find((mark) => mark.phase === phase)?.at ?? 0;
  const end = marks.find((mark) => mark.phase === next)?.at ?? 0;
  return end - start;
}

async function openTuneSpeeds(page: Page) {
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator(".reel-tune-dock")).toHaveAttribute("data-clear", "true", { timeout: 8000 });
  await page.locator(".reel-tune-toggle").evaluate((button) => (button as HTMLButtonElement).click());
  await expect(page.locator(".reel-tune-topbar-title")).toHaveText("Tune");
  const speeds = page.getByRole("button", { name: "Edit Mode Speeds" });
  await expect(speeds).toHaveAttribute("aria-expanded", "false");
  await speeds.click();
  await expect(speeds).toHaveAttribute("aria-expanded", "true");
}

test("Edit Mode Speeds sliders persist and drive climb, tuck, save, cancel, and pull", async ({ page }) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 412, height: 915 });
  await seedStack(page, [
    { id: "line-gold-1", symbol: "XAU", mark: "Au", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Gold 1 oz" },
    { id: "line-silver-1", symbol: "XAG", mark: "Ag", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Silver 1 oz" },
    { id: "line-plat-1", symbol: "XPT", mark: "Pt", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Plat 1 oz" },
    { id: "line-pall-1", symbol: "XPD", mark: "Pd", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Pall 1 oz" },
  ]);
  await page.goto("/");
  await page.locator(".stack-swipe").nth(3).waitFor();
  await openTuneSpeeds(page);
  const climb = page.getByRole("slider", { name: "Card-to-card climb speed" });
  const machine = page.getByRole("slider", { name: "Machine suck-up and push-out speed" });
  await expect(climb).toHaveAttribute("min", "100");
  await expect(climb).toHaveAttribute("max", "2500");
  await expect(machine).toHaveAttribute("min", "100");
  await expect(machine).toHaveAttribute("max", "2500");
  await expect(climb).toHaveValue("425");
  await expect(machine).toHaveValue("1500");
  await expect(page.locator("#reel-tune-speeds")).toContainText("425 ms");
  await expect(page.locator("#reel-tune-speeds")).toContainText("1500 ms");

  await climb.fill("200");
  await machine.fill("400");
  await expect(page.locator("#reel-tune-speeds")).toContainText("200 ms");
  await expect(page.locator("#reel-tune-speeds")).toContainText("400 ms");
  await page.reload();
  await page.locator(".stack-swipe").nth(3).waitFor();
  await openTuneSpeeds(page);
  await expect(page.getByRole("slider", { name: "Card-to-card climb speed" })).toHaveValue("200");
  await expect(page.getByRole("slider", { name: "Machine suck-up and push-out speed" })).toHaveValue("400");

  await page.getByRole("button", { name: "Close" }).click();
  const silver = page.locator('[data-swipe-id="line-silver-1"]');
  await swipeEdit(page, silver);
  await watchEditPhases(page);
  await silver.getByRole("button", { name: "Edit Silver 1 oz" }).click();
  const tuckVar = await page.locator(".split-stack").evaluate((node) => getComputedStyle(node).getPropertyValue("--feed-tuck-ms").trim());
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  expect(tuckVar, tuckVar).toBe("400ms");
  const silverMarks = await readEditPhases(page);
  expect(await page.locator(".split-stack").evaluate((node) => getComputedStyle(node).getPropertyValue("--feed-climb-ms").trim())).toBe("200ms");
  expect(await page.locator(".split-stack").evaluate((node) => getComputedStyle(node).getPropertyValue("--feed-tuck-ms").trim())).toBe("400ms");
  expect(silverMarks.some((mark) => mark.phase === "tuck"), JSON.stringify(silverMarks)).toBe(true);
  const tuckSpan = phaseSpan(silverMarks, "tuck", "editing");
  if (tuckSpan > 40) {
    expect(tuckSpan, JSON.stringify(silverMarks)).toBeGreaterThan(250);
    expect(tuckSpan, JSON.stringify(silverMarks)).toBeLessThan(1400);
  }

  await watchEditPhases(page);
  await page.getByRole("button", { name: "Cancel edit" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 8000 });
  const cancelMarks = await readEditPhases(page);
  expect(cancelMarks.some((mark) => mark.phase === "canceling"), JSON.stringify(cancelMarks)).toBe(true);
  expect(await page.locator(".split-stack").evaluate((node) => getComputedStyle(node).getPropertyValue("--feed-exit-ms").trim())).toBe("400ms");
  expect(phaseSpan(cancelMarks, "canceling", "idle"), JSON.stringify(cancelMarks)).toBeGreaterThan(250);
  expect(phaseSpan(cancelMarks, "canceling", "idle"), JSON.stringify(cancelMarks)).toBeLessThan(1800);

  const pall = page.locator('[data-swipe-id="line-pall-1"]');
  await swipeEdit(page, pall);
  const pallClimbStarted = Date.now();
  await pall.getByRole("button", { name: "Edit Pall 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveClass(/is-reordering/);
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle");
  await expect(page.locator(".stack-swipe").first()).toHaveAttribute("data-swipe-id", "line-pall-1", { timeout: 20000 });
  await expect(page.locator(".split-stack")).not.toHaveClass(/is-reordering/);
  expect(Date.now() - pallClimbStarted).toBeGreaterThan(400);
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  const ball = page.locator(".pull-ball");
  await ball.scrollIntoViewIfNeeded();
  await ball.focus();
  await watchEditPhases(page);
  await page.keyboard.press("Enter");
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  const saveMarks = await readEditPhases(page);
  expect(saveMarks.some((mark) => mark.phase === "saving"), JSON.stringify(saveMarks)).toBe(true);
  expect(await page.locator(".split-stack").evaluate((node) => getComputedStyle(node).getPropertyValue("--feed-exit-ms").trim())).toBe("400ms");
  expect(phaseSpan(saveMarks, "saving", "idle"), JSON.stringify(saveMarks)).toBeGreaterThan(250);
  expect(phaseSpan(saveMarks, "saving", "idle"), JSON.stringify(saveMarks)).toBeLessThan(2500);

  await ball.scrollIntoViewIfNeeded();
  await ball.focus();
  await page.evaluate(() => {
    const host = window as unknown as { __arriveAt: number; __arriveDone: number; __arriveObs?: MutationObserver };
    host.__arriveAt = 0;
    host.__arriveDone = 0;
    const stack = document.querySelector(".split-stack");
    const mark = () => {
      const arriving = stack?.classList.contains("is-arriving") ?? false;
      if (arriving && host.__arriveAt === 0) host.__arriveAt = performance.now();
      if (!arriving && host.__arriveAt > 0 && host.__arriveDone === 0) host.__arriveDone = performance.now();
    };
    host.__arriveObs?.disconnect();
    host.__arriveObs = new MutationObserver(mark);
    if (stack) host.__arriveObs.observe(stack, { attributes: true, attributeFilter: ["class"] });
  });
  await page.keyboard.press("Enter");
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __arriveDone: number }).__arriveDone), { timeout: 20000 }).toBeGreaterThan(0);
  const arrive = await page.evaluate(() => {
    const host = window as unknown as { __arriveAt: number; __arriveDone: number; __arriveObs?: MutationObserver };
    host.__arriveObs?.disconnect();
    return { ms: host.__arriveDone - host.__arriveAt, lower: getComputedStyle(document.querySelector(".split-stack")!).getPropertyValue("--stack-lower-ms").trim() };
  });
  expect(arrive.lower).toBe("400ms");
  expect(arrive.ms).toBeGreaterThan(250);
  expect(arrive.ms).toBeLessThan(2000);

  await openTuneSpeeds(page);
  await page.getByRole("button", { name: "Reset speeds" }).click();
  await expect(page.getByRole("slider", { name: "Card-to-card climb speed" })).toHaveValue("425");
  await expect(page.getByRole("slider", { name: "Machine suck-up and push-out speed" })).toHaveValue("1500");
});

test("SAVE ball sits above the Pack-Ice reel glow", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  await expect(page.locator(".pull-ball")).toHaveAttribute("data-save", "true");
  await page.locator(".pull-ball").scrollIntoViewIfNeeded();
  const hit = await page.locator(".pull-ball").evaluate((ball) => {
    const box = ball.getBoundingClientRect();
    const handle = document.querySelector(".pull-handle");
    const stage = document.querySelector(".reel-stage");
    const reel = [...document.querySelectorAll(".reel-viewport")].at(-1);
    const reelRight = reel instanceof HTMLElement ? reel.getBoundingClientRect().right : box.left;
    const x = Math.max(box.left + box.width * 0.22, reelRight + 3);
    const y = box.bottom - box.height * 0.18;
    const top = document.elementFromPoint(x, y);
    return {
      handleZ: handle instanceof HTMLElement ? Number(getComputedStyle(handle).zIndex) : 0,
      glowZ: stage instanceof HTMLElement ? Number(getComputedStyle(stage, "::before").zIndex) : 0,
      glowEvents: stage instanceof HTMLElement ? getComputedStyle(stage, "::before").pointerEvents : "",
      onBall: Boolean(top?.closest(".pull-ball, .pull-ball-hit, .pull-handle, .pull-rig")),
      hit: top instanceof Element ? `${top.tagName}.${top.className}` : "none",
    };
  });
  expect(hit.handleZ).toBeGreaterThan(hit.glowZ);
  expect(hit.glowEvents).toBe("none");
  expect(hit.onBall, JSON.stringify(hit)).toBe(true);
});

async function setMachineSpeed(page: Page, ms: number) {
  await page.addInitScript((value) => {
    localStorage.setItem("bull-lion.edit-speeds.v1", JSON.stringify({ v: 1, values: { climbMs: 425, machineMs: value } }));
  }, ms);
}

test("slow machine suck-up travels upward on card #1 and card #2 without a frame-1 snap", async ({ page }) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 412, height: 915 });
  await setMachineSpeed(page, 2200);
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").nth(1).waitFor();

  async function tuckTravel(id: string, editName: string) {
    const card = page.locator(`[data-swipe-id="${id}"]`);
    await swipeEdit(page, card);
    await page.evaluate(() => {
      const host = window as unknown as { __tuckSamples: { phase: string; top: number; rowsTop: number }[]; __tuckStop?: boolean };
      host.__tuckSamples = [];
      host.__tuckStop = false;
      const read = () => {
        const phase = document.querySelector(".split-stack")?.getAttribute("data-edit-phase") ?? "";
        const win = document.querySelector(".stack-swipe.is-feed .stack-swipe-window");
        const rows = document.querySelector(".split-rows");
        if (!(win instanceof HTMLElement) || !(rows instanceof HTMLElement)) return;
        host.__tuckSamples.push({ phase, top: win.getBoundingClientRect().top, rowsTop: rows.getBoundingClientRect().top });
      };
      const tick = () => {
        if (host.__tuckStop) return;
        read();
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await card.getByRole("button", { name: editName }).click();
    await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 30000 });
    const samples = await page.evaluate(() => {
      const host = window as unknown as { __tuckSamples: { phase: string; top: number; rowsTop: number }[]; __tuckStop?: boolean };
      host.__tuckStop = true;
      return host.__tuckSamples;
    });
    const tuckMs = await page.locator(".split-stack").evaluate((node) => Number.parseFloat(getComputedStyle(node).getPropertyValue("--feed-tuck-ms")));
    expect(tuckMs).toBe(2200);
    const tuck = samples.filter((sample) => sample.phase === "tuck");
    expect(tuck.length).toBeGreaterThanOrEqual(6);
    const start = tuck[0]!;
    const end = tuck[tuck.length - 1]!;
    expect(start.top - end.top).toBeGreaterThan(40);
    expect(Math.abs(tuck[1]!.top - start.top)).toBeLessThan(24);
    for (let index = 1; index < tuck.length; index += 1) {
      expect(tuck[index]!.top).toBeLessThanOrEqual(tuck[index - 1]!.top + 1.5);
    }
    const distinct = new Set(tuck.map((sample) => Math.round(sample.top)));
    expect(distinct.size).toBeGreaterThanOrEqual(4);
    if (id !== "line-gold-1") {
      const tuckRows = tuck.map((sample) => sample.rowsTop);
      expect(Math.max(...tuckRows) - Math.min(...tuckRows)).toBeLessThan(2);
    }
    await page.locator(".stack-swipe.is-feed .stack-swipe-edit, .split-edit-well .stack-swipe-edit").first().click();
    await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  }

  await tuckTravel("line-gold-1", "Edit Gold 1 oz");
  await tuckTravel("line-silver-1", "Edit Silver 1 oz");
});

test("Edit Mode syncs the Purity dial, restores it on Cancel, and SAVE keeps a new purity", async ({ page }) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 412, height: 915 });
  await seedStack(page, [
    { id: "line-gold-1", symbol: "XAU", mark: "Au", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Gold 1 oz", purity: 0.75 },
    { id: "line-silver-1", symbol: "XAG", mark: "Ag", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Silver 1 oz", purity: 0.925 },
  ]);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity", "24k");
  const restGlow = await page.locator('.mk-unit[data-unit="purity"] .mk-pane').first().evaluate((node) => getComputedStyle(node, "::after").opacity);
  expect(restGlow).toBe("0");

  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity", "18k");
  await expect(page.locator("[data-desc-board]")).toHaveAttribute("data-desc-purity", "18K");
  const editGlow = await page.locator('.mk-unit[data-unit="purity"] .mk-pane').first().evaluate((node) => getComputedStyle(node, "::after").boxShadow);
  expect(editGlow).toMatch(/125,\s*211,\s*252/);
  const meltBefore = await page.locator(".melt-figure").innerText();

  const knob = page.getByRole("button", { name: "Purity knob" });
  await knob.scrollIntoViewIfNeeded();
  await knob.focus();
  await knob.press("ArrowDown");
  await expect(page.locator(".melt-controls")).not.toHaveAttribute("data-purity", "18k");
  const live = await page.locator(".melt-controls").getAttribute("data-purity");
  expect(live).toBeTruthy();
  await expect(page.locator("[data-desc-board]")).toHaveAttribute("data-desc-purity", (live ?? "").toUpperCase());
  await expect.poll(async () => page.locator(".melt-figure").innerText()).not.toBe(meltBefore);

  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity", "24k");
  const canceled = await page.evaluate(() => JSON.parse(localStorage.getItem("bull-lion-stack") ?? "[]"));
  expect(canceled[0].purity).toBe(0.75);

  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity", "18k");
  await knob.focus();
  await knob.press("ArrowDown");
  await expect(page.locator(".melt-controls")).not.toHaveAttribute("data-purity", "18k");
  const savedLabel = await page.locator(".melt-controls").getAttribute("data-purity");
  const ball = page.locator(".pull-ball");
  await ball.scrollIntoViewIfNeeded();
  await ball.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("bull-lion-stack") ?? "[]"));
  expect(saved[0].purity).not.toBe(0.75);
  expect(savedLabel).toBeTruthy();
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity", savedLabel ?? "");
});

test("cross-metal Cancel keeps the Purity dial, description, and melt on the same purity", async ({ page }) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 412, height: 915 });
  await seedStack(page, [
    { id: "line-gold-1", symbol: "XAU", mark: "Au", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Gold 1 oz", purity: 1 },
    { id: "line-silver-1", symbol: "XAG", mark: "Ag", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Silver 1 oz", purity: 0.925 },
  ]);
  await page.goto("/");
  await page.locator(".stack-swipe").nth(1).waitFor();
  const purity = page.getByRole("button", { name: "Purity knob" });
  await purity.focus();
  await purity.press("ArrowDown");
  await purity.press("ArrowDown");
  await purity.press("ArrowDown");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity", "14k");

  const silver = page.locator('[data-swipe-id="line-silver-1"]');
  await swipeEdit(page, silver);
  await silver.getByRole("button", { name: "Edit Silver 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity", ".925");
  await page.locator(".split-edit-well.is-wait-well .stack-swipe-edit").click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });

  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity", ".999");
  await expect(page.locator("[data-desc-board]")).toHaveAttribute("data-desc-purity", "999");
  const matched = await page.evaluate(() => {
    const controls = document.querySelector(".melt-controls");
    const board = document.querySelector("[data-desc-board]");
    const faces = [...(board?.querySelectorAll('[data-locked="purity"] .flap-top span') ?? [])].map((node) => node.textContent || "").join("");
    return {
      dial: controls?.getAttribute("data-purity") ?? "",
      board: board?.getAttribute("data-desc-purity") ?? "",
      faces,
      melt: document.querySelector(".melt-wheels")?.getAttribute("data-value") ?? "",
    };
  });
  expect(matched.dial).toBe(".999");
  expect(matched.board).toBe("999");
  expect(matched.faces).toBe("999");
  expect(matched.board).not.toBe("400");
  const prices = await page.evaluate(async () => {
    const response = await fetch("/api/prices", { cache: "no-store" });
    return response.json();
  });
  const silverPrice = prices.metals.find((metal: { symbol: string; usdPerTroyOz: number }) => metal.symbol === "XAG")?.usdPerTroyOz;
  expect(silverPrice).toBeGreaterThan(0);
  const expectedMelt = silverPrice * 1;
  const shownMelt = Number(matched.melt.replace(/[^0-9.]/g, ""));
  expect(shownMelt, matched.melt).toBeGreaterThan(0);
  expect(Math.abs(shownMelt - expectedMelt), `${matched.melt} vs ${expectedMelt}`).toBeLessThan(1);

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("bull-lion-stack") ?? "[]"));
  const silverCard = stored.find((line: { id: string }) => line.id === "line-silver-1");
  expect(silverCard.purity).toBe(0.925);
  const restGlow = await page.locator('.mk-unit[data-unit="purity"] .mk-pane').first().evaluate((node) => getComputedStyle(node, "::after").opacity);
  expect(restGlow).toBe("0");
});

for (const view of [
  { width: 412, height: 915 },
  { width: 320, height: 640 },
]) {
  test(`Save and Cancel settle into idle without moving My Stack cards at ${view.width}x${view.height}`, async ({ page }) => {
    test.setTimeout(180000);
    await page.setViewportSize(view);
    await seedStack(page);
    await page.goto("/");
    await page.locator(".stack-swipe").nth(1).waitFor();

    async function settleTops(label: string) {
      await page.evaluate(() => {
        const host = window as unknown as { __idleTops: { phase: string; tops: number[] }[]; __idleStop?: boolean };
        host.__idleTops = [];
        host.__idleStop = false;
        const tick = () => {
          if (host.__idleStop) return;
          const phase = document.querySelector(".split-stack")?.getAttribute("data-edit-phase") ?? "";
          const tops = [...document.querySelectorAll(".stack-swipe")].map((node) => node.getBoundingClientRect().top);
          host.__idleTops.push({ phase, tops });
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
      await page.waitForTimeout(240);
      const samples = await page.evaluate(() => {
        const host = window as unknown as { __idleTops: { phase: string; tops: number[] }[]; __idleStop?: boolean };
        host.__idleStop = true;
        return host.__idleTops;
      });
      const idleAt = samples.findIndex((sample) => sample.phase === "idle");
      expect(idleAt, label).toBeGreaterThan(0);
      const before = samples[idleAt - 1]!;
      expect(before.phase, label).not.toBe("idle");
      const deltas = samples.slice(idleAt).flatMap((sample) => sample.tops.map((top, index) => Math.abs(top - (before.tops[index] ?? top))));
      const worst = Math.max(0, ...deltas);
      expect(worst, `${label} ${JSON.stringify({ before: before.tops, idle: samples[idleAt]?.tops, worst })}`).toBeLessThanOrEqual(0.5);
      return worst;
    }

    const gold = page.locator('[data-swipe-id="line-gold-1"]');
    await swipeEdit(page, gold);
    await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
    await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
    await page.locator(".stack-swipe.is-wait-well .stack-swipe-edit").click();
    const card1Cancel = await settleTops("card 1 cancel");

    await swipeEdit(page, gold);
    await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
    await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
    const ball = page.locator(".pull-ball");
    await ball.scrollIntoViewIfNeeded();
    await ball.focus();
    await page.keyboard.press("Enter");
    const card1Save = await settleTops("card 1 save");

    const silver = page.locator('[data-swipe-id="line-silver-1"]');
    await page.locator(".split-stack").scrollIntoViewIfNeeded();
    await swipeEdit(page, silver);
    await silver.getByRole("button", { name: "Edit Silver 1 oz" }).click();
    await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
    await page.locator(".split-edit-well.is-wait-well .stack-swipe-edit").click();
    const card2Cancel = await settleTops("card 2 cancel");

    await page.locator(".split-stack").scrollIntoViewIfNeeded();
    const silverAgain = page.locator('[data-swipe-id="line-silver-1"]');
    await swipeEdit(page, silverAgain);
    await silverAgain.getByRole("button", { name: "Edit Silver 1 oz" }).click();
    await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
    await ball.scrollIntoViewIfNeeded();
    await ball.focus();
    await page.keyboard.press("Enter");
    const card2Save = await settleTops("card 2 save");

    expect([card1Cancel, card1Save, card2Cancel, card2Save].every((delta) => delta <= 0.5)).toBe(true);
  });
}

for (const view of [
  { width: 412, height: 915 },
  { width: 320, height: 640 },
]) {
  test(`card #5 climb closes the gap and sucks up like card #1 at ${view.width}x${view.height}`, async ({ page }) => {
    test.setTimeout(180000);
    await page.setViewportSize(view);
    await page.addInitScript(() => localStorage.removeItem("bull-lion.edit-speeds.v1"));
    await seedStack(page, [
      { id: "line-gold-1", symbol: "XAU", mark: "Au", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Gold 1 oz" },
      { id: "line-silver-1", symbol: "XAG", mark: "Ag", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Silver 1 oz" },
      { id: "line-plat-1", symbol: "XPT", mark: "Pt", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Plat 1 oz" },
      { id: "line-pall-1", symbol: "XPD", mark: "Pd", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Pall 1 oz" },
      { id: "line-copper-1", symbol: "HG", mark: "Cu", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Copper 1 oz" },
      { id: "line-gold-2", symbol: "XAU", mark: "Au", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Gold 2 oz" },
    ]);
    await page.goto("/");
    await page.locator(".stack-swipe").nth(4).waitFor();

    async function climbSample(id: string, editName: string) {
      const card = page.locator(`[data-swipe-id="${id}"]`);
      await card.scrollIntoViewIfNeeded();
      await swipeEdit(page, card);
      await page.evaluate((cardId) => {
        const host = window as unknown as { __climb: { phase: string; reordering: boolean; readable: boolean; hole: boolean; gap: number; top: number; visible: boolean; icy: boolean; dockHit: string; belowMoved: number; emptyBand: number }[]; __climbStop?: boolean };
        host.__climb = [];
        host.__climbStop = false;
        const restTops = [...document.querySelectorAll(".stack-swipe")].map((node) => {
          const restFace = node.querySelector(".stack-swipe-window");
          return restFace instanceof HTMLElement ? restFace.getBoundingClientRect().top : 0;
        });
        const tick = () => {
          if (host.__climbStop) return;
          const phase = document.querySelector(".split-stack")?.getAttribute("data-edit-phase") ?? "";
          const reordering = document.querySelector(".split-stack")?.classList.contains("is-reordering") ?? false;
          const hole = Boolean(document.querySelector(".stack-swipe.is-hole"));
          const readable = [...document.querySelectorAll(".stack-swipe")].every((node) => ((node.querySelector(".stack-swipe-window")?.textContent || "").replace(/\s+/g, "")).length > 2);
          const climber = document.querySelector(`[data-swipe-id="${cardId}"]`);
          const face = climber?.querySelector(".stack-swipe-window");
          const climberBox = face instanceof HTMLElement ? face.getBoundingClientRect() : null;
          const next = climber?.nextElementSibling?.querySelector(".stack-swipe-window");
          const nextBox = next instanceof HTMLElement ? next.getBoundingClientRect() : null;
          const gap = climberBox && nextBox ? nextBox.top - climberBox.bottom : 0;
          const cards = [...document.querySelectorAll(".stack-swipe")];
          const fromIndex = cards.findIndex((node) => node.getAttribute("data-swipe-id") === cardId);
          let belowMoved = 0;
          for (let index = fromIndex + 1; index < cards.length; index += 1) {
            const belowFace = cards[index]?.querySelector(".stack-swipe-window");
            const top = belowFace instanceof HTMLElement ? belowFace.getBoundingClientRect().top : 0;
            belowMoved = Math.max(belowMoved, Math.abs(top - (restTops[index] ?? top)));
          }
          const drawn: { top: number; bottom: number }[] = [];
          for (const node of cards) {
            const windowFace = node.querySelector(".stack-swipe-window");
            if (windowFace instanceof HTMLElement) {
              const box = windowFace.getBoundingClientRect();
              drawn.push({ top: box.top, bottom: box.bottom });
            }
          }
          drawn.sort((a, b) => a.top - b.top);
          let emptyBand = 0;
          let cursor = drawn[0]?.bottom ?? 0;
          for (const box of drawn.slice(1)) {
            if (box.top > cursor) emptyBand = Math.max(emptyBand, box.top - cursor);
            cursor = Math.max(cursor, box.bottom);
          }
          let icy = false;
          if (climberBox && nextBox && gap > 1) {
            const x = climberBox.left + climberBox.width / 2;
            const y = (climberBox.bottom + nextBox.top) / 2;
            const hit = document.elementFromPoint(x, y);
            icy = Boolean(hit?.closest(".mock-slot, .qz"));
          }
          let dockHit = "";
          if (phase === "dock" && climberBox) {
            const hit = document.elementFromPoint(climberBox.left + climberBox.width / 2, climberBox.top + climberBox.height / 2);
            dockHit = hit?.closest("[data-swipe-id]")?.getAttribute("data-swipe-id") ?? "";
          }
          host.__climb.push({
            phase,
            reordering,
            readable,
            hole,
            gap,
            top: climberBox?.top ?? 0,
            visible: Boolean(climberBox && climberBox.height > 20 && getComputedStyle(climber as HTMLElement).opacity !== "0"),
            icy,
            dockHit,
            belowMoved,
            emptyBand,
          });
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }, id);
      const restGap = await page.evaluate(() => {
        const faces = [...document.querySelectorAll(".stack-swipe-window")].map((node) => node.getBoundingClientRect());
        return faces[1]!.top - faces[0]!.bottom;
      });
      await card.getByRole("button", { name: editName }).click();
      if (id === "line-copper-1") {
        await expect(page.locator(".split-stack")).toHaveClass(/is-reordering/, { timeout: 10000 });
        await page.waitForTimeout(500);
        const band = await page.evaluate(() => {
          const copper = document.querySelector('[data-swipe-id="line-copper-1"] .stack-swipe-window')!.getBoundingClientRect();
          const next = document.querySelector('[data-swipe-id="line-gold-2"] .stack-swipe-window')!.getBoundingClientRect();
          const readable = [...document.querySelectorAll(".stack-swipe")].every((node) => ((node.querySelector(".stack-swipe-window")?.textContent || "").replace(/\s+/g, "")).length > 2);
          return { x: copper.left + 24, y: copper.bottom, width: copper.width - 48, height: Math.max(1, next.top - copper.bottom), hole: Boolean(document.querySelector(".stack-swipe.is-hole")), readable };
        });
        expect(band.readable).toBe(true);
        if (!band.hole) {
          const shot = await page.screenshot({ clip: band });
          expect(icyPixelsInClimbGap(shot)).toBe(0);
        }
      }
      await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 30000 });
      const samples = await page.evaluate(() => {
        const host = window as unknown as { __climb: { phase: string; reordering: boolean; readable: boolean; hole: boolean; gap: number; top: number; visible: boolean; icy: boolean; dockHit: string; belowMoved: number; emptyBand: number }[]; __climbStop?: boolean };
        host.__climbStop = true;
        return host.__climb;
      });
      const climbing = samples.filter((sample) => sample.reordering && sample.phase === "idle");
      if (id === "line-copper-1") {
        expect(climbing.length).toBeGreaterThan(4);
        for (const sample of climbing) {
          expect(sample.belowMoved, JSON.stringify(sample)).toBeLessThanOrEqual(1);
          expect(sample.readable, JSON.stringify(sample)).toBe(true);
          if (!sample.hole) {
            expect(sample.emptyBand, JSON.stringify({ sample, restGap })).toBeLessThanOrEqual(Math.max(restGap + 2, 56));
            expect(sample.icy, JSON.stringify(sample)).toBe(false);
          }
        }
        const docked = samples.filter((sample) => sample.phase === "dock");
        expect(docked.length).toBeGreaterThan(0);
        expect(docked.some((sample) => sample.dockHit === "line-copper-1")).toBe(true);
      }
      const tuck = samples.filter((sample) => sample.phase === "tuck");
      expect(tuck.length).toBeGreaterThanOrEqual(4);
      expect(tuck.some((sample) => sample.visible)).toBe(true);
      const tuckMs = await page.locator(".split-stack").evaluate((node) => Number.parseFloat(getComputedStyle(node).getPropertyValue("--feed-tuck-ms")));
      return { tuckMs, tuckFrames: tuck.length };
    }

    const card1 = await climbSample("line-gold-1", "Edit Gold 1 oz");
    await page.locator(".stack-swipe.is-wait-well .stack-swipe-edit").click();
    await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
    const card5 = await climbSample("line-copper-1", "Edit Copper 1 oz");
    expect(card5.tuckMs).toBe(card1.tuckMs);
    expect(card5.tuckFrames).toBeGreaterThanOrEqual(4);
  });

  test(`save commits at the lever execution point and the Pack-Ice glow fades before the reels stop at ${view.width}x${view.height}`, async ({ page }) => {
    test.setTimeout(180000);
    await page.setViewportSize(view);
    await page.addInitScript(() => localStorage.removeItem("bull-lion.edit-speeds.v1"));
    await seedStack(page);
    await page.goto("/");
    await page.locator(".stack-swipe").first().waitFor();
    const gold = page.locator('[data-swipe-id="line-gold-1"]');
    await swipeEdit(page, gold);
    await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
    await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
    await page.locator("[data-desc-board] .desc-board-trough").click();
    await page.locator(".desc-board-key").focus();
    await page.keyboard.type("EA");
    await page.evaluate(() => {
      const host = window as unknown as { __saveWatch: { saved: boolean; spinning: boolean; glow: number }[]; __saveStop?: boolean };
      host.__saveWatch = [];
      host.__saveStop = false;
      const tick = () => {
        if (host.__saveStop) return;
        const stored = localStorage.getItem("bull-lion-stack") ?? "";
        const glow = document.querySelector(".reel-stage");
          host.__saveWatch.push({
          saved: stored.includes("EA") || stored.toUpperCase().includes("EA"),
          spinning: [...document.querySelectorAll(".reel-column")].some((node) => node.getAttribute("data-moving") === "true"),
          glow: glow instanceof HTMLElement ? Number(getComputedStyle(glow, "::before").opacity) : 1,
        });
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const ball = page.locator(".pull-ball");
    await ball.scrollIntoViewIfNeeded();
    await ball.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
    const samples = await page.evaluate(() => {
      const host = window as unknown as { __saveWatch: { saved: boolean; spinning: boolean; glow: number }[]; __saveStop?: boolean };
      host.__saveStop = true;
      return host.__saveWatch;
    });
    const savedAt = samples.findIndex((sample) => sample.saved);
    expect(savedAt).toBeGreaterThanOrEqual(0);
    expect(samples[savedAt]?.spinning).toBe(true);
    const glowSteps = samples.map((sample) => sample.glow);
    const fading = glowSteps.some((value, index) => index > 0 && value < glowSteps[index - 1]! - 0.02 && value > 0.02);
    expect(fading, JSON.stringify(glowSteps.filter((_, index) => index % 4 === 0).slice(0, 40))).toBe(true);
    const zeroAt = glowSteps.findIndex((value) => value <= 0.02);
    expect(zeroAt).toBeGreaterThan(0);
    expect(samples[Math.max(0, zeroAt - 1)]?.spinning || samples[zeroAt]?.spinning).toBe(true);
    expect(zeroAt - savedAt).toBeLessThan(180);
  });
}

const CLIMB_STACK = [
  { id: "line-cu-1", symbol: "HG", mark: "Cu", weightLabel: "1/4 oz", grams: 7.7758692, qty: 20, description: "Copper 1/4 oz" },
  { id: "line-au-9", symbol: "XAU", mark: "Au", weightLabel: "9 oz", grams: 279.9312912, qty: 300, description: "Gold 9 oz" },
  { id: "line-ag-1", symbol: "XAG", mark: "Ag", weightLabel: "1 kg", grams: 1000, qty: 25, description: "Silver 1 kg" },
  { id: "line-tth", symbol: "XAU", mark: "Au", weightLabel: "9 oz", grams: 279.9312912, qty: 500, description: "Gold 9 oz TTH" },
  { id: "line-au-5", symbol: "XAU", mark: "Au", weightLabel: "5 oz", grams: 155.517384, qty: 5, description: "Gold 5 oz" },
  { id: "line-au-1", symbol: "XAU", mark: "Au", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Gold 1 oz" },
];

for (const view of [
  { width: 412, height: 915 },
  { width: 320, height: 640 },
]) {
  test(`only the edited card climbs and cards below stay put at ${view.width}x${view.height}`, async ({ page }) => {
    test.setTimeout(360000);
    await page.setViewportSize(view);
    await page.addInitScript(() => localStorage.removeItem("bull-lion.edit-speeds.v1"));
    await seedStack(page, CLIMB_STACK);
    await page.goto("/");
    await page.locator(".stack-swipe").nth(5).waitFor();

    async function climbAlone(id: string, editName: string) {
      await page.goto("/");
      await page.locator(".stack-swipe").nth(5).waitFor();
      const card = page.locator(`[data-swipe-id="${id}"]`);
      await card.scrollIntoViewIfNeeded();
      await swipeEdit(page, card);
      await page.locator(".split-stack").evaluate((node) => {
        const stack = node.getBoundingClientRect();
        const delta = stack.top - 8;
        window.scrollBy(0, delta);
        const last = document.querySelector(".stack-swipe:last-of-type");
        if (last instanceof HTMLElement && last.getBoundingClientRect().bottom > window.innerHeight - 4) {
          window.scrollBy(0, last.getBoundingClientRect().bottom - window.innerHeight + 8);
        }
      });
      const order = await page.evaluate(() => [...document.querySelectorAll(".stack-swipe")].map((node) => node.getAttribute("data-swipe-id") ?? ""));
      const fromIndex = order.indexOf(id);
      const below = order.slice(fromIndex + 1);
      const rest = await page.evaluate((ids) => {
        const boxes: Record<string, { top: number; left: number; width: number; height: number; linkTop: number; linkBottom: number; linkHeight: number }> = {};
        for (const swipeId of ids) {
          const face = document.querySelector(`[data-swipe-id="${swipeId}"] .stack-swipe-window`);
          const link = document.querySelector(`[data-swipe-id="${swipeId}"] .mock-link`);
          const box = face instanceof HTMLElement ? face.getBoundingClientRect() : null;
          const linkBox = link instanceof HTMLElement ? link.getBoundingClientRect() : null;
          boxes[swipeId] = {
            top: box?.top ?? 0,
            left: box?.left ?? 0,
            width: box?.width ?? 0,
            height: box?.height ?? 0,
            linkTop: linkBox?.top ?? 0,
            linkBottom: linkBox?.bottom ?? 0,
            linkHeight: linkBox?.height ?? 0,
          };
        }
        return boxes;
      }, order);

      const client = await page.context().newCDPSession(page);
      const frames: Buffer[] = [];
      client.on("Page.screencastFrame", (event) => {
        frames.push(Buffer.from(event.data, "base64"));
        void client.send("Page.screencastFrameAck", { sessionId: event.sessionId });
      });
      await client.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
      await expect.poll(() => frames.length).toBeGreaterThan(0);
      await card.getByRole("button", { name: editName }).click();
      await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 30000 });
      await client.send("Page.stopScreencast");
      await client.detach();
      expect(frames.length, `${id} screencast`).toBeGreaterThan(8);

      const images = frames.map((png) => decodeClimbPng(png));
      const scaleX = images[0]!.width / view.width;
      const scaleY = images[0]!.height / view.height;
      const templates = below.map((belowId) => {
        const box = rest[belowId]!;
        const crop = {
          x: Math.round((box.left + 16) * scaleX),
          y: Math.round(box.top * scaleY),
          width: Math.max(8, Math.round((box.width - 32) * scaleX)),
          height: Math.max(8, Math.round(Math.min(28, box.height) * scaleY)),
        };
        expect(crop.y, `${id} ${belowId} rest visible`).toBeGreaterThan(0);
        expect(crop.y + crop.height, `${id} ${belowId} rest in frame`).toBeLessThan(images[0]!.height);
        const restHit = matchClimbTemplateY(images[0]!, cropClimbTemplate(images[0]!, crop), crop.x, crop.y, crop.y);
        expect(restHit.score, `${id} ${belowId} rest match ${restHit.score}`).toBeLessThan(8);
        return { id: belowId, crop, templ: cropClimbTemplate(images[0]!, crop), restY: crop.y };
      });

      const stackTop = Math.round(Math.min(...order.map((swipeId) => rest[swipeId]!.top)) * scaleY);
      const stackBottom = Math.round(Math.max(...order.map((swipeId) => rest[swipeId]!.top + rest[swipeId]!.height)) * scaleY);
      const stackLeft = Math.round((rest[order[0]!]!.left + 20) * scaleX);
      const stackWidth = Math.round((rest[order[0]!]!.width - 40) * scaleX);
      const stackIcy = (png: Buffer) => icyPixelsInClimbGap(png, {
        x: stackLeft,
        y: stackTop,
        width: stackWidth,
        height: Math.max(1, stackBottom - stackTop),
      });

      const climbFrames: { index: number; belowY: Record<string, number> }[] = [];
      let dockStarted = false;
      let climbOpen = false;
      for (let index = 1; index < images.length; index += 1) {
        const img = images[index]!;
        const icy = stackIcy(frames[index]!);
        if (!climbOpen) {
          if (icy === 0) {
            climbOpen = true;
            // The open swipe raises the card, so the rest crop is a few pixels off
            // once the swipe closes. Rebase the below-card templates on that closed frame.
            for (const item of templates) {
              const closed = matchClimbTemplateY(img, item.templ, item.crop.x, Math.max(0, item.restY - 8), Math.min(img.height - item.templ.height - 1, item.restY + 24));
              item.restY = closed.y;
              item.templ = cropClimbTemplate(img, { ...item.crop, y: closed.y });
            }
          } else continue;
        } else if (icy > 8 && climbFrames.length > 2) {
          // Dock only after the swipe has closed and the reorder climb has frames.
          // The open swipe's blue quill tab is icy and is not the dock.
          dockStarted = true;
          break;
        }
        const belowY: Record<string, number> = {};
        let moved = false;
        for (const item of templates) {
          const hit = matchClimbTemplateY(img, item.templ, item.crop.x, Math.max(0, item.restY - 8), Math.min(img.height - item.templ.height - 1, item.restY + 24));
          belowY[item.id] = hit.y;
          if (hit.score > 18 || Math.abs(hit.y - item.restY) > 1 * scaleY) moved = true;
        }
        if (moved) {
          dockStarted = true;
          break;
        }
        climbFrames.push({ index, belowY });
      }
      expect(climbFrames.length, `${id} climb frames`).toBeGreaterThan(4);
      expect(dockStarted, `${id} dock observed`).toBe(true);

      for (const frame of climbFrames) {
        for (const item of templates) {
          expect(Math.abs(frame.belowY[item.id]! - item.restY), `${id} ${item.id} moved`).toBeLessThanOrEqual(Math.max(1, scaleY));
        }
        expect(stackIcy(frames[frame.index]!), `${id} icy climb frame ${frame.index}`).toBeLessThanOrEqual(8);
        for (let pair = 0; pair < below.length - 1; pair += 1) {
          const upper = rest[below[pair]!]!;
          const lower = rest[below[pair + 1]!]!;
          expect(lower.linkHeight, `${id} rest ring`).toBeGreaterThan(4);
          const ring = {
            x: Math.round((lower.left + lower.width * 0.2) * scaleX),
            y: Math.round(lower.linkTop * scaleY),
            width: Math.max(4, Math.round(lower.width * 0.12 * scaleX)),
            height: Math.max(4, Math.round(lower.linkHeight * scaleY)),
          };
          const nowRing = cropClimbTemplate(images[frame.index]!, ring);
          let bright = 0;
          for (let y = 0; y < nowRing.height; y += 1) {
            for (let x = 0; x < nowRing.width; x += 1) {
              const i = x * images[frame.index]!.bpp;
              const r = nowRing.rows[y]![i]!;
              const g = nowRing.rows[y]![i + 1]!;
              const b = nowRing.rows[y]![i + 2]!;
              if (r + g + b > 220) bright += 1;
            }
          }
          expect(bright, `${id} ring ${below[pair]}-${below[pair + 1]} frame ${frame.index}`).toBeGreaterThan(4);
          expect(lower.top - (upper.top + upper.height), `${id} neighbor gap`).toBeGreaterThan(2);
        }
      }

      const dockIndex = climbFrames.length ? climbFrames[climbFrames.length - 1]!.index + 1 : 1;
      if (below.length && dockIndex < images.length) {
        let previous = climbFrames[climbFrames.length - 1]!.belowY;
        for (let index = dockIndex; index < Math.min(images.length, dockIndex + 8); index += 1) {
          const img = images[index]!;
          const next: Record<string, number> = {};
          for (const item of templates) {
            const hit = matchClimbTemplateY(img, item.templ, item.crop.x, Math.max(0, item.restY - 16), Math.min(img.height - item.templ.height - 1, item.restY + 24));
            next[item.id] = hit.y;
            const jump = Math.abs(hit.y - (previous[item.id] ?? item.restY));
            expect(jump, `${id} ${item.id} dock jump ${jump}`).toBeLessThanOrEqual(Math.max(12, 12 * scaleY));
          }
          previous = next;
        }
      }

      const settled = await page.evaluate(() => [...document.querySelectorAll(".stack-swipe")].map((node) => node.getAttribute("data-swipe-id") ?? ""));
      expect(settled[0], `${id} docked at top`).toBe(id);

      if (id === "line-tth") {
        await expect(page.getByRole("slider", { name: "Count reel" })).toHaveAttribute("data-count", "×500");
        await expect(page.getByRole("slider", { name: "Count reel" })).toHaveAttribute("aria-valuetext", "×500 pieces");
      }

      await page.locator(".split-edit-well.is-wait-well .stack-swipe-edit").click();
      await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
    }

    await climbAlone("line-tth", "Edit Gold 9 oz TTH");
    await climbAlone("line-au-9", "Edit Gold 9 oz");
    await climbAlone("line-au-1", "Edit Gold 1 oz");
  });
}

for (const view of [
  { width: 412, height: 915 },
  { width: 320, height: 640 },
]) {
  test(`card #6 and #4 climbs keep the stack compact at ${view.width}x${view.height}`, async ({ page }) => {
    test.setTimeout(240000);
    await page.setViewportSize(view);
    await page.addInitScript(() => localStorage.removeItem("bull-lion.edit-speeds.v1"));
    await seedStack(page, CLIMB_STACK);
    await page.goto("/");
    await page.locator(".stack-swipe").nth(5).waitFor();

    async function compactClimb(id: string, editName: string) {
      await page.goto("/");
      await page.locator(".stack-swipe").nth(5).waitFor();
      const card = page.locator(`[data-swipe-id="${id}"]`);
      await card.scrollIntoViewIfNeeded();
      await swipeEdit(page, card);
      await page.locator(".split-stack").evaluate((node) => {
        window.scrollBy(0, node.getBoundingClientRect().top - 8);
        const last = document.querySelector(".stack-swipe:last-of-type");
        if (last instanceof HTMLElement && last.getBoundingClientRect().bottom > window.innerHeight - 4) {
          window.scrollBy(0, last.getBoundingClientRect().bottom - window.innerHeight + 8);
        }
      });
      const rest = await page.evaluate((cardId) => {
        const faces = [...document.querySelectorAll(".stack-swipe")].map((node) => {
          const face = node.querySelector(".stack-swipe-window");
          const box = face instanceof HTMLElement ? face.getBoundingClientRect() : null;
          return { id: node.getAttribute("data-swipe-id") ?? "", top: box?.top ?? 0, bottom: box?.bottom ?? 0 };
        });
        const header = document.querySelector(".split-stack-head");
        const hoard = document.querySelector(".split-total");
        const headerBottom = header instanceof HTMLElement ? header.getBoundingClientRect().bottom : faces[0]!.top;
        const hoardTop = hoard instanceof HTMLElement ? hoard.getBoundingClientRect().top : faces[faces.length - 1]!.bottom;
        return {
          gap: faces[1]!.top - faces[0]!.bottom,
          headerGap: faces[0]!.top - headerBottom,
          hoardGap: hoardTop - faces[faces.length - 1]!.bottom,
          pitch: faces[1]!.top - faces[0]!.top,
          fromIndex: faces.findIndex((face) => face.id === cardId),
          tops: Object.fromEntries(faces.map((face) => [face.id, face.top])),
          climberTop: faces.find((face) => face.id === cardId)?.top ?? 0,
        };
      }, id);
      const restGap = rest.gap;
      await card.getByRole("button", { name: editName }).click();
      const samples: { phase: string; reordering: boolean; readable: boolean; hole: boolean; emptyBand: number; headerBand: number; cardBand: number; hoardBand: number; covered: string[]; held: { id: string; delta: number }[] }[] = [];
      const sampleUntil = Date.now() + 30000;
      while (Date.now() < sampleUntil) {
        const sample = await page.evaluate(({ cardId, rest }) => {
          const phase = document.querySelector(".split-stack")?.getAttribute("data-edit-phase") ?? "";
          const reordering = document.querySelector(".split-stack")?.classList.contains("is-reordering") ?? false;
          const hole = Boolean(document.querySelector(".stack-swipe.is-hole"));
          const readable = [...document.querySelectorAll(".stack-swipe")].every((node) => ((node.querySelector(".stack-swipe-window")?.textContent || "").replace(/\s+/g, "")).length > 2);
          const climber = document.querySelector(`[data-swipe-id="${cardId}"] .stack-swipe-window`);
          const climberBox = climber instanceof HTMLElement ? climber.getBoundingClientRect() : null;
          const drawn: { top: number; bottom: number }[] = [];
          const covered: string[] = [];
          const held: { id: string; delta: number }[] = [];
          const climbed = climberBox ? rest.climberTop - climberBox.top : 0;
          const cards = [...document.querySelectorAll(".stack-swipe")];
          for (const node of cards) {
            const face = node.querySelector(".stack-swipe-window");
            if (face instanceof HTMLElement) {
              const box = face.getBoundingClientRect();
              drawn.push({ top: box.top, bottom: box.bottom });
              const swipeId = node.getAttribute("data-swipe-id") ?? "";
              if (climberBox && swipeId !== cardId && box.bottom > climberBox.top && box.top < climberBox.bottom) {
                const visible = Math.max(0, Math.min(box.bottom, climberBox.top) - box.top) + Math.max(0, box.bottom - Math.max(box.top, climberBox.bottom));
                if (visible < 2) covered.push(swipeId);
              }
              const index = cards.indexOf(node);
              const stepsBefore = rest.fromIndex - 1 - index;
              if (index >= 0 && index < rest.fromIndex && climbed < stepsBefore * rest.pitch - 1) {
                held.push({ id: swipeId, delta: Math.abs(box.top - (rest.tops[swipeId] ?? box.top)) });
              }
            }
          }
          drawn.sort((a, b) => a.top - b.top);
          const header = document.querySelector(".split-stack-head");
          const hoard = document.querySelector(".split-total");
          let emptyBand = 0;
          if (header instanceof HTMLElement && drawn[0]) {
            emptyBand = Math.max(emptyBand, drawn[0].top - header.getBoundingClientRect().bottom);
          }
          let cursor = drawn[0]?.bottom ?? 0;
          for (const box of drawn.slice(1)) {
            if (box.top > cursor) emptyBand = Math.max(emptyBand, box.top - cursor);
            cursor = Math.max(cursor, box.bottom);
          }
          if (hoard instanceof HTMLElement && drawn.length > 0) {
            emptyBand = Math.max(emptyBand, hoard.getBoundingClientRect().top - cursor);
          }
          const headerBand = header instanceof HTMLElement && drawn[0] ? drawn[0].top - header.getBoundingClientRect().bottom : 0;
          const hoardBand = hoard instanceof HTMLElement && drawn.length > 0 ? hoard.getBoundingClientRect().top - cursor : 0;
          let cardBand = 0;
          let cardCursor = drawn[0]?.bottom ?? 0;
          for (const box of drawn.slice(1)) {
            if (box.top > cardCursor) cardBand = Math.max(cardBand, box.top - cardCursor);
            cardCursor = Math.max(cardCursor, box.bottom);
          }
          return { phase, reordering, readable, hole, emptyBand, headerBand, cardBand, hoardBand, covered, held };
        }, { cardId: id, rest });
        samples.push(sample);
        if (sample.phase === "editing") break;
      }
      await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 30000 });
      const climbing = samples.filter((sample) => sample.reordering && sample.phase === "idle");
      expect(climbing.length, `${id} climb frames`).toBeGreaterThan(4);
      const coverRun = new Map<string, number>();
      for (const sample of climbing) {
        expect(sample.readable, `${id} faces stayed readable ${JSON.stringify(sample)}`).toBe(true);
        expect(sample.headerBand, `${id} header band ${JSON.stringify(sample)} rest ${rest.headerGap}`).toBeLessThanOrEqual(rest.headerGap + 2);
        expect(sample.cardBand, `${id} card band ${JSON.stringify(sample)} rest ${restGap}`).toBeLessThanOrEqual(sample.hole ? rest.pitch + 6 : restGap + 2);
        expect(sample.hoardBand, `${id} hoard band ${JSON.stringify(sample)} rest ${rest.hoardGap}`).toBeLessThanOrEqual(Math.max(rest.hoardGap + 2, 56));
        for (const cardHold of sample.held) {
          expect(cardHold.delta, `${id} ${cardHold.id} moved before the climber reached it`).toBeLessThanOrEqual(1);
        }
        const seen = new Set(sample.covered);
        for (const swipeId of seen) coverRun.set(swipeId, (coverRun.get(swipeId) ?? 0) + 1);
        for (const swipeId of [...coverRun.keys()]) {
          if (!seen.has(swipeId)) coverRun.set(swipeId, 0);
        }
        for (const [swipeId, run] of coverRun) {
          expect(run, `${id} ${swipeId} fully covered for ${run} frames`).toBeLessThanOrEqual(swipeId === "line-cu-1" ? 2 : 1);
        }
      }
      await page.locator(".split-edit-well.is-wait-well .stack-swipe-edit").click();
      await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
    }

    await compactClimb("line-au-1", "Edit Gold 1 oz");
    await compactClimb("line-tth", "Edit Gold 9 oz TTH");
  });
}

test("edit climb goes through the reorder path and lands at slot #1", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.addInitScript(() => localStorage.removeItem("bull-lion.edit-speeds.v1"));
  await seedStack(page, CLIMB_STACK);
  await page.goto("/");
  await page.locator(".stack-swipe").nth(5).waitFor();
  const before = await page.evaluate(() => [...document.querySelectorAll(".stack-swipe")].map((node) => node.getAttribute("data-swipe-id") ?? ""));
  const card = page.locator('[data-swipe-id="line-au-1"]');
  await card.scrollIntoViewIfNeeded();
  await swipeEdit(page, card);
  await page.evaluate(() => {
    const root = document.documentElement;
    root.dataset.editClimbSawReorder = "0";
    const watch = () => {
      if (root.dataset.editClimbPath === "reorder" && document.querySelector(".split-stack.is-reordering .stack-swipe.is-lifted")) {
        root.dataset.editClimbSawReorder = "1";
      }
    };
    const timer = window.setInterval(watch, 40);
    window.setTimeout(() => window.clearInterval(timer), 12000);
  });
  await card.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-edit-climb-saw-reorder", "1", { timeout: 8000 });
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 30000 });
  const after = await page.evaluate(() => [...document.querySelectorAll(".stack-swipe")].map((node) => node.getAttribute("data-swipe-id") ?? ""));
  expect(after[0]).toBe("line-au-1");
  expect(after.slice(1)).toEqual(before.filter((id) => id !== "line-au-1"));
});

test("the ball reads SAVE after Edit and PULL after Save and Cancel", async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 412, height: 915 });
  await page.addInitScript(() => localStorage.removeItem("bull-lion.edit-speeds.v1"));
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const ball = page.locator(".pull-ball");
  await expect(ball).toHaveAttribute("data-ball-word", "PULL");

  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  const spin = await page.evaluate(async () => {
    const samples: { word: string; spinning: string }[] = [];
    const start = performance.now();
    while (performance.now() - start < 4000) {
      const node = document.querySelector(".pull-ball");
      samples.push({
        word: node?.getAttribute("data-ball-word") ?? "",
        spinning: node?.getAttribute("data-ball-spin") ?? "",
      });
      if (document.querySelector(".split-stack")?.getAttribute("data-edit-phase") === "editing" && node?.getAttribute("data-ball-word") === "SAVE" && node.getAttribute("data-ball-spin") === "false") break;
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return samples;
  });
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 30000 });
  await expect(ball).toHaveAttribute("data-ball-word", "SAVE", { timeout: 8000 });
  const blank = spin.findIndex((sample) => sample.word === "");
  const saveAt = spin.findIndex((sample) => sample.word === "SAVE");
  expect(blank, "word swap happens while the face is blank").toBeGreaterThanOrEqual(0);
  expect(saveAt, "SAVE arrives after the blank face").toBeGreaterThan(blank);

  await page.locator(".stack-swipe.is-wait-well .stack-swipe-edit, .split-edit-well .stack-swipe-edit").first().click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  await expect(ball).toHaveAttribute("data-ball-word", "PULL", { timeout: 8000 });

  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 30000 });
  await expect(ball).toHaveAttribute("data-ball-word", "SAVE", { timeout: 8000 });
  await ball.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 30000 });
  await expect(ball).toHaveAttribute("data-ball-word", "PULL", { timeout: 8000 });
});

test("SAVE rolls down with the same travel and squash as PULL", async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 412, height: 915 });
  await page.addInitScript(() => localStorage.removeItem("bull-lion.edit-speeds.v1"));
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();

  async function rollCurve() {
    return page.evaluate(async () => {
      const ball = document.querySelector(".pull-ball");
      if (!(ball instanceof HTMLElement)) throw new Error("missing ball");
      const samples: { shift: number; scaleY: number; roll: number }[] = [];
      const start = performance.now();
      while (performance.now() - start < 1400) {
        samples.push({
          shift: Number(ball.getAttribute("data-ball-shift") ?? "0"),
          scaleY: Number(ball.getAttribute("data-ball-scale-y") ?? "1"),
          roll: Number(ball.getAttribute("data-ball-roll") ?? "0"),
        });
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return samples.filter((sample) => sample.roll > 0.15 && sample.roll < 0.9);
    });
  }

  const ball = page.locator(".pull-ball");
  const pullWatch = rollCurve();
  await ball.focus();
  await page.keyboard.press("Enter");
  const pull = await pullWatch;
  await expect(page.locator(".reel-column").first()).toHaveAttribute("data-moving", "false", { timeout: 20000 }).catch(() => undefined);
  await page.waitForTimeout(1200);

  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 30000 });
  await expect(ball).toHaveAttribute("data-ball-word", "SAVE", { timeout: 8000 });
  const saveWatch = rollCurve();
  await ball.focus();
  await page.keyboard.press("Enter");
  const save = await saveWatch;
  expect(pull.length, "PULL roll samples").toBeGreaterThan(1);
  expect(save.length, "SAVE roll samples").toBeGreaterThan(1);
  const pullByRoll = [...pull].sort((a, b) => a.roll - b.roll);
  function pullAt(roll: number) {
    if (roll < pullByRoll[0]!.roll || roll > pullByRoll[pullByRoll.length - 1]!.roll) return null;
    for (let index = 1; index < pullByRoll.length; index += 1) {
      const prev = pullByRoll[index - 1]!;
      const next = pullByRoll[index]!;
      if (roll < prev.roll || roll > next.roll) continue;
      const span = next.roll - prev.roll;
      const t = span === 0 ? 0 : (roll - prev.roll) / span;
      return {
        shift: prev.shift + (next.shift - prev.shift) * t,
        scaleY: prev.scaleY + (next.scaleY - prev.scaleY) * t,
      };
    }
    return null;
  }
  let compared = 0;
  for (const sample of save) {
    const match = pullAt(sample.roll);
    if (!match) continue;
    compared += 1;
    expect(Math.abs(sample.shift - match.shift), `SAVE shift ${sample.shift} vs PULL ${match.shift} at roll ${sample.roll}`).toBeLessThanOrEqual(Math.max(0.8, Math.abs(match.shift) * 0.05));
    expect(Math.abs(sample.scaleY - match.scaleY), `SAVE squash ${sample.scaleY} vs PULL ${match.scaleY} at roll ${sample.roll}`).toBeLessThanOrEqual(0.05);
  }
  expect(compared, "matched PULL and SAVE roll samples").toBeGreaterThan(0);
});

test("the quill stays in the Pack-Ice well through suck-up and Cancel", async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 412, height: 915 });
  await page.addInitScript(() => localStorage.removeItem("bull-lion.edit-speeds.v1"));
  await seedStack(page, [
    { id: "line-gold-1", symbol: "XAU", mark: "Au", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Gold 1 oz" },
    { id: "line-silver-1", symbol: "XAG", mark: "Ag", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Silver 1 oz" },
    { id: "line-copper-1", symbol: "HG", mark: "Cu", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Copper 1 oz" },
  ]);
  await page.goto("/");
  await page.locator(".stack-swipe").nth(2).waitFor();
  const card = page.locator('[data-swipe-id="line-copper-1"]');
  await card.scrollIntoViewIfNeeded();
  await swipeEdit(page, card);
  await page.evaluate(() => {
    const host = window as unknown as { __quill: { phase: string; visible: boolean; faceTop: number; quillTop: number }[]; __quillStop?: boolean };
    host.__quill = [];
    host.__quillStop = false;
    const tick = () => {
      if (host.__quillStop) return;
      const phase = document.querySelector(".split-stack")?.getAttribute("data-edit-phase") ?? "";
      const quill = document.querySelector(".split-edit-well .stack-swipe-edit, .stack-swipe.is-feed .stack-swipe-edit, .stack-swipe.is-wait-well .stack-swipe-edit");
      const face = document.querySelector(".stack-swipe.is-feed .stack-swipe-window");
      const style = quill instanceof HTMLElement ? getComputedStyle(quill) : null;
      const box = quill instanceof HTMLElement ? quill.getBoundingClientRect() : null;
      const faceBox = face instanceof HTMLElement ? face.getBoundingClientRect() : null;
      host.__quill.push({
        phase,
        visible: Boolean(style && style.visibility !== "hidden" && style.display !== "none" && box && box.width > 8 && box.height > 8),
        faceTop: faceBox?.top ?? 0,
        quillTop: box?.top ?? 0,
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await card.getByRole("button", { name: "Edit Copper 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 30000 });
  const samples = await page.evaluate(() => {
    const host = window as unknown as { __quill: { phase: string; visible: boolean; faceTop: number; quillTop: number }[]; __quillStop?: boolean };
    host.__quillStop = true;
    return host.__quill;
  });
  const tuck = samples.filter((sample) => sample.phase === "tuck");
  expect(tuck.length, "suck-up frames").toBeGreaterThan(2);
  expect(tuck.some((sample) => sample.visible), "quill is already in the well while the card slides up").toBe(true);
  const firstVisible = tuck.findIndex((sample) => sample.visible);
  expect(firstVisible, "quill is present before suck-up finishes").toBeLessThan(Math.max(1, tuck.length - 1));

  await page.evaluate(() => {
    const host = window as unknown as { __quill: { phase: string; visible: boolean }[]; __quillStop?: boolean };
    host.__quill = [];
    host.__quillStop = false;
    const tick = () => {
      if (host.__quillStop) return;
      const phase = document.querySelector(".split-stack")?.getAttribute("data-edit-phase") ?? "";
      const quill = document.querySelector(".split-edit-well .stack-swipe-edit, .stack-swipe.is-feed .stack-swipe-edit, .stack-swipe.is-wait-well .stack-swipe-edit");
      const style = quill instanceof HTMLElement ? getComputedStyle(quill) : null;
      const box = quill instanceof HTMLElement ? quill.getBoundingClientRect() : null;
      host.__quill.push({
        phase,
        visible: Boolean(style && style.visibility !== "hidden" && style.display !== "none" && box && box.width > 8 && box.height > 8),
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.locator(".split-edit-well .stack-swipe-edit, .stack-swipe.is-wait-well .stack-swipe-edit").first().click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  const cancel = await page.evaluate(() => {
    const host = window as unknown as { __quill: { phase: string; visible: boolean }[]; __quillStop?: boolean };
    host.__quillStop = true;
    return host.__quill;
  });
  const covering = cancel.filter((sample) => sample.phase === "canceling");
  expect(covering.length, "cancel cover frames").toBeGreaterThan(1);
  expect(covering.some((sample) => sample.visible), "quill stays visible while the card slides back down").toBe(true);
});

test("Pack-Ice glows stay off through the climb and fade in when the card docks", async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 412, height: 915 });
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").nth(1).waitFor();
  const silver = page.locator('[data-swipe-id="line-silver-1"]');
  await swipeEdit(page, silver);
  await page.evaluate(() => {
    const host = window as unknown as { __glow: { phase: string; reel: number; desc: number; purity: number; word: string }[]; __glowStop?: boolean };
    host.__glow = [];
    host.__glowStop = false;
    const opacity = (selector: string, pseudo: string) => {
      const node = document.querySelector(selector);
      return node instanceof HTMLElement ? Number(getComputedStyle(node, pseudo).opacity) : 1;
    };
    const tick = () => {
      if (host.__glowStop) return;
      host.__glow.push({
        phase: document.querySelector(".split-stack")?.getAttribute("data-edit-phase") ?? "",
        reel: opacity(".reel-stage", "::before"),
        desc: opacity(".desc-board-trough", "::after"),
        purity: opacity('.mk-unit[data-unit="purity"] .mk-pane', "::after"),
        word: document.querySelector(".pull-ball")?.getAttribute("data-ball-word") ?? "",
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await silver.getByRole("button", { name: "Edit Silver 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 30000 });
  const samples = await page.evaluate(() => {
    const host = window as unknown as { __glow: { phase: string; reel: number; desc: number; purity: number; word: string }[]; __glowStop?: boolean };
    host.__glowStop = true;
    return host.__glow;
  });
  const climb = samples.filter((sample) => sample.phase === "pop" || sample.phase === "drift" || sample.phase === "seat" || sample.phase === "dock");
  expect(climb.length).toBeGreaterThan(2);
  expect(climb.every((sample) => sample.reel <= 0.02 && sample.desc <= 0.02 && sample.purity <= 0.02)).toBe(true);
  expect(climb.every((sample) => sample.word === "PULL")).toBe(true);
  const tuckAt = samples.findIndex((sample) => sample.phase === "tuck");
  expect(tuckAt).toBeGreaterThan(0);
  const fade = samples.slice(tuckAt).filter((sample) => sample.reel > 0.05 && sample.reel < 0.95);
  expect(fade.length, "glow fade-in frames").toBeGreaterThan(1);
  await expect(page.locator(".pull-ball")).toHaveAttribute("data-ball-word", "SAVE", { timeout: 8000 });
});

test("Cancel tap fades the Pack-Ice glows out and spins the ball back to PULL", async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 412, height: 915 });
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 30000 });
  await expect(page.locator(".pull-ball")).toHaveAttribute("data-ball-word", "SAVE", { timeout: 8000 });
  await page.evaluate(() => {
    const host = window as unknown as { __cancelGlow: { phase: string; reel: number; word: string }[]; __cancelStop?: boolean };
    host.__cancelGlow = [];
    host.__cancelStop = false;
    const tick = () => {
      if (host.__cancelStop) return;
      const stage = document.querySelector(".reel-stage");
      host.__cancelGlow.push({
        phase: document.querySelector(".split-stack")?.getAttribute("data-edit-phase") ?? "",
        reel: stage instanceof HTMLElement ? Number(getComputedStyle(stage, "::before").opacity) : 1,
        word: document.querySelector(".pull-ball")?.getAttribute("data-ball-word") ?? "",
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.locator(".stack-swipe.is-wait-well .stack-swipe-edit").click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  const samples = await page.evaluate(() => {
    const host = window as unknown as { __cancelGlow: { phase: string; reel: number; word: string }[]; __cancelStop?: boolean };
    host.__cancelStop = true;
    return host.__cancelGlow;
  });
  const cancelAt = samples.findIndex((sample) => sample.phase === "canceling");
  expect(cancelAt).toBeGreaterThanOrEqual(0);
  const after = samples.slice(cancelAt);
  expect(after.some((sample) => sample.reel < 0.95 && sample.reel > 0.05), "glow fades after the quill tap").toBe(true);
  expect(after.some((sample) => sample.word === "" || sample.word === "PULL"), "ball starts back toward PULL").toBe(true);
});

test("Cancel and Save feed the card down from behind the My Stack nameplate at the machine speed", async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 412, height: 915 });
  await page.addInitScript(() => localStorage.setItem("bull-lion.edit-speeds.v1", JSON.stringify({ v: 1, values: { climbMs: 425, machineMs: 800 } })));
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  await swipeEdit(page, gold);
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 30000 });
  const speeds = await page.locator(".split-stack").evaluate((node) => {
    const style = getComputedStyle(node);
    return {
      tuck: style.getPropertyValue("--feed-tuck-ms").trim(),
      exit: style.getPropertyValue("--feed-exit-ms").trim(),
      lower: style.getPropertyValue("--stack-lower-ms").trim(),
    };
  });
  expect(speeds).toEqual({ tuck: "800ms", exit: "800ms", lower: "800ms" });
  await page.evaluate(() => {
    const host = window as unknown as { __feed: { phase: string; top: number; opacity: number; headerBottom: number }[]; __feedStop?: boolean };
    host.__feed = [];
    host.__feedStop = false;
    const tick = () => {
      if (host.__feedStop) return;
      const face = document.querySelector(".stack-swipe.is-feed .stack-swipe-window");
      const header = document.querySelector(".split-stack-head");
      const box = face instanceof HTMLElement ? face.getBoundingClientRect() : null;
      host.__feed.push({
        phase: document.querySelector(".split-stack")?.getAttribute("data-edit-phase") ?? "",
        top: box?.top ?? 0,
        opacity: face instanceof HTMLElement ? Number(getComputedStyle(face).opacity) : 0,
        headerBottom: header instanceof HTMLElement ? header.getBoundingClientRect().bottom : 0,
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.locator(".stack-swipe.is-wait-well .stack-swipe-edit").click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  const samples = await page.evaluate(() => {
    const host = window as unknown as { __feed: { phase: string; top: number; opacity: number; headerBottom: number }[]; __feedStop?: boolean };
    host.__feedStop = true;
    return host.__feed;
  });
  const cancel = samples.filter((sample) => sample.phase === "canceling");
  expect(cancel.length).toBeGreaterThan(2);
  expect(cancel.every((sample) => sample.opacity >= 0.9)).toBe(true);
  expect(cancel[0]!.top).toBeLessThan(cancel[0]!.headerBottom + 4);
  expect(cancel[cancel.length - 1]!.top).toBeGreaterThan(cancel[0]!.top + 12);

  await page.goto("/");
  await page.locator(".stack-swipe").nth(1).waitFor();
  const silver = page.locator('[data-swipe-id="line-silver-1"]');
  await swipeEdit(page, silver);
  await silver.getByRole("button", { name: "Edit Silver 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 30000 });

  async function paintedAboveWell(phase: "canceling" | "saving") {
    return page.evaluate(async (exitPhase) => {
      const samples: { rowsZ: number; wellZ: number; sampled: boolean; cardHit: boolean; wellHit: boolean }[] = [];
      const start = performance.now();
      while (performance.now() - start < 20000) {
        const current = document.querySelector(".split-stack")?.getAttribute("data-edit-phase") ?? "";
        if (current === exitPhase) {
          const face = document.querySelector(".stack-swipe.is-feed .stack-swipe-window");
          const well = document.querySelector(".split-edit-well");
          const rows = document.querySelector(".split-rows");
          const head = document.querySelector(".split-stack-head");
          const quill = document.querySelector(".split-edit-well .stack-swipe-edit");
          if (face instanceof HTMLElement && well instanceof HTMLElement && rows instanceof HTMLElement && head instanceof HTMLElement) {
            const faceBox = face.getBoundingClientRect();
            const headBox = head.getBoundingClientRect();
            const quillBox = quill instanceof HTMLElement ? quill.getBoundingClientRect() : null;
            const visibleTop = Math.max(faceBox.top, headBox.bottom + 2);
            const visibleBottom = faceBox.bottom - 2;
            let sampled = false;
            let cardHit = false;
            let wellHit = false;
            if (visibleBottom - visibleTop > 8) {
              const x = faceBox.left + faceBox.width * 0.28;
              let y = (visibleTop + visibleBottom) / 2;
              if (quillBox && y >= quillBox.top && y <= quillBox.bottom && x >= quillBox.left && x <= quillBox.right) {
                y = Math.min(visibleBottom, quillBox.bottom + 6);
              }
              if (y > headBox.bottom && y < faceBox.bottom) {
                const hit = document.elementFromPoint(x, y);
                sampled = true;
                cardHit = Boolean(hit && (face === hit || face.contains(hit) || hit.closest(".stack-swipe.is-feed")));
                wellHit = Boolean(hit && hit.closest(".split-edit-well"));
              }
            }
            samples.push({
              rowsZ: Number(getComputedStyle(rows).zIndex),
              wellZ: Number(getComputedStyle(well).zIndex),
              sampled,
              cardHit,
              wellHit,
            });
          }
        }
        if (current === "idle" && samples.length > 0) break;
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return samples;
    }, phase);
  }

  const cancelPaint = paintedAboveWell("canceling");
  await page.locator(".split-edit-well .stack-swipe-edit").click();
  const cancelLayers = await cancelPaint;
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 20000 });
  expect(cancelLayers.length, "cancel layer frames").toBeGreaterThan(0);
  expect(cancelLayers.every((sample) => sample.rowsZ > sample.wellZ), "cancel rows sit above the edit well").toBe(true);
  const cancelHits = cancelLayers.filter((sample) => sample.sampled);
  expect(cancelHits.length, "cancel card body samples").toBeGreaterThan(0);
  expect(cancelHits.every((sample) => sample.cardHit && !sample.wellHit), "cancel card body is the hit target").toBe(true);

  await page.goto("/");
  await page.locator(".stack-swipe").nth(1).waitFor();
  await swipeEdit(page, silver);
  await silver.getByRole("button", { name: "Edit Silver 1 oz" }).click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 30000 });
  const ball = page.locator(".pull-ball");
  await ball.focus();
  const savePaint = paintedAboveWell("saving");
  await page.keyboard.press("Enter");
  const saveLayers = await savePaint;
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "idle", { timeout: 30000 });
  expect(saveLayers.length, "save layer frames").toBeGreaterThan(0);
  expect(saveLayers.every((sample) => sample.rowsZ > sample.wellZ), "save rows sit above the edit well").toBe(true);
  const saveHits = saveLayers.filter((sample) => sample.sampled);
  expect(saveHits.length, "save card body samples").toBeGreaterThan(0);
  expect(saveHits.every((sample) => sample.cardHit && !sample.wellHit), "save card body is the hit target").toBe(true);
});

test("closing the edit swipe stops the edit sound", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await seedStack(page);
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  const card = page.locator(".stack-swipe").first();
  await swipeEdit(page, card);
  await expect(page.locator("html")).toHaveAttribute("data-edit-sound", "1", { timeout: 4000 });
  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.4 + 96, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator("html")).not.toHaveAttribute("data-edit-sound", "1", { timeout: 4000 });
});




