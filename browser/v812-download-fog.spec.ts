import { expect, test } from "@playwright/test";

import { APP_VERSION, PREVIEW_ROUND } from "../lib/version";

async function openTune(page: import("@playwright/test").Page) {
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator(".reel-tune-dock")).toHaveAttribute("data-clear", "true", { timeout: 5000 });
  await page.locator(".reel-tune-toggle").evaluate((button) => (button as HTMLButtonElement).click());
  await expect(page.locator(".reel-tune-topbar-title")).toHaveText("Tune");
}

test("local and CI keep the clean v8.12 badge", async ({ page }) => {
  await page.goto("/");
  expect(PREVIEW_ROUND).toBe(1);
  await expect(page.locator(".app-version")).toHaveText(APP_VERSION);
  await expect(page.locator(".app-version")).toHaveText("v8.12");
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
