import { expect, test, type Page } from "@playwright/test";

import { APP_VERSION, PREVIEW_ROUND } from "../lib/version";

async function openTune(page: Page) {
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator(".reel-tune-dock")).toHaveAttribute("data-clear", "true", { timeout: 5000 });
  await page.locator(".reel-tune-toggle").evaluate((button) => (button as HTMLButtonElement).click());
  await expect(page.locator(".reel-tune-topbar-title")).toHaveText("Tune");
}

test("Tune top bar stays visible and drawers start closed and exclusive", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await openTune(page);
  await expect(page.getByRole("button", { name: "Copy" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Close" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reel physics" })).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "Sounds" })).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "Previous setting" })).toHaveCount(0);
  await expect(page.getByRole("slider", { name: "Master" })).toBeVisible();
  await expect(page.getByRole("slider", { name: "Master" })).toHaveValue("100");
  for (const width of [412, 320]) {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 915 });
    const master = await page.getByRole("slider", { name: "Master" }).boundingBox();
    expect(master?.height ?? 0, `Master slider height at ${width}px`).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 0.5)).toBe(true);
  }
  await page.setViewportSize({ width: 412, height: 915 });

  await page.getByRole("button", { name: "Reel physics" }).click();
  await expect(page.getByRole("button", { name: "Reel physics" })).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "Sounds" })).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "Previous setting" })).toBeVisible();
  await expect(page.getByRole("slider", { name: "Master" })).toBeVisible();

  await page.getByRole("button", { name: "Sounds" }).click();
  await expect(page.getByRole("button", { name: "Sounds" })).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "Reel physics" })).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("slider", { name: "Master" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Previous setting" })).toHaveCount(0);
  await expect(page.locator("#reel-tune-sounds").getByRole("slider", { name: "Master" })).toHaveCount(0);
});

test("Copy flashes Copied, Reset restores physics and sounds, Close hides Tune", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await openTune(page);
  await page.getByRole("button", { name: "Reel physics" }).click();
  await page.getByRole("button", { name: "Increase Max speed (faces/sec)" }).click();
  await page.getByRole("slider", { name: "Master" }).fill("80");
  await expect(page.getByRole("button", { name: "Sounds" })).toHaveAttribute("aria-expanded", "false");

  await page.getByRole("button", { name: "Copy" }).click();
  await expect(page.getByRole("button", { name: "Copied!" })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain(`Bull-lion Tune ${APP_VERSION}`);
  expect(copied).toContain("Max speed (faces/sec): 43 (changed)");
  expect(copied).toContain("Master: 80 (changed)");
  await expect(page.getByRole("button", { name: "Copy" })).toBeVisible({ timeout: 2500 });

  await page.getByRole("button", { name: "Reset", exact: true }).click();
  if ((await page.getByRole("button", { name: "Reel physics" }).getAttribute("aria-expanded")) !== "true") {
    await page.getByRole("button", { name: "Reel physics" }).click();
  }
  await expect(page.locator(".reel-tune-value")).toHaveValue("42");
  await expect(page.getByRole("slider", { name: "Master" })).toHaveValue("100");

  for (const width of [320, 412]) {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 915 });
    const copy = await page.getByRole("button", { name: "Copy" }).boundingBox();
    const reset = await page.getByRole("button", { name: "Reset", exact: true }).boundingBox();
    const close = await page.getByRole("button", { name: "Close" }).boundingBox();
    const title = await page.locator(".reel-tune-topbar-title").boundingBox();
    expect(reset?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(reset?.width ?? 0).toBeLessThan(88);
    expect(Math.abs((reset?.width ?? 0) - (close?.width ?? 0))).toBeLessThan(12);
    expect((title?.x ?? 0) + (title?.width ?? 0)).toBeLessThanOrEqual((copy?.x ?? 0) + 0.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 0.5)).toBe(true);
  }

  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.locator(".reel-tune-panel")).toHaveCount(0);
  await expect(page.locator(".reel-tune-toggle")).toHaveText("Tune");
});

test("Sounds drawer keeps Master, four collapsed groups, and calibrated defaults", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await openTune(page);
  await expect(page.getByRole("slider", { name: "Master" })).toHaveValue("100");
  await page.getByRole("slider", { name: "Master" }).fill("80");
  await expect(page.getByRole("button", { name: "Sounds" })).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("button", { name: "Sounds" }).click();
  await expect(page.locator("#reel-tune-sounds").getByRole("slider", { name: "Master" })).toHaveCount(0);
  for (const group of ["Reels", "Lever & Spin", "My Stack Cards", "Board & Navigation"]) {
    await expect(page.getByRole("button", { name: group, exact: true })).toHaveAttribute("aria-expanded", "false");
  }
  await expect(page.locator(".reel-tune-sounds")).toHaveCSS("overflow-y", "auto");
  await expect(page.locator(".reel-tune-sounds")).toHaveCSS("touch-action", "pan-y");

  await page.getByRole("button", { name: "Reels", exact: true }).click();
  await expect(page.getByRole("slider", { name: "Ratchet", exact: true })).toHaveValue("46");
  await expect(page.getByRole("slider", { name: "Ratchet low-pass filter" })).toHaveValue("0");
  await expect(page.getByRole("slider", { name: "Freewheel", exact: true })).toHaveValue("13");
  await expect(page.getByRole("slider", { name: "Freewheel low-pass filter" })).toHaveValue("40");
  await expect(page.getByRole("slider", { name: "Landing tick" })).toHaveValue("63");
  await expect(page.getByRole("slider", { name: "Gray-stop tick" })).toHaveValue("32");
  await expect(page.getByRole("slider", { name: "Stretch pops" })).toHaveValue("70");

  await page.getByRole("slider", { name: "Ratchet", exact: true }).fill("10");
  await page.getByRole("slider", { name: "Ratchet low-pass filter" }).fill("20");
  await page.reload();
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await openTune(page);
  await page.getByRole("button", { name: "Sounds" }).click();
  await page.getByRole("button", { name: "Reels", exact: true }).click();
  await expect(page.getByRole("slider", { name: "Ratchet", exact: true })).toHaveValue("10");
  await expect(page.getByRole("slider", { name: "Ratchet low-pass filter" })).toHaveValue("20");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  if ((await page.getByRole("button", { name: "Sounds" }).getAttribute("aria-expanded")) !== "true") {
    await page.getByRole("button", { name: "Sounds" }).click();
  }
  if ((await page.getByRole("button", { name: "Reels", exact: true }).getAttribute("aria-expanded")) !== "true") {
    await page.getByRole("button", { name: "Reels", exact: true }).click();
  }
  await expect(page.getByRole("slider", { name: "Ratchet", exact: true })).toHaveValue("46");
  await expect(page.getByRole("slider", { name: "Ratchet low-pass filter" })).toHaveValue("0");
});

test("finger swipes inside the Sounds drawer scroll the drawer and not the page", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await openTune(page);
  await page.getByRole("button", { name: "Sounds" }).click();
  await page.getByRole("button", { name: "Reels", exact: true }).click();
  const drawer = page.locator("#reel-tune-sounds");
  await expect(drawer).toBeVisible();
  await expect
    .poll(async () => {
      const first = await page.evaluate(() => window.scrollY);
      await page.waitForTimeout(80);
      const second = await page.evaluate(() => window.scrollY);
      return first === second;
    })
    .toBe(true);
  const before = await page.evaluate(() => ({
    page: window.scrollY,
    drawer: document.getElementById("reel-tune-sounds")?.scrollTop ?? 0,
  }));
  const box = await drawer.boundingBox();
  if (!box) throw new Error("missing sounds drawer");
  const x = box.x + 16;
  const y = box.y + Math.min(box.height - 16, 56);
  const client = await page.context().newCDPSession(page);
  await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (const dy of [24, 48, 72, 96]) {
    await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - dy }] });
  }
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await client.detach();
  await expect.poll(async () => page.evaluate(() => document.getElementById("reel-tune-sounds")?.scrollTop ?? 0)).toBeGreaterThan(0);
  const after = await page.evaluate(() => ({
    page: window.scrollY,
    drawer: document.getElementById("reel-tune-sounds")?.scrollTop ?? 0,
  }));
  expect(after.drawer).toBeGreaterThan(0);
  expect(after.page).toBe(before.page);
  expect(before.drawer).toBe(0);
});

test("preview builds show v8.9 on the version badge", async ({ page }) => {
  await page.goto("/");
  expect(Number.isInteger(PREVIEW_ROUND) && PREVIEW_ROUND >= 1).toBe(true);
  await expect(page.locator(".app-version")).toHaveText(APP_VERSION);
});
