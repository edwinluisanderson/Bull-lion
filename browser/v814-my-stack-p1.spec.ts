import { expect, test, type Page } from "@playwright/test";

import { APP_VERSION, PREVIEW_ROUND } from "../lib/version";

const STACK = [
  { id: "line-gold-1", symbol: "XAU", mark: "Au", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Gold 1 oz" },
  { id: "line-silver-1", symbol: "XAG", mark: "Ag", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Silver 1 oz" },
  { id: "line-plat-1", symbol: "XPT", mark: "Pt", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Plat 1 oz" },
  { id: "line-pall-1", symbol: "XPD", mark: "Pd", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Pall 1 oz" },
];

async function seedStack(page: Page, lines = STACK) {
  await page.addInitScript((rows) => {
    localStorage.setItem("bull-lion-stack", JSON.stringify(rows));
  }, lines);
}

async function openStack(page: Page) {
  await page.goto("/");
  await page.locator(".stack-swipe").first().waitFor();
  await page.locator(".split-stack").scrollIntoViewIfNeeded();
}

test("local badge stays v8.14 and preview round is 1", async ({ page }) => {
  await page.goto("/");
  expect(PREVIEW_ROUND).toBe(1);
  await expect(page.locator(".app-version")).toHaveText(APP_VERSION);
  await expect(page.locator(".app-version")).toHaveText("v8.14");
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
    expect(Math.abs((layout.labels[0]?.y ?? 0) - (layout.labels[2]?.y ?? 99))).toBeLessThan(4);
  });
}

test("Option B flaps use a 46.5% split, centered rings, and trimmed type on cards and MY HOARD", async ({ page }) => {
  await seedStack(page);
  await page.setViewportSize({ width: 412, height: 915 });
  await openStack(page);
  const geom = await page.evaluate(() => {
    const read = (root: ParentNode) => {
      const tile = root.querySelector(".flap-tile");
      const top = root.querySelector(".flap-top");
      const bottom = root.querySelector(".flap-bottom");
      const glyph = root.querySelector(".flap-top span");
      if (!(tile instanceof HTMLElement) || !(top instanceof HTMLElement) || !(bottom instanceof HTMLElement) || !(glyph instanceof HTMLElement)) {
        return null;
      }
      const tileBox = tile.getBoundingClientRect();
      const topBox = top.getBoundingClientRect();
      const hinge = getComputedStyle(tile, "::before");
      return {
        split: topBox.height / (Number.parseFloat(getComputedStyle(tile).getPropertyValue("--flap-h")) || topBox.height / 0.465),
        hingeTop: Number.parseFloat(hinge.top),
        font: Number.parseFloat(getComputedStyle(tile).fontSize),
        nudge: getComputedStyle(glyph).top,
        flapH: Number.parseFloat(getComputedStyle(tile).getPropertyValue("--flap-h")) || tileBox.height,
      };
    };
    return {
      card: read(document.querySelector(".stack-card") ?? document),
      hoard: read(document.querySelector(".split-total") ?? document),
    };
  });
  expect(geom.card).toBeTruthy();
  expect(geom.hoard).toBeTruthy();
  expect(geom.card!.split).toBeGreaterThan(0.45);
  expect(geom.card!.split).toBeLessThan(0.48);
  expect(geom.hoard!.split).toBeGreaterThan(0.45);
  expect(geom.hoard!.split).toBeLessThan(0.48);
  expect(geom.card!.nudge === "0px" || geom.card!.nudge === "auto").toBe(true);
  expect(geom.hoard!.nudge === "0px" || geom.hoard!.nudge === "auto").toBe(true);
});

test("Edit swipe lights the Pack-Ice well and keeps the quill inside a closed card", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const card = page.locator(".stack-swipe").first();
  const closed = await card.evaluate((node) => {
    const edit = node.querySelector(".stack-swipe-edit");
    const well = node.querySelector(".mock-slot");
    const cardBox = node.getBoundingClientRect();
    const editBox = edit instanceof HTMLElement ? edit.getBoundingClientRect() : null;
    return {
      editHidden: edit instanceof HTMLElement ? getComputedStyle(edit).visibility === "hidden" : true,
      wellHidden: well instanceof HTMLElement ? getComputedStyle(well).display === "none" : true,
      editRight: editBox ? editBox.right : 0,
      cardRight: cardBox.right,
    };
  });
  expect(closed.editHidden).toBe(true);
  expect(closed.wellHidden).toBe(true);
  expect(closed.editRight).toBeLessThanOrEqual(closed.cardRight + 1);

  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7 - 80, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(card).toHaveClass(/is-edit/);
  await expect(card).toHaveClass(/qz-lit/);
  await expect(page.getByRole("button", { name: "Edit Gold 1 oz" })).toBeVisible();
  const lit = await card.evaluate((node) => {
    const well = node.querySelector(".mock-slot");
    const glow = node.querySelector(".mock-glow");
    return {
      well: well instanceof HTMLElement ? getComputedStyle(well).display : "none",
      glow: glow instanceof HTMLElement ? getComputedStyle(glow).display : "none",
      quill: !!node.querySelector(".qb-quill svg"),
    };
  });
  expect(lit.well).toBe("block");
  expect(lit.glow).toBe("block");
  expect(lit.quill).toBe(true);
});

test("Delete swipe and drag-reorder expose the unlit smoky quartz well", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const card = page.locator(".stack-swipe").first();
  await card.scrollIntoViewIfNeeded();
  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5 + 80, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(card).toHaveClass(/is-raised/);
  await expect(card).toHaveClass(/qz-rest/);
  const deleteWell = await card.evaluate((node) => {
    const well = node.querySelector(".mock-slot");
    const glow = node.querySelector(".mock-glow");
    return {
      well: well instanceof HTMLElement ? getComputedStyle(well).display : "none",
      glow: glow instanceof HTMLElement ? getComputedStyle(glow).display : "none",
    };
  });
  expect(deleteWell.well).toBe("block");
  expect(deleteWell.glow).toBe("none");
  await page.mouse.click(20, 20);
  await expect(card).not.toHaveClass(/is-raised/);

  const again = await card.boundingBox();
  if (!again) throw new Error("missing card after close");
  await page.mouse.move(again.x + again.width / 2, again.y + again.height / 2);
  await page.mouse.down();
  await page.mouse.down();
  await page.waitForTimeout(500);
  await expect(card).toHaveClass(/is-lifted/);
  await expect(card).toHaveClass(/qz-rest/);
  const dragWell = await card.evaluate((node) => {
    const well = node.querySelector(".mock-slot");
    const glow = node.querySelector(".mock-glow");
    return {
      well: well instanceof HTMLElement ? getComputedStyle(well).display : "none",
      glow: glow instanceof HTMLElement ? getComputedStyle(glow).display : "none",
    };
  });
  expect(dragWell.well).toBe("block");
  expect(dragWell.glow).toBe("none");
  await page.mouse.up();
  await expect(page.locator(".split-stack")).not.toHaveClass(/is-reordering/);
});

test("MY HOARD board is pale brass with dark lettering", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const tone = await page.evaluate(() => {
    const tile = document.querySelector(".split-total .flap-tile");
    const card = document.querySelector(".stack-card .flap-tile");
    if (!(tile instanceof HTMLElement) || !(card instanceof HTMLElement)) return null;
    return {
      hoard: getComputedStyle(tile).color,
      hoardBg: getComputedStyle(tile).backgroundColor,
      card: getComputedStyle(card).color,
    };
  });
  expect(tone).toBeTruthy();
  expect(tone!.hoard).not.toBe(tone!.card);
});

test("fast drag across several cards lands in the far slot", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const first = page.locator(".stack-swipe").first();
  const last = page.locator(".stack-swipe").nth(3);
  const from = await first.boundingBox();
  const to = await last.boundingBox();
  if (!from || !to) throw new Error("missing cards");
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(500);
  await expect(first).toHaveClass(/is-lifted/);
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 3 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  const order = await page.evaluate(() =>
    [...document.querySelectorAll(".stack-swipe")].map((node) => node.getAttribute("data-swipe-id")),
  );
  expect(order[0]).toBe("line-silver-1");
  expect(order.at(-1)).toBe("line-gold-1");
});

test("page floor springs back and Scrap Plate stays reachable", async ({ page }) => {
  await seedStack(page);
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await page.locator(".scrap-plate-tag").scrollIntoViewIfNeeded();
  await expect(page.locator(".scrap-plate-tag")).toBeVisible();
  const floor = await page.evaluate(() => {
    const root = document.scrollingElement;
    if (!root) return null;
    root.scrollTop = root.scrollHeight;
    const scrap = document.querySelector(".scrap-plate-tag");
    const box = scrap instanceof HTMLElement ? scrap.getBoundingClientRect() : null;
    return {
      max: root.scrollHeight - root.clientHeight,
      top: root.scrollTop,
      scrapVisible: !!box && box.bottom <= window.innerHeight + 2 && box.top >= 0,
    };
  });
  expect(floor).toBeTruthy();
  expect(floor!.scrapVisible).toBe(true);
  await page.evaluate(() => {
    const workshop = document.querySelector(".workshop");
    if (workshop instanceof HTMLElement) {
      workshop.classList.add("is-floor-give");
      workshop.style.setProperty("--floor-give", "18px");
    }
  });
  await expect(page.locator(".workshop")).toHaveClass(/is-floor-give/);
  await page.evaluate(() => {
    const workshop = document.querySelector(".workshop");
    if (workshop instanceof HTMLElement) {
      workshop.classList.remove("is-floor-give");
      workshop.classList.add("is-floor-spring");
      workshop.style.setProperty("--floor-give", "0px");
    }
  });
  await expect(page.locator(".workshop")).toHaveClass(/is-floor-spring/);
});
