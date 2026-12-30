import { expect, test } from "@playwright/test";

async function openSettings(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator(".settings-tray.is-docked")).toBeVisible();
  await expect(page.locator(".assay-info")).toHaveAttribute("data-stowed", "", { timeout: 2000 });
  await page.waitForTimeout(400);
}

for (const viewport of [
  { width: 412, height: 915 },
  { width: 320, height: 640 },
] as const) {
  test(`Settings layering hides the Info coin and screws at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await page.getByRole("slider", { name: "Metal reel" }).waitFor();
    await openSettings(page);

    await expect(page.locator(".A-stage .settings-tray")).toHaveCount(1);
    const layer = await page.evaluate(() => {
      const tray = document.querySelector(".settings-tray");
      const info = document.querySelector(".assay-info");
      const gear = document.querySelector(".hp-settings");
      const rivet = document.querySelector(".hp-fit > .rivet");
      if (!(tray instanceof HTMLElement) || !(info instanceof HTMLElement) || !(gear instanceof HTMLElement) || !(rivet instanceof HTMLElement)) {
        return null;
      }
      const infoBox = info.getBoundingClientRect();
      const gearBox = gear.getBoundingClientRect();
      const infoHit = document.elementFromPoint(infoBox.left + infoBox.width / 2, infoBox.top + infoBox.height / 2);
      const gearHit = document.elementFromPoint(gearBox.left + gearBox.width / 2, gearBox.top + gearBox.height / 2);
      return {
        trayZ: getComputedStyle(tray).zIndex,
        gearZ: getComputedStyle(gear).zIndex,
        infoZ: getComputedStyle(info).zIndex,
        rivet: getComputedStyle(rivet).visibility,
        infoCovered: Boolean(infoHit?.closest(".settings-tray")),
        gearOnTop: Boolean(gearHit?.closest(".hp-settings")),
      };
    });
    expect(layer).toBeTruthy();
    expect(layer?.trayZ).toBe("7");
    expect(layer?.gearZ).toBe("8");
    expect(layer?.infoZ).toBe("6");
    expect(layer?.rivet).toBe("hidden");
    expect(layer?.infoCovered).toBe(true);
    expect(layer?.gearOnTop).toBe(true);
  });
}

test("Tray slide speed drives Info, Settings, and Download", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator(".reel-tune-dock")).toHaveAttribute("data-clear", "true", { timeout: 8000 });
  await page.locator(".reel-tune-toggle").evaluate((button) => (button as HTMLButtonElement).click());
  await page.getByRole("button", { name: "Edit Mode Speeds" }).click();
  const slider = page.getByRole("slider", { name: "Tray slide speed" });
  await expect(slider).toHaveValue("350");
  await expect(slider).toHaveAttribute("min", "150");
  await expect(slider).toHaveAttribute("max", "2000");
  await slider.fill("500");
  await expect(page.locator("#reel-tune-speeds")).toContainText("500 ms");
  await page.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Operator's Manual" }).click();
  await expect(page.locator(".info-plate.is-docked")).toBeVisible();
  await expect(page.locator(".hp-settings")).toHaveClass(/is-stowed/, { timeout: 3000 });
  await page.waitForTimeout(300);
  expect(await page.locator(".info-plate").evaluate((node) => getComputedStyle(node).transitionDuration)).toContain("0.5s");
  await page.getByRole("button", { name: "Operator's Manual" }).click();
  await expect(page.locator(".info-plate")).toHaveCount(0, { timeout: 3000 });

  await openSettings(page);
  expect(await page.locator(".settings-tray").evaluate((node) => getComputedStyle(node).transitionDuration)).toContain("0.5s");
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator(".settings-tray")).toHaveCount(0, { timeout: 3000 });

  await page.evaluate(() => {
    localStorage.setItem(
      "bull-lion-stack",
      JSON.stringify([{ id: "line-gold-1", symbol: "XAU", mark: "Au", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Gold 1 oz" }]),
    );
  });
  await page.reload();
  await page.getByRole("button", { name: "Download My Stack" }).click();
  await expect(page.locator(".stack-export.is-docked")).toBeVisible();
  await page.waitForTimeout(800);
  expect(await page.locator(".stack-export").evaluate((node) => getComputedStyle(node).transitionDuration)).toContain("0.5s");
  await page.getByRole("button", { name: "Download My Stack" }).click();
  await expect(page.locator(".stack-export")).toHaveCount(0, { timeout: 3000 });

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.locator(".reel-tune-toggle").evaluate((button) => (button as HTMLButtonElement).click());
  await page.getByRole("button", { name: "Edit Mode Speeds" }).click();
  await page.getByRole("button", { name: "Reset speeds" }).click();
  await expect(page.getByRole("slider", { name: "Tray slide speed" })).toHaveValue("350");
  await expect(page.getByRole("slider", { name: "Card-to-card climb speed" })).toHaveValue("425");
});
