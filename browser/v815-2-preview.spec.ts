import { expect, test } from "@playwright/test";

test("gold purity crossfades to fineness without a dark blink", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity-face", "karat");
  await page.waitForTimeout(400);
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity-face", "karat");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity-face", "decimal", { timeout: 2500 });
  const overlap = await page.locator('[data-unit="purity"] .mk-pane').count();
  expect(overlap).toBeGreaterThanOrEqual(1);
});

test("an un-popped dial drag scrolls the page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await page.goto("/");
  const ball = page.locator(".pull-ball");
  await ball.scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    const node = document.querySelector(".pull-ball");
    if (!(node instanceof HTMLElement)) return;
    const top = node.getBoundingClientRect().top;
    if (top > 120) window.scrollBy(0, top - 120);
  });
  const pull = await ball.boundingBox();
  if (!pull) throw new Error("missing pull ball");
  const pullPx = Math.min(340, Math.max(220, (page.viewportSize()?.height ?? 640) - (pull.y + pull.height) - 8));
  await page.mouse.move(pull.x + pull.width / 2, pull.y + pull.height / 2);
  await page.mouse.down();
  await page.mouse.move(pull.x + pull.width / 2, pull.y + pull.height / 2 + pullPx, { steps: 14 });
  await page.mouse.up();
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", "open", { timeout: 4000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator(".melt-controls").scrollIntoViewIfNeeded();
  const knob = page.getByRole("button", { name: /Haggle knob/ });
  const box = await knob.boundingBox();
  if (!box) throw new Error("missing haggle knob");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.evaluate(
    async ({ x, y }) => {
      const target = document.elementFromPoint(x, y) ?? document.body;
      const fire = (type: string, clientY: number) => {
        const touch = new Touch({ identifier: 1, target, clientX: x, clientY });
        target.dispatchEvent(
          new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            touches: type === "touchend" ? [] : [touch],
            changedTouches: [touch],
          }),
        );
      };
      fire("touchstart", y);
      for (let step = 1; step <= 6; step += 1) {
        fire("touchmove", y - step * 12);
      }
      fire("touchend", y - 72);
    },
    { x, y },
  );
  await expect(page.locator('[data-arc="haggle"] .mk-knob')).not.toHaveClass(/is-popped/);
  expect(await page.evaluate(() => document.documentElement.style.overflow)).not.toBe("hidden");
});

test("empty My Stack can still reach its top soft-stop", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem("bull-lion-stack");
    localStorage.setItem("bull-lion:steam-hint-dismissed", "1");
  });
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const root = document.scrollingElement;
        const stack = document.querySelector("[data-snap='stack']");
        if (!root || !(stack instanceof HTMLElement)) return false;
        const stackTop = stack.getBoundingClientRect().top + root.scrollTop;
        const maxScroll = root.scrollHeight - root.clientHeight;
        return maxScroll + 1 >= stackTop;
      }),
    )
    .toBe(true);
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
