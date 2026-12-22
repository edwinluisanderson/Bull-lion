import { expect, test, type Page } from "@playwright/test";

type CoastStart = { loop: boolean; t: number; dur: number };

async function installCoastProbe(page: Page) {
  await page.addInitScript(() => {
    const starts: { loop: boolean; t: number; dur: number }[] = [];
    const liveLoops = new Set<AudioBufferSourceNode>();
    const originalStart = AudioBufferSourceNode.prototype.start;
    const originalStop = AudioBufferSourceNode.prototype.stop;
    AudioBufferSourceNode.prototype.start = function (...args: Parameters<AudioBufferSourceNode["start"]>) {
      starts.push({
        loop: this.loop,
        t: performance.now(),
        dur: this.buffer ? this.buffer.duration : 0,
      });
      if (this.loop) liveLoops.add(this);
      return originalStart.apply(this, args);
    };
    AudioBufferSourceNode.prototype.stop = function (...args: Parameters<AudioBufferSourceNode["stop"]>) {
      liveLoops.delete(this);
      return originalStop.apply(this, args);
    };
    (window as Window & { __coastStarts?: { loop: boolean; t: number; dur: number }[] }).__coastStarts = starts;
    (window as Window & { __coastLiveLoops?: () => number }).__coastLiveLoops = () => liveLoops.size;
  });
}

async function liveCoastLoops(page: Page) {
  return page.evaluate(() => (window as Window & { __coastLiveLoops?: () => number }).__coastLiveLoops?.() ?? 0);
}

async function coastStarts(page: Page) {
  return page.evaluate(() => (window as Window & { __coastStarts?: CoastStart[] }).__coastStarts ?? []);
}

async function reelCenter(page: Page, label: string) {
  const slider = page.getByRole("slider", { name: `${label} reel` });
  await slider.scrollIntoViewIfNeeded();
  const box = await slider.boundingBox();
  if (!box) throw new Error(`no box for ${label}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function waitReelStill(page: Page, label: string) {
  await page.waitForFunction(
    (name) => {
      const reel = window.__reelDebug?.reels[name];
      return !!reel && Math.abs(reel.velocity) < 1e-4 && Math.abs(reel.position - Math.round(reel.position)) < 1e-3;
    },
    label,
    { timeout: 8000 },
  );
}

async function waitCoastSounds(page: Page) {
  await page.waitForFunction(() => document.readyState === "complete");
  await page.waitForTimeout(1200);
}

async function dispatchFastFlick(page: Page, label: string) {
  await page.evaluate(async (name) => {
    const slider = document.querySelector(`[role="slider"][aria-label="${name} reel"]`);
    if (!(slider instanceof HTMLElement)) throw new Error(`missing ${name} reel`);
    const box = slider.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const fire = (type: string, clientY: number) => {
      // The reel listens on the slider for pointerdown, then follows the finger on window.
      const target = type === "pointerdown" ? slider : window;
      target.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          clientX: x,
          clientY,
          pointerId: 1,
          pointerType: "touch",
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
        }),
      );
    };
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    fire("pointerdown", y);
    // A long stroke stays above the flick line even when the dev server stretches the short gaps.
    for (const dy of [70, 150, 230, 320]) {
      await sleep(8);
      fire("pointermove", y + dy);
    }
    // Lift on the last moving point. A pause here looks like a stopped finger and drops the throw.
    fire("pointerup", y + 320);
  }, label);
}

async function fastFlick(page: Page, label: string) {
  await waitReelStill(page, label);
  await page.getByRole("slider", { name: `${label} reel` }).scrollIntoViewIfNeeded();
  // Drive the whole flick inside the page so a busy dev server cannot stretch
  // the pointermove timestamps or drop the release into a stopped lift.
  await dispatchFastFlick(page, label);
  try {
    await page.waitForFunction(
      (name) => Math.abs(window.__reelDebug?.reels[name]?.velocity ?? 0) > 10,
      label,
      { timeout: 700 },
    );
  } catch {
    await waitReelStill(page, label);
    await dispatchFastFlick(page, label);
  }
}

async function point(page: Page, type: string, x: number, y: number) {
  await page.evaluate(
    ({ type, x, y }) => {
      const hit = document.elementFromPoint(x, y);
      const slider = hit?.closest("[role=slider]") ?? hit;
      const target = type === "pointerdown" ? slider ?? window : window;
      target.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          clientX: x,
          clientY: y,
          pointerId: 1,
          pointerType: "touch",
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
        }),
      );
    },
    { type, x, y },
  );
}

async function openTune(page: Page) {
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator(".reel-tune-dock")).toHaveAttribute("data-clear", "true", { timeout: 5000 });
  await page.locator(".reel-tune-toggle").evaluate((button) => (button as HTMLButtonElement).click());
  await expect(page.getByRole("button", { name: "Coast sound", exact: true })).toBeVisible();
}

async function expandCoast(page: Page) {
  const toggle = page.getByRole("button", { name: "Coast sound", exact: true });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") {
    await toggle.evaluate((button) => (button as HTMLButtonElement).click());
  }
  await expect(page.getByRole("group", { name: "Free-coast sound" })).toBeVisible();
}

async function press(page: Page, name: string) {
  await page.getByRole("button", { name }).evaluate((button) => (button as HTMLButtonElement).click());
}

async function modeLayout(page: Page) {
  return page.getByRole("group", { name: "Free-coast sound" }).locator(".reel-tune-coast-option").evaluateAll((buttons) => {
    const boxes = buttons.map((button) => {
      const box = button.getBoundingClientRect();
      return {
        name: button.textContent ?? "",
        left: box.left,
        top: box.top,
        right: box.right,
        bottom: box.bottom,
        width: box.width,
        height: box.height,
      };
    });
    const rows = new Set(boxes.map((box) => Math.round(box.top)));
    let overlap = false;
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i]!;
        const b = boxes[j]!;
        if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) overlap = true;
      }
    }
    const overflow = boxes.some((box) => box.left < 0 || box.right > window.innerWidth + 0.5);
    return { boxes, rows: rows.size, overlap, overflow };
  });
}

async function coastSectionLayout(page: Page) {
  return page.locator(".reel-tune-panel").evaluate((panel) => {
    const nodes = [panel, ...panel.querySelectorAll("button, input, label, span")];
    const boxes = nodes.map((node) => {
      const box = node.getBoundingClientRect();
      return { left: box.left, top: box.top, right: box.right, bottom: box.bottom, width: box.width, height: box.height };
    });
    const overflow = boxes.some((box) => box.width > 0 && (box.left < -0.5 || box.right > window.innerWidth + 0.5));
    const offscreen = boxes.some(
      (box) => box.width > 0 && box.height > 0 && (box.top < -0.5 || box.bottom > window.innerHeight + 0.5),
    );
    const panelBox = panel.getBoundingClientRect();
    return {
      overflow,
      offscreen,
      pageOverflow: document.documentElement.scrollWidth > window.innerWidth + 0.5,
      panelTop: panelBox.top,
      panelBottom: panelBox.bottom,
    };
  });
}

test("Tune panel switches free-coast sound modes and Reset restores the defaults", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await openTune(page);
  await expandCoast(page);
  await expect(page.getByRole("button", { name: "Freewheel ticks" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Freewheel loop" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Fortune wheel" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Split-flap" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Muffled pawl" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Silent" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Layer" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Swap" })).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#reel-tune-coast-volume")).toHaveValue("10");
  await expect(page.locator("#reel-tune-coast-tone")).toHaveValue("40");
  await expect(page.locator("#reel-tune-coast-min-speed")).toHaveCount(0);
  await expect(page.getByText("Coast sound min speed")).toHaveCount(0);
  await expect(page.getByText("Tone / Muffle")).toBeVisible();

  await press(page, "Freewheel loop");
  await expect(page.getByRole("button", { name: "Freewheel loop" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Freewheel ticks" })).toHaveAttribute("aria-pressed", "false");

  await press(page, "Fortune wheel");
  await expect(page.getByRole("button", { name: "Fortune wheel" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Freewheel loop" })).toHaveAttribute("aria-pressed", "false");

  await press(page, "Muffled pawl");
  await expect(page.getByRole("button", { name: "Muffled pawl" })).toHaveAttribute("aria-pressed", "true");

  await press(page, "Silent");
  await expect(page.getByRole("button", { name: "Silent" })).toHaveAttribute("aria-pressed", "true");

  await press(page, "Swap");
  await expect(page.getByRole("button", { name: "Swap" })).toHaveAttribute("aria-pressed", "true");
  await press(page, "Decrease Coast sound volume");
  await expect(page.locator("#reel-tune-coast-volume")).toHaveValue("5");
  await press(page, "Increase Coast sound volume");
  await expect(page.locator("#reel-tune-coast-volume")).toHaveValue("10");
  await press(page, "Decrease Coast sound volume");
  await expect(page.locator("#reel-tune-coast-volume")).toHaveValue("5");
  await press(page, "Increase Tone / Muffle");
  await expect(page.locator("#reel-tune-coast-tone")).toHaveValue("45");

  await page.reload();
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await openTune(page);
  await expandCoast(page);
  await expect(page.getByRole("button", { name: "Silent" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Swap" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#reel-tune-coast-volume")).toHaveValue("5");
  await expect(page.locator("#reel-tune-coast-tone")).toHaveValue("45");
  await expect(page.locator("#reel-tune-coast-min-speed")).toHaveCount(0);

  await press(page, "Reset");
  await expect(page.getByRole("button", { name: "Freewheel ticks" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Layer" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#reel-tune-coast-volume")).toHaveValue("10");
  await expect(page.locator("#reel-tune-coast-tone")).toHaveValue("40");
  await expect(page.locator(".reel-tune-coast-summary")).toHaveText("Freewheel ticks · Layer · 10%");
});

test("Coast sound stays collapsed when Tune opens and expands on tap", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await openTune(page);
  const toggle = page.getByRole("button", { name: "Coast sound", exact: true });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("group", { name: "Free-coast sound" })).toHaveCount(0);
  await expect(page.locator("#reel-tune-coast-volume")).toHaveCount(0);
  const collapsedHeight = await page.locator(".reel-tune-panel").evaluate((panel) => panel.getBoundingClientRect().height);
  const toggleBox = await toggle.boundingBox();
  expect(toggleBox?.height ?? 0).toBeGreaterThanOrEqual(44);

  await toggle.evaluate((button) => (button as HTMLButtonElement).click());
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("group", { name: "Free-coast sound" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Layer" })).toBeVisible();
  await expect(page.locator("#reel-tune-coast-volume")).toBeVisible();
  await expect(page.locator("#reel-tune-coast-min-speed")).toHaveCount(0);
  const expandedHeight = await page.locator(".reel-tune-panel").evaluate((panel) => panel.getBoundingClientRect().height);
  expect(expandedHeight).toBeGreaterThan(collapsedHeight + 80);

  await press(page, "Fortune wheel");
  await expect(page.getByRole("button", { name: "Fortune wheel" })).toHaveAttribute("aria-pressed", "true");
  await press(page, "Swap");
  await expect(page.getByRole("button", { name: "Swap" })).toHaveAttribute("aria-pressed", "true");
  await press(page, "Increase Coast sound volume");
  await expect(page.locator("#reel-tune-coast-volume")).toHaveValue("15");

  await toggle.evaluate((button) => (button as HTMLButtonElement).click());
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("group", { name: "Free-coast sound" })).toHaveCount(0);
  await expect(page.locator(".reel-tune-coast-summary")).toHaveText("Fortune wheel · Swap · 15%");

  await press(page, "Close");
  await openTune(page);
  await expect(page.getByRole("button", { name: "Coast sound", exact: true })).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("group", { name: "Free-coast sound" })).toHaveCount(0);
});

for (const width of [320, 412]) {
  test(`free-coast mode buttons wrap cleanly at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 915 });
    await page.goto("/");
    await page.getByRole("slider", { name: "Metal reel" }).waitFor();
    await openTune(page);
    const collapsed = await coastSectionLayout(page);
    expect(collapsed.overflow).toBe(false);
    expect(collapsed.offscreen).toBe(false);
    expect(collapsed.pageOverflow).toBe(false);
    expect(collapsed.panelTop).toBeGreaterThanOrEqual(0);
    expect(collapsed.panelBottom).toBeLessThanOrEqual((width === 320 ? 640 : 915) + 0.5);
    const collapsedDock = await page.locator(".reel-tune-panel").boundingBox();
    expect(collapsedDock?.height ?? 0).toBeLessThan(width === 320 ? 280 : 240);

    await expandCoast(page);
    const layout = await modeLayout(page);
    expect(layout.boxes).toHaveLength(6);
    expect(layout.boxes.map((box) => box.name)).toEqual([
      "Freewheel ticks",
      "Freewheel loop",
      "Fortune wheel",
      "Split-flap",
      "Muffled pawl",
      "Silent",
    ]);
    expect(layout.rows).toBeGreaterThanOrEqual(2);
    expect(layout.overlap).toBe(false);
    expect(layout.overflow).toBe(false);
    await expect(page.getByRole("button", { name: "Layer" })).toBeVisible();
    await expect(page.locator("#reel-tune-coast-volume")).toBeVisible();
    const volumeBox = await page.locator("#reel-tune-coast-volume").boundingBox();
    expect(volumeBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await expect(page.locator("#reel-tune-coast-tone")).toBeVisible();
    const toneBox = await page.locator("#reel-tune-coast-tone").boundingBox();
    expect(toneBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    for (const box of layout.boxes) {
      expect(box.width, box.name).toBeGreaterThanOrEqual(44);
      expect(box.height, box.name).toBeGreaterThanOrEqual(44);
    }
    const expanded = await coastSectionLayout(page);
    expect(expanded.overflow).toBe(false);
    expect(expanded.offscreen).toBe(false);
    expect(expanded.pageOverflow).toBe(false);
    expect(expanded.panelTop).toBeGreaterThanOrEqual(0);
    expect(expanded.panelBottom).toBeLessThanOrEqual((width === 320 ? 640 : 915) + 0.5);
  });
}

test("hand drag plays soft ticks, a stationary hold stays quiet, and a fast launch freewheels", async ({ page }) => {
  await installCoastProbe(page);
  await page.goto("/?debug=1");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await waitCoastSounds(page);
  await waitReelStill(page, "Metal");
  const spot = await reelCenter(page, "Metal");

  const beforeHold = (await coastStarts(page)).length;
  await point(page, "pointerdown", spot.x, spot.y);
  await page.waitForTimeout(280);
  expect((await coastStarts(page)).length).toBe(beforeHold);
  await point(page, "pointerup", spot.x, spot.y);
  await waitReelStill(page, "Metal");

  const dragSpot = await reelCenter(page, "Metal");
  const beforeDrag = (await coastStarts(page)).length;
  await point(page, "pointerdown", dragSpot.x, dragSpot.y);
  for (let step = 1; step <= 10; step += 1) {
    await page.waitForTimeout(36);
    await point(page, "pointermove", dragSpot.x, dragSpot.y + step * 14);
  }
  const duringDrag = (await coastStarts(page)).slice(beforeDrag);
  expect(duringDrag.length).toBeGreaterThan(0);
  expect(duringDrag.every((start) => !start.loop)).toBe(true);
  expect(duringDrag.every((start) => !(start.dur > 0.018 && start.dur < 0.03))).toBe(true);
  await point(page, "pointerup", dragSpot.x, dragSpot.y + 140);
  await waitReelStill(page, "Metal");

  const beforeFlick = (await coastStarts(page)).length;
  await fastFlick(page, "Metal");
  await expect
    .poll(async () => Math.abs((await page.evaluate(() => window.__reelDebug?.reels.Metal?.velocity ?? 0))), {
      timeout: 4000,
    })
    .toBeGreaterThan(10);
  await page.waitForTimeout(180);
  const launchStarts = (await coastStarts(page)).slice(beforeFlick);
  expect(launchStarts.some((start) => !start.loop)).toBe(true);
  await waitReelStill(page, "Metal");

  await page.evaluate(() => {
    localStorage.setItem(
      "bull-lion.reel-tune.v4",
      JSON.stringify({
        v: 4,
        values: { coastSoundMode: "silent", coastSoundMix: "layer", coastSoundVolume: 10 },
      }),
    );
  });
  await page.reload();
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await waitCoastSounds(page);
  await waitReelStill(page, "Metal");
  const silentSpot = await reelCenter(page, "Metal");
  const beforeSilentDrag = (await coastStarts(page)).length;
  await point(page, "pointerdown", silentSpot.x, silentSpot.y);
  for (let step = 1; step <= 8; step += 1) {
    await page.waitForTimeout(36);
    await point(page, "pointermove", silentSpot.x, silentSpot.y + step * 14);
  }
  expect((await coastStarts(page)).length).toBe(beforeSilentDrag);
  await point(page, "pointerup", silentSpot.x, silentSpot.y + 112);
  await waitReelStill(page, "Metal");

  await page.evaluate(() => {
    localStorage.setItem(
      "bull-lion.reel-tune.v4",
      JSON.stringify({ v: 4, values: { coastSoundMode: "silent", coastSoundMix: "swap" } }),
    );
  });
  await page.reload();
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await waitCoastSounds(page);
  await waitReelStill(page, "Metal");
  const nudgeSpot = await reelCenter(page, "Metal");
  const beforeNudge = (await coastStarts(page)).length;
  await point(page, "pointerdown", nudgeSpot.x, nudgeSpot.y);
  await page.waitForTimeout(30);
  await point(page, "pointermove", nudgeSpot.x, nudgeSpot.y + 18);
  await page.waitForTimeout(220);
  await point(page, "pointerup", nudgeSpot.x, nudgeSpot.y + 18);
  await page.waitForTimeout(500);
  const nudgeStarts = (await coastStarts(page)).slice(beforeNudge);
  expect(nudgeStarts.length).toBeGreaterThan(0);
});

test("a handle pull freewheels while fast, then ratchets under a finger brake in Layer", async ({ page }) => {
  await installCoastProbe(page);
  await page.goto("/?debug=1");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await waitCoastSounds(page);
  await waitReelStill(page, "Metal");
  const ball = page.getByRole("button", { name: "Pull the ball to spin all three reels" });
  await ball.scrollIntoViewIfNeeded();
  const box = await ball.boundingBox();
  if (!box) throw new Error("missing pull ball");
  const throwPx = Number((await ball.getAttribute("data-throw")) ?? "120");
  const before = (await coastStarts(page)).length;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + throwPx + 16, { steps: 12 });
  await page.mouse.up();
  await expect
    .poll(async () => Math.abs((await page.evaluate(() => window.__reelDebug?.reels.Metal?.velocity ?? 0))), {
      timeout: 3000,
    })
    .toBeGreaterThan(10);
  await page.waitForTimeout(250);
  const early = (await coastStarts(page)).slice(before);
  expect(early.some((start) => !start.loop)).toBe(true);

  const spot = await reelCenter(page, "Metal");
  const beforeCatch = (await coastStarts(page)).length;
  await point(page, "pointerdown", spot.x, spot.y);
  await page.waitForTimeout(220);
  const caught = (await coastStarts(page)).slice(beforeCatch);
  expect(caught.length).toBeGreaterThan(0);
  await point(page, "pointerup", spot.x, spot.y);
  await page.waitForFunction(
    () =>
      ["Metal", "Weight", "Count"].every((name) => Math.abs(window.__reelDebug?.reels[name]?.velocity ?? 0) < 0.01),
    null,
    { timeout: 8000 },
  );
  const loops = await page.evaluate(() => {
    const starts = (window as Window & { __coastStarts?: { loop: boolean }[] }).__coastStarts ?? [];
    return starts.filter((start) => start.loop).length;
  });
  expect(loops).toBe(0);
});

test("Layer Freewheel loop stops during a mid-drag hold and resumes when the finger moves", async ({ page }) => {
  await installCoastProbe(page);
  await page.addInitScript(() => {
    localStorage.setItem(
      "bull-lion.reel-tune.v4",
      JSON.stringify({
        v: 4,
        values: { coastSoundMode: "freewheel", coastSoundMix: "layer", coastSoundVolume: 10 },
      }),
    );
  });
  await page.goto("/?debug=1");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await waitCoastSounds(page);
  await waitReelStill(page, "Metal");
  const spot = await reelCenter(page, "Metal");
  await point(page, "pointerdown", spot.x, spot.y);
  for (let step = 1; step <= 8; step += 1) {
    await page.waitForTimeout(30);
    await point(page, "pointermove", spot.x, spot.y + step * 16);
  }
  await expect.poll(async () => liveCoastLoops(page), { timeout: 2000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1000);
  expect(await liveCoastLoops(page)).toBe(0);
  await point(page, "pointermove", spot.x, spot.y + 8 * 16 + 28);
  await expect.poll(async () => liveCoastLoops(page), { timeout: 2000 }).toBeGreaterThan(0);
  await point(page, "pointerup", spot.x, spot.y + 8 * 16 + 28);
  await waitReelStill(page, "Metal");
  await expect.poll(async () => liveCoastLoops(page), { timeout: 2000 }).toBe(0);
});

async function installRatchetProbe(page: Page) {
  await page.evaluate(() => {
    const hits: { t: number; rate: number }[] = [];
    (window as Window & { __ratchetHits?: typeof hits }).__ratchetHits = hits;
    const original = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args: Parameters<AudioBufferSourceNode["start"]>) {
      const dur = this.buffer ? this.buffer.duration : 0;
      const rate = this.playbackRate?.value ?? 0;
      if (dur > 0.018 && dur < 0.03 && rate >= 0.93) hits.push({ t: performance.now(), rate });
      return original.apply(this, args);
    };
  });
}

async function ratchetHits(page: Page) {
  return page.evaluate(
    () => (window as Window & { __ratchetHits?: { t: number; rate: number }[] }).__ratchetHits ?? [],
  );
}

test("finger flicks and handle pulls stay off the loud ratchet during free spin and ratchet once braking engages", async ({
  page,
}) => {
  await installCoastProbe(page);
  await page.goto("/?debug=1");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await waitCoastSounds(page);

  await waitReelStill(page, "Metal");
  await installRatchetProbe(page);
  await fastFlick(page, "Metal");
  await expect
    .poll(async () => Math.abs((await page.evaluate(() => window.__reelDebug?.reels.Metal?.velocity ?? 0))), {
      timeout: 4000,
    })
    .toBeGreaterThan(10);
  await page.waitForTimeout(400);
  expect(await ratchetHits(page), "flick free spin").toEqual([]);
  const brakeSpot = await reelCenter(page, "Metal");
  await point(page, "pointerdown", brakeSpot.x, brakeSpot.y);
  await expect.poll(async () => (await ratchetHits(page)).length, { timeout: 2000 }).toBeGreaterThan(0);
  await point(page, "pointerup", brakeSpot.x, brakeSpot.y);
  await waitReelStill(page, "Metal");

  for (let pull = 0; pull < 4; pull += 1) {
    await waitReelStill(page, "Metal");
    const ball = page.getByRole("button", { name: "Pull the ball to spin all three reels" });
    await ball.scrollIntoViewIfNeeded();
    const box = await ball.boundingBox();
    if (!box) throw new Error("missing pull ball");
    const throwPx = Number((await ball.getAttribute("data-throw")) ?? "120");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + throwPx + 16, { steps: 12 });
    await page.mouse.up();
    await installRatchetProbe(page);
    await expect
      .poll(async () => Math.abs((await page.evaluate(() => window.__reelDebug?.reels.Metal?.velocity ?? 0))), {
        timeout: 3000,
      })
      .toBeGreaterThan(10);
    const launchedAt = await page.evaluate(() => performance.now());
    await page.waitForTimeout(500);
    const duringFreeSpin = (await ratchetHits(page)).filter((hit) => hit.t >= launchedAt && hit.t - launchedAt < 500);
    expect(duringFreeSpin, `pull ${pull} free spin`).toEqual([]);
    await page.waitForFunction(
      () =>
        ["Metal", "Weight", "Count"].every((name) => Math.abs(window.__reelDebug?.reels[name]?.velocity ?? 0) < 0.01),
      null,
      { timeout: 8000 },
    );
    const braking = (await ratchetHits(page)).filter((hit) => hit.t - launchedAt >= 1000);
    expect(braking.length, `pull ${pull} brake`).toBeGreaterThan(0);
  }
});
