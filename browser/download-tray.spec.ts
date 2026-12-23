import { expect, test, type Page } from "@playwright/test";

import { APP_VERSION, PREVIEW_ROUND } from "../lib/version";

const STACK = [
  {
    id: "line-gold-1",
    symbol: "XAU",
    mark: "Au",
    weightLabel: "1 oz",
    grams: 31.1034768,
    qty: 1,
    description: "Gold 1 oz",
  },
];

async function seedStack(page: Page) {
  await page.addInitScript((lines) => {
    localStorage.setItem("bull-lion-stack", JSON.stringify(lines));
  }, STACK);
}

async function openDownload(page: Page) {
  const coin = page.getByRole("button", { name: "Download My Stack" });
  await coin.scrollIntoViewIfNeeded();
  await expect(coin).toBeEnabled();
  const before = await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0);
  await coin.click();
  await expect(page.getByRole("dialog", { name: "Download My Stack" })).toBeVisible();
  await expect(page.locator(".stack-export.is-docked")).toBeVisible();
  await page.waitForTimeout(450);
  return before;
}

test("opening Download centers the My Stack nameplate and tray", async ({ page }) => {
  await seedStack(page);
  await page.goto("/");
  await openDownload(page);

  const frame = await page.evaluate(() => {
    const head = document.querySelector(".split-stack-head");
    const tray = document.querySelector(".stack-export");
    if (!(head instanceof HTMLElement) || !(tray instanceof HTMLElement)) return null;
    const push = Number.parseFloat(getComputedStyle(head).getPropertyValue("--push")) || 0;
    const nameplateTop = head.getBoundingClientRect().top - push;
    const trayBottom = tray.getBoundingClientRect().bottom;
    const view = window.innerHeight;
    return {
      nameplateTop,
      trayBottom,
      above: nameplateTop,
      below: view - trayBottom,
      view,
      combo: trayBottom - nameplateTop,
    };
  });

  expect(frame).not.toBeNull();
  expect(frame!.combo).toBeLessThanOrEqual(frame!.view + 1);
  expect(Math.abs(frame!.above - frame!.below)).toBeLessThanOrEqual(3);
  expect(frame!.above).toBeGreaterThan(0);
  expect(frame!.trayBottom).toBeLessThanOrEqual(frame!.view + 1);
});

test("a short screen keeps the whole Download tray on screen", async ({ page }) => {
  await seedStack(page);
  await page.setViewportSize({ width: 412, height: 640 });
  await page.goto("/");
  await openDownload(page);

  const tray = await page.evaluate(() => {
    const panel = document.querySelector(".stack-export");
    if (!(panel instanceof HTMLElement)) return null;
    const box = panel.getBoundingClientRect();
    return { top: box.top, bottom: box.bottom, view: window.innerHeight };
  });

  expect(tray).not.toBeNull();
  expect(tray!.top).toBeGreaterThanOrEqual(-1);
  expect(tray!.bottom).toBeLessThanOrEqual(tray!.view + 1);
});

test("closing Download restores the scroll from before it opened", async ({ page }) => {
  await seedStack(page);
  await page.goto("/");
  const before = await openDownload(page);
  await page.getByRole("button", { name: "Download My Stack" }).click();
  await expect(page.getByRole("dialog", { name: "Download My Stack" })).toHaveCount(0);
  await page.waitForTimeout(450);
  const after = await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0);
  expect(Math.abs(after - before)).toBeLessThanOrEqual(2);
});

test("the Download tray shows the two-line hoard heading", async ({ page }) => {
  await seedStack(page);
  await page.goto("/");
  await openDownload(page);

  const heading = page.locator(".drop-hoard");
  await expect(heading.getByText("Download My Hoard", { exact: true })).toBeVisible();
  await expect(heading.getByText("to keep it safe", { exact: true })).toBeVisible();
  await expect(page.getByText("Name your file", { exact: true })).toBeVisible();

  const type = await heading.evaluate((node) => {
    const title = node.querySelector(".drop-hoard-title");
    const sub = node.querySelector(".drop-hoard-sub");
    if (!(title instanceof HTMLElement) || !(sub instanceof HTMLElement)) return null;
    const titleStyle = getComputedStyle(title);
    const subStyle = getComputedStyle(sub);
    const block = getComputedStyle(node);
    const label = document.querySelector(".name-label");
    const gap =
      label instanceof HTMLElement ? label.getBoundingClientRect().top - node.getBoundingClientRect().bottom : null;
    return {
      title: title.textContent,
      sub: sub.textContent,
      titleSize: titleStyle.fontSize,
      titleWeight: titleStyle.fontWeight,
      subSize: subStyle.fontSize,
      subStyle: subStyle.fontStyle,
      align: block.textAlign,
      gap,
    };
  });

  expect(type).not.toBeNull();
  expect(type!.title).toBe("Download My Hoard");
  expect(type!.sub).toBe("to keep it safe");
  expect(type!.titleSize).toBe("22px");
  expect(type!.titleWeight).toBe("800");
  expect(type!.subSize).toBe("18px");
  expect(type!.subStyle).toBe("italic");
  expect(type!.align).toBe("center");
  expect(type!.gap).not.toBeNull();
  expect(type!.gap!).toBeGreaterThanOrEqual(18);
  expect(type!.gap!).toBeLessThanOrEqual(26);
});

test("the Operator's Manual carries the v8.7 count and backup lines", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Operator's Manual" }).click();
  const manual = page.getByRole("dialog", { name: "The Bull-lion Operator's Manual" });
  await expect(manual).toBeVisible();
  await expect(manual).toContainText(
    "Spin the third reel. Missing a weight or a number? Press and hold the weight or quantity reel to fill in any missing number you might need. Give the reel a spin to clear them. You can even go past 100. Show-off.",
  );
  await expect(manual).toContainText("Your stack lives on this device—download a copy anytime to keep a backup.");
  expect(Number.isInteger(PREVIEW_ROUND) && PREVIEW_ROUND >= 1).toBe(true);
  await expect(page.locator(".app-version")).toHaveText(APP_VERSION);
});
