import { expect, test, type Page } from "@playwright/test";

async function openTune(page: Page) {
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator(".reel-tune-dock")).toHaveAttribute("data-clear", "true", { timeout: 5000 });
  await page.locator(".reel-tune-toggle").evaluate((button) => (button as HTMLButtonElement).click());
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

test("Tune panel switches free-coast sound modes and the min-speed slider", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await openTune(page);
  await expect(page.getByRole("button", { name: "Freewheel ticks" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Freewheel loop" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Fortune wheel" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Split-flap" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Muffled pawl" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Silent" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Layer" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Swap" })).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#reel-tune-coast-volume")).toHaveValue("35");
  await expect(page.locator("#reel-tune-coast-min-speed")).toHaveValue("12");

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
  await expect(page.locator("#reel-tune-coast-volume")).toHaveValue("30");
  await press(page, "Increase Coast sound volume");
  await expect(page.locator("#reel-tune-coast-volume")).toHaveValue("35");
  await press(page, "Decrease Coast sound volume");
  await expect(page.locator("#reel-tune-coast-volume")).toHaveValue("30");

  for (let step = 0; step < 5; step += 1) {
    await press(page, "Decrease Coast sound min speed");
  }
  await expect(page.locator("#reel-tune-coast-min-speed")).toHaveValue("7");
  await press(page, "Increase Coast sound min speed");
  await expect(page.locator("#reel-tune-coast-min-speed")).toHaveValue("8");
  await press(page, "Decrease Coast sound min speed");
  await expect(page.locator("#reel-tune-coast-min-speed")).toHaveValue("7");

  await page.reload();
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await openTune(page);
  await expect(page.getByRole("button", { name: "Silent" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Swap" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#reel-tune-coast-volume")).toHaveValue("30");
  await expect(page.locator("#reel-tune-coast-min-speed")).toHaveValue("7");

  await press(page, "Reset");
  await expect(page.getByRole("button", { name: "Freewheel ticks" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Layer" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#reel-tune-coast-volume")).toHaveValue("35");
  await expect(page.locator("#reel-tune-coast-min-speed")).toHaveValue("12");
});

for (const width of [320, 412]) {
  test(`free-coast mode buttons wrap cleanly at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 915 });
    await page.goto("/");
    await page.getByRole("slider", { name: "Metal reel" }).waitFor();
    await openTune(page);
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
  });
}
