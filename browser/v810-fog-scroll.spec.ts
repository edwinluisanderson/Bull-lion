import { expect, test, type Page } from "@playwright/test";

async function fogState(page: Page) {
  return page.evaluate(() => {
    const melt = document.querySelector("[data-steam-fog='melt']");
    const reels = document.querySelector("[data-steam-fog='reels']");
    const style = (node: Element | null) => (node instanceof HTMLElement ? getComputedStyle(node) : null);
    return {
      melt: !!melt,
      reels: !!reels,
      meltPointer: style(melt)?.pointerEvents ?? null,
      reelPointer: style(reels)?.pointerEvents ?? null,
      meltText: melt?.getAttribute("data-hint-copy") ?? "",
      reelText: reels?.getAttribute("data-hint-copy") ?? "",
      stored: localStorage.getItem("bull-lion:steam-hint-dismissed"),
    };
  });
}

async function cueCounts(page: Page) {
  return page.evaluate(() => {
    const cues = (window as Window & { __pageScrollCues?: { pass: number; land: number } }).__pageScrollCues;
    return cues ?? { pass: 0, land: 0 };
  });
}

async function dragPage(page: Page, dy: number, gapMs: number) {
  const view = page.viewportSize() ?? { width: 412, height: 915 };
  const x = Math.round(view.width / 2);
  const y = Math.round(view.height * 0.55);
  const fire = async (type: "touchstart" | "touchmove" | "touchend", clientY: number) => {
    await page.evaluate(
      ({ type, x, clientY }) => {
        const touch = new Touch({ identifier: 1, target: document.body, clientX: x, clientY });
        window.dispatchEvent(
          new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            touches: type === "touchend" ? [] : [touch],
            changedTouches: [touch],
            targetTouches: type === "touchend" ? [] : [touch],
          }),
        );
      },
      { type, x, clientY },
    );
  };
  await fire("touchstart", y);
  const steps = 8;
  for (let step = 1; step <= steps; step += 1) {
    if (gapMs > 0) await page.waitForTimeout(gapMs);
    await fire("touchmove", y + (dy * step) / steps);
  }
  await fire("touchend", y + dy);
}

test("first visit fogs both glass windows and stays touch-transparent", async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem("bull-lion:steam-hint-dismissed"));
  await page.goto("/");
  await expect(page.locator("[data-steam-fog='melt']")).toBeVisible();
  await expect(page.locator("[data-steam-fog='reels']")).toBeVisible();
  const state = await fogState(page);
  expect(state.meltPointer).toBe("none");
  expect(state.reelPointer).toBe("none");
  expect(state.meltText).toContain("start there");
  expect(state.reelText).toContain("spin these");
  expect(state.reelText).toContain("pull that");
  const restMasks = await page.evaluate(() => {
    const melt = document.querySelector("[data-steam-fog='melt']");
    const reels = document.querySelector("[data-steam-fog='reels']");
    const mask = (node: Element | null) => {
      if (!(node instanceof HTMLElement)) return "";
      const style = getComputedStyle(node);
      return `${style.maskImage} ${style.webkitMaskImage}`;
    };
    const canvas = document.querySelector("[data-steam-fog='reels'] canvas");
    return {
      melt: mask(melt),
      reels: mask(reels),
      aspect: canvas instanceof HTMLCanvasElement ? "xMidYMid meet" : "",
      meltCanvas: melt?.querySelector("canvas") instanceof HTMLCanvasElement,
      reelCanvas: reels?.querySelector("canvas") instanceof HTMLCanvasElement,
    };
  });
  expect(restMasks.melt).not.toMatch(/steam-mask|gradient/);
  expect(restMasks.reels).not.toMatch(/steam-mask|gradient/);
  expect(restMasks.aspect).toBe("xMidYMid meet");
  expect(restMasks.meltCanvas).toBe(true);
  expect(restMasks.reelCanvas).toBe(true);

  const melt = page.locator("[data-steam-fog='melt']");
  await expect(melt).toHaveCSS("pointer-events", "none");
  const meltBox = await melt.boundingBox();
  expect(meltBox).toBeTruthy();
  if (meltBox) {
    const through = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest("[data-steam-fog]") == null,
      { x: meltBox.x + meltBox.width / 2, y: meltBox.y + meltBox.height / 2 },
    );
    expect(through).toBe(true);
  }

  for (const width of [412, 320]) {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 915 });
    await page.locator("[data-steam-fog='reels']").scrollIntoViewIfNeeded();
    const reelRow = await page.evaluate(() => {
      const labels = ["Metal reel", "Weight reel", "Count reel"].map((name) => {
        const node = document.querySelector(`[aria-label="${name}"]`);
        return node instanceof HTMLElement ? node.getBoundingClientRect() : null;
      });
      if (labels.some((box) => box == null)) return null;
      return labels.map((box) => ({ x: box!.x, y: box!.y }));
    });
    expect(reelRow, `reel boxes at ${width}px`).toBeTruthy();
    expect(Math.abs((reelRow?.[0]?.y ?? 0) - (reelRow?.[2]?.y ?? 99)), `reels share a row at ${width}px`).toBeLessThan(4);
  }
});

test("the first reel touch evaporates both windows and stays gone after reload", async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem("bull-lion:steam-hint-dismissed"));
  await page.goto("/?debug=1");
  await expect(page.locator("[data-steam-fog='melt']")).toBeVisible();
  const reel = page.getByRole("slider", { name: "Metal reel" });
  await reel.scrollIntoViewIfNeeded();
  const box = await reel.boundingBox();
  if (!box) throw new Error("missing metal reel");
  await page.evaluate(
    ({ x, y }) => {
      const hit = document.elementFromPoint(x, y);
      const slider = hit?.closest("[role=slider]") ?? hit;
      slider?.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          clientX: x,
          clientY: y,
          pointerId: 1,
          pointerType: "touch",
          button: 0,
          buttons: 1,
        }),
      );
    },
    { x: box.x + box.width / 2, y: box.y + box.height / 2 },
  );
  await expect(page.locator("[data-steam-fog='melt']")).toHaveClass(/is-clearing/);
  await expect(page.locator("[data-steam-fog='reels']")).toHaveClass(/is-clearing/);
  await page.waitForTimeout(1250);
  const mid = await page.evaluate(() => {
    const melt = document.querySelector("[data-steam-fog='melt']");
    const reels = document.querySelector("[data-steam-fog='reels']");
    const progress = (node: Element | null) => (node instanceof HTMLElement ? Number(node.dataset.steamT ?? "0") : 0);
    return {
      meltT: progress(melt),
      reelT: progress(reels),
      meltCanvas: melt?.querySelector("canvas") instanceof HTMLCanvasElement,
      reelCanvas: reels?.querySelector("canvas") instanceof HTMLCanvasElement,
    };
  });
  expect(mid.meltCanvas).toBe(true);
  expect(mid.reelCanvas).toBe(true);
  expect(mid.meltT).toBeGreaterThan(0.15);
  expect(mid.reelT).toBeGreaterThan(0.15);
  expect(mid.meltT).toBeLessThan(0.98);
  expect(mid.reelT).toBeLessThan(0.98);
  await expect(page.locator("[data-steam-fog='melt']")).toHaveCount(0, { timeout: 4000 });
  await expect(page.locator("[data-steam-fog='reels']")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("bull-lion:steam-hint-dismissed"))).toBe("1");

  await page.reload();
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await expect(page.locator("[data-steam-fog='melt']")).toHaveCount(0);
  await expect(page.locator("[data-steam-fog='reels']")).toHaveCount(0);
});

async function openSettingsTray(page: Page) {
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator(".settings-tray.is-docked")).toBeVisible();
  await page.waitForTimeout(400);
}

test("Reset hint is a 44px scrap-plate control that restores the fog and scrolls up", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("bull-lion:steam-hint-dismissed", "1"));
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await expect(page.locator("[data-steam-fog='melt']")).toHaveCount(0);

  for (const width of [412, 320]) {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 915 });
    await openSettingsTray(page);
    const reset = page.getByRole("button", { name: "FOG RESET" });
    const box = await reset.boundingBox();
    expect(box?.height ?? 0, `Reset hint height at ${width}px`).toBeGreaterThanOrEqual(44);
    expect(box?.width ?? 0, `Reset hint width at ${width}px`).toBeGreaterThanOrEqual(44);
    const layout = await page.evaluate(() => {
      const tray = document.querySelector(".settings-tray");
      const buttons = [...(tray?.querySelectorAll("button") ?? [])].map((node) => node.getBoundingClientRect());
      const overflow = buttons.some((item) => item.left < -0.5 || item.right > window.innerWidth + 0.5);
      return {
        overflow,
        pageOverflow: document.documentElement.scrollWidth > window.innerWidth + 0.5,
      };
    });
    expect(layout.overflow, `scrap dock overflow at ${width}px`).toBe(false);
    expect(layout.pageOverflow, `page overflow at ${width}px`).toBe(false);
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page.locator(".settings-tray")).toHaveCount(0);

    const reelRow = await page.evaluate(() => {
      const metal = document.querySelector('[aria-label="Metal reel"]');
      const weight = document.querySelector('[aria-label="Weight reel"]');
      const count = document.querySelector('[aria-label="Count reel"]');
      if (!(metal instanceof HTMLElement) || !(weight instanceof HTMLElement) || !(count instanceof HTMLElement)) {
        return null;
      }
      const a = metal.getBoundingClientRect();
      const b = weight.getBoundingClientRect();
      const c = count.getBoundingClientRect();
      return { metalY: a.y, weightY: b.y, countY: c.y, metalX: a.x, weightX: b.x, countX: c.x };
    });
    expect(reelRow, `reel boxes at ${width}px`).toBeTruthy();
    expect(Math.abs((reelRow?.metalY ?? 0) - (reelRow?.countY ?? 99)), `reels share a row at ${width}px`).toBeLessThan(4);
    expect(Math.abs((reelRow?.metalY ?? 0) - (reelRow?.weightY ?? 99)), `weight shares the row at ${width}px`).toBeLessThan(4);
    expect((reelRow?.metalX ?? 0) < (reelRow?.weightX ?? 0) && (reelRow?.weightX ?? 0) < (reelRow?.countX ?? 0)).toBe(true);
  }

  await page.setViewportSize({ width: 412, height: 915 });
  await page.locator(".scrap-plate-tag").scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => document.scrollingElement?.scrollTop ?? 0);
  expect(before).toBeGreaterThan(40);
  await openSettingsTray(page);
  await page.getByRole("button", { name: "FOG RESET" }).click();
  await expect(page.locator("[data-steam-fog='melt']")).toBeVisible();
  await expect(page.locator("[data-steam-fog='reels']")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("bull-lion:steam-hint-dismissed"))).toBeNull();
  await expect.poll(async () => page.evaluate(() => document.scrollingElement?.scrollTop ?? 0)).toBeLessThan(8);
});

test("page-scroll cues fire on arrival and stay quiet when leaving a stop", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("bull-lion:steam-hint-dismissed", "1");
    (window as Window & { __pageScrollCues?: { pass: number; land: number } }).__pageScrollCues = {
      pass: 0,
      land: 0,
    };
  });
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await page.evaluate(() => {
    const melt = document.querySelector("[data-snap='melt']");
    if (!(melt instanceof HTMLElement) || !document.scrollingElement) return;
    document.scrollingElement.scrollTop = melt.getBoundingClientRect().top + document.scrollingElement.scrollTop;
  });
  await page.waitForTimeout(80);
  const before = await cueCounts(page);
  await dragPage(page, -90, 24);
  await page.waitForTimeout(200);
  const afterLeave = await cueCounts(page);
  expect(afterLeave.pass).toBe(before.pass);

  await dragPage(page, -280, 12);
  await expect.poll(async () => (await cueCounts(page)).land, { timeout: 2500 }).toBeGreaterThan(before.land);
});
