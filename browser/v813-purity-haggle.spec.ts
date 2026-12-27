import { expect, test, type Page } from "@playwright/test";

import { APP_VERSION } from "../lib/version";

async function knobBox(page: Page, name: string) {
  const knob = page.getByRole("button", { name });
  await knob.scrollIntoViewIfNeeded();
  const box = await knob.boundingBox();
  if (!box) throw new Error(`missing ${name}`);
  return { knob, box, x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function longPressSlide(page: Page, name: string, dy: number, holdMs = 0) {
  const { x, y } = await knobBox(page, name);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(280);
  await page.mouse.move(x, y + dy, { steps: 8 });
  if (holdMs > 0) await page.waitForTimeout(holdMs);
  await page.mouse.up();
}

async function stationaryTap(page: Page, name: string) {
  const { x, y } = await knobBox(page, name);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(40);
  await page.mouse.up();
}

async function wakeMachine(page: Page) {
  const ball = page.locator(".pull-ball");
  await ball.scrollIntoViewIfNeeded();
  // ?debug=1 grows the lever throw after the first layout, so park the ball
  // high enough for a full pull that stays inside the viewport.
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

test("local badge, twin dials, and melt math stay live", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await expect(page.locator(".app-version")).toHaveText(APP_VERSION);
  await expect(page.locator(".melt-controls")).toBeVisible();
  await expect(page.locator('[data-unit="purity"] .mk-unit-tag')).toContainText("Purity");
  await expect(page.locator('[data-unit="haggle"] .mk-unit-tag')).toContainText("Haggle");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity", "24k");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-haggle", "+0.0%");
  await expect(page.locator('[data-unit="purity"] .mk-led[data-pos="tl"]')).toHaveAttribute("data-lit", "emerald");
  await expect(page.locator('[data-unit="haggle"] .mk-led[data-pos="tl"]')).toHaveAttribute("data-lit", "zero");
  await expect(page.locator(".mk-led")).toHaveCount(2);
  await expect(page.locator(".mk-arc")).toHaveCount(0);

  const twins = await page.locator(".mk-bezel").evaluateAll((nodes) =>
    nodes.map((node) => {
      const box = node.getBoundingClientRect();
      return { w: box.width, h: box.height };
    }),
  );
  expect(twins).toHaveLength(2);
  expect(Math.abs((twins[0]?.w ?? 0) - 78)).toBeLessThan(1.5);
  expect(Math.abs((twins[1]?.w ?? 0) - 78)).toBeLessThan(1.5);
  expect(Math.abs((twins[0]?.h ?? 0) - 40)).toBeLessThan(2.5);
});

test("haggle long-press shuttle, ruby bulb, and stationary tap reset", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await wakeMachine(page);
  await longPressSlide(page, "Haggle knob", -36, 700);
  await expect(page.locator(".melt-controls")).not.toHaveAttribute("data-haggle", "+0.0%");
  const haggle = await page.locator(".melt-controls").getAttribute("data-haggle");
  expect(haggle?.startsWith("+")).toBe(true);
  await expect(page.locator('[data-unit="haggle"] .mk-led[data-pos="tl"]')).toHaveAttribute("data-lit", /plus/);

  await stationaryTap(page, "Haggle knob");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-haggle", "+0.0%");
  await expect(page.locator('[data-unit="haggle"] .mk-led[data-pos="tl"]')).toHaveAttribute("data-lit", "zero");
});

test("purity long-press slides off fine, then a stationary tap restores 24k", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await wakeMachine(page);
  await longPressSlide(page, "Purity knob", 50);
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity", "22k");
  await expect(page.locator('[data-unit="purity"] .mk-led[data-pos="tl"]')).toHaveAttribute("data-lit", "amber");
  await stationaryTap(page, "Purity knob");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity", "24k");
  await expect(page.locator('[data-unit="purity"] .mk-led[data-pos="tl"]')).toHaveAttribute("data-lit", "emerald");
});

test("haggle survives a lever pull and resets on reload", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await wakeMachine(page);
  await longPressSlide(page, "Haggle knob", -54, 700);
  const held = await page.locator(".melt-controls").getAttribute("data-haggle");
  expect(held).not.toBe("+0.0%");
  const ball = page.locator(".pull-ball");
  await ball.scrollIntoViewIfNeeded();
  const box = await ball.boundingBox();
  if (!box) throw new Error("missing pull ball");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 180, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(800);
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-haggle", held ?? "");
  const stored = await page.evaluate(() => localStorage.getItem("bull-lion-stack") ?? "");
  expect(stored.includes("haggle")).toBe(false);
  if (stored) expect(stored.includes("purity")).toBe(true);

  await page.reload();
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-haggle", "+0.0%");
});

test("legacy stack cards without purity read as fine and keep a 14k card", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "bull-lion-stack",
      JSON.stringify([
        {
          id: "legacy-gold",
          symbol: "XAU",
          mark: "Au",
          weightLabel: "1 oz",
          grams: 31.1034768,
          qty: 1,
          description: "Legacy ring",
        },
        {
          id: "saved-14k",
          symbol: "XAU",
          mark: "Au",
          weightLabel: "1 oz",
          grams: 31.1034768,
          qty: 1,
          description: "Saved ring",
          purity: 0.583,
        },
      ]),
    );
  });
  await page.goto("/");
  await expect(page.locator('.stack-lock[data-fixed="purity"]')).toHaveCount(2);
  const marks = await page.locator('.stack-lock[data-fixed="purity"]').evaluateAll((nodes) =>
    nodes.map((node) => (node.textContent ?? "").replace(/\s+/g, "")),
  );
  expect(marks.some((mark) => /2+4+K+/.test(mark))).toBe(true);
  expect(marks.some((mark) => /1+4+K+/.test(mark))).toBe(true);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("bull-lion-stack") ?? "[]") as { id: string; purity?: number }[]);
  expect(stored.find((line) => line.id === "legacy-gold")?.purity).toBe(1);
  expect(stored.find((line) => line.id === "saved-14k")?.purity).toBe(0.583);
});

test("twin displays shrink on 320px screens and the three reels stay on one row", async ({ page }) => {
  await page.goto("/");
  for (const width of [412, 320]) {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 915 });
    await page.locator(".melt-controls").scrollIntoViewIfNeeded();
    const layout = await page.evaluate(() => {
      const bezels = [...document.querySelectorAll(".mk-bezel")].map((node) => node.getBoundingClientRect());
      const units = [...document.querySelectorAll(".mk-unit")].map((node) => node.getBoundingClientRect());
      const labels = ["Metal reel", "Weight reel", "Count reel"].map((name) => {
        const node = document.querySelector(`[aria-label="${name}"]`);
        return node instanceof HTMLElement ? node.getBoundingClientRect() : null;
      });
      const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
      const overlap =
        units.length === 2 &&
        units[0]!.right > units[1]!.left + 0.5 &&
        units[0]!.bottom > units[1]!.top &&
        units[0]!.top < units[1]!.bottom;
      return {
        widths: bezels.map((box) => box.width),
        overflow,
        overlap,
        reelY: labels.map((box) => box?.y ?? null),
      };
    });
    expect(layout.overflow, `page overflow at ${width}px`).toBe(false);
    expect(layout.overlap, `knob pairs overlap at ${width}px`).toBe(false);
    const expected = width <= 359 ? 72 : 78;
    for (const bezel of layout.widths) {
      expect(Math.abs(bezel - expected), `bezel ${bezel} at ${width}px`).toBeLessThan(1.6);
    }
    expect(layout.reelY.every((y) => y != null)).toBe(true);
    expect(Math.abs((layout.reelY[0] ?? 0) - (layout.reelY[2] ?? 99))).toBeLessThan(4);
  }
});

test("Keep same pull preserves Gold 14k, and a metal switch resets to fine", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/?debug=1");
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator(".settings-tray.is-docked")).toBeVisible();
  await expect(page.getByRole("switch", { name: "RANDOM" })).toHaveAttribute("aria-checked", "false");
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator(".settings-tray")).toHaveCount(0);
  await wakeMachine(page);
  const purity = page.getByRole("button", { name: /Purity knob/ });
  await purity.focus();
  await purity.press("ArrowDown");
  await purity.press("ArrowDown");
  await purity.press("ArrowDown");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity", "14k");

  const ball = page.getByRole("button", { name: "Pull the ball to spin all three reels" });
  await ball.scrollIntoViewIfNeeded();
  const box = await ball.boundingBox();
  if (!box) throw new Error("missing pull ball");
  const throwPx = Number((await ball.getAttribute("data-throw")) ?? "120");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + throwPx + 16, { steps: 12 });
  await page.mouse.up();
  await expect
    .poll(async () => page.evaluate(() => window.__reelDebug?.reels.Metal?.velocity ?? 1), { timeout: 12_000 })
    .toBeLessThan(1e-3);
  await expect(page.locator(".melt-heading")).toHaveAttribute("data-metal", "Gold");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity", "14k");

  const metal = page.getByRole("slider", { name: "Metal reel" });
  await metal.scrollIntoViewIfNeeded();
  await metal.click();
  await metal.press("ArrowDown");
  await expect
    .poll(async () => page.locator(".melt-heading").getAttribute("data-metal"), { timeout: 8_000 })
    .toBe("Silver");
  await expect
    .poll(async () => page.evaluate(() => window.__reelDebug?.reels.Metal?.velocity ?? 1), { timeout: 8_000 })
    .toBeLessThan(1e-3);
  await expect(page.locator(".melt-heading")).toHaveAttribute("data-metal", "Silver");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity", ".999");
});

test("a popped dial locks page scroll until the finger lifts", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await page.goto("/");
  await wakeMachine(page);
  await page.locator(".melt-controls").scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 80));
  const lockedY = await page.evaluate(() => window.scrollY);
  expect(lockedY).toBeGreaterThan(0);

  const { x, y } = await knobBox(page, "Haggle knob");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(280);
  await expect(page.locator('[data-arc="haggle"] .mk-knob')).toHaveClass(/is-popped/);
  await page.mouse.move(x, y - 48, { steps: 6 });
  await page.mouse.move(x, y + 48, { steps: 6 });
  await page.mouse.wheel(0, 160);
  await page.evaluate(() => {
    const touch = new Touch({ identifier: 1, target: document.body, clientX: 40, clientY: 420 });
    window.dispatchEvent(
      new TouchEvent("touchmove", {
        bubbles: true,
        cancelable: true,
        touches: [touch],
        changedTouches: [touch],
      }),
    );
  });
  expect(await page.evaluate(() => window.scrollY)).toBe(lockedY);
  expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("hidden");

  await page.mouse.up();
  await expect(page.locator('[data-arc="haggle"] .mk-knob')).not.toHaveClass(/is-popped/);
  await page.mouse.wheel(0, 160);
  await expect.poll(async () => page.evaluate(() => window.scrollY)).toBeGreaterThan(lockedY);
});

test("a popped knob shows the pack-ice well glow", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await wakeMachine(page);
  const { x, y } = await knobBox(page, "Haggle knob");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(280);
  await expect(page.locator('[data-arc="haggle"] .mk-knob')).toHaveClass(/is-popped/);
  const glow = await page.locator('[data-arc="haggle"]').evaluate((node) => {
    const style = getComputedStyle(node, "::before");
    return { opacity: style.opacity, background: style.backgroundImage };
  });
  expect(Number(glow.opacity)).toBeGreaterThan(0.9);
  expect(glow.background).toContain("124, 232, 255");
  await page.mouse.up();
  await expect(page.locator('[data-arc="haggle"] .mk-knob')).not.toHaveClass(/is-popped/);
});

test("a swipe on a dial does not reset, and the haggle dead zone holds still", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await wakeMachine(page);
  await longPressSlide(page, "Purity knob", 50);
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity", "22k");
  const purity = await knobBox(page, "Purity knob");
  await page.mouse.move(purity.x, purity.y);
  await page.mouse.down();
  await page.mouse.move(purity.x, purity.y + 12, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity", "22k");

  await longPressSlide(page, "Haggle knob", -40, 700);
  const held = await page.locator(".melt-controls").getAttribute("data-haggle");
  expect(held).not.toBe("+0.0%");
  const haggle = await knobBox(page, "Haggle knob");
  await page.mouse.move(haggle.x, haggle.y);
  await page.mouse.down();
  await page.waitForTimeout(280);
  await page.mouse.move(haggle.x, haggle.y - 12, { steps: 4 });
  await page.waitForTimeout(420);
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-haggle", held ?? "");
  await page.mouse.up();
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-haggle", held ?? "");
});

test("gold karat fades to decimal fineness after settle and returns on pop", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity", "24k");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity-face", "karat");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity-face", "decimal", { timeout: 2500 });
  await expect(page.locator('[data-unit="purity"] .mk-bezel')).toHaveAttribute("aria-label", "Purity .999");

  await wakeMachine(page);
  const { x, y } = await knobBox(page, "Purity knob");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(280);
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity-face", "karat");
  await page.mouse.up();
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity-face", "decimal", { timeout: 2500 });
});

test("tap-reset after a settled 24k shows karat again before fading to .999", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity", "24k");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity-face", "decimal", { timeout: 2500 });
  await expect(page.locator('[data-unit="purity"] .mk-bezel')).toHaveAttribute("aria-label", "Purity .999");

  await wakeMachine(page);
  await longPressSlide(page, "Purity knob", 50);
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity", "22k");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity-face", "karat");
  await expect(page.locator('[data-unit="purity"] .mk-bezel')).toHaveAttribute("aria-label", "Purity 22k");

  await stationaryTap(page, "Purity knob");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity", "24k");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity-face", "karat");
  await expect(page.locator('[data-unit="purity"] .mk-bezel')).toHaveAttribute("aria-label", "Purity 24k");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity-face", "decimal", { timeout: 2500 });
  await expect(page.locator('[data-unit="purity"] .mk-bezel')).toHaveAttribute("aria-label", "Purity .999");
});

test("haggle shuttle ticks faster farther from the dial and stops on release", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await wakeMachine(page);
  const { x, y } = await knobBox(page, "Haggle knob");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(280);
  await page.mouse.move(x, y - 28, { steps: 4 });
  await page.waitForTimeout(700);
  const near = await page.locator(".melt-controls").getAttribute("data-haggle");
  await page.mouse.up();
  expect(near).not.toBe("+0.0%");

  await page.reload();
  await wakeMachine(page);
  const again = await knobBox(page, "Haggle knob");
  await page.mouse.move(again.x, again.y);
  await page.mouse.down();
  await page.waitForTimeout(280);
  await page.mouse.move(again.x, again.y - 140, { steps: 6 });
  await page.waitForTimeout(700);
  const far = await page.locator(".melt-controls").getAttribute("data-haggle");
  await page.mouse.up();
  const locked = await page.locator(".melt-controls").getAttribute("data-haggle");
  const nearValue = Number((near ?? "+0").replace(/[+%]/g, ""));
  const farValue = Number((far ?? "+0").replace(/[+%]/g, ""));
  expect(farValue).toBeGreaterThan(nearValue);
  await page.waitForTimeout(400);
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-haggle", locked ?? "");
  await expect(page.locator('[data-unit="haggle"] .mk-led[data-pos="tl"]')).toHaveAttribute("data-lit", /plus/);
});
