import { expect, test } from "@playwright/test";

import { APP_VERSION } from "../lib/version";

async function openTune(page: import("@playwright/test").Page) {
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator(".reel-tune-dock")).toHaveAttribute("data-clear", "true", { timeout: 5000 });
  await page.locator(".reel-tune-toggle").evaluate((button) => (button as HTMLButtonElement).click());
  await expect(page.locator(".reel-tune-topbar-title")).toHaveText("Tune");
}

test("local and CI keep the clean v8.12 badge", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".app-version")).toHaveText(APP_VERSION);
});

test("Board & Navigation shows the Download slider", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await openTune(page);
  await page.getByRole("button", { name: "Sounds" }).click();
  await page.getByRole("button", { name: "Board & Navigation", exact: true }).click();
  await expect(page.getByRole("slider", { name: "Download", exact: true })).toBeVisible();
  await expect(page.getByRole("slider", { name: "Download", exact: true })).toHaveValue("55");
  await expect(page.getByRole("slider", { name: "Download tick" })).toHaveCount(0);
});

test("scrap-plate actions stack vertically with the v8.12-2 wording", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await expect(page.getByRole("button", { name: "Reset fog hint" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete all cards" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Pull lever: Keep same" })).toHaveCount(0);
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator(".settings-tray.is-docked")).toBeVisible();
  await page.waitForTimeout(400);
  const reset = page.getByRole("button", { name: "FOG RESET" });
  const clear = page.getByRole("button", { name: "DELETE ALL", exact: true });
  const lever = page.getByRole("switch", { name: "RANDOM" });
  await expect(reset).toBeVisible();
  await expect(page.getByRole("button", { name: "Lift DELETE ALL cover" })).toBeVisible();
  await expect(lever).toBeVisible();
  await expect(lever).toHaveAttribute("aria-checked", "false");
  await lever.click();
  await expect(lever).toHaveAttribute("aria-checked", "true");
  await lever.click();
  await expect(lever).toHaveAttribute("aria-checked", "false");

  for (const width of [412, 320]) {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 915 });
    await expect(reset).toBeVisible();
    await expect(clear).toBeVisible();
    const layout = await page.evaluate(() => {
      const tray = document.querySelector(".settings-tray");
      const fog = document.querySelector(".settings-fog");
      const del = document.querySelector(".settings-delete-bay");
      const random = document.querySelector('[aria-label="RANDOM"]');
      if (!(tray instanceof HTMLElement) || !(fog instanceof HTMLElement) || !(del instanceof HTMLElement) || !(random instanceof HTMLElement)) {
        return null;
      }
      const boxes = [fog, del, random].map((node) => node.getBoundingClientRect());
      return {
        labels: ["FOG RESET", "DELETE ALL", "RANDOM"],
        overflow: boxes.some((item) => item.left < -0.5 || item.right > window.innerWidth + 0.5),
        pageOverflow: document.documentElement.scrollWidth > window.innerWidth + 0.5,
        heights: boxes.map((item) => item.height),
        widths: boxes.map((item) => item.width),
      };
    });
    expect(layout, `settings tray actions at ${width}px`).toBeTruthy();
    expect(layout?.labels).toEqual(["FOG RESET", "DELETE ALL", "RANDOM"]);
    expect(layout?.overflow, `scrap dock overflow at ${width}px`).toBe(false);
    expect(layout?.pageOverflow, `page overflow at ${width}px`).toBe(false);
    for (const height of layout?.heights ?? []) expect(height, `scrap button height at ${width}px`).toBeGreaterThanOrEqual(44);
    for (const buttonWidth of layout?.widths ?? []) expect(buttonWidth, `scrap button width at ${width}px`).toBeGreaterThan(44);
  }
});

test("Scrap Plate nameplate and subtitle sit above Reset fog hint", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  const tag = page.locator(".scrap-plate-tag");
  const note = page.locator(".scrap-plate-note");
  await expect(page.getByRole("button", { name: "Reset fog hint" })).toHaveCount(0);
  await expect(tag).toBeVisible();
  await expect(note).toHaveText("Temporary workspace.");
  await expect(tag.locator(".gauge-nameplate-cut")).toHaveText("Scrap Plate");

  for (const width of [412, 320]) {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 915 });
    await tag.scrollIntoViewIfNeeded();
    await expect(tag).toBeVisible();
    await expect(note).toBeVisible();
    const layout = await page.evaluate(() => {
      const plate = document.querySelector(".scrap-plate-tag");
      const subtitle = document.querySelector(".scrap-plate-note");
      if (!(plate instanceof HTMLElement) || !(subtitle instanceof HTMLElement)) {
        return null;
      }
      const a = plate.getBoundingClientRect();
      const b = subtitle.getBoundingClientRect();
      const overflow = [a, b].some((box) => box.left < -0.5 || box.right > window.innerWidth + 0.5);
      const clipped = [plate, subtitle].some((node) => node.scrollWidth > node.clientWidth + 0.5);
      return {
        order: a.bottom <= b.top + 0.5,
        overlap: a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top,
        overflow,
        clipped,
        pageOverflow: document.documentElement.scrollWidth > window.innerWidth + 0.5,
        centered: Math.abs((a.left + a.right) / 2 - window.innerWidth / 2) < 24,
      };
    });
    expect(layout, `scrap plate heading at ${width}px`).toBeTruthy();
    expect(layout?.order, `nameplate then subtitle then Reset fog hint at ${width}px`).toBe(true);
    expect(layout?.overlap, `scrap plate heading overlap at ${width}px`).toBe(false);
    expect(layout?.overflow, `scrap plate heading overflow at ${width}px`).toBe(false);
    expect(layout?.clipped, `scrap plate heading clipped at ${width}px`).toBe(false);
    expect(layout?.pageOverflow, `page overflow at ${width}px`).toBe(false);
    expect(layout?.centered, `Scrap Plate centered at ${width}px`).toBe(true);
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
