import { expect, test, type Page } from "@playwright/test";

import { APP_VERSION } from "../lib/version";

async function pullLever(page: Page) {
  const ball = page.locator(".pull-ball");
  await ball.scrollIntoViewIfNeeded();
  const box = await ball.boundingBox();
  if (!box) throw new Error("missing pull ball");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 180, { steps: 10 });
  await page.mouse.up();
}

test("local badge stays v8.18", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".app-version")).toHaveText(APP_VERSION);
});

test("cold load keeps the brass shutter closed over purity, haggle, gauges, and nameplates", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 900 });
  await page.goto("/");
  await page.waitForSelector(".brass-shutter");
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", "closed");
  await expect(page.locator(".hp-logo-lids")).toHaveAttribute("data-awake", "0");
  const layout = await page.evaluate(() => {
    const shutter = document.querySelector(".brass-shutter");
    const slot = document.querySelector(".melt-shutter-slot");
    const plate = document.querySelector(".melt-plate");
    const frame = document.querySelector(".window-frame");
    const glass = document.querySelector(".melt-wheels-bezel");
    const tag = document.querySelector('[data-unit="purity"] .mk-unit-tag');
    const knob = document.querySelector('[aria-label="Purity knob 24k"]');
    const handle = document.querySelector(".brass-shutter-handle");
    if (
      !(shutter instanceof HTMLElement) ||
      !(slot instanceof HTMLElement) ||
      !(plate instanceof HTMLElement) ||
      !(frame instanceof HTMLElement) ||
      !(glass instanceof HTMLElement) ||
      !(tag instanceof HTMLElement) ||
      !(knob instanceof HTMLElement) ||
      !(handle instanceof HTMLElement)
    ) {
      return null;
    }
    const knobBox = knob.getBoundingClientRect();
    const hit = document.elementFromPoint(knobBox.left + knobBox.width / 2, knobBox.top + knobBox.height / 2);
    const names = [...document.querySelectorAll(".gauge-unit .gauge-nameplate")].map((node) => node.getBoundingClientRect());
    return {
      shutter: shutter.getBoundingClientRect(),
      slot: slot.getBoundingClientRect(),
      plate: plate.getBoundingClientRect(),
      frame: frame.getBoundingClientRect(),
      glass: glass.getBoundingClientRect(),
      tag: tag.getBoundingClientRect(),
      handle: handle.getBoundingClientRect(),
      names,
      blocked: hit instanceof Element && hit.closest(".brass-shutter") != null,
      touchAction: getComputedStyle(shutter).touchAction,
    };
  });
  expect(layout).toBeTruthy();
  expect(layout!.blocked).toBe(true);
  expect(layout!.touchAction).toBe("pan-y");
  expect(layout!.slot.width).toBeGreaterThan(280);
  expect(layout!.slot.width).toBeLessThan(296);
  expect(layout!.handle.width).toBeGreaterThan(68);
  expect(layout!.handle.width).toBeLessThan(76);
  expect(layout!.handle.height).toBeGreaterThan(5.8);
  expect(layout!.handle.height).toBeLessThan(6.8);
  expect(layout!.shutter.width).toBeGreaterThan(280);
  expect(layout!.shutter.width).toBeLessThan(296);
  expect(layout!.shutter.left).toBeGreaterThan(layout!.plate.left + 18);
  expect(layout!.shutter.right).toBeLessThan(layout!.plate.right - 18);
  expect(layout!.shutter.bottom).toBeGreaterThanOrEqual(layout!.frame.top + 4);
  expect(layout!.shutter.bottom).toBeLessThanOrEqual(layout!.frame.top + 8);
  expect(layout!.slot.top).toBeGreaterThan(layout!.glass.bottom + 8);
  expect(layout!.shutter.top).toBeGreaterThanOrEqual(layout!.glass.bottom - 1);
  expect(layout!.tag.top - layout!.glass.bottom).toBeGreaterThan(32);
  for (const name of layout!.names) {
    expect(name.bottom).toBeLessThanOrEqual(layout!.shutter.bottom + 0.5);
    expect(name.top).toBeGreaterThanOrEqual(layout!.shutter.top - 1);
  }
  await expect(page.getByRole("button", { name: "Pull the ball to spin all three reels" })).toBeVisible();
  await expect(page.getByRole("slider", { name: "Metal reel" })).toBeVisible();
});

test("the first lever pull rolls the shutter up, wakes the medallion, and stays open", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 900 });
  await page.goto("/");
  await page.waitForSelector(".brass-shutter");
  await pullLever(page);
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", /rolling|open/);
  await expect(page.locator(".hp-logo-lids")).toHaveAttribute("data-awake", "1");
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", "open", { timeout: 4500 });
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-docked", "1");
  const docked = await page.evaluate(() => {
    const shutter = document.querySelector(".brass-shutter");
    const handle = document.querySelector(".brass-shutter-handle");
    const plate = document.querySelector(".brass-shutter-plate");
    if (!(shutter instanceof HTMLElement) || !(handle instanceof HTMLElement) || !(plate instanceof HTMLElement)) return null;
    return {
      shutter: getComputedStyle(shutter).filter,
      handle: getComputedStyle(handle).filter,
      plate: getComputedStyle(plate).filter,
      pointer: getComputedStyle(shutter).pointerEvents,
    };
  });
  expect(docked?.handle).toBe("none");
  expect(docked?.plate).toBe("none");
  expect(docked?.pointer).toBe("none");
  const dockFit = await page.evaluate(() => {
    const slot = document.querySelector(".melt-shutter-slot");
    const rail = document.querySelector(".brass-shutter-rail");
    if (!(slot instanceof HTMLElement) || !(rail instanceof HTMLElement)) return null;
    const slotBox = slot.getBoundingClientRect();
    const railBox = rail.getBoundingClientRect();
    return {
      slotRadius: getComputedStyle(slot).borderRadius,
      railRadius: getComputedStyle(rail).borderRadius,
      heightDelta: Math.abs(slotBox.height - railBox.height),
      topDelta: Math.abs(slotBox.top - railBox.top),
    };
  });
  expect(dockFit?.slotRadius).toBe(dockFit?.railRadius);
  expect(dockFit?.heightDelta ?? 9).toBeLessThan(1);
  expect(dockFit?.topDelta ?? 9).toBeLessThan(1.5);
  await pullLever(page);
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", "open");
  await expect(page.locator(".hp-logo-lids")).toHaveAttribute("data-awake", "1");
});

test("a reel spin also wakes the shutter and the clip respects mute", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "bull-lion-sound-mixer-v89",
      JSON.stringify({ v: 2, values: { master: 0 } }),
    );
  });
  await page.setViewportSize({ width: 393, height: 900 });
  await page.goto("/");
  await page.waitForSelector(".brass-shutter");
  const metal = page.getByRole("slider", { name: "Metal reel" });
  await metal.focus();
  await metal.press("ArrowDown");
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", /rolling|open/);
  await expect(page.locator(".hp-logo-lids")).toHaveAttribute("data-awake", "1");
  const audio = await page.evaluate(async () => {
    const response = await fetch("/audio/shutter-open.mp3");
    return { ok: response.ok, bytes: (await response.arrayBuffer()).byteLength };
  });
  expect(audio.ok).toBe(true);
  expect(audio.bytes).toBe(20643);
});

test("the first wake keeps the rolling shutter visible while it rolls up", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await page.waitForSelector(".brass-shutter");
  await page.evaluate(() => {
    const host = window as typeof window & {
      __rollSamples?: { visibility: string; height: number; railTop: number; awake: string | null }[];
    };
    host.__rollSamples = [];
    const tick = () => {
      const shutter = document.querySelector(".brass-shutter");
      const rail = document.querySelector(".brass-shutter-rail");
      if (shutter instanceof HTMLElement && rail instanceof HTMLElement && shutter.getAttribute("data-shutter") === "rolling") {
        host.__rollSamples!.push({
          visibility: getComputedStyle(shutter).visibility,
          height: shutter.getBoundingClientRect().height,
          railTop: rail.getBoundingClientRect().top,
          awake: document.documentElement.getAttribute("data-shutter-awake"),
        });
      }
      if (shutter?.getAttribute("data-shutter") !== "open") requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await pullLever(page);
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", "open", { timeout: 4500 });
  const samples = await page.evaluate(() => {
    const host = window as typeof window & {
      __rollSamples?: { visibility: string; height: number; railTop: number; awake: string | null }[];
    };
    return host.__rollSamples ?? null;
  });
  expect(samples).toBeTruthy();
  expect(samples!.length).toBeGreaterThan(2);
  expect(samples!.every((frame) => frame.visibility === "visible")).toBe(true);
  expect(samples!.every((frame) => frame.awake !== "1")).toBe(true);
  expect(samples![0]!.height).toBeGreaterThan(samples!.at(-1)!.height + 8);
  expect(samples![0]!.railTop).toBeGreaterThan(samples!.at(-1)!.railTop + 8);
  await expect(page.locator(".hp-logo-lids")).toHaveAttribute("data-awake", "1");
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", "open", { timeout: 4500 });

  await page.reload();
  const flash = await page.evaluate(() => {
    const shutter = document.querySelector(".brass-shutter");
    const lids = document.querySelector(".hp-logo-lids");
    return {
      shutter: shutter?.getAttribute("data-shutter") ?? null,
      shutterVisibility: shutter instanceof HTMLElement ? getComputedStyle(shutter).visibility : null,
      lids: lids?.getAttribute("data-awake") ?? null,
      lidsOpacity: lids instanceof HTMLElement ? getComputedStyle(lids).opacity : null,
      awake: document.documentElement.getAttribute("data-shutter-awake"),
    };
  });
  expect(flash.awake).toBe("1");
  expect(flash.shutter === "closed" && flash.shutterVisibility === "visible").toBe(false);
  expect(flash.lids === "0" && flash.lidsOpacity === "1").toBe(false);
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", "open");
  await expect(page.locator(".hp-logo-lids")).toHaveAttribute("data-awake", "1");
});

test("a woken shutter stays open and awake after reload, and fog reset sleeps it again", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await page.waitForSelector(".brass-shutter");
  await pullLever(page);
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", "open", { timeout: 4500 });
  await expect(page.locator(".hp-logo-lids")).toHaveAttribute("data-awake", "1");
  expect(await page.evaluate(() => localStorage.getItem("bull-lion:steam-hint-dismissed"))).toBe("1");

  await page.reload();
  await page.waitForSelector(".brass-shutter");
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", "open");
  await expect(page.locator(".hp-logo-lids")).toHaveAttribute("data-awake", "1");

  await page.evaluate(() => localStorage.removeItem("bull-lion:steam-hint-dismissed"));
  await page.reload();
  await page.waitForSelector(".brass-shutter");
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", "closed");
  await expect(page.locator(".hp-logo-lids")).toHaveAttribute("data-awake", "0");
});

test("fog reset lets the next wake play the shutter sound again", async ({ page }) => {
  await page.addInitScript(() => {
    const host = window as typeof window & { __shutterStarts?: number };
    host.__shutterStarts = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args: Parameters<AudioBufferSourceNode["start"]>) {
      if (this.buffer && Math.abs(this.buffer.duration - 2.54) < 0.08) host.__shutterStarts = (host.__shutterStarts ?? 0) + 1;
      return start.apply(this, args);
    };
  });
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await page.waitForSelector(".brass-shutter");
  await pullLever(page);
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", "open", { timeout: 4500 });
  await expect.poll(async () => page.evaluate(() => (window as typeof window & { __shutterStarts?: number }).__shutterStarts ?? 0)).toBe(1);

  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator(".settings-tray.is-docked")).toBeVisible();
  await page.getByRole("button", { name: "FOG RESET" }).click();
  await expect(page.locator(".settings-tray")).toHaveCount(0);
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", "closed");
  await expect(page.locator(".hp-logo-lids")).toHaveAttribute("data-awake", "0");

  await pullLever(page);
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", "open", { timeout: 4500 });
  await expect.poll(async () => page.evaluate(() => (window as typeof window & { __shutterStarts?: number }).__shutterStarts ?? 0)).toBe(2);
});

test("fog reset during the roll-up keeps the shutter closed and lets the next wake play", async ({ page }) => {
  await page.addInitScript(() => {
    const host = window as typeof window & { __shutterStarts?: number };
    host.__shutterStarts = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args: Parameters<AudioBufferSourceNode["start"]>) {
      if (this.buffer && Math.abs(this.buffer.duration - 2.54) < 0.08) host.__shutterStarts = (host.__shutterStarts ?? 0) + 1;
      return start.apply(this, args);
    };
  });
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await page.waitForSelector(".brass-shutter");
  await pullLever(page);
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", "rolling");
  await expect.poll(async () => page.evaluate(() => (window as typeof window & { __shutterStarts?: number }).__shutterStarts ?? 0)).toBe(1);

  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator(".settings-tray.is-docked")).toBeVisible();
  await page.getByRole("button", { name: "FOG RESET" }).click();
  await expect(page.locator(".settings-tray")).toHaveCount(0);
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", "closed");
  await expect(page.locator(".hp-logo-lids")).toHaveAttribute("data-awake", "0");
  await page.waitForTimeout(3200);
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", "closed");
  await expect(page.locator(".hp-logo-lids")).toHaveAttribute("data-awake", "0");
  expect(await page.evaluate(() => document.documentElement.getAttribute("data-shutter-awake"))).toBeNull();

  await pullLever(page);
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", /rolling|open/);
  await expect.poll(async () => page.evaluate(() => (window as typeof window & { __shutterStarts?: number }).__shutterStarts ?? 0)).toBe(2);
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", "open", { timeout: 4500 });
});

test("the three reels stay on one row at 412px and 320px with the shutter closed", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector(".brass-shutter");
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
    const slot = await page.locator(".melt-shutter-slot").boundingBox();
    expect(slot?.width ?? 0).toBeGreaterThan(width === 320 ? 210 : 280);
  }
});
