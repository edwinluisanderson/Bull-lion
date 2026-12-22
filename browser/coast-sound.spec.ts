import { expect, test, type Page } from "@playwright/test";

async function openTune(page: Page) {
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator(".reel-tune-dock")).toHaveAttribute("data-clear", "true", { timeout: 5000 });
  await page.locator(".reel-tune-toggle").evaluate((button) => (button as HTMLButtonElement).click());
  await expect(page.getByRole("button", { name: "Coast sound", exact: true })).toBeVisible();
}

async function expandCoast(page: Page) {
  const toggle = page.getByRole("button", { name: "Coast sound", exact: true });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") {
    await toggle.evaluate((button) => (button as HTMLButtonElement).click());
  }
  await expect(page.getByRole("group", { name: "Free-coast sound" })).toBeVisible();
}

async function press(page: Page, name: string) {
  await page.getByRole("button", { name }).evaluate((button) => (button as HTMLButtonElement).click());
}

async function modeLayout(page: Page) {
  return page.getByRole("group", { name: "Free-coast sound" }).locator(".reel-tune-coast-option").evaluateAll((buttons) => {
    const boxes = buttons.map((button) => {
      const box = button.getBoundingClientRect();
      return {
        name: button.textContent ?? "",
        left: box.left,
        top: box.top,
        right: box.right,
        bottom: box.bottom,
        width: box.width,
        height: box.height,
      };
    });
    const rows = new Set(boxes.map((box) => Math.round(box.top)));
    let overlap = false;
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i]!;
        const b = boxes[j]!;
        if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) overlap = true;
      }
    }
    const overflow = boxes.some((box) => box.left < 0 || box.right > window.innerWidth + 0.5);
    return { boxes, rows: rows.size, overlap, overflow };
  });
}

async function coastSectionLayout(page: Page) {
  return page.locator(".reel-tune-panel").evaluate((panel) => {
    const nodes = [panel, ...panel.querySelectorAll("button, input, label, span")];
    const boxes = nodes.map((node) => {
      const box = node.getBoundingClientRect();
      return { left: box.left, top: box.top, right: box.right, bottom: box.bottom, width: box.width, height: box.height };
    });
    const overflow = boxes.some((box) => box.width > 0 && (box.left < -0.5 || box.right > window.innerWidth + 0.5));
    const offscreen = boxes.some(
      (box) => box.width > 0 && box.height > 0 && (box.top < -0.5 || box.bottom > window.innerHeight + 0.5),
    );
    const panelBox = panel.getBoundingClientRect();
    return {
      overflow,
      offscreen,
      pageOverflow: document.documentElement.scrollWidth > window.innerWidth + 0.5,
      panelTop: panelBox.top,
      panelBottom: panelBox.bottom,
    };
  });
}

test("Tune panel switches free-coast sound modes and the min-speed slider", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await openTune(page);
  await expandCoast(page);
  await expect(page.getByRole("button", { name: "Freewheel ticks" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Freewheel loop" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Fortune wheel" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Split-flap" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Muffled pawl" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Silent" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Layer" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Swap" })).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#reel-tune-coast-volume")).toHaveValue("10");
  await expect(page.locator("#reel-tune-coast-min-speed")).toHaveValue("10");

  await press(page, "Freewheel loop");
  await expect(page.getByRole("button", { name: "Freewheel loop" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Freewheel ticks" })).toHaveAttribute("aria-pressed", "false");

  await press(page, "Fortune wheel");
  await expect(page.getByRole("button", { name: "Fortune wheel" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Freewheel loop" })).toHaveAttribute("aria-pressed", "false");

  await press(page, "Muffled pawl");
  await expect(page.getByRole("button", { name: "Muffled pawl" })).toHaveAttribute("aria-pressed", "true");

  await press(page, "Silent");
  await expect(page.getByRole("button", { name: "Silent" })).toHaveAttribute("aria-pressed", "true");

  await press(page, "Swap");
  await expect(page.getByRole("button", { name: "Swap" })).toHaveAttribute("aria-pressed", "true");
  await press(page, "Decrease Coast sound volume");
  await expect(page.locator("#reel-tune-coast-volume")).toHaveValue("5");
  await press(page, "Increase Coast sound volume");
  await expect(page.locator("#reel-tune-coast-volume")).toHaveValue("10");
  await press(page, "Decrease Coast sound volume");
  await expect(page.locator("#reel-tune-coast-volume")).toHaveValue("5");

  for (let step = 0; step < 5; step += 1) {
    await press(page, "Decrease Coast sound min speed");
  }
  await expect(page.locator("#reel-tune-coast-min-speed")).toHaveValue("5");
  await press(page, "Increase Coast sound min speed");
  await expect(page.locator("#reel-tune-coast-min-speed")).toHaveValue("6");
  await press(page, "Decrease Coast sound min speed");
  await expect(page.locator("#reel-tune-coast-min-speed")).toHaveValue("5");

  await page.reload();
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await openTune(page);
  await expandCoast(page);
  await expect(page.getByRole("button", { name: "Silent" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Swap" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#reel-tune-coast-volume")).toHaveValue("5");
  await expect(page.locator("#reel-tune-coast-min-speed")).toHaveValue("5");

  await press(page, "Reset");
  await expect(page.getByRole("button", { name: "Freewheel ticks" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Layer" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#reel-tune-coast-volume")).toHaveValue("10");
  await expect(page.locator("#reel-tune-coast-min-speed")).toHaveValue("10");
});

test("Coast sound stays collapsed when Tune opens and expands on tap", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await openTune(page);
  const toggle = page.getByRole("button", { name: "Coast sound", exact: true });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("group", { name: "Free-coast sound" })).toHaveCount(0);
  await expect(page.locator("#reel-tune-coast-volume")).toHaveCount(0);
  const collapsedHeight = await page.locator(".reel-tune-panel").evaluate((panel) => panel.getBoundingClientRect().height);
  const toggleBox = await toggle.boundingBox();
  expect(toggleBox?.height ?? 0).toBeGreaterThanOrEqual(44);

  await toggle.evaluate((button) => (button as HTMLButtonElement).click());
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("group", { name: "Free-coast sound" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Layer" })).toBeVisible();
  await expect(page.locator("#reel-tune-coast-volume")).toBeVisible();
  await expect(page.locator("#reel-tune-coast-min-speed")).toBeVisible();
  const expandedHeight = await page.locator(".reel-tune-panel").evaluate((panel) => panel.getBoundingClientRect().height);
  expect(expandedHeight).toBeGreaterThan(collapsedHeight + 80);

  await press(page, "Fortune wheel");
  await expect(page.getByRole("button", { name: "Fortune wheel" })).toHaveAttribute("aria-pressed", "true");
  await press(page, "Swap");
  await expect(page.getByRole("button", { name: "Swap" })).toHaveAttribute("aria-pressed", "true");
  await press(page, "Increase Coast sound volume");
  await expect(page.locator("#reel-tune-coast-volume")).toHaveValue("15");
  await press(page, "Increase Coast sound min speed");
  await expect(page.locator("#reel-tune-coast-min-speed")).toHaveValue("11");

  await toggle.evaluate((button) => (button as HTMLButtonElement).click());
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("group", { name: "Free-coast sound" })).toHaveCount(0);
  await expect(page.locator(".reel-tune-coast-summary")).toHaveText("Fortune wheel · Swap · 15% · 11");

  await press(page, "Close");
  await openTune(page);
  await expect(page.getByRole("button", { name: "Coast sound", exact: true })).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("group", { name: "Free-coast sound" })).toHaveCount(0);
});

for (const width of [320, 412]) {
  test(`free-coast mode buttons wrap cleanly at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 915 });
    await page.goto("/");
    await page.getByRole("slider", { name: "Metal reel" }).waitFor();
    await openTune(page);
    const collapsed = await coastSectionLayout(page);
    expect(collapsed.overflow).toBe(false);
    expect(collapsed.offscreen).toBe(false);
    expect(collapsed.pageOverflow).toBe(false);
    expect(collapsed.panelTop).toBeGreaterThanOrEqual(0);
    expect(collapsed.panelBottom).toBeLessThanOrEqual((width === 320 ? 640 : 915) + 0.5);
    const collapsedDock = await page.locator(".reel-tune-panel").boundingBox();
    expect(collapsedDock?.height ?? 0).toBeLessThan(width === 320 ? 280 : 240);

    await expandCoast(page);
    const layout = await modeLayout(page);
    expect(layout.boxes).toHaveLength(6);
    expect(layout.boxes.map((box) => box.name)).toEqual([
      "Freewheel ticks",
      "Freewheel loop",
      "Fortune wheel",
      "Split-flap",
      "Muffled pawl",
      "Silent",
    ]);
    expect(layout.rows).toBeGreaterThanOrEqual(2);
    expect(layout.overlap).toBe(false);
    expect(layout.overflow).toBe(false);
    await expect(page.getByRole("button", { name: "Layer" })).toBeVisible();
    await expect(page.locator("#reel-tune-coast-volume")).toBeVisible();
    const volumeBox = await page.locator("#reel-tune-coast-volume").boundingBox();
    expect(volumeBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    for (const box of layout.boxes) {
      expect(box.width, box.name).toBeGreaterThanOrEqual(44);
      expect(box.height, box.name).toBeGreaterThanOrEqual(44);
    }
    const expanded = await coastSectionLayout(page);
    expect(expanded.overflow).toBe(false);
    expect(expanded.offscreen).toBe(false);
    expect(expanded.pageOverflow).toBe(false);
    expect(expanded.panelTop).toBeGreaterThanOrEqual(0);
    expect(expanded.panelBottom).toBeLessThanOrEqual((width === 320 ? 640 : 915) + 0.5);
  });
}
