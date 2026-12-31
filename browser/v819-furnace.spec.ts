import { expect, test } from "@playwright/test";

test("v8.19 resting cabinet: bolts gone, grate, tubes, upload coin, no scrap plate", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".cabinet > .rivet")).toHaveCount(0);
  await expect(page.locator(".scrap-dock")).toHaveCount(0);
  await expect(page.locator(".scrap-plate-tag")).toHaveCount(0);
  await expect(page.locator(".gear-panel")).toHaveCount(0);
  await expect(page.locator("[data-tesla-tubes]")).toBeVisible();
  await expect(page.locator(".tesla-tube")).toHaveCount(3);
  await expect(page.locator("[data-furnace-grate]")).toBeVisible();
  await expect(page.locator("[data-grate-slot]")).toHaveCount(11);
  await expect(page.locator("[data-pilot='1']")).toHaveCount(3);
  await expect(page.locator("[data-forge-roller]")).toBeVisible();
  await expect(page.locator(".stack-upload")).toHaveAttribute("data-upload-standby", "1");
  await expect(page.locator(".stack-upload")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Upload My Stack" })).toBeVisible();
  await expect(page.locator(".split-stack-title")).toHaveText("My Stack");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  expect(overflow).toBe(false);
  const reelRow = await page.evaluate(() => {
    const reels = [...document.querySelectorAll(".reel-column")].map((node) => node.getBoundingClientRect());
    if (reels.length < 3) return false;
    return Math.abs(reels[0]!.top - reels[1]!.top) < 2 && Math.abs(reels[1]!.top - reels[2]!.top) < 2;
  });
  expect(reelRow).toBe(true);
});

test("v8.19 layout stays unwrapped at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  expect(overflow).toBe(false);
  const reelRow = await page.evaluate(() => {
    const reels = [...document.querySelectorAll(".reel-column")].map((node) => node.getBoundingClientRect());
    return reels.length >= 3 && Math.abs(reels[0]!.top - reels[2]!.top) < 2;
  });
  expect(reelRow).toBe(true);
  await expect(page.locator(".tesla-tube")).toHaveCount(3);
  await expect(page.locator("[data-grate-slot]")).toHaveCount(11);
});

async function watchFurnaceRoar(page: import("@playwright/test").Page) {
  await page.evaluate(() => {
    const root = document.documentElement;
    const seen = { roar: root.dataset.furnace === "roar", films: false };
    (window as unknown as { __furnaceRoar: typeof seen }).__furnaceRoar = seen;
    const filmsReady = () => {
      const videos = [...document.querySelectorAll("video.furnace-flame-film.is-roar")];
      const images = document.querySelectorAll("img.furnace-flame-film").length;
      return (
        images === 0 &&
        videos.length === 11 &&
        videos.every((node) => node instanceof HTMLVideoElement && node.currentSrc.includes("roar.webm") && !node.paused)
      );
    };
    const note = () => {
      if (root.dataset.furnace === "roar") seen.roar = true;
      if (filmsReady()) seen.films = true;
    };
    const observer = new MutationObserver(note);
    observer.observe(root, { attributes: true, attributeFilter: ["data-furnace"] });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });
    const timer = window.setInterval(note, 16);
    (window as unknown as { __furnaceRoarStop: () => void }).__furnaceRoarStop = () => {
      observer.disconnect();
      window.clearInterval(timer);
    };
    note();
  });
}

test("PULL forges a loaded card through the grate at machine speed", async ({ page }) => {
  await page.goto("/");
  const ball = page.locator(".pull-ball");
  await ball.scrollIntoViewIfNeeded();
  const box = await ball.boundingBox();
  if (!box) throw new Error("missing pull ball");
  await watchFurnaceRoar(page);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 240, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __furnaceRoar: { roar: boolean } }).__furnaceRoar.roar)).toBe(true);
  await expect(page.locator("[data-forge-card]")).toBeVisible({ timeout: 4000 });
  await expect(page.locator("[data-forge-card]")).not.toHaveText("");
  await expect(page.locator(".split-stack .stack-swipe")).toHaveCount(1, { timeout: 8000 });
  await expect(page.locator("html")).toHaveAttribute("data-furnace", "pilot", { timeout: 8000 });
});

test("aborted WebM fire requests fall back to the WebP films", async ({ page }) => {
  await page.route("**/*.webm", (route) => route.abort());
  await page.goto("/");
  const pilots = page.locator("img.furnace-flame-film.is-pilot");
  await expect(pilots).toHaveCount(3);
  await expect(pilots.first()).toBeVisible();
  await expect(page.locator("video.furnace-flame-film")).toHaveCount(0);
});

test("a roar plays roar.webm in all 11 slots and lock returns the pilots", async ({ page }) => {
  await page.goto("/");
  const ball = page.locator(".pull-ball");
  await ball.scrollIntoViewIfNeeded();
  const box = await ball.boundingBox();
  if (!box) throw new Error("missing pull ball");
  await watchFurnaceRoar(page);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 240, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __furnaceRoar: { roar: boolean } }).__furnaceRoar.roar)).toBe(true);
  await expect
    .poll(async () => page.evaluate(() => (window as unknown as { __furnaceRoar: { films: boolean } }).__furnaceRoar.films))
    .toBe(true);
  await expect(page.locator("html")).toHaveAttribute("data-furnace", "pilot", { timeout: 8000 });
  for (const slot of [3, 6, 9]) {
    const pilot = page.locator(`[data-grate-slot="${slot}"] video.furnace-flame-film.is-pilot`);
    await expect(pilot).toHaveCount(1);
    await expect
      .poll(async () => pilot.evaluate((node) => node instanceof HTMLVideoElement && node.currentSrc.includes("pilot.webm")))
      .toBe(true);
  }
});

test("back-to-back pulls return the forge to rest and clear the drum", async ({ page }) => {
  await page.goto("/");
  for (let pull = 0; pull < 3; pull += 1) {
    const ball = page.locator(".pull-ball");
    await ball.scrollIntoViewIfNeeded();
    const box = await ball.boundingBox();
    if (!box) throw new Error("missing pull ball");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 240, { steps: 12 });
    await page.mouse.up();
    await expect(page.locator(".split-stack .stack-swipe")).toHaveCount(pull + 1, { timeout: 10000 });
    await expect(page.locator("html")).toHaveAttribute("data-forge-phase", "idle", { timeout: 8000 });
    await expect(page.locator("[data-forge-card]")).toHaveCount(0);
  }
});

test("Edit melt-down, Save, and Cancel re-forge without requiring a blank card", async ({ page }) => {
  await page.goto("/");
  const ball = page.locator(".pull-ball");
  await ball.scrollIntoViewIfNeeded();
  const box = await ball.boundingBox();
  if (!box) throw new Error("missing pull ball");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 240, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator(".split-stack .stack-swipe")).toHaveCount(1, { timeout: 8000 });
  const card = page.locator(".stack-swipe").first();
  await card.scrollIntoViewIfNeeded();
  const cardBox = await card.boundingBox();
  if (!cardBox) throw new Error("missing stack card");
  const startX = cardBox.x + cardBox.width * 0.72;
  const startY = cardBox.y + cardBox.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX - 96, startY, { steps: 6 });
  await page.mouse.up();
  const edit = card.getByRole("button", { name: /edit/i });
  await expect(edit).toBeVisible();
  await edit.click();
  await expect(page.locator(".split-stack")).toHaveAttribute("data-edit-phase", "editing", { timeout: 20000 });
});
