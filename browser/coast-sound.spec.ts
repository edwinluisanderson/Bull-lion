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

test("Tune panel switches free-coast sound modes and the min-speed slider", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await openTune(page);
  await expect(page.getByRole("button", { name: "Split-flap" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#reel-tune-coast-min-speed")).toHaveValue("18");

  await press(page, "Muffled pawl");
  await expect(page.getByRole("button", { name: "Muffled pawl" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Split-flap" })).toHaveAttribute("aria-pressed", "false");

  await press(page, "Silent");
  await expect(page.getByRole("button", { name: "Silent" })).toHaveAttribute("aria-pressed", "true");

  for (let step = 0; step < 11; step += 1) {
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
  await expect(page.locator("#reel-tune-coast-min-speed")).toHaveValue("7");

  await press(page, "Reset");
  await expect(page.getByRole("button", { name: "Split-flap" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#reel-tune-coast-min-speed")).toHaveValue("18");
});
