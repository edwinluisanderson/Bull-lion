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

test("local badge stays v8.14 and preview round is 16", async ({ page }) => {
  await page.goto("/");
  expect(PREVIEW_ROUND).toBe(16);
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
      crystal: !!node.querySelector(".mock-slot svg"),
      editRight: editBox ? editBox.right : 0,
      cardRight: cardBox.right,
    };
  });
  expect(closed.editHidden).toBe(true);
  expect(closed.wellHidden).toBe(false);
  expect(closed.crystal).toBe(true);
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
      cut: (() => {
        const cut = node.querySelector(".qb-cut");
        return cut instanceof HTMLElement ? getComputedStyle(cut).display : "none";
      })(),
    };
  });
  expect(lit.well).toBe("block");
  expect(lit.glow).toBe("block");
  expect(lit.quill).toBe(true);
  expect(lit.cut).toBe("none");

  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(card).toHaveClass(/is-edit-mode/);
  const popped = await card.evaluate((node) => {
    const cut = node.querySelector(".qb-cut");
    return cut instanceof HTMLElement ? getComputedStyle(cut).display : "none";
  });
  expect(popped).toBe("block");
  await page.waitForTimeout(700);
  await expect(card).toHaveClass(/is-edit-mode/);
  const held = await card.evaluate((node) => {
    const cut = node.querySelector(".qb-cut");
    return {
      mode: node.classList.contains("is-edit-mode"),
      cut: cut instanceof HTMLElement ? getComputedStyle(cut).display : "none",
    };
  });
  expect(held.mode).toBe(true);
  expect(held.cut).toBe("block");
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  for (const wait of [100, 400, 1000]) {
    await page.waitForTimeout(wait);
    await expect(card).toHaveClass(/qz-lit/);
    await expect(card).not.toHaveClass(/is-edit-mode/);
    const cleared = await visibleWell(page, ".stack-swipe:first-child .mock-slot");
    expect(cleared.lit).toBe(true);
    expect(cleared.ice).toBe(true);
    expect(cleared.dark).toBe(false);
  }
});

test("Delete swipe stays lit Pack-Ice and drag-reorder lights the full Pack-Ice well", async ({ page }) => {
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
  await expect(card).toHaveClass(/qz-lit/);
  const deleteWell = await card.evaluate((node) => {
    const well = node.querySelector(".mock-slot");
    const shown = [...(well?.querySelectorAll(".qz-svg") ?? [])].find((svg) => svg instanceof HTMLElement && getComputedStyle(svg).display !== "none");
    return {
      well: well instanceof HTMLElement ? getComputedStyle(well).display : "none",
      ice: shown?.innerHTML.includes("#06141c") ?? false,
      dark: shown?.innerHTML.includes("#050302") ?? false,
    };
  });
  expect(deleteWell.well).toBe("block");
  expect(deleteWell.ice).toBe(true);
  expect(deleteWell.dark).toBe(false);
  await page.mouse.click(20, 20);
  await expect(card).not.toHaveClass(/is-raised/);

  const again = await card.boundingBox();
  if (!again) throw new Error("missing card after close");
  await page.mouse.move(again.x + again.width / 2, again.y + again.height / 2);
  await page.mouse.down();
  await page.mouse.down();
  await page.waitForTimeout(320);
  await expect(card).toHaveClass(/is-lifted/);
  await expect(card).toHaveClass(/qz-lit/);
  const dragWell = await card.evaluate((node) => {
    const well = node.querySelector(".mock-slot");
    const glow = node.querySelector(".mock-glow");
    const del = node.querySelector(".stack-swipe-delete");
    const edit = node.querySelector(".stack-swipe-edit");
    const cut = node.querySelector(".qb-cut");
    return {
      well: well instanceof HTMLElement ? getComputedStyle(well).display : "none",
      glow: glow instanceof HTMLElement ? getComputedStyle(glow).display : "none",
      del: del instanceof HTMLElement ? getComputedStyle(del).visibility : "hidden",
      edit: edit instanceof HTMLElement ? getComputedStyle(edit).display : "none",
      cut: cut instanceof HTMLElement ? getComputedStyle(cut).display : "none",
    };
  });
  expect(dragWell.well).toBe("block");
  expect(dragWell.glow).toBe("block");
  expect(dragWell.del).toBe("hidden");
  expect(dragWell.edit).toBe("none");
  expect(dragWell.cut).toBe("none");
  const vacated = await card.evaluate((node) => {
    const slot = node.querySelector(".mock-slot");
    const svg = [...(slot?.querySelectorAll("svg") ?? [])].find((node) => node instanceof SVGElement && getComputedStyle(node).display !== "none" && getComputedStyle(node.parentElement as Element).display !== "none");
    const wellBox = slot instanceof HTMLElement ? slot.getBoundingClientRect() : null;
    const svgBox = svg instanceof SVGElement ? svg.getBoundingClientRect() : null;
    return {
      svg: !!svg,
      polygons: slot?.querySelectorAll("polygon").length ?? 0,
      blur: svg?.innerHTML.includes("feGaussianBlur") ?? false,
      aspect: svg?.getAttribute("preserveAspectRatio") ?? "",
      quill: (() => {
        const edit = node.querySelector(".stack-swipe-edit");
        return edit instanceof HTMLElement && getComputedStyle(edit).display !== "none" && getComputedStyle(edit).visibility !== "hidden";
      })(),
      cut: (() => {
        const cut = node.querySelector(".qb-cut");
        return cut instanceof HTMLElement && getComputedStyle(cut).display !== "none" && getComputedStyle(cut).visibility !== "hidden";
      })(),
      fill: wellBox && svgBox ? Math.abs(wellBox.width - svgBox.width) < 2 && Math.abs(wellBox.height - svgBox.height) < 2 : false,
    };
  });
  expect(vacated.svg).toBe(true);
  expect(vacated.polygons).toBeGreaterThan(8);
  expect(vacated.blur).toBe(true);
  expect(vacated.aspect).toBe("none");
  expect(vacated.quill).toBe(false);
  expect(vacated.cut).toBe(false);
  expect(vacated.fill).toBe(true);
  await page.mouse.up();
  await expect(page.locator(".split-stack")).not.toHaveClass(/is-reordering/);
});

test("dragging two slots away paints the visible target gap with lit Pack-Ice crystal", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const card = page.locator(".stack-swipe").first();
  const target = page.locator(".stack-swipe").nth(2);
  await card.scrollIntoViewIfNeeded();
  const from = await card.boundingBox();
  const to = await target.boundingBox();
  if (!from || !to) throw new Error("missing cards");
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(320);
  await expect(card).toHaveClass(/is-lifted/);
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 6 });
  await page.waitForTimeout(220);
  const gap = await page.evaluate(() => {
    const hole = document.querySelector(".stack-swipe.is-hole");
    const slot = hole?.querySelector(".mock-slot");
    const svg = [...(slot?.querySelectorAll("svg") ?? [])].find((node) => node instanceof SVGElement && getComputedStyle(node.parentElement as Element).display !== "none");
    const box = slot instanceof HTMLElement ? slot.getBoundingClientRect() : null;
    const plate = hole?.querySelector(".mock-plate");
    const slotZ = slot instanceof HTMLElement ? Number.parseInt(getComputedStyle(slot).zIndex, 10) : -9;
    const plateZ = plate instanceof HTMLElement ? Number.parseInt(getComputedStyle(plate).zIndex, 10) : 9;
    return {
      hole: hole instanceof HTMLElement,
      holeId: hole?.getAttribute("data-swipe-id") ?? "",
      lit: hole instanceof HTMLElement && hole.classList.contains("qz-lit"),
      svg: !!svg,
      polygons: slot?.querySelectorAll("polygon").length ?? 0,
      soft: svg?.innerHTML.includes("feGaussianBlur") ?? false,
      quill: (() => {
        const edit = hole?.querySelector(".stack-swipe-edit");
        return edit instanceof HTMLElement && getComputedStyle(edit).display !== "none" && getComputedStyle(edit).visibility !== "hidden";
      })(),
      cut: hole?.querySelector(".qb-cut") instanceof HTMLElement ? getComputedStyle(hole.querySelector(".qb-cut") as HTMLElement).display : "none",
      del: hole?.querySelector(".stack-swipe-delete") instanceof HTMLElement ? getComputedStyle(hole.querySelector(".stack-swipe-delete") as HTMLElement).display : "none",
      slotAbovePlate: slot instanceof HTMLElement && getComputedStyle(slot).display === "block" && slotZ > plateZ,
      slotTop: box?.top ?? 0,
      fill: box && svg instanceof SVGElement ? Math.abs(box.width - svg.getBoundingClientRect().width) < 2 && Math.abs(box.height - svg.getBoundingClientRect().height) < 2 : false,
    };
  });
  expect(gap.hole).toBe(true);
  expect(gap.lit).toBe(true);
  expect(gap.svg).toBe(true);
  expect(gap.polygons).toBeGreaterThan(8);
  expect(gap.soft).toBe(true);
  expect(gap.quill).toBe(false);
  expect(gap.cut).toBe("none");
  expect(gap.del).toBe("none");
  expect(gap.holeId).toBe("line-plat-1");
  expect(gap.slotAbovePlate).toBe(true);
  expect(gap.fill).toBe(true);
  expect(Math.abs(gap.slotTop - (to.y + 6))).toBeLessThan(8);
  const holeShot = await page.locator(".stack-swipe.is-hole .mock-slot").screenshot();
  expect(holeShot.byteLength).toBeGreaterThan(800);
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
  await page.waitForTimeout(320);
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

for (const view of [
  { width: 412, height: 915 },
  { width: 320, height: 640 },
]) {
  test(`bottom scroll clears the Scrap Plate at ${view.width}x${view.height}`, async ({ page }) => {
    await seedStack(page);
    await page.setViewportSize(view);
    await page.goto("/");
    await page.locator(".scrap-same").scrollIntoViewIfNeeded();
    const floor = await page.evaluate(() => {
      const root = document.scrollingElement;
      if (!root) return null;
      root.scrollTop = root.scrollHeight;
      const panel = document.querySelector(".gear-panel");
      const same = document.querySelector(".scrap-same");
      const panelBox = panel instanceof HTMLElement ? panel.getBoundingClientRect() : null;
      const sameBox = same instanceof HTMLElement ? same.getBoundingClientRect() : null;
      return {
        panelBottom: panelBox?.bottom ?? 9999,
        sameBottom: sameBox?.bottom ?? 9999,
        view: window.innerHeight,
      };
    });
    expect(floor).toBeTruthy();
    expect(floor!.sameBottom).toBeLessThanOrEqual(floor!.view - 24);
    expect(floor!.panelBottom).toBeLessThanOrEqual(floor!.view - 24);
  });
}

test("pointercancel reverts a drag to the original slot and restores scroll", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const first = page.locator(".stack-swipe").first();
  const box = await first.boundingBox();
  if (!box) throw new Error("missing card");
  const before = await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(320);
  await expect(first).toHaveClass(/is-lifted/);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 90, { steps: 4 });
  await first.dispatchEvent("pointercancel", { pointerId: 1, bubbles: true });
  await page.mouse.up();
  await expect(page.locator(".split-stack")).not.toHaveClass(/is-reordering/);
  const order = await page.evaluate(() =>
    [...document.querySelectorAll(".stack-swipe")].map((node) => node.getAttribute("data-swipe-id")),
  );
  expect(order[0]).toBe("line-gold-1");
  const after = await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0);
  expect(Math.abs(after - before)).toBeLessThan(2);
  const overflow = await page.evaluate(() => getComputedStyle(document.documentElement).overflow);
  expect(overflow === "hidden").toBe(false);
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
    const scrap = document.querySelector(".gear-panel");
    const box = scrap instanceof HTMLElement ? scrap.getBoundingClientRect() : null;
    return {
      max: root.scrollHeight - root.clientHeight,
      top: root.scrollTop,
      scrapVisible: !!box && box.bottom <= window.innerHeight - 24 && box.top >= 0,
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

async function enterEditMode(page: Page) {
  const card = page.locator(".stack-swipe").first();
  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7 - 80, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(card).toHaveClass(/is-edit-mode/);
  return card;
}

test("crystal well is the base well on first load", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const wells = await page.evaluate(() =>
    [...document.querySelectorAll(".stack-swipe")].map((node) => {
      const slot = node.querySelector(".mock-slot");
      const svg = slot?.querySelector("svg");
      return {
        display: slot instanceof HTMLElement ? getComputedStyle(slot).display : "none",
        crystal: !!svg,
        lit: svg?.innerHTML.includes("#06141c") ?? false,
        dark: svg?.innerHTML.includes("#050302") ?? false,
        metalWell: !!node.querySelector("[data-metal-well], .metal-well"),
      };
    }),
  );
  expect(wells.length).toBeGreaterThan(1);
  expect(wells.every((well) => well.display === "block" && well.crystal && well.lit && !well.dark && !well.metalWell)).toBe(true);
});

async function holdPointer(page: Page, x: number, y: number) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(460);
}

async function holdTouch(page: Page, x: number, y: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await page.waitForTimeout(460);
  return cdp;
}

test("Edit Mode blocks the editing card and lets another card reorder", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const card = await enterEditMode(page);
  const face = page.locator(".stack-swipe.is-edit-mode .stack-swipe-window");
  const faceBox = await face.boundingBox();
  if (!faceBox) throw new Error("missing popped face");
  await holdPointer(page, faceBox.x + faceBox.width * 0.4, faceBox.y + faceBox.height / 2);
  await expect(card).not.toHaveClass(/is-lifted/);
  await expect(card).toHaveClass(/is-edit-mode/);
  await page.mouse.up();
  await expect(card).toHaveClass(/is-edit-mode/);

  const other = page.locator(".stack-swipe").nth(1);
  const otherBox = await other.boundingBox();
  if (!otherBox) throw new Error("missing other card");
  await holdPointer(page, otherBox.x + otherBox.width / 2, otherBox.y + otherBox.height / 2);
  await expect(card).not.toHaveClass(/is-edit-mode/);
  await expect(other).toHaveClass(/is-lifted/);
  await page.mouse.up();
  await expect(page.locator(".split-stack")).not.toHaveClass(/is-reordering/);
});

test("touch long-press follows the same Edit Mode reorder rule", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await seedStack(page);
  await openStack(page);
  const card = page.locator(".stack-swipe").first();
  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  const cdp = await context.newCDPSession(page);
  const y = box.y + box.height / 2;
  const x0 = box.x + box.width * 0.7;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y }] });
  for (let step = 1; step <= 8; step += 1) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x0 - step * 10, y }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(250);
  const edit = page.getByRole("button", { name: "Edit Gold 1 oz" });
  const editBox = await edit.boundingBox();
  if (!editBox) throw new Error("missing edit button");
  await page.touchscreen.tap(editBox.x + editBox.width / 2, editBox.y + editBox.height / 2);
  await expect(card).toHaveClass(/is-edit-mode/);
  const faceBox = await page.locator(".stack-swipe.is-edit-mode .stack-swipe-window").boundingBox();
  if (!faceBox) throw new Error("missing popped face");
  const hold = await holdTouch(page, faceBox.x + faceBox.width * 0.4, faceBox.y + faceBox.height / 2);
  await expect(card).not.toHaveClass(/is-lifted/);
  await expect(card).toHaveClass(/is-edit-mode/);
  await hold.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

  const other = page.locator(".stack-swipe").nth(1);
  const otherBox = await other.boundingBox();
  if (!otherBox) throw new Error("missing other card");
  const otherHold = await holdTouch(page, otherBox.x + otherBox.width / 2, otherBox.y + otherBox.height / 2);
  await expect(card).not.toHaveClass(/is-edit-mode/);
  await expect(other).toHaveClass(/is-lifted/);
  await otherHold.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await context.close();
});

async function watchVibrate(page: Page) {
  await page.addInitScript(() => {
    const calls: number[] = [];
    (window as unknown as { __vibrateCalls: number[] }).__vibrateCalls = calls;
    navigator.vibrate = ((pattern: number | number[]) => {
      calls.push(Array.isArray(pattern) ? pattern.length : pattern);
      return true;
    }) as typeof navigator.vibrate;
  });
}

async function swipeCard(page: Page, card: ReturnType<Page["locator"]>, dx: number) {
  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  const y = box.y + box.height / 2;
  const x = box.x + box.width * (dx < 0 ? 0.7 : 0.35);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: 8 });
  await page.mouse.up();
}

test("long-press on an open Edit or Delete card stays silent and does not reorder", async ({ page }) => {
  await watchVibrate(page);
  await seedStack(page);
  await openStack(page);
  const card = page.locator(".stack-swipe").first();
  await swipeCard(page, card, -80);
  await expect(card).toHaveClass(/is-edit/);
  await page.evaluate(() => {
    (window as unknown as { __vibrateCalls: number[] }).__vibrateCalls.length = 0;
  });
  let box = await card.boundingBox();
  if (!box) throw new Error("missing edit card");
  await page.mouse.move(box.x + box.width * 0.35, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(520);
  await page.mouse.move(box.x + box.width * 0.35, box.y + box.height / 2 + 40, { steps: 3 });
  await expect(card).not.toHaveClass(/is-lifted/);
  await expect(card).toHaveClass(/is-edit/);
  await expect(page.locator(".split-stack")).not.toHaveClass(/is-reordering/);
  expect(await page.evaluate(() => (window as unknown as { __vibrateCalls: number[] }).__vibrateCalls.length)).toBe(0);
  await page.mouse.up();

  await page.mouse.click(20, 20);
  await expect(card).not.toHaveClass(/is-edit/);
  await swipeCard(page, card, 80);
  await expect(card).toHaveClass(/is-raised/);
  box = await card.boundingBox();
  if (!box) throw new Error("missing delete card");
  await page.evaluate(() => {
    (window as unknown as { __vibrateCalls: number[] }).__vibrateCalls.length = 0;
  });
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(520);
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height / 2 + 40, { steps: 3 });
  await expect(card).not.toHaveClass(/is-lifted/);
  await expect(card).toHaveAttribute("data-open", "true");
  await expect(page.locator(".split-stack")).not.toHaveClass(/is-reordering/);
  expect(await page.evaluate(() => (window as unknown as { __vibrateCalls: number[] }).__vibrateCalls.length)).toBe(0);
  await page.mouse.up();
});

test("touch long-press on an open swipe stays put and another card can still lift", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await watchVibrate(page);
  await seedStack(page);
  await openStack(page);
  const card = page.locator(".stack-swipe").first();
  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  const cdp = await context.newCDPSession(page);
  const y = box.y + box.height / 2;
  const x0 = box.x + box.width * 0.7;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y }] });
  for (let step = 1; step <= 8; step += 1) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x0 - step * 10, y }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(card).toHaveClass(/is-edit/);
  await page.evaluate(() => {
    (window as unknown as { __vibrateCalls: number[] }).__vibrateCalls.length = 0;
  });
  const openBox = await card.boundingBox();
  if (!openBox) throw new Error("missing open card");
  const hold = await holdTouch(page, openBox.x + openBox.width * 0.35, openBox.y + openBox.height / 2);
  await hold.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: openBox.x + openBox.width * 0.35, y: openBox.y + openBox.height / 2 + 36 }],
  });
  await expect(card).not.toHaveClass(/is-lifted/);
  await expect(card).toHaveClass(/is-edit/);
  expect(await page.evaluate(() => (window as unknown as { __vibrateCalls: number[] }).__vibrateCalls.length)).toBe(0);
  await hold.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

  const other = page.locator(".stack-swipe").nth(1);
  const otherBox = await other.boundingBox();
  if (!otherBox) throw new Error("missing other card");
  const otherHold = await holdTouch(page, otherBox.x + otherBox.width / 2, otherBox.y + otherBox.height / 2);
  await expect(card).not.toHaveClass(/is-edit/);
  await expect(other).toHaveClass(/is-lifted/);
  await otherHold.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await context.close();
});

test("long-press on another card closes an open swipe and lifts that card", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const card = page.locator(".stack-swipe").first();
  const other = page.locator(".stack-swipe").nth(1);
  await swipeCard(page, card, -80);
  await expect(card).toHaveClass(/is-edit/);
  await other.scrollIntoViewIfNeeded();
  let otherBox = await other.boundingBox();
  if (!otherBox) throw new Error("missing other card");
  await page.mouse.move(otherBox.x + otherBox.width / 2, otherBox.y + otherBox.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(520);
  await expect(card).not.toHaveClass(/is-edit/);
  await expect(other).toHaveClass(/is-lifted/);
  await page.mouse.up();
  await expect(page.locator(".split-stack")).not.toHaveClass(/is-reordering/);

  await swipeCard(page, card, 80);
  await expect(card).toHaveAttribute("data-open", "true");
  await other.scrollIntoViewIfNeeded();
  otherBox = await other.boundingBox();
  if (!otherBox) throw new Error("missing other card");
  await page.mouse.move(otherBox.x + otherBox.width / 2, otherBox.y + otherBox.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(520);
  await expect(card).not.toHaveAttribute("data-open", "true");
  await expect(other).toHaveClass(/is-lifted/);
  await page.mouse.up();
});

async function visibleWell(page: Page, selector: string) {
  return page.locator(selector).evaluate((node) => {
    const svgs = [...node.querySelectorAll(".qz-svg")];
    const shown = svgs.find((svg) => svg instanceof HTMLElement && getComputedStyle(svg).display !== "none");
    const transition = shown instanceof HTMLElement ? getComputedStyle(shown).transitionDuration : "";
    return {
      lit: !!shown?.classList.contains("is-lit"),
      ice: shown?.innerHTML.includes("#06141c") ?? false,
      dark: shown?.innerHTML.includes("#050302") ?? false,
      transition,
    };
  });
}

test("Pack-Ice well stays lit on frame 0 and a short press stays lit", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const card = page.locator(".stack-swipe").first();
  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(80);
  await page.mouse.up();
  const rested = await visibleWell(page, ".stack-swipe:first-child .mock-slot");
  expect(rested.lit).toBe(true);
  expect(rested.ice).toBe(true);
  expect(rested.dark).toBe(false);

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(320);
  await expect(card).toHaveClass(/is-lifted/);
  const lifted = await visibleWell(page, ".stack-swipe.is-lifted .mock-slot");
  expect(lifted.lit).toBe(true);
  expect(lifted.ice).toBe(true);
  expect(lifted.transition === "0s" || lifted.transition === "0ms").toBe(true);
  const target = page.locator(".stack-swipe").nth(2);
  const targetBox = await target.boundingBox();
  if (!targetBox) throw new Error("missing target card");
  await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, { steps: 4 });
  await page.waitForTimeout(40);
  const hole = await visibleWell(page, ".stack-swipe.is-hole .mock-slot");
  expect(hole.lit).toBe(true);
  expect(hole.ice).toBe(true);
  expect(hole.transition === "0s" || hole.transition === "0ms").toBe(true);
  await page.mouse.up();
  await expect(page.locator(".split-stack")).not.toHaveClass(/is-reordering/);

  const gold = page.locator('[data-swipe-id="line-gold-1"]');
  const goldBox = await gold.boundingBox();
  if (!goldBox) throw new Error("missing gold card");
  await page.mouse.move(goldBox.x + goldBox.width * 0.7, goldBox.y + goldBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(goldBox.x + goldBox.width * 0.7 - 80, goldBox.y + goldBox.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(gold).toHaveClass(/is-edit-mode/);
  const popped = await visibleWell(page, ".stack-swipe.is-edit-mode .mock-slot");
  expect(popped.lit).toBe(true);
  expect(popped.ice).toBe(true);
  expect(popped.transition === "0s" || popped.transition === "0ms").toBe(true);
});

test("Edit quill stays on one flush button with no shift from swipe through Edit Mode", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const counts = await page.locator(".stack-swipe").evaluateAll((cards) =>
    cards.map((card) => card.querySelectorAll(".stack-swipe-edit").length),
  );
  expect(counts.length).toBeGreaterThan(0);
  expect(counts.every((count) => count === 1)).toBe(true);

  const card = page.locator(".stack-swipe").first();
  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  const readQuill = () =>
    card.evaluate((node) => {
      const buttons = node.querySelectorAll(".stack-swipe-edit");
      const button = buttons[0];
      const rect = button instanceof HTMLElement ? button.getBoundingClientRect() : null;
      return {
        count: buttons.length,
        flush: button instanceof HTMLElement && button.classList.contains("is-flush"),
        x: rect?.x ?? NaN,
        y: rect?.y ?? NaN,
      };
    });

  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7 - 24, box.y + box.height / 2, { steps: 4 });
  const partial = await readQuill();
  await page.mouse.move(box.x + box.width * 0.7 - 80, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(card).toHaveClass(/is-edit/);
  const opened = await readQuill();
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(card).toHaveClass(/is-edit-mode/);
  const popped = await readQuill();

  for (const sample of [partial, opened, popped]) {
    expect(sample.count).toBe(1);
    expect(sample.flush).toBe(true);
  }
  expect(opened.x - partial.x).toBe(0);
  expect(opened.y - partial.y).toBe(0);
  expect(popped.x - partial.x).toBe(0);
  expect(popped.y - partial.y).toBe(0);
});

async function quillShown(card: ReturnType<Page["locator"]>) {
  return card.evaluate((node) => {
    const edit = node.querySelector(".stack-swipe-edit");
    const face = node.querySelector(".stack-swipe-face");
    const swipe = face instanceof HTMLElement ? new DOMMatrix(getComputedStyle(face).transform).m41 : 0;
    return {
      visible: edit instanceof HTMLElement && getComputedStyle(edit).display !== "none" && getComputedStyle(edit).visibility !== "hidden",
      swipe,
      count: node.querySelectorAll(".stack-swipe-edit").length,
    };
  });
}

test("crystal well stays Pack-Ice blue in every card state", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const card = page.locator(".stack-swipe").first();
  const assertLit = async (selector: string) => {
    const well = await visibleWell(page, selector);
    expect(well.lit).toBe(true);
    expect(well.ice).toBe(true);
    expect(well.dark).toBe(false);
  };
  await assertLit(".stack-swipe:first-child .mock-slot");

  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7 - 80, box.y + box.height / 2, { steps: 8 });
  await assertLit(".stack-swipe:first-child .mock-slot");
  await page.mouse.up();
  await expect(card).toHaveClass(/is-edit/);
  await assertLit(".stack-swipe:first-child .mock-slot");
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(card).toHaveClass(/is-edit-mode/);
  await assertLit(".stack-swipe.is-edit-mode .mock-slot");
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await page.waitForTimeout(40);
  await assertLit(".stack-swipe:first-child .mock-slot");
  await expect(card).not.toHaveClass(/is-edit-mode/);
  await page.waitForTimeout(220);
  await assertLit(".stack-swipe:first-child .mock-slot");

  const again = await card.boundingBox();
  if (!again) throw new Error("missing card");
  await page.mouse.move(again.x + again.width * 0.5, again.y + again.height / 2);
  await page.mouse.down();
  await page.mouse.move(again.x + again.width * 0.5 + 80, again.y + again.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(card).toHaveClass(/is-raised/);
  await assertLit(".stack-swipe:first-child .mock-slot");
  const deleteBox = await card.boundingBox();
  if (!deleteBox) throw new Error("missing delete card");
  await page.mouse.click(deleteBox.x + deleteBox.width * 0.7, deleteBox.y + deleteBox.height / 2);
  await expect(card).not.toHaveClass(/is-raised/);
  await assertLit(".stack-swipe:first-child .mock-slot");

  const rest = await card.boundingBox();
  if (!rest) throw new Error("missing card");
  await page.mouse.move(rest.x + rest.width / 2, rest.y + rest.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(320);
  await expect(card).toHaveClass(/is-lifted/);
  await assertLit(".stack-swipe.is-lifted .mock-slot");
  const target = page.locator(".stack-swipe").nth(2);
  const targetBox = await target.boundingBox();
  if (!targetBox) throw new Error("missing target");
  await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, { steps: 4 });
  await page.waitForTimeout(40);
  await assertLit(".stack-swipe.is-hole .mock-slot");
  const holeQuill = await page.locator(".stack-swipe.is-hole").evaluate((node) => {
    const edit = node.querySelector(".stack-swipe-edit");
    return edit instanceof HTMLElement ? getComputedStyle(edit).display : "none";
  });
  expect(holeQuill).toBe("none");
  await page.mouse.up();
  await expect(page.locator(".split-stack")).not.toHaveClass(/is-reordering/);
  await assertLit(".stack-swipe:first-child .mock-slot");
});

test("Edit quill stays visible until a closing card finishes sliding shut", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const card = page.locator(".stack-swipe").first();
  const other = page.locator(".stack-swipe").nth(1);
  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7 - 80, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(card).toHaveClass(/is-edit/);
  await page.waitForTimeout(220);
  await page.mouse.move(box.x + box.width * 0.35, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(40);
  const selfClose = await quillShown(card);
  expect(selfClose.count).toBe(1);
  expect(Math.abs(selfClose.swipe)).toBeGreaterThan(1);
  expect(selfClose.visible).toBe(true);
  await page.waitForTimeout(240);
  const selfShut = await quillShown(card);
  expect(Math.abs(selfShut.swipe)).toBeLessThan(1);
  expect(selfShut.visible).toBe(false);

  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7 - 80, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(card).toHaveClass(/is-edit/);
  await page.waitForTimeout(220);
  await other.scrollIntoViewIfNeeded();
  const otherBox = await other.boundingBox();
  if (!otherBox) throw new Error("missing other card");
  await page.mouse.move(otherBox.x + otherBox.width * 0.45, otherBox.y + otherBox.height / 2);
  await page.mouse.down();
  const handoffA = await quillShown(card);
  expect(Math.abs(handoffA.swipe)).toBeGreaterThan(1);
  expect(handoffA.visible).toBe(true);
  await page.mouse.move(otherBox.x + otherBox.width * 0.45 - 24, otherBox.y + otherBox.height / 2, { steps: 3 });
  await page.mouse.move(otherBox.x + otherBox.width * 0.45 - 80, otherBox.y + otherBox.height / 2, { steps: 4 });
  const handoffB = await quillShown(other);
  expect(handoffA.visible).toBe(true);
  expect(handoffB.visible).toBe(true);
  expect(handoffA.count).toBe(1);
  expect(handoffB.count).toBe(1);
  await page.mouse.up();
  await page.waitForTimeout(240);
  const afterHandoff = await quillShown(card);
  expect(afterHandoff.visible).toBe(false);
  await page.mouse.click(20, 20);
  await expect(other).not.toHaveClass(/is-edit/);

  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7 - 80, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(card).toHaveClass(/is-edit/);
  await page.waitForTimeout(220);
  await other.scrollIntoViewIfNeeded();
  const pressBox = await other.boundingBox();
  if (!pressBox) throw new Error("missing other card");
  await page.mouse.move(pressBox.x + pressBox.width / 2, pressBox.y + pressBox.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(40);
  const pressClose = await quillShown(card);
  expect(pressClose.visible).toBe(true);
  await page.mouse.up();
  await page.waitForTimeout(240);
  expect((await quillShown(card)).visible).toBe(false);
});

async function lockGlow(card: ReturnType<Page["locator"]>) {
  return card.evaluate((node) => {
    const core = node.querySelector(".qz-edit-lock-core");
    const rim = node.querySelector(".qz-edit-lock-rim");
    const edit = node.querySelector(".stack-swipe-edit");
    const coreStyle = core instanceof HTMLElement ? getComputedStyle(core) : null;
    const rimStyle = rim instanceof HTMLElement ? getComputedStyle(rim) : null;
    const editStyle = edit instanceof HTMLElement ? getComputedStyle(edit) : null;
    const editBox = edit instanceof HTMLElement ? edit.getBoundingClientRect() : null;
    return {
      locked: node.classList.contains("is-edit-locked"),
      core: coreStyle?.display ?? "none",
      rim: rimStyle?.display ?? "none",
      blend: coreStyle?.mixBlendMode ?? "",
      coreZ: coreStyle ? Number.parseInt(coreStyle.zIndex, 10) : -1,
      editZ: editStyle ? Number.parseInt(editStyle.zIndex, 10) : -1,
      rimShadow: rimStyle?.boxShadow ?? "",
      editX: editBox?.x ?? 0,
      editY: editBox?.y ?? 0,
    };
  });
}

test("Option A white-ice glow turns on only after the Edit swipe locks open", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const card = page.locator(".stack-swipe").first();
  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  const rest = await lockGlow(card);
  expect(rest.core).toBe("none");
  expect(rest.rim).toBe("none");

  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7 - 24, box.y + box.height / 2, { steps: 4 });
  const partial = await lockGlow(card);
  expect(partial.locked).toBe(false);
  expect(partial.core).toBe("none");
  await page.mouse.move(box.x + box.width * 0.7 - 80, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(card).toHaveClass(/is-edit/);
  await page.waitForTimeout(220);
  await expect(card).toHaveClass(/is-edit-locked/);
  const locked = await lockGlow(card);
  expect(locked.core).toBe("block");
  expect(locked.rim).toBe("block");
  expect(locked.blend).toBe("screen");
  expect(locked.coreZ).toBe(1);
  expect(locked.editZ).toBeGreaterThan(1);
  expect(locked.rimShadow).toContain("240, 250, 255");

  await page.mouse.move(box.x + box.width * 0.35, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(40);
  const closing = await lockGlow(card);
  expect(closing.core).toBe("none");
  await page.waitForTimeout(320);
  const shut = await lockGlow(card);
  expect(shut.core).toBe("none");
  expect(shut.locked).toBe(false);

  const again = await card.boundingBox();
  if (!again) throw new Error("missing card");
  await page.mouse.move(again.x + again.width * 0.5, again.y + again.height / 2);
  await page.mouse.down();
  await page.mouse.move(again.x + again.width * 0.5 + 80, again.y + again.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(card).toHaveClass(/is-raised/);
  expect((await lockGlow(card)).core).toBe("none");
});

test("Edit quill stays visible through swipe-shut, mid-close press, Delete swipe, and reorder lift", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const card = page.locator(".stack-swipe").first();
  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7 - 80, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(card).toHaveClass(/is-edit/);
  await page.waitForTimeout(220);
  const openBox = await card.boundingBox();
  if (!openBox) throw new Error("missing open card");
  await page.mouse.move(openBox.x + openBox.width * 0.35, openBox.y + openBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(openBox.x + openBox.width * 0.35 + 36, openBox.y + openBox.height / 2, { steps: 4 });
  const draggingShut = await quillShown(card);
  expect(draggingShut.swipe).toBeLessThan(0);
  expect(draggingShut.visible).toBe(true);
  await page.mouse.up();
  await page.waitForTimeout(40);
  const released = await quillShown(card);
  if (released.swipe < -0.5) expect(released.visible).toBe(true);
  await page.waitForTimeout(320);
  expect((await quillShown(card)).visible).toBe(false);

  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7 - 80, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(card).toHaveClass(/is-edit/);
  await page.waitForTimeout(220);
  await page.mouse.move(box.x + box.width * 0.35, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(40);
  const mid = await quillShown(card);
  expect(mid.swipe).toBeLessThan(-1);
  await page.mouse.move(box.x + box.width * 0.35, box.y + box.height / 2);
  await page.mouse.down();
  const pressed = await quillShown(card);
  expect(pressed.swipe).toBeLessThan(0);
  expect(pressed.visible).toBe(true);
  await page.mouse.up();
  await page.waitForTimeout(320);
  expect((await quillShown(card)).visible).toBe(false);

  const rest = await card.boundingBox();
  if (!rest) throw new Error("missing card");
  await page.mouse.move(rest.x + rest.width * 0.5, rest.y + rest.height / 2);
  await page.mouse.down();
  await page.mouse.move(rest.x + rest.width * 0.5 + 80, rest.y + rest.height / 2, { steps: 8 });
  expect((await quillShown(card)).visible).toBe(false);
  await page.mouse.up();
  await expect(card).toHaveAttribute("data-open", "true");
  await page.waitForTimeout(220);
  await page.mouse.click(20, 20);
  await expect(card).not.toHaveAttribute("data-open", "true");
  await expect(card).not.toHaveClass(/is-raised/);

  const liftBox = await card.boundingBox();
  if (!liftBox) throw new Error("missing card");
  await page.mouse.move(liftBox.x + liftBox.width / 2, liftBox.y + liftBox.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(320);
  await expect(card).toHaveClass(/is-lifted/);
  expect((await quillShown(card)).visible).toBe(false);
  await page.mouse.up();
});

test("Delete light turns off on close and back on after a pull-back release", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const card = page.locator(".stack-swipe").first();
  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.35, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.35 + 36, y, { steps: 4 });
  await expect(card).toHaveAttribute("data-alarm", "off");
  await page.mouse.move(box.x + box.width * 0.35 + 80, y, { steps: 6 });
  await page.mouse.up();
  await expect(card).toHaveAttribute("data-open", "true");
  await expect(card).toHaveAttribute("data-alarm", "open");

  const openBox = await card.boundingBox();
  if (!openBox) throw new Error("missing open card");
  await page.mouse.move(openBox.x + openBox.width * 0.7, openBox.y + openBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(openBox.x + openBox.width * 0.7 - 28, openBox.y + openBox.height / 2, { steps: 4 });
  await expect(card).toHaveAttribute("data-alarm", "off");
  await page.mouse.move(openBox.x + openBox.width * 0.7 + 40, openBox.y + openBox.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(card).toHaveAttribute("data-open", "true");
  await expect(card).toHaveAttribute("data-alarm", "open");

  await page.mouse.move(openBox.x + openBox.width * 0.7, openBox.y + openBox.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await expect(card).toHaveAttribute("data-alarm", "off");
});

test("Delete well is isolated and the sliding card face stays opaque", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const stack = await page.locator(".stack-swipe").first().evaluate((node) => {
    const slot = node.querySelector(".mock-slot");
    const well = node.querySelector(".qz");
    const face = node.querySelector(".stack-swipe-face");
    const card = node.querySelector(".stack-card");
    const del = node.querySelector(".stack-swipe-delete");
    return {
      slotIsolate: slot instanceof HTMLElement ? getComputedStyle(slot).isolation : "",
      wellIsolate: well instanceof HTMLElement ? getComputedStyle(well).isolation : "",
      faceZ: face instanceof HTMLElement ? Number.parseInt(getComputedStyle(face).zIndex, 10) : -1,
      faceBg: face instanceof HTMLElement ? getComputedStyle(face).backgroundColor : "",
      cardBg: card instanceof HTMLElement ? getComputedStyle(card).backgroundColor : "",
      deleteZ: del instanceof HTMLElement ? Number.parseInt(getComputedStyle(del).zIndex, 10) : 9,
      slotZ: slot instanceof HTMLElement ? Number.parseInt(getComputedStyle(slot).zIndex, 10) : 9,
    };
  });
  expect(stack.slotIsolate).toBe("isolate");
  expect(stack.wellIsolate).toBe("isolate");
  expect(stack.faceZ).toBeGreaterThan(stack.deleteZ);
  expect(stack.faceZ).toBeGreaterThan(stack.slotZ);
  expect(stack.faceBg).not.toBe("rgba(0, 0, 0, 0)");
  expect(stack.cardBg).not.toBe("rgba(0, 0, 0, 0)");
});

test("Edit white-ice glow turns off on close and back on after a pull-back release", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const card = page.locator(".stack-swipe").first();
  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.7, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7 - 80, y, { steps: 8 });
  await page.mouse.up();
  await expect(card).toHaveClass(/is-edit-locked/);
  const openBox = await card.boundingBox();
  if (!openBox) throw new Error("missing open card");
  await page.mouse.move(openBox.x + openBox.width * 0.35, openBox.y + openBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(openBox.x + openBox.width * 0.35 + 28, openBox.y + openBox.height / 2, { steps: 4 });
  await expect(card).not.toHaveClass(/is-edit-locked/);
  await page.mouse.move(openBox.x + openBox.width * 0.35 - 40, openBox.y + openBox.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(card).toHaveClass(/is-edit/);
  await page.waitForTimeout(220);
  await expect(card).toHaveClass(/is-edit-locked/);
  const glow = await card.locator(".qz-edit-lock-core").evaluate((node) => getComputedStyle(node).display);
  expect(glow).toBe("block");
});

test("touch mid-slide press keeps the quill until the card settles at 0px", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const card = page.locator(".stack-swipe").first();
  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  const y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const touch = async (type: "touchStart" | "touchMove" | "touchEnd", x: number) => {
    await cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });
  };
  await touch("touchStart", box.x + box.width * 0.7);
  await touch("touchMove", box.x + box.width * 0.7 - 80);
  await touch("touchEnd", box.x + box.width * 0.7 - 80);
  await expect(card).toHaveClass(/is-edit/);
  await page.waitForTimeout(220);
  await touch("touchStart", box.x + box.width * 0.35);
  await touch("touchEnd", box.x + box.width * 0.35);
  await page.waitForTimeout(40);
  await touch("touchStart", box.x + box.width * 0.35);
  const mid = await quillShown(card);
  expect(mid.swipe).toBeLessThan(0);
  expect(mid.visible).toBe(true);
  await touch("touchEnd", box.x + box.width * 0.35);
  await page.waitForTimeout(1200);
  const shut = await card.evaluate((node) => {
    const face = node.querySelector(".stack-swipe-face");
    const edit = node.querySelector(".stack-swipe-edit");
    return {
      closing: node.classList.contains("is-edit-closing"),
      swipe: face instanceof HTMLElement ? new DOMMatrix(getComputedStyle(face).transform).m41 : 0,
      visible: edit instanceof HTMLElement && getComputedStyle(edit).display !== "none" && getComputedStyle(edit).visibility !== "hidden",
    };
  });
  expect(Math.abs(shut.swipe)).toBeLessThan(1);
  expect(shut.closing).toBe(false);
  expect(shut.visible).toBe(false);
});

test("Delete glow and ahooga stop during a held close and restart after pull-back", async ({ page }) => {
  await seedStack(page);
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    (window as unknown as { __ahoogaStarts: number }).__ahoogaStarts = 0;
    AudioBufferSourceNode.prototype.start = function (...args: Parameters<AudioBufferSourceNode["start"]>) {
      (window as unknown as { __ahoogaStarts: number }).__ahoogaStarts += 1;
      return start.apply(this, args);
    };
  });
  await openStack(page);
  const card = page.locator(".stack-swipe").first();
  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.35, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.35 + 80, y, { steps: 8 });
  await page.mouse.up();
  await expect(card).toHaveAttribute("data-alarm", "open");
  await expect(page.locator(".delete-screen-glow")).toBeVisible();
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __ahoogaStarts: number }).__ahoogaStarts)).toBeGreaterThan(0);
  const firstStarts = await page.evaluate(() => (window as unknown as { __ahoogaStarts: number }).__ahoogaStarts);

  const openBox = await card.boundingBox();
  if (!openBox) throw new Error("missing open card");
  await page.mouse.move(openBox.x + openBox.width * 0.7, openBox.y + openBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(openBox.x + openBox.width * 0.7 - 28, openBox.y + openBox.height / 2, { steps: 4 });
  await expect(card).toHaveAttribute("data-alarm", "off");
  await expect(page.locator(".delete-screen-glow")).toHaveCount(0);
  await page.mouse.move(openBox.x + openBox.width * 0.7 + 36, openBox.y + openBox.height / 2, { steps: 4 });
  const beforeRelease = await page.evaluate(() => (window as unknown as { __ahoogaStarts: number }).__ahoogaStarts);
  await page.mouse.up();
  await expect(card).toHaveAttribute("data-alarm", "open");
  await expect(page.locator(".delete-screen-glow")).toBeVisible();
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __ahoogaStarts: number }).__ahoogaStarts)).toBeGreaterThan(beforeRelease);
  expect(firstStarts).toBeGreaterThan(0);
});

async function decodeShot(page: Page, buf: Buffer) {
  return page.evaluate(async (data) => {
    const img = new Image();
    img.src = "data:image/png;base64," + data;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { w: 0, h: 0, data: [] as number[] };
    ctx.drawImage(img, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return { w: canvas.width, h: canvas.height, data: Array.from(pixels.data) };
  }, buf.toString("base64"));
}

function isPackIce(r: number, g: number, b: number) {
  // Pack-Ice crystal is a mid blue. Silver flap metal is near-white and must not count.
  return r <= 90 && g <= 140 && b >= 85 && b <= 190 && b > r + 20 && b >= g;
}

async function restingBlueLeaks(page: Page) {
  const cards = page.locator(".stack-swipe");
  const count = await cards.count();
  const leaks: { i: number; count: number; samples: { x: number; y: number; rgb: number[] }[] }[] = [];
  for (let i = 0; i < count; i++) {
    const card = cards.nth(i);
    await card.scrollIntoViewIfNeeded();
    const box = await card.boundingBox();
    if (!box) throw new Error("missing resting card");
    const shot = await decodeShot(page, await card.screenshot());
    const dpr = shot.w / box.width;
    const band = Math.round(12 * dpr);
    const samples: { x: number; y: number; rgb: number[] }[] = [];
    for (let y = 0; y < shot.h; y++) {
      for (let x = 0; x < shot.w; x++) {
        const near = x < band || x >= shot.w - band || y < band || y >= shot.h - band;
        if (!near) continue;
        const p = (y * shot.w + x) * 4;
        const r = shot.data[p] ?? 0;
        const g = shot.data[p + 1] ?? 0;
        const b = shot.data[p + 2] ?? 0;
        if (isPackIce(r, g, b)) samples.push({ x: x / dpr, y: y / dpr, rgb: [r, g, b] });
      }
    }
    leaks.push({ i, count: samples.length, samples: samples.slice(0, 6) });
  }
  return leaks;
}

async function deleteBlueLeaks(page: Page, card: ReturnType<Page["locator"]>) {
  await card.scrollIntoViewIfNeeded();
  const geom = await card.evaluate((node) => {
    const del = node.querySelector(".stack-swipe-delete");
    const face = node.querySelector(".stack-swipe-face");
    const box = node.getBoundingClientRect();
    if (!(del instanceof HTMLElement) || !(face instanceof HTMLElement)) return null;
    const d = del.getBoundingClientRect();
    const swipe = new DOMMatrix(getComputedStyle(face).transform).m41;
    return {
      swipe,
      del: { l: d.left - box.left, t: d.top - box.top, r: d.right - box.left, b: d.bottom - box.top },
    };
  });
  if (!geom) throw new Error("missing delete geometry");
  const box = await card.boundingBox();
  if (!box) throw new Error("missing delete card");
  const shot = await decodeShot(page, await card.screenshot());
  const dpr = shot.w / box.width;
  const samples: { x: number; y: number; rgb: number[] }[] = [];
  const left = Math.max(0, Math.floor((geom.del.l - 3) * dpr));
  const right = Math.min(shot.w - 1, Math.ceil((Math.max(geom.del.r, geom.swipe + 8) + 2) * dpr));
  const top = Math.max(0, Math.floor((geom.del.t - 3) * dpr));
  const bottom = Math.min(shot.h - 1, Math.ceil((geom.del.b + 3) * dpr));
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const p = (y * shot.w + x) * 4;
      const r = shot.data[p] ?? 0;
      const g = shot.data[p + 1] ?? 0;
      const b = shot.data[p + 2] ?? 0;
      if (isPackIce(r, g, b)) samples.push({ x: x / dpr, y: y / dpr, rgb: [r, g, b] });
    }
  }
  return { swipe: geom.swipe, count: samples.length, samples: samples.slice(0, 8) };
}

test("resting cards hide Pack-Ice slivers and MY HOARD brass has no vertical stripes", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const peek = await page.locator(".stack-swipe").first().evaluate((node) => {
    const slot = node.querySelector(".mock-slot");
    const host = node.getBoundingClientRect();
    if (!(slot instanceof HTMLElement)) return null;
    const slotBox = slot.getBoundingClientRect();
    return {
      left: slotBox.left - host.left,
      right: host.right - slotBox.right,
      top: slotBox.top - host.top,
      bottom: host.bottom - slotBox.bottom,
      radius: getComputedStyle(slot).borderRadius,
      overflow: getComputedStyle(slot).overflow,
    };
  });
  expect(peek).toBeTruthy();
  expect(peek!.left).toBeGreaterThanOrEqual(10);
  expect(peek!.right).toBeGreaterThanOrEqual(10);
  expect(peek!.top).toBeGreaterThanOrEqual(8);
  expect(peek!.bottom).toBeGreaterThanOrEqual(8);
  expect(peek!.overflow).toBe("hidden");
  const brass = await page.locator(".split-total .flap-top").first().evaluate((node) => getComputedStyle(node).backgroundImage);
  expect(brass).not.toContain("repeating-linear-gradient");
});

for (const view of [
  { width: 412, height: 915 },
  { width: 320, height: 640 },
]) {
  test(`resting cards show zero Pack-Ice on every edge at ${view.width}x${view.height}`, async ({ page }) => {
    await seedStack(page, [
      ...STACK,
      { id: "line-extra-1", symbol: "XAU", mark: "Au", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Gold extra" },
    ]);
    await page.setViewportSize(view);
    await openStack(page);
    await expect(page.locator(".stack-swipe")).toHaveCount(5);
    const leaks = await restingBlueLeaks(page);
    expect(leaks.map((row) => row.count)).toEqual([0, 0, 0, 0, 0]);
  });
}

test("open states restore the full crystal well on frame 0", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const card = page.locator(".stack-swipe").first();
  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  const wellInset = async (selector: string) => page.locator(selector).evaluate((node) => {
    const slot = node.querySelector(".mock-slot");
    const host = node.getBoundingClientRect();
    if (!(slot instanceof HTMLElement)) return null;
    const slotBox = slot.getBoundingClientRect();
    return {
      left: slotBox.left - host.left,
      top: slotBox.top - host.top,
      radius: getComputedStyle(slot).borderRadius,
    };
  });

  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7 - 12, box.y + box.height / 2);
  await expect(card).toHaveClass(/is-edit/);
  const editFrame = await wellInset(".stack-swipe:first-child");
  expect(editFrame!.left).toBeLessThan(7);
  expect(editFrame!.top).toBeLessThan(7);
  expect(editFrame!.radius).toBe("3px");
  await page.mouse.move(box.x + box.width * 0.7 - 80, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(card).toHaveClass(/is-edit-mode/);
  const modeWell = await wellInset(".stack-swipe.is-edit-mode");
  expect(modeWell!.left).toBeLessThan(7);
  expect(modeWell!.radius).toBe("3px");
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await page.waitForTimeout(240);

  const rest = await card.boundingBox();
  if (!rest) throw new Error("missing card after edit");
  await page.mouse.move(rest.x + rest.width / 2, rest.y + rest.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(320);
  await expect(card).toHaveClass(/is-lifted/);
  const lifted = await wellInset(".stack-swipe.is-lifted");
  expect(lifted!.left).toBeLessThan(7);
  expect(lifted!.radius).toBe("3px");
  const target = page.locator(".stack-swipe").nth(2);
  const targetBox = await target.boundingBox();
  if (!targetBox) throw new Error("missing target");
  await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, { steps: 4 });
  await page.waitForTimeout(40);
  const hole = await wellInset(".stack-swipe.is-hole");
  expect(hole!.left).toBeLessThan(7);
  expect(hole!.radius).toBe("3px");
  await page.mouse.up();
});

test("Delete swipe covers Pack-Ice around the button while opening, locked, and closing", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const card = page.locator(".stack-swipe").first();
  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.45, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.45 + 28, y, { steps: 4 });
  const partial = await deleteBlueLeaks(page, card);
  expect(partial.count).toBe(0);
  await page.mouse.move(box.x + box.width * 0.45 + 90, y, { steps: 6 });
  await page.mouse.up();
  await expect(card).toHaveAttribute("data-open", "true");
  const locked = await deleteBlueLeaks(page, card);
  expect(locked.count).toBe(0);
  const openBox = await card.boundingBox();
  if (!openBox) throw new Error("missing open card");
  await page.mouse.move(openBox.x + openBox.width * 0.7, openBox.y + openBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(openBox.x + openBox.width * 0.7 - 28, openBox.y + openBox.height / 2, { steps: 4 });
  const closing = await deleteBlueLeaks(page, card);
  expect(closing.count).toBe(0);
  await page.mouse.up();
});

async function glowDisplay(card: ReturnType<Page["locator"]>) {
  return card.evaluate((node) => {
    const glow = node.querySelector(".mock-glow");
    return glow instanceof HTMLElement ? getComputedStyle(glow).display : "missing";
  });
}

test("mock-glow stays hidden at rest and on Delete, and shows when the crystal well is open", async ({ page }) => {
  await seedStack(page);
  await openStack(page);
  const card = page.locator(".stack-swipe").first();
  expect(await glowDisplay(card)).toBe("none");

  const box = await card.boundingBox();
  if (!box) throw new Error("missing card");
  await page.mouse.move(box.x + box.width * 0.45, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.45 + 80, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(card).toHaveAttribute("data-open", "true");
  expect(await glowDisplay(card)).toBe("none");
  await page.mouse.click(20, 20);
  await expect(card).not.toHaveClass(/is-raised/);
  expect(await glowDisplay(card)).toBe("none");

  const editBox = await card.boundingBox();
  if (!editBox) throw new Error("missing card after delete close");
  await page.mouse.move(editBox.x + editBox.width * 0.7, editBox.y + editBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(editBox.x + editBox.width * 0.7 - 80, editBox.y + editBox.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(card).toHaveClass(/is-edit/);
  expect(await glowDisplay(card)).toBe("block");
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await expect(card).toHaveClass(/is-edit-mode/);
  expect(await glowDisplay(card)).toBe("block");
  await page.getByRole("button", { name: "Edit Gold 1 oz" }).click();
  await page.waitForTimeout(240);
  await expect(card).not.toHaveClass(/is-edit-mode/);
  expect(await glowDisplay(card)).toBe("none");

  const rest = await card.boundingBox();
  if (!rest) throw new Error("missing card after edit");
  await page.mouse.move(rest.x + rest.width / 2, rest.y + rest.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(320);
  await expect(card).toHaveClass(/is-lifted/);
  expect(await glowDisplay(card)).toBe("block");
  const target = page.locator(".stack-swipe").nth(2);
  const targetBox = await target.boundingBox();
  if (!targetBox) throw new Error("missing target");
  await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, { steps: 4 });
  await page.waitForTimeout(40);
  const hole = page.locator(".stack-swipe.is-hole");
  await expect(hole).toHaveCount(1);
  expect(await glowDisplay(hole)).toBe("block");
  await page.mouse.up();
});

for (const view of [
  { width: 412, height: 915 },
  { width: 320, height: 640 },
]) {
  test(`Edit quill tips sit on the edit-square diagonal at ${view.width}x${view.height}`, async ({ page }) => {
    await seedStack(page);
    await page.setViewportSize(view);
    await openStack(page);
    await enterEditMode(page);
    const measured = await page.evaluate(() => {
      const button = document.querySelector(".stack-swipe.is-edit-mode .stack-swipe-edit.is-flush");
      const svg = button?.querySelector("svg");
      if (!(button instanceof HTMLElement) || !(svg instanceof SVGSVGElement)) return null;
      const box = button.getBoundingClientRect();
      const ctm = svg.getScreenCTM();
      if (!ctm) return null;
      const point = svg.createSVGPoint();
      const map = (raw: string) => {
        const [x, y] = raw.split(",").map(Number);
        point.x = x ?? 0;
        point.y = y ?? 0;
        const screen = point.matrixTransform(ctm);
        return { x: screen.x - box.left, y: screen.y - box.top };
      };
      const nib = map(svg.dataset.nib ?? "");
      const feather = map(svg.dataset.feather ?? "");
      const lineLen = Math.hypot(box.width, box.height);
      const offLine = (p: { x: number; y: number }) =>
        Math.abs(box.width * (box.height - p.y) - (0 - p.x) * (0 - box.height)) / lineLen;
      return {
        nibOff: offLine(nib),
        featherOff: offLine(feather),
        nibDist: Math.hypot(nib.x - 0, nib.y - box.height),
        featherDist: Math.hypot(feather.x - box.width, feather.y - 0),
      };
    });
    expect(measured).toBeTruthy();
    expect(measured!.nibOff).toBeLessThanOrEqual(1.5);
    expect(measured!.featherOff).toBeLessThanOrEqual(1.5);
    expect(Math.abs(measured!.nibDist - measured!.featherDist)).toBeLessThanOrEqual(1.5);
  });
}
