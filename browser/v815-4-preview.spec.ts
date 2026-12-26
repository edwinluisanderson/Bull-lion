import { expect, test, type Page } from "@playwright/test";

async function touchDown(page: Page, selector: string) {
  const button = page.locator(selector).first();
  await button.scrollIntoViewIfNeeded();
  const box = await button.boundingBox();
  if (!box) throw new Error(`missing ${selector}`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.evaluate(
    ({ selector, x, y }) => {
      const node = document.querySelector(selector);
      if (!(node instanceof HTMLElement)) throw new Error(`missing ${selector}`);
      const fire = (type: string, buttons: number) => {
        node.dispatchEvent(
          new PointerEvent(type, {
            bubbles: type !== "pointerenter",
            cancelable: true,
            pointerId: 9,
            pointerType: "touch",
            clientX: x,
            clientY: y,
            button: 0,
            buttons,
          }),
        );
      };
      fire("pointerenter", 1);
      fire("pointerdown", 1);
    },
    { selector, x, y },
  );
  return button;
}

test("raw touch-down does not press Download, Info, or Gear", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "bull-lion-stack",
      JSON.stringify([{ id: "line-gold-1", symbol: "XAU", mark: "Au", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Gold 1 oz" }]),
    );
  });
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  for (const selector of [".stack-download", ".assay-info", ".hp-settings"]) {
    const button = await touchDown(page, selector);
    await expect(button).not.toHaveClass(/is-pressing/);
    const transform = await button.evaluate((node) => {
      const svg = node.querySelector("svg");
      return svg ? getComputedStyle(svg).transform : "none";
    });
    expect(transform === "none" || transform === "matrix(1, 0, 0, 1, 0, 0)").toBe(true);
  }

  await page.setViewportSize({ width: 320, height: 640 });
  for (const selector of [".stack-download", ".assay-info", ".hp-settings"]) {
    const button = await touchDown(page, selector);
    await expect(button).not.toHaveClass(/is-pressing/);
  }
});

test("a touch scroll starting on melt and header buttons keeps the page moving", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "bull-lion-stack",
      JSON.stringify([{ id: "line-gold-1", symbol: "XAU", mark: "Au", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Gold 1 oz" }]),
    );
  });
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  for (const selector of ["button.rounded-lamp", ".assay-info", ".hp-settings", ".stack-download"]) {
    const button = page.locator(selector).first();
    await button.scrollIntoViewIfNeeded();
    const box = await button.boundingBox();
    if (!box) throw new Error(`missing ${selector}`);
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const before = await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0);
    await page.evaluate(
      ({ selector, x, y }) => {
        const node = document.querySelector(selector);
        if (!(node instanceof HTMLElement)) throw new Error(`missing ${selector}`);
        const touchAt = (type: string, clientY: number) => {
          const touch = new Touch({ identifier: 1, target: node, clientX: x, clientY });
          node.dispatchEvent(
            new TouchEvent(type, {
              bubbles: true,
              cancelable: true,
              touches: type === "touchend" ? [] : [touch],
              changedTouches: [touch],
            }),
          );
        };
        touchAt("touchstart", y);
        for (let step = 1; step <= 4; step += 1) touchAt("touchmove", y - step * 16);
        touchAt("touchend", y - 64);
      },
      { selector, x, y },
    );
    const after = await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0);
    expect(after).toBeGreaterThan(before + 8);
    const jumped = Math.abs(after - before);
    expect(jumped).toBeLessThan(220);
  }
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
