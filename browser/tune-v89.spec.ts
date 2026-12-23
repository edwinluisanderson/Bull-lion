import { expect, test, type Page } from "@playwright/test";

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
  await expect(page.getByRole("button", { name: "Reset" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Close" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reel physics" })).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "Sounds" })).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "Previous setting" })).toHaveCount(0);
  await expect(page.getByRole("slider", { name: "Master" })).toHaveCount(0);

  await page.getByRole("button", { name: "Reel physics" }).click();
  await expect(page.getByRole("button", { name: "Reel physics" })).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "Sounds" })).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "Previous setting" })).toBeVisible();

  await page.getByRole("button", { name: "Sounds" }).click();
  await expect(page.getByRole("button", { name: "Sounds" })).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "Reel physics" })).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("slider", { name: "Master" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Previous setting" })).toHaveCount(0);
});

test("Copy flashes Copied, Reset restores physics and sounds, Close hides Tune", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await openTune(page);
  await page.getByRole("button", { name: "Reel physics" }).click();
  await page.getByRole("button", { name: "Increase Max speed (faces/sec)" }).click();
  await page.getByRole("button", { name: "Sounds" }).click();
  await page.getByRole("slider", { name: "Master" }).fill("80");

  await page.getByRole("button", { name: "Copy" }).click();
  await expect(page.getByRole("button", { name: "Copied!" })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("Bull-lion Tune v8.9");
  expect(copied).toContain("Max speed (faces/sec): 43 (changed)");
  expect(copied).toContain("Master: 80 (changed)");
  await expect(page.getByRole("button", { name: "Copy" })).toBeVisible({ timeout: 2500 });

  await page.getByRole("button", { name: "Reset" }).click();
  await page.getByRole("button", { name: "Reel physics" }).click();
  await expect(page.locator(".reel-tune-value")).toHaveValue("42");
  await page.getByRole("button", { name: "Sounds" }).click();
  await expect(page.getByRole("slider", { name: "Master" })).toHaveValue("100");

  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.locator(".reel-tune-panel")).toHaveCount(0);
  await expect(page.locator(".reel-tune-toggle")).toHaveText("Tune");
});

test("Sounds drawer keeps Master, four collapsed groups, and calibrated defaults", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await openTune(page);
  await page.getByRole("button", { name: "Sounds" }).click();
  await expect(page.getByRole("slider", { name: "Master" })).toHaveValue("100");
  for (const group of ["Reels", "Lever & Spin", "My Stack Cards", "Board & Navigation"]) {
    await expect(page.getByRole("button", { name: group, exact: true })).toHaveAttribute("aria-expanded", "false");
  }
  await expect(page.locator(".reel-tune-sounds")).toHaveCSS("overflow-y", "auto");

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
  await page.getByRole("button", { name: "Reset" }).click();
  if ((await page.getByRole("button", { name: "Sounds" }).getAttribute("aria-expanded")) !== "true") {
    await page.getByRole("button", { name: "Sounds" }).click();
  }
  if ((await page.getByRole("button", { name: "Reels", exact: true }).getAttribute("aria-expanded")) !== "true") {
    await page.getByRole("button", { name: "Reels", exact: true }).click();
  }
  await expect(page.getByRole("slider", { name: "Ratchet", exact: true })).toHaveValue("46");
  await expect(page.getByRole("slider", { name: "Ratchet low-pass filter" })).toHaveValue("0");
});

test("preview builds show v8.9-1 on the version badge", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".app-version")).toHaveText(/v8\.9/);
});
