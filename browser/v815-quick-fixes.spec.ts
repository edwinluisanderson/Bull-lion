import { expect, test, type Page } from "@playwright/test";

import { APP_VERSION } from "../lib/version";

async function knobBox(page: Page, name: string) {
  const knob = page.getByRole("button", { name });
  await knob.scrollIntoViewIfNeeded();
  const box = await knob.boundingBox();
  if (!box) throw new Error(`missing ${name}`);
  return { knob, box, x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test("local badge stays v8.15", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".app-version")).toHaveText(APP_VERSION);
});

async function wakeMachine(page: Page) {
  const ball = page.locator(".pull-ball");
  await ball.scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    const node = document.querySelector(".pull-ball");
    if (!(node instanceof HTMLElement)) return;
    const top = node.getBoundingClientRect().top;
    if (top > 160) window.scrollBy(0, top - 160);
  });
  const box = await ball.boundingBox();
  if (!box) throw new Error("missing pull ball");
  const pullPx = Math.min(340, Math.max(220, (page.viewportSize()?.height ?? 915) - (box.y + box.height) - 8));
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + pullPx, { steps: 14 });
  await page.mouse.up();
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", "open", { timeout: 4000 });
  await page.evaluate(() => window.scrollTo(0, 0));
}

test("haggle dead stop covers the dial face from its vertical center", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await wakeMachine(page);
  const { box, x, y } = await knobBox(page, "Haggle knob");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(280);
  await expect(page.locator('[data-arc="haggle"] .mk-knob')).toHaveClass(/is-popped/);
  const edge = box.height / 2 - 1;
  await page.mouse.move(x, y - edge, { steps: 4 });
  await page.waitForTimeout(700);
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-haggle", "+0.0%");
  await page.mouse.move(x, y - (box.height / 2 + 10), { steps: 4 });
  await page.waitForTimeout(700);
  await expect(page.locator(".melt-controls")).not.toHaveAttribute("data-haggle", "+0.0%");
  await page.mouse.up();
});

test("a flick onto melt settles without reversing off the stop", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("bull-lion:steam-hint-dismissed", "1"));
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  const melt = await page.evaluate(() => {
    const mark = document.querySelector("[data-snap='melt']");
    const root = document.scrollingElement;
    if (!(mark instanceof HTMLElement) || !root) return null;
    return mark.getBoundingClientRect().top + root.scrollTop;
  });
  expect(melt).toBeTruthy();
  await page.evaluate(async () => {
    const fire = (type: "touchstart" | "touchmove" | "touchend", clientY: number) => {
      const target = document.body;
      const touch = new Touch({ identifier: 1, target, clientX: 206, clientY });
      target.dispatchEvent(
        new TouchEvent(type, {
          bubbles: true,
          cancelable: true,
          touches: type === "touchend" ? [] : [touch],
          changedTouches: [touch],
          targetTouches: type === "touchend" ? [] : [touch],
        }),
      );
    };
    fire("touchstart", 700);
    for (let i = 1; i <= 6; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 8));
      fire("touchmove", 700 - i * 43);
    }
    fire("touchend", 442);
  });
  const samples: number[] = [];
  for (let i = 0; i < 24; i += 1) {
    await page.waitForTimeout(50);
    samples.push(await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0));
  }
  const last = samples.at(-1) ?? 0;
  expect(Math.abs(last - (melt ?? 0))).toBeLessThan(2);
  let reversals = 0;
  let lastDir = 0;
  for (let i = 1; i < samples.length; i += 1) {
    const delta = samples[i]! - samples[i - 1]!;
    if (Math.abs(delta) < 0.5) continue;
    const dir = Math.sign(delta);
    if (lastDir && dir !== lastDir) reversals += 1;
    lastDir = dir;
  }
  expect(reversals).toBe(0);
  const drifted = await page.evaluate(() => {
    const root = document.scrollingElement;
    if (!root) return null;
    const landed = root.scrollTop;
    root.scrollTop = landed + 6;
    document.dispatchEvent(new Event("scroll"));
    return { landed, held: root.scrollTop };
  });
  expect(drifted).toBeTruthy();
  expect(Math.abs((drifted?.held ?? 0) - (drifted?.landed ?? 0))).toBeLessThan(1);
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
    expect(Math.abs((reelY[0] ?? 0) - (reelY[1] ?? 99))).toBeLessThan(4);
  }
});
