import { expect, test } from "@playwright/test";

const CARD = [{ id: "line-gold-1", symbol: "XAU", mark: "Au", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Gold 1 oz" }];

test("disabled Download ignores pointers until My Stack has a card", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await page.evaluate(() => localStorage.removeItem("bull-lion-stack"));
  await page.reload();
  const download = page.locator(".stack-download");
  await download.scrollIntoViewIfNeeded();
  await expect(download).toBeDisabled();
  await expect(download).toHaveCSS("pointer-events", "none");

  await page.evaluate((rows) => {
    localStorage.setItem("bull-lion-stack", JSON.stringify(rows));
  }, CARD);
  await page.reload();
  await download.scrollIntoViewIfNeeded();
  await expect(download).toBeEnabled();
  await expect(download).not.toHaveCSS("pointer-events", "none");
});

test("the three reels stay on one row at 412px and 320px", async ({ page }) => {
  await page.goto("/");
  for (const width of [412, 320]) {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 915 });
    const reelY = await page.evaluate(() =>
      ["Metal reel", "Weight reel", "Count reel"].map((name) => {
        const node = document.querySelector(`[aria-label="${name}"]`);
        return node instanceof HTMLElement ? node.getBoundingClientRect().y : null;
      }),
    );
    expect(reelY.every((y) => y != null)).toBe(true);
    expect(Math.abs((reelY[0] ?? 0) - (reelY[2] ?? 99))).toBeLessThan(4);
  }
});
