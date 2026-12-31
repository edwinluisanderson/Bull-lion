import { expect, test, type Page } from "@playwright/test";

import { APP_VERSION } from "../lib/version";

test("local badge stays v8.18", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".app-version")).toHaveText(APP_VERSION);
  await expect(page.locator(".app-version")).toHaveText("v8.19");
});

async function openSettings(page: Page) {
  const gear = page.getByRole("button", { name: "Settings" });
  await gear.click();
  await expect(page.locator(".settings-tray.is-docked")).toBeVisible();
  await expect.poll(async () => page.evaluate(() => {
    const logo = document.querySelector(".hp-logo-coin");
    return logo instanceof HTMLElement ? logo.getBoundingClientRect().top : 999;
  })).toBeLessThan(2);
  await page.waitForTimeout(400);
}

async function meltDigits(page: Page): Promise<string> {
  return page.locator(".melt-wheels").getAttribute("data-value").then((value) => value ?? "");
}

async function longPressVolume(page: Page, dy: number) {
  const knob = page.getByRole("slider", { name: "VOLUME" });
  const box = await knob.boundingBox();
  if (!box) throw new Error("missing VOLUME knob");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(280);
  await expect(knob).toHaveClass(/is-popped/);
  await page.mouse.move(x, y + dy, { steps: 10 });
  await page.mouse.up();
  await expect(knob).not.toHaveClass(/is-popped/);
}

test("opening Settings stows the Info coin before the tray finishes sliding", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  const restOffset = await page.evaluate(() => {
    const coin = document.querySelector(".assay-info");
    const header = document.querySelector(".hp-crest");
    if (!(coin instanceof HTMLElement) || !(header instanceof HTMLElement)) return 999;
    return coin.getBoundingClientRect().top - header.getBoundingClientRect().top;
  });
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator(".settings-tray.is-docked")).toBeVisible();
  await expect(page.locator(".assay-info")).not.toHaveAttribute("data-stowed", "");
  expect(await page.evaluate(() => {
    const coin = document.querySelector(".assay-info");
    const header = document.querySelector(".hp-crest");
    if (!(coin instanceof HTMLElement) || !(header instanceof HTMLElement)) return 999;
    return coin.getBoundingClientRect().top - header.getBoundingClientRect().top;
  })).toBeCloseTo(restOffset, 0);
  await expect(page.locator(".assay-info")).toHaveAttribute("data-stowed", "", { timeout: 2000 });
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator(".assay-info")).not.toHaveAttribute("data-stowed", "");
  await expect(page.locator(".settings-tray.is-docked")).toBeVisible();
  await expect(page.locator(".settings-tray")).toHaveCount(0, { timeout: 2500 });
  await expect(page.locator(".assay-info")).not.toHaveAttribute("data-stowed", "");
});

test("airier layout, world drum, knob pop, haptics mute, and fog puff", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await openSettings(page);
  const layout = await page.evaluate(() => {
    const panel = document.querySelector(".settings-panel");
    const knob = document.querySelector(".settings-knob");
    const drum = document.querySelector(".settings-drum");
    const fog = document.querySelector(".settings-fog");
    const del = document.querySelector(".settings-delete-bay");
    if (!(panel instanceof HTMLElement) || !(knob instanceof HTMLElement) || !(drum instanceof HTMLElement) || !(fog instanceof HTMLElement) || !(del instanceof HTMLElement)) {
      return null;
    }
    return {
      padTop: getComputedStyle(panel).paddingTop,
      knob: knob.getBoundingClientRect().width,
      drum: drum.getBoundingClientRect().width,
      fog: fog.getBoundingClientRect().height,
      bay: getComputedStyle(del).transform,
      options: document.querySelectorAll(".settings-drum [role='option']").length,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 0.5,
    };
  });
  expect(layout?.padTop).toBe("14px");
  expect(layout?.knob ?? 0).toBeGreaterThan(100);
  expect(layout?.knob ?? 0).toBeLessThan(116);
  expect(layout?.drum ?? 0).toBeGreaterThan(98);
  expect(layout?.overflow).toBe(false);

  const labels = await page.locator(".settings-drum [role='option']").evaluateAll((nodes) =>
    nodes.map((node) => node.textContent?.trim() ?? ""),
  );
  expect(labels.some((label) => label === "ZWL Z$")).toBe(true);
  expect(labels.some((label) => /ZWL\s+ZWL/.test(label))).toBe(false);

  const drum = page.getByRole("listbox", { name: "CURRENCY" });
  const before = await drum.getAttribute("data-drum-position");
  const box = await drum.boundingBox();
  if (!box) throw new Error("missing currency drum");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 36, { steps: 6 });
  const mid = await drum.getAttribute("data-drum-position");
  expect(mid).not.toBe(before);
  await page.mouse.up();
  await page.waitForTimeout(240);
  const settled = Number(await drum.getAttribute("data-drum-position"));
  expect(Math.abs(settled - Math.round(settled))).toBeLessThan(0.02);

  await page.evaluate(() => {
    const bag = window as Window & { __vibrates?: Array<number | number[]> };
    bag.__vibrates = [];
    navigator.vibrate = ((pattern: number | number[]) => {
      bag.__vibrates?.push(pattern);
      return true;
    }) as typeof navigator.vibrate;
  });
  await page.getByRole("switch", { name: "HAPTICS" }).click();
  expect(await page.evaluate(() => (window as Window & { __vibrates?: Array<number | number[]> }).__vibrates ?? [])).toContainEqual(0);

  const knob = page.getByRole("slider", { name: "VOLUME" });
  const knobBox = await knob.boundingBox();
  if (!knobBox) throw new Error("missing knob");
  await page.mouse.move(knobBox.x + knobBox.width / 2, knobBox.y + knobBox.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(280);
  await expect(knob).toHaveClass(/is-popped/);
  const pop = await page.evaluate(() => {
    const face = document.querySelector(".settings-knob-face");
    const ticks = document.querySelector(".settings-knob-ticks");
    const off = document.querySelector(".settings-knob-off");
    return {
      face: face ? getComputedStyle(face).transform : "",
      ticks: ticks ? getComputedStyle(ticks).transform : "",
      off: off ? getComputedStyle(off).transform : "",
    };
  });
  expect(pop.face).not.toBe("none");
  expect(pop.ticks).toBe("none");
  expect(pop.off).toBe("none");
  await page.mouse.up();

  const wheelErrors: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Unable to preventDefault inside passive event listener")) wheelErrors.push(message.text());
  });
  const drumBox = await drum.boundingBox();
  if (!drumBox) throw new Error("missing currency drum");
  await page.mouse.move(drumBox.x + drumBox.width / 2, drumBox.y + drumBox.height / 2);
  await page.mouse.wheel(0, 80);
  await page.waitForTimeout(220);
  expect(wheelErrors).toEqual([]);

  await page.getByRole("button", { name: "FOG RESET" }).click();
  await expect(page.locator(".settings-fog-puff")).toHaveCount(1);
  await expect(page.locator(".settings-fog-puff span")).toHaveCount(12);
  const plumes = await page.locator(".settings-fog-puff span").evaluateAll((nodes) =>
    nodes.map((node) => {
      const style = getComputedStyle(node);
      return {
        width: Number.parseFloat(style.width),
        blur: style.filter,
        overflow: getComputedStyle(document.querySelector(".settings-fog") as Element).overflow,
      };
    }),
  );
  expect(plumes).toHaveLength(12);
  expect(plumes.every((plume) => plume.width >= 42 && plume.width <= 68)).toBe(true);
  expect(plumes.every((plume) => plume.blur.includes("blur("))).toBe(true);
  expect(plumes.every((plume) => plume.overflow === "visible")).toBe(true);
  await page.waitForTimeout(200);
  await expect(page.locator(".settings-tray.is-docked")).toBeVisible();
  await expect(page.locator(".settings-tray")).toHaveCount(0, { timeout: 2000 });
});

test("gear coin opens the Settings tray on the 350ms slide", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".app-version")).toHaveText(APP_VERSION);
  const rest = await page.evaluate(() => {
    const enamel = document.querySelector(".hp-settings .coin-enamel");
    const ring = document.querySelector(".pack-ice-ring.is-gear");
    return {
      enamel: enamel ? getComputedStyle(enamel).opacity : "1",
      ring: ring ? getComputedStyle(ring).opacity : "1",
    };
  });
  expect(Number(rest.enamel)).toBeLessThan(0.05);
  expect(Number(rest.ring)).toBeLessThan(0.05);

  await openSettings(page);
  await expect(page.getByRole("dialog", { name: "SETTINGS" })).toBeVisible();
  await expect(page.locator(".settings-title")).toHaveText("SETTINGS");
  await expect(page.locator(".settings-tray")).not.toContainText("WARNING");
  await expect(page.locator(".settings-beacon")).toHaveCount(0);
  const open = await page.evaluate(() => {
    const enamel = document.querySelector(".hp-settings .coin-enamel");
    const ring = document.querySelector(".pack-ice-ring.is-gear");
    const tray = document.querySelector(".settings-tray");
    return {
      pressed: document.querySelector(".hp-settings")?.getAttribute("aria-pressed"),
      enamel: enamel ? getComputedStyle(enamel).opacity : "0",
      ring: ring ? getComputedStyle(ring).opacity : "0",
      slide: tray ? getComputedStyle(tray).transitionDuration : "",
    };
  });
  expect(open.pressed).toBe("true");
  expect(Number(open.enamel)).toBeGreaterThan(0.9);
  expect(Number(open.ring)).toBeGreaterThan(0.9);
  expect(open.slide).toContain("0.35s");

  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator(".settings-tray")).toHaveCount(0, { timeout: 2000 });
});

test("row 1 volume and currency persist and convert", async ({ page }) => {
  await page.route("**/api/fx", async (route) => {
    await route.fulfill({
      json: {
        day: "2026-12-27",
        rates: { USD: 1, EUR: 0.5, GBP: 0.8, CAD: 1.3, AUD: 1.5, JPY: 150, CHF: 0.9, MXN: 17, COP: 4000 },
      },
    });
  });
  await page.addInitScript(() => {
    localStorage.setItem(
      "bull-lion-stack",
      JSON.stringify([
        {
          id: "line-gold-1",
          symbol: "XAU",
          mark: "Au",
          weightLabel: "1 oz",
          grams: 31.1034768,
          qty: 1,
          description: "Gold 1 oz",
        },
      ]),
    );
  });
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await expect(page.locator(".melt-wheels")).toBeVisible();
  const usdMelt = await meltDigits(page);
  expect(usdMelt).toContain("$");
  const usdCard = await page.locator(".stack-swipe").first().innerText();

  await openSettings(page);
  const volume = page.getByRole("slider", { name: "VOLUME" });
  const boxes = await page.evaluate(() => {
    const cells = [...document.querySelectorAll(".settings-row-1 .settings-cell")].map((node) =>
      node.getBoundingClientRect(),
    );
    return cells.map((box) => ({ w: box.width, h: box.height }));
  });
  expect(boxes).toHaveLength(2);
  expect(Math.abs((boxes[0]?.w ?? 0) - (boxes[1]?.w ?? 99))).toBeLessThan(8);
  expect(Math.abs((boxes[0]?.h ?? 0) - (boxes[1]?.h ?? 99))).toBeLessThan(8);

  await volume.focus();
  await page.keyboard.press("Home");
  await expect(volume).toHaveAttribute("aria-valuenow", "0");
  await expect(volume).toHaveAttribute("aria-valuetext", "OFF");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bull-lion:settings-v818") ?? "{}").volume)).toBe(0);

  await longPressVolume(page, -72);
  await expect(volume).not.toHaveAttribute("aria-valuenow", "0");
  const raised = Number(await volume.getAttribute("aria-valuenow"));
  expect(raised).toBeGreaterThan(0);
  await longPressVolume(page, 220);
  await expect(volume).toHaveAttribute("aria-valuenow", "0");
  await expect(volume).toHaveAttribute("aria-valuetext", "OFF");
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator(".settings-tray")).toHaveCount(0, { timeout: 2000 });
  await page.reload();
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await openSettings(page);
  await expect(page.getByRole("slider", { name: "VOLUME" })).toHaveAttribute("aria-valuenow", "0");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bull-lion:settings-v818") ?? "{}").volume)).toBe(0);

  await expect(page.getByRole("button", { name: "Next currency" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Previous currency" })).toHaveCount(0);
  await page.getByRole("listbox", { name: "CURRENCY" }).focus();
  for (let step = 0; step < 12; step += 1) {
    const facing = await page.locator(".settings-drum [role='option'][aria-selected='true']").getAttribute("aria-label");
    if (facing === "EUR") break;
    await page.keyboard.press("ArrowDown");
    await expect
      .poll(async () => Number(await page.locator(".settings-drum").getAttribute("data-drum-position")))
      .toBeGreaterThan(step);
    await page.waitForTimeout(80);
  }
  await expect(page.locator(".settings-drum [role='option'][aria-selected='true']")).toHaveAttribute("aria-label", "EUR", { timeout: 2000 });
  await expect
    .poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem("bull-lion:settings-v818") ?? "{}").currency))
    .toBe("EUR");
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator(".settings-tray")).toHaveCount(0, { timeout: 2000 });
  await expect.poll(async () => meltDigits(page)).toContain("€");
  const eurMelt = await meltDigits(page);
  expect(eurMelt.replace(/\D/g, "")).not.toBe(usdMelt.replace(/\D/g, ""));
  await expect(page.locator(".stack-swipe").first()).not.toHaveText(usdCard);
  await expect.poll(async () => page.locator(".stack-swipe").first().innerText()).toContain("€");
  await expect(page.locator('[aria-live="polite"]')).toContainText("€");

  await openSettings(page);
  await page.getByRole("listbox", { name: "CURRENCY" }).focus();
  for (let step = 0; step < 12; step += 1) {
    const facing = await page.locator(".settings-drum [role='option'][aria-selected='true']").getAttribute("aria-label");
    if (facing === "JPY") break;
    const before = Number(await page.locator(".settings-drum").getAttribute("data-drum-position"));
    await page.keyboard.press("ArrowDown");
    await expect
      .poll(async () => Number(await page.locator(".settings-drum").getAttribute("data-drum-position")))
      .toBeGreaterThan(before);
    await page.waitForTimeout(80);
  }
  await expect(page.locator(".settings-drum [role='option'][aria-selected='true']")).toHaveAttribute("aria-label", "JPY");
  await page.getByRole("button", { name: "Settings" }).click();
  await expect.poll(async () => meltDigits(page)).toContain("¥");
  await expect.poll(async () => page.locator(".stack-swipe").first().innerText()).toContain("¥");

  await page.reload();
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await expect.poll(async () => meltDigits(page)).toContain("¥");
  await expect(page.locator('[aria-live="polite"]')).toContainText("¥");
  await expect(page.locator('[aria-live="polite"]')).not.toContainText("$");
});

for (const width of [412, 320]) {
  test(`JPY reload updates the screen-reader announcement at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 915 });
    await page.route("**/api/fx", async (route) => {
      await route.fulfill({
        json: {
          day: "2026-12-27",
          rates: { USD: 1, EUR: 0.5, GBP: 0.8, CAD: 1.3, AUD: 1.5, JPY: 150, CHF: 0.9, MXN: 17, COP: 4000 },
        },
      });
    });
    await page.addInitScript(() => {
      localStorage.setItem(
        "bull-lion:settings-v818",
        JSON.stringify({ volume: 100, currency: "JPY", haptics: true, zoom: false, lefty: false, random: false }),
      );
      localStorage.setItem(
        "bull-lion:fx-rates-v818",
        JSON.stringify({
          day: new Date().toISOString().slice(0, 10),
          rates: { USD: 1, EUR: 0.5, GBP: 0.8, CAD: 1.3, AUD: 1.5, JPY: 150, CHF: 0.9, MXN: 17, COP: 4000 },
        }),
      );
    });
    await page.goto("/");
    await page.getByRole("slider", { name: "Metal reel" }).waitFor();
    await expect.poll(async () => meltDigits(page)).toContain("¥");
    await expect(page.locator('[aria-live="polite"]')).toContainText("¥");
    await expect(page.locator('[aria-live="polite"]')).toContainText("melt value");
    await expect(page.locator('[aria-live="polite"]')).not.toContainText("$");
  });
}

test("offline currency falls back to USD", async ({ page }) => {
  await page.route("**/api/fx", (route) => route.abort());
  await page.addInitScript(() => {
    localStorage.setItem(
      "bull-lion:settings-v818",
      JSON.stringify({ volume: 100, currency: "EUR", haptics: true, zoom: false, lefty: false, random: false }),
    );
  });
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await expect(page.locator('[aria-live="polite"]')).toContainText("$");
  await expect.poll(async () => meltDigits(page)).toContain("$");
});

test("row 2 switches keep order, defaults, and persistence", async ({ page }) => {
  await page.goto("/");
  await openSettings(page);
  const labels = await page.locator(".settings-row-2 .settings-switch").evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("aria-label")),
  );
  expect(labels).toEqual(["HAPTICS", "ZOOM", "LEFTY", "RANDOM"]);
  await expect(page.getByRole("switch", { name: "HAPTICS" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("switch", { name: "ZOOM" })).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("switch", { name: "LEFTY" })).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("switch", { name: "RANDOM" })).toHaveAttribute("aria-checked", "false");

  await page.getByRole("switch", { name: "HAPTICS" }).click();
  await page.getByRole("switch", { name: "ZOOM" }).click();
  await page.getByRole("switch", { name: "LEFTY" }).click();
  await page.getByRole("switch", { name: "RANDOM" }).click();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("bull-lion:settings-v818") ?? "{}"));
  expect(stored).toMatchObject({ haptics: false, zoom: true, lefty: true, random: true });
  expect(await page.evaluate(() => document.documentElement.dataset.lefty)).toBe("1");
  expect(await page.evaluate(() => document.documentElement.dataset.zoom)).toBe("1");

  await page.getByRole("button", { name: "Settings" }).click();
  const order = await page.evaluate(() => {
    const unit = document.querySelector('.mk-unit[data-unit="purity"]');
    if (!(unit instanceof HTMLElement)) return null;
    const kids = [...unit.children].map((node) => node.className);
    return { dir: getComputedStyle(unit).flexDirection, kids };
  });
  expect(order?.dir).toBe("row-reverse");
});

test("row 3 reserved plate and row 4 fog reset plus guarded delete", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("bull-lion:steam-hint-dismissed", "1");
    localStorage.setItem(
      "bull-lion-stack",
      JSON.stringify([
        {
          id: "line-gold-1",
          symbol: "XAU",
          mark: "Au",
          weightLabel: "1 oz",
          grams: 31.1034768,
          qty: 1,
          description: "Gold 1 oz",
        },
      ]),
    );
  });
  await page.goto("/");
  await openSettings(page);
  await expect(page.locator(".settings-reserved")).toHaveText("MACHINE FINISH · RESERVED");

  await expect(page.getByRole("button", { name: "DELETE ALL", exact: true })).toBeDisabled();
  await expect(page.locator(".stack-swipe")).toHaveCount(1);

  await page.getByRole("button", { name: "Lift DELETE ALL cover" }).click();
  await expect(page.locator(".settings-delete-bay")).toHaveClass(/is-armed/);
  await page.locator(".settings-title").click();
  await expect(page.locator(".settings-delete-bay")).not.toHaveClass(/is-armed/);
  await expect(page.locator(".stack-swipe")).toHaveCount(1);

  await page.getByRole("button", { name: "Lift DELETE ALL cover" }).click();
  await page.getByRole("button", { name: "DELETE ALL", exact: true }).click();
  await expect(page.locator(".stack-swipe")).toHaveCount(0);

  await expect(page.locator(".settings-tray.is-docked")).toBeVisible();
  await page.getByRole("button", { name: "FOG RESET" }).click();
  await expect(page.locator(".settings-tray")).toHaveCount(0);
  await expect(page.locator("[data-steam-fog='melt']")).toBeVisible();
  await expect(page.locator(".brass-shutter")).toHaveAttribute("data-shutter", "closed");
});

test("volume mouse slides reach OFF and 100% without pointercancel", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await openSettings(page);
  await page.evaluate(() => {
    const knob = document.querySelector(".settings-knob");
    const bag = window as Window & { __volumeCancels?: number };
    bag.__volumeCancels = 0;
    knob?.addEventListener("pointercancel", () => {
      bag.__volumeCancels = (bag.__volumeCancels ?? 0) + 1;
    });
  });
  const volume = page.getByRole("slider", { name: "VOLUME" });
  for (let pass = 0; pass < 4; pass += 1) {
    await longPressVolume(page, 220);
    await expect(volume).toHaveAttribute("aria-valuenow", "0");
    await longPressVolume(page, -220);
    await expect(volume).toHaveAttribute("aria-valuenow", "100");
  }
  expect(await page.evaluate(() => (window as Window & { __volumeCancels?: number }).__volumeCancels ?? 0)).toBe(0);
});

test("lifted DELETE ALL cover closes on a real mouse tap at 412px", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await openSettings(page);
  await page.getByRole("button", { name: "Lift DELETE ALL cover" }).click();
  await expect(page.locator(".settings-porthole")).toHaveClass(/is-open/);
  const clearance = await page.evaluate(() => {
    const tag = document.querySelector(".settings-row-4 .settings-action:last-child .settings-nameplate");
    const cover = document.querySelector(".settings-delete-open.is-open");
    const bezel = document.querySelector(".settings-delete-bezel");
    if (!(tag instanceof HTMLElement) || !(cover instanceof HTMLElement) || !(bezel instanceof HTMLElement)) return null;
    return {
      gap: cover.getBoundingClientRect().top - tag.getBoundingClientRect().bottom,
      height: cover.getBoundingClientRect().height,
      bezel: bezel.getBoundingClientRect().width,
    };
  });
  expect(clearance?.gap ?? -99, "open assembly stays aligned under the DELETE ALL tag").toBeGreaterThan(-8);
  expect(clearance?.height ?? 0, "open cover tap target height").toBeGreaterThanOrEqual(26);
  const aligned = await page.evaluate(() => {
    const open = document.querySelector(".settings-delete-open.is-open");
    const bezel = document.querySelector(".settings-delete-bezel");
    const button = document.querySelector(".settings-delete");
    const img = document.querySelector(".settings-delete-open img");
    if (!(open instanceof HTMLElement) || !(bezel instanceof HTMLElement) || !(button instanceof HTMLElement) || !(img instanceof HTMLElement)) return null;
    const openBox = open.getBoundingClientRect();
    const bezelBox = bezel.getBoundingClientRect();
    const buttonBox = button.getBoundingClientRect();
    return {
      opacity: getComputedStyle(img).opacity,
      bezelShift: Math.abs((openBox.top + openBox.height * 0.62) - (bezelBox.top + bezelBox.height / 2)),
      buttonBelow: buttonBox.bottom - openBox.bottom,
    };
  });
  expect(aligned?.opacity).toBe("1");
  expect(aligned?.bezelShift ?? 99, "open brass ring locks onto the closed bezel").toBeLessThan(18);
  expect(aligned?.buttonBelow ?? 99, "no floating red circle below the open assembly").toBeLessThan(8);
  const openArt = await page.evaluate(async () => {
    const unlit = document.querySelector(".settings-delete-open img");
    const glow = document.querySelector(".settings-delete-open .delete-open-glow");
    const button = document.querySelector(".settings-delete");
    const unlitRes = await fetch("/settings/delete-open-unlit.png");
    const glowRes = await fetch("/settings/delete-open-glow.png");
    return {
      unlit: unlit instanceof HTMLImageElement ? unlit.getAttribute("src") : "",
      glow: glow instanceof HTMLImageElement ? glow.getAttribute("src") : "",
      unlitOk: unlitRes.ok,
      glowOk: glowRes.ok,
      color: button instanceof HTMLElement ? getComputedStyle(button).color : "",
      label: button?.getAttribute("aria-label") ?? "",
      pulse: glow instanceof HTMLElement ? getComputedStyle(glow).animationDuration : "",
    };
  });
  expect(openArt.unlit).toContain("delete-open-unlit.png");
  expect(openArt.glow).toContain("delete-open-glow.png");
  expect(openArt.unlitOk).toBe(true);
  expect(openArt.glowOk).toBe(true);
  expect(openArt.color).toBe("rgba(0, 0, 0, 0)");
  expect(openArt.label).toBe("DELETE ALL");
  expect(openArt.pulse).toBe("1.8s");
  await page.getByRole("button", { name: "Close DELETE ALL cover" }).click();
  await expect(page.locator(".settings-delete-bay")).not.toHaveClass(/is-armed/);
  await expect(page.getByRole("button", { name: "DELETE ALL", exact: true })).toBeDisabled();
});

test("lifted DELETE ALL cover closes on a real touch tap at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await openSettings(page);
  await page.getByRole("button", { name: "Lift DELETE ALL cover" }).tap();
  await expect(page.locator(".settings-porthole")).toHaveClass(/is-open/);
  const coverBox = await page.locator(".settings-porthole.is-open").boundingBox();
  const glassBox = await page.locator(".settings-delete-open.is-open").boundingBox();
  const tagBox = await page.locator(".settings-row-4 .settings-action:last-child .settings-nameplate").boundingBox();
  expect(coverBox?.height ?? 0).toBeGreaterThanOrEqual(22);
  expect((glassBox?.y ?? 0) - ((tagBox?.y ?? 0) + (tagBox?.height ?? 0))).toBeLessThan(0);
  const deleteBox = await page.locator(".settings-delete").boundingBox();
  expect((deleteBox?.y ?? 0) - ((coverBox?.y ?? 0) + (coverBox?.height ?? 0))).toBeGreaterThan(0);
  const openBottom = await page.evaluate(() => {
    const open = document.querySelector(".settings-delete-open");
    const panel = document.querySelector(".settings-panel");
    if (!(open instanceof HTMLElement) || !(panel instanceof HTMLElement)) return null;
    return panel.getBoundingClientRect().bottom - open.getBoundingClientRect().bottom;
  });
  expect(openBottom ?? -1, "armed DELETE ALL stays above the panel bottom").toBeGreaterThan(0);
  await page.getByRole("button", { name: "Close DELETE ALL cover" }).tap();
  await expect(page.locator(".settings-delete-bay")).not.toHaveClass(/is-armed/);
  await expect(page.getByRole("button", { name: "DELETE ALL", exact: true })).toBeDisabled();
});

test("scrap plate no longer carries the user-facing temp controls", async ({ page }) => {
  await page.goto("/");
  await page.locator(".stack-plate").scrollIntoViewIfNeeded();
  await expect(page.locator(".scrap-plate-tag")).toHaveCount(0);
  await expect(page.locator(".scrap-dock")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reset fog hint" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete all cards" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Pull lever: Keep same" })).toHaveCount(0);
  await expect(page.locator(".reel-tune-toggle")).toHaveCount(1);
});

for (const width of [412, 320]) {
  test(`settings tray and reels stay usable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 915 });
    await page.goto("/");
    const reelRow = await page.evaluate(() => {
      const labels = ["Metal reel", "Weight reel", "Count reel"].map((name) => {
        const node = document.querySelector(`[aria-label="${name}"]`);
        return node instanceof HTMLElement ? node.getBoundingClientRect() : null;
      });
      if (labels.some((box) => box == null)) return null;
      return {
        sameRow:
          Math.abs((labels[0]?.y ?? 0) - (labels[2]?.y ?? 99)) < 4 &&
          Math.abs((labels[0]?.y ?? 0) - (labels[1]?.y ?? 99)) < 4,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 0.5,
      };
    });
    expect(reelRow?.sameRow).toBe(true);
    expect(reelRow?.overflow).toBe(false);

    await openSettings(page);
    const tray = await page.evaluate(() => {
      const panel = document.querySelector(".settings-tray");
      if (!(panel instanceof HTMLElement)) return null;
      const box = panel.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth + 0.5,
        left: box.left,
        right: box.right,
        width: window.innerWidth,
      };
    });
    expect(tray?.overflow).toBe(false);
    expect((tray?.left ?? -1) >= -1).toBe(true);
    expect((tray?.right ?? 9999) <= (tray?.width ?? 0) + 1).toBe(true);

    if (width === 320) {
      const gap = await page.evaluate(() => {
        const knob = document.querySelector(".settings-knob");
        const ticks = document.querySelector(".settings-knob-ticks");
        const tags = [...document.querySelectorAll(".settings-row-2 .settings-nameplate")];
        const haptics = tags[0];
        const zoom = tags[1];
        if (!(knob instanceof HTMLElement) || !(ticks instanceof Element) || !(haptics instanceof HTMLElement) || !(zoom instanceof HTMLElement)) {
          return null;
        }
        const knobBox = knob.getBoundingClientRect();
        const tickBox = ticks.getBoundingClientRect();
        const hapticBox = haptics.getBoundingClientRect();
        const zoomBox = zoom.getBoundingClientRect();
        const knobBottom = Math.max(knobBox.bottom, tickBox.bottom);
        return {
          hapticGap: hapticBox.top - knobBottom,
          zoomGap: zoomBox.top - knobBottom,
          knobWidth: knobBox.width,
        };
      });
      expect(gap, "volume knob box at 320px").toBeTruthy();
      expect(gap?.hapticGap ?? -1, "knob clears HAPTICS at 320px").toBeGreaterThan(2);
      expect(gap?.zoomGap ?? -1, "knob clears ZOOM at 320px").toBeGreaterThan(2);
    }
  });
}

for (const [width, height] of [
  [412, 700],
  [412, 740],
  [412, 780],
  [412, 915],
  [320, 640],
] as const) {
  test(`all four settings rows fit at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await page.evaluate(() => window.scrollTo(0, 240));
    await openSettings(page);
    const fit = await page.evaluate(() => {
      const rows = [".settings-row-1", ".settings-row-2", ".settings-row-3", ".settings-row-4"].map((selector) => {
        const node = document.querySelector(selector);
        return node instanceof HTMLElement ? node.getBoundingClientRect() : null;
      });
      const fog = document.querySelector(".settings-fog");
      const fogImg = document.querySelector(".settings-fog img");
      const del = document.querySelector(".settings-delete-bay");
      const port = document.querySelector(".settings-porthole");
      const hazard = document.querySelector(".settings-hazard");
      const panel = document.querySelector(".settings-panel");
      const title = document.querySelector(".settings-title");
      const tray = document.querySelector(".settings-tray");
      const tune = document.querySelector(".reel-tune-dock");
      const hazardBottom = hazard instanceof HTMLElement ? hazard.getBoundingClientRect().bottom : 0;
      return {
        scrollY: window.scrollY,
        rows: rows.map((box) => (box ? { top: box.top, bottom: box.bottom } : null)),
        fogBottom: Math.max(
          fog instanceof HTMLElement ? fog.getBoundingClientRect().bottom : 9999,
          fogImg instanceof HTMLElement ? fogImg.getBoundingClientRect().bottom : 9999,
        ),
        delBottom: Math.max(
          del instanceof HTMLElement ? del.getBoundingClientRect().bottom : 9999,
          port instanceof HTMLElement ? port.getBoundingClientRect().bottom : 9999,
        ),
        hazardBottom,
        panelScroll: panel instanceof HTMLElement ? panel.scrollHeight : 9999,
        panelClient: panel instanceof HTMLElement ? panel.clientHeight : 0,
        titleTop: title instanceof HTMLElement ? title.getBoundingClientRect().top : 0,
        trayTop: tray instanceof HTMLElement ? tray.getBoundingClientRect().top : 0,
        trayZ: tray ? Number(getComputedStyle(tray).zIndex) : 0,
        tuneZ: tune ? Number(getComputedStyle(tune).zIndex) : 0,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 0.5,
        height: window.innerHeight,
      };
    });
    expect(fit.scrollY).toBe(width === 320 ? 42 : 47);
    expect(fit.overflow).toBe(false);
    expect(fit.rows.every((row) => row != null && row.top >= 0 && row.bottom <= fit.height + 1)).toBe(true);
    expect(fit.fogBottom).toBeLessThanOrEqual(fit.height + 1);
    expect(fit.delBottom).toBeLessThanOrEqual(fit.height + 1);
    expect(fit.fogBottom).toBeLessThan(fit.hazardBottom - 8);
    expect(fit.delBottom).toBeLessThan(fit.hazardBottom - 8);
    expect(fit.panelScroll).toBeLessThanOrEqual(fit.panelClient);
    expect(fit.titleTop - fit.trayTop).toBeGreaterThan(28);
    expect(fit.tuneZ).toBeGreaterThan(fit.trayZ);
    const tuneHit = await page.evaluate(() => {
      const tune = document.querySelector(".reel-tune-toggle");
      if (!(tune instanceof HTMLElement)) return "";
      const box = tune.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return hit instanceof Element ? hit.closest(".reel-tune-toggle")?.className ?? hit.className : "";
    });
    expect(tuneHit).toContain("reel-tune-toggle");
  });
}

test("settings open locks page scroll and the currency drum stays on one line", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await page.evaluate(() => window.scrollTo(0, 280));
  await openSettings(page);
  expect(await page.evaluate(() => window.scrollY)).toBe(47);
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.scrollY)).toBe(47);

  await page.evaluate(() => {
    const current = JSON.parse(localStorage.getItem("bull-lion:settings-v818") ?? "{}");
    localStorage.setItem("bull-lion:settings-v818", JSON.stringify({ ...current, currency: "ZMW" }));
  });
  await page.reload();
  await openSettings(page);
  const line = await page.locator(".settings-drum-cell.is-facing").evaluate((node) => {
    const style = getComputedStyle(node);
    return { text: node.textContent?.trim() ?? "", wrap: style.whiteSpace, height: node.getBoundingClientRect().height };
  });
  expect(line.text).toBe("ZMW ZK");
  expect(line.wrap).toBe("nowrap");
  expect(line.height).toBeLessThan(28);
  await expect(page.locator(".settings-drum-cell.is-facing")).toHaveClass(/is-wide/);
  await expect(page.locator(".settings-drum-cell.is-divided").first()).toHaveCount(1);
  await page.getByRole("slider", { name: "VOLUME" }).focus();
  await page.keyboard.press("Home");
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("volume locks onto OFF with a haptic only at that detent", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await openSettings(page);
  await page.evaluate(() => {
    const bag = window as Window & { __vibrates?: Array<number | number[]>; __tones?: number[] };
    bag.__vibrates = [];
    bag.__tones = [];
    navigator.vibrate = ((pattern: number | number[]) => {
      bag.__vibrates?.push(pattern);
      return true;
    }) as typeof navigator.vibrate;
    const create = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () {
      const osc = create.call(this);
      const setValue = osc.frequency.setValueAtTime.bind(osc.frequency);
      osc.frequency.setValueAtTime = ((value: number, startTime: number) => {
        bag.__tones?.push(value);
        return setValue(value, startTime);
      }) as typeof osc.frequency.setValueAtTime;
      return osc;
    };
  });
  const volume = page.getByRole("slider", { name: "VOLUME" });
  const knob = await volume.boundingBox();
  if (!knob) throw new Error("missing VOLUME knob");
  const x = knob.x + knob.width / 2;
  const y = knob.y + knob.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(280);
  await expect(volume).toHaveClass(/is-popped/);
  await page.mouse.move(x, y + 128, { steps: 12 });
  await page.mouse.move(x, y + 32, { steps: 12 });
  await page.mouse.up();
  await expect(volume).not.toHaveAttribute("aria-valuenow", "0");
  expect(Number(await volume.getAttribute("aria-valuenow"))).toBeGreaterThan(20);
  expect(await page.evaluate(() => (window as Window & { __vibrates?: Array<number | number[]> }).__vibrates ?? [])).toEqual([]);

  await volume.focus();
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(40);
  expect(await page.evaluate(() => (window as Window & { __vibrates?: Array<number | number[]> }).__vibrates ?? [])).toEqual([]);
  await page.keyboard.press("Home");
  await expect(volume).toHaveAttribute("aria-valuenow", "0");
  const turn = await page.locator(".settings-knob-img").evaluate((node) => (node as HTMLElement).style.transform);
  expect(turn).toBe("rotate(-7.5deg)");
  const locked = await page.evaluate(() => (window as Window & { __vibrates?: Array<number | number[]> }).__vibrates ?? []);
  expect(locked.length).toBeGreaterThan(0);
  const lockTones = await page.evaluate(() => (window as Window & { __tones?: number[] }).__tones ?? []);
  expect(lockTones).toEqual(expect.arrayContaining([190, 920]));

  await page.evaluate(() => {
    (window as Window & { __tones?: number[] }).__tones = [];
  });
  await volume.focus();
  await page.keyboard.press("ArrowRight");
  await expect(volume).not.toHaveAttribute("aria-valuenow", "0");
  const unlockTones = await page.evaluate(() => (window as Window & { __tones?: number[] }).__tones ?? []);
  expect(unlockTones).toEqual(expect.arrayContaining([190, 920]));

  await page.getByRole("switch", { name: "HAPTICS" }).click();
  await page.evaluate(() => {
    (window as Window & { __vibrates?: Array<number | number[]> }).__vibrates = [];
  });
  await volume.focus();
  await page.keyboard.press("Home");
  expect(await page.evaluate(() => (window as Window & { __vibrates?: Array<number | number[]> }).__vibrates ?? [])).toEqual([]);
});

test("currency drum prints real symbols on one line and keeps both brass dividers", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 740 });
  await page.goto("/");
  await openSettings(page);
  await expect(page.locator(".settings-drum-cell.is-divided").first()).toBeVisible();
  await page.getByRole("listbox", { name: "CURRENCY" }).focus();
  const want = new Map([
    ["AED", "AED د.إ"],
    ["AWG", "AWG ƒ"],
    ["CHF", "CHF Fr"],
    ["XAF", "XAF FCFA"],
  ]);
  const found = new Map<string, string>();
  for (let step = 0; step < 260 && found.size < want.size; step += 1) {
    const face = await page.locator(".settings-drum-cell.is-facing").evaluate((node) => ({
      code: node.getAttribute("aria-label") ?? "",
      text: node.textContent?.trim() ?? "",
      wrap: getComputedStyle(node).whiteSpace,
      height: node.getBoundingClientRect().height,
    }));
    if (want.has(face.code)) {
      expect(face.text).toBe(want.get(face.code));
      expect(face.wrap).toBe("nowrap");
      expect(face.height).toBeLessThan(28);
      found.set(face.code, face.text);
    }
    const before = Number(await page.locator(".settings-drum").getAttribute("data-drum-position"));
    await page.keyboard.press("ArrowDown");
    await expect
      .poll(async () => Number(await page.locator(".settings-drum").getAttribute("data-drum-position")))
      .toBeGreaterThan(before);
    await page.waitForTimeout(40);
  }
  expect([...found.keys()].sort()).toEqual([...want.keys()].sort());
});

test("DELETE ALL open glass is preloaded and the page stays locked under a background drag", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 740 });
  await page.goto("/");
  await page.evaluate(() => window.scrollTo(0, 240));
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(100);
  await openSettings(page);
  expect(await page.evaluate(() => window.scrollY)).toBe(47);
  const preloaded = await page.evaluate(() => {
    const images = [...document.querySelectorAll(".settings-delete-open img")];
    return images.map((node) => (node instanceof HTMLImageElement ? node.complete && node.naturalWidth > 0 : false));
  });
  expect(preloaded).toEqual([true, true]);
  await page.evaluate(() => {
    const target = document.body;
    const start = new Touch({ identifier: 1, target, clientX: 24, clientY: 520 });
    const move = new Touch({ identifier: 1, target, clientX: 24, clientY: 360 });
    target.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, cancelable: true, touches: [start], changedTouches: [start] }));
    target.dispatchEvent(new TouchEvent("touchmove", { bubbles: true, cancelable: true, touches: [move], changedTouches: [move] }));
    target.dispatchEvent(new TouchEvent("touchend", { bubbles: true, cancelable: true, touches: [], changedTouches: [move] }));
  });
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => window.scrollY)).toBe(47);
  const drum = page.getByRole("listbox", { name: "CURRENCY" });
  const drumBefore = await drum.getAttribute("data-drum-position");
  const box = await drum.boundingBox();
  if (!box) throw new Error("missing currency drum");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 36, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(240);
  expect(await drum.getAttribute("data-drum-position")).not.toBe(drumBefore);
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator(".settings-tray")).toHaveCount(0, { timeout: 2500 });
  expect(await page.evaluate(() => getComputedStyle(document.body).position)).not.toBe("fixed");
});

test("logo stays above the tray and only one Settings gear shows while opening and closing", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 740 });
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  const sample = async () =>
    page.evaluate(() => {
      const logos = [...document.querySelectorAll(".hp-logo-coin")].filter((node) => getComputedStyle(node).visibility !== "hidden");
      const logo = logos[logos.length - 1];
      const tray = document.querySelector(".settings-tray");
      const gears = [...document.querySelectorAll('button[aria-label="Settings"]')].filter((node) => {
        const style = getComputedStyle(node);
        const box = node.getBoundingClientRect();
        return style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) > 0.05 && box.width > 8;
      });
      if (!(logo instanceof HTMLElement)) return null;
      const box = logo.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height * 0.82);
      return {
        gears: gears.length,
        gearTops: gears.map((node) => Math.round(node.getBoundingClientRect().top)),
        logoAbove: hit instanceof Element && hit.closest(".hp-logo-coin") != null && hit.closest(".settings-tray") == null,
        trayTop: tray instanceof HTMLElement ? tray.getBoundingClientRect().top : null,
        logoZ: Number(getComputedStyle(logo).zIndex),
        trayZ: tray ? Number(getComputedStyle(tray).zIndex) : 0,
      };
    });

  await page.getByRole("button", { name: "Settings" }).click();
  await page.waitForTimeout(160);
  const opening = await sample();
  expect(opening?.gears).toBe(1);
  expect(opening?.logoAbove).toBe(true);
  await expect(page.locator(".settings-tray.is-docked")).toBeVisible();
  await page.waitForTimeout(500);
  const docked = await sample();
  expect(docked?.gears).toBe(1);
  expect(docked?.logoAbove).toBe(true);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.waitForTimeout(360);
  const closing = await sample();
  expect(closing?.gears).toBe(1);
  expect(closing?.logoAbove).toBe(true);
  expect(new Set(closing?.gearTops ?? []).size).toBe(1);
  await expect(page.locator(".settings-tray")).toHaveCount(0, { timeout: 2500 });
  expect((await sample())?.gears).toBe(1);
});

test("opening Settings glides to the top and then locks background touch scroll", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 740 });
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await page.evaluate(() => window.scrollTo(0, 280));
  const dockedFrom280 = await page.evaluate(() => {
    const root = document.scrollingElement;
    const logo = document.querySelector(".hp-logo-coin");
    if (!root || !(logo instanceof HTMLElement)) return 0;
    return Math.round(Math.max(0, root.scrollTop + logo.getBoundingClientRect().top));
  });
  await page.evaluate(() => {
    const bag = window as Window & { __scrollSamples?: number[]; __scrollTimer?: number };
    bag.__scrollSamples = [window.scrollY];
    bag.__scrollTimer = window.setInterval(() => bag.__scrollSamples?.push(window.scrollY), 20);
    document.querySelector<HTMLButtonElement>(".hp-settings")?.click();
  });
  await expect.poll(async () => page.evaluate(() => window.scrollY), { timeout: 2500 }).toBe(dockedFrom280);
  const samples = await page.evaluate(() => {
    const bag = window as Window & { __scrollSamples?: number[]; __scrollTimer?: number };
    if (bag.__scrollTimer) window.clearInterval(bag.__scrollTimer);
    return bag.__scrollSamples ?? [];
  });
  expect(samples.some((y) => y > 0 && y < 280)).toBe(true);
  await expect.poll(async () => page.evaluate(() => window.scrollY)).toBe(dockedFrom280);
  await page.evaluate(() => {
    const target = document.body;
    const start = new Touch({ identifier: 1, target, clientX: 20, clientY: 520 });
    const move = new Touch({ identifier: 1, target, clientX: 20, clientY: 340 });
    target.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, cancelable: true, touches: [start], changedTouches: [start] }));
    target.dispatchEvent(new TouchEvent("touchmove", { bubbles: true, cancelable: true, touches: [move], changedTouches: [move] }));
  });
  expect(await page.evaluate(() => window.scrollY)).toBe(dockedFrom280);
});

test("opening Settings from scrollY 120 glides monotonically to 0 and stays locked", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 740 });
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  await page.evaluate(() => window.scrollTo(0, 120));
  expect(await page.evaluate(() => window.scrollY)).toBe(120);
  const dockedFrom120 = await page.evaluate(() => {
    const root = document.scrollingElement;
    const logo = document.querySelector(".hp-logo-coin");
    if (!root || !(logo instanceof HTMLElement)) return 0;
    return Math.round(Math.max(0, root.scrollTop + logo.getBoundingClientRect().top));
  });
  await page.evaluate(() => {
    const bag = window as Window & { __scrollSamples?: number[]; __scrollTimer?: number };
    bag.__scrollSamples = [window.scrollY];
    bag.__scrollTimer = window.setInterval(() => bag.__scrollSamples?.push(window.scrollY), 20);
    document.querySelector<HTMLButtonElement>(".hp-settings")?.click();
  });
  await expect.poll(async () => page.evaluate(() => window.scrollY), { timeout: 2500 }).toBe(dockedFrom120);
  const samples = await page.evaluate(() => {
    const bag = window as Window & { __scrollSamples?: number[]; __scrollTimer?: number };
    if (bag.__scrollTimer) window.clearInterval(bag.__scrollTimer);
    return bag.__scrollSamples ?? [];
  });
  expect(samples[0] ?? 0).toBeGreaterThan(0);
  expect(samples.at(-1)).toBe(dockedFrom120);
  for (let i = 1; i < samples.length; i += 1) {
    expect(samples[i] ?? 0).toBeLessThanOrEqual((samples[i - 1] ?? 0) + 1);
  }
  const snapped = samples.findIndex((y, index) => index > 0 && y === dockedFrom120 && (samples[index - 1] ?? 0) > dockedFrom120 + 8);
  if (snapped >= 0) {
    expect(samples.slice(snapped).every((y) => y <= dockedFrom120 + 1)).toBe(true);
  }
  expect(samples.some((y) => y > 0 && y < 120)).toBe(true);

  await page.mouse.wheel(0, 400);
  await page.evaluate(() => window.scrollTo(0, 250));
  await page.evaluate(() => {
    const target = document.body;
    const start = new Touch({ identifier: 1, target, clientX: 24, clientY: 520 });
    const move = new Touch({ identifier: 1, target, clientX: 24, clientY: 300 });
    target.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, cancelable: true, touches: [start], changedTouches: [start] }));
    target.dispatchEvent(new TouchEvent("touchmove", { bubbles: true, cancelable: true, touches: [move], changedTouches: [move] }));
    target.dispatchEvent(new TouchEvent("touchend", { bubbles: true, cancelable: true, touches: [], changedTouches: [move] }));
  });
  await page.waitForTimeout(80);
  expect(await page.evaluate(() => window.scrollY)).toBe(dockedFrom120);

  const drum = page.getByRole("listbox", { name: "CURRENCY" });
  const drumBefore = await drum.getAttribute("data-drum-position");
  const drumBox = await drum.boundingBox();
  if (!drumBox) throw new Error("missing currency drum");
  await page.mouse.move(drumBox.x + drumBox.width / 2, drumBox.y + drumBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(drumBox.x + drumBox.width / 2, drumBox.y + drumBox.height / 2 - 36, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(240);
  expect(await drum.getAttribute("data-drum-position")).not.toBe(drumBefore);

  const volume = page.getByRole("slider", { name: "VOLUME" });
  const knob = await volume.boundingBox();
  if (!knob) throw new Error("missing VOLUME knob");
  await page.mouse.move(knob.x + knob.width / 2, knob.y + knob.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(280);
  await page.mouse.move(knob.x + knob.width / 2, knob.y + knob.height / 2 + 48, { steps: 8 });
  await page.mouse.up();
  await expect(volume).not.toHaveAttribute("aria-valuenow", "100");
  expect(await page.evaluate(() => window.scrollY)).toBe(dockedFrom120);

  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator(".settings-tray")).toHaveCount(0, { timeout: 2500 });
  expect(await page.evaluate(() => getComputedStyle(document.body).position)).not.toBe("fixed");
  await page.evaluate(() => window.scrollTo(0, 160));
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(40);
});

for (const [width, height] of [
  [412, 700],
  [412, 740],
  [412, 915],
  [320, 640],
] as const) {
  test(`FOG RESET and closed DELETE ALL share a midline at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await openSettings(page);
    const align = await page.evaluate(() => {
      const fog = document.querySelector(".settings-fog img");
      const del = document.querySelector(".settings-delete");
      const bezel = document.querySelector(".settings-delete-bezel");
      const open = document.querySelector(".settings-delete-open");
      const fogTag = document.querySelector(".settings-row-4 .settings-action:first-child .settings-nameplate");
      const delTag = document.querySelector(".settings-row-4 .settings-action:last-child .settings-nameplate");
      const hazard = document.querySelector(".settings-hazard");
      if (!(fog instanceof HTMLElement) || !(del instanceof HTMLElement) || !(bezel instanceof HTMLElement) || !(open instanceof HTMLElement) || !(fogTag instanceof HTMLElement) || !(delTag instanceof HTMLElement) || !(hazard instanceof HTMLElement)) return null;
      const center = (node: HTMLElement) => {
        const box = node.getBoundingClientRect();
        return box.top + box.height / 2;
      };
      return {
        delta: Math.abs(center(fog) - center(del)),
        tags: Math.abs(fogTag.getBoundingClientRect().top - delTag.getBoundingClientRect().top),
        fogClear: hazard.getBoundingClientRect().bottom - fog.getBoundingClientRect().bottom,
        delClear: hazard.getBoundingClientRect().bottom - del.getBoundingClientRect().bottom,
        bezel: Math.abs(center(bezel) - center(del)),
      };
    });
    expect(align?.delta ?? 99).toBeLessThanOrEqual(1);
    expect(align?.tags ?? 99).toBeLessThanOrEqual(1);
    expect(align?.fogClear ?? 0).toBeGreaterThan(8);
    expect(align?.delClear ?? 0).toBeGreaterThan(8);
    await page.getByRole("button", { name: "Lift DELETE ALL cover" }).click();
    const lock = await page.evaluate(() => {
      const open = document.querySelector(".settings-delete-open.is-open");
      const bezel = document.querySelector(".settings-delete-bezel");
      const img = document.querySelector(".settings-delete-open img");
      if (!(open instanceof HTMLElement) || !(bezel instanceof HTMLElement) || !(img instanceof HTMLElement)) return null;
      const openBox = open.getBoundingClientRect();
      const bezelBox = bezel.getBoundingClientRect();
      return {
        opacity: getComputedStyle(img).opacity,
        shift: Math.abs(openBox.top + openBox.height * 0.62 - (bezelBox.top + bezelBox.height / 2)),
      };
    });
    expect(lock?.opacity).toBe("1");
    expect(lock?.shift ?? 99).toBeLessThan(18);
  });
}

for (const sample of [
  { code: "BRL", mark: "R$", side: "prefix" },
  { code: "CHF", mark: "Fr", side: "prefix" },
  { code: "PLN", mark: "zł", side: "suffix" },
  { code: "SEK", mark: "kr", side: "suffix" },
  { code: "RON", mark: "lei", side: "suffix" },
  { code: "XOF", mark: "CFA", side: "suffix" },
] as const) {
  test(`melt wheels keep ${sample.code} ${sample.mark} on one ${sample.side} flop`, async ({ page }) => {
    await page.route("**/api/fx", async (route) => {
      await route.fulfill({
        json: { day: "2026-12-27", rates: { USD: 1, BRL: 5, CHF: 0.9, PLN: 4, SEK: 10, RON: 4.5, XOF: 600 } },
      });
    });
    await page.addInitScript((code) => {
      localStorage.setItem("bull-lion:settings-v818", JSON.stringify({ currency: code }));
      localStorage.setItem(
        "bull-lion-stack",
        JSON.stringify([{ id: "line-gold-1", symbol: "XAU", mark: "Au", weightLabel: "1 oz", grams: 31.1034768, qty: 1, description: "Gold 1 oz" }]),
      );
    }, sample.code);
    await page.goto("/");
    await page.getByRole("slider", { name: "Metal reel" }).waitFor();
    await expect.poll(async () => page.locator(".melt-wheel[data-mark='true']").count()).toBe(1);
    const wheel = page.locator(".melt-wheel[data-mark='true']");
    await expect(wheel).toHaveAttribute("data-char", sample.mark);
    const fit = await wheel.evaluate((node) => {
      const firstGlyph = node.querySelector(".melt-glyph");
      const glyph = [...node.querySelectorAll(".melt-glyph")].find((face) => face.textContent === node.getAttribute("data-char"));
      const fil = node.querySelector(".melt-nx-fil");
      const glow = node.querySelector(".melt-nx-glow");
      const wheels = [...document.querySelectorAll(".melt-wheel")];
      const index = wheels.indexOf(node);
      const glyphStyle = glyph instanceof HTMLElement ? getComputedStyle(glyph) : null;
      return {
        index,
        last: wheels.length - 1,
        overflow: firstGlyph instanceof HTMLElement ? firstGlyph.scrollWidth - firstGlyph.clientWidth : 99,
        glyphText: glyph?.textContent ?? "",
        glyphColor: glyphStyle?.color ?? "",
        filDisplay: fil instanceof HTMLElement ? getComputedStyle(fil).display : "",
        glowDisplay: glow instanceof HTMLElement ? getComputedStyle(glow).display : "",
        card: document.querySelector(".stack-swipe")?.textContent ?? "",
        hoard: document.querySelector(".split-total")?.textContent ?? "",
      };
    });
    if (sample.side === "prefix") expect(fit.index).toBeLessThan(fit.last);
    else expect(fit.index).toBe(fit.last);
    expect(fit.overflow).toBeLessThanOrEqual(1);
    expect(fit.glyphText).toBe(sample.mark);
    expect(fit.glyphColor).toBe("rgb(255, 243, 208)");
    expect(fit.filDisplay).toBe("none");
    expect(fit.glowDisplay).toBe("none");
    await expect.poll(async () => page.locator(".stack-swipe").first().innerText()).toContain(sample.mark);
    await expect.poll(async () => page.locator(".split-total").innerText()).toContain(sample.mark);
  });
}

test("every Settings open glides up from off-screen across four cycles", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 740 });
  await page.goto("/");
  await page.getByRole("slider", { name: "Metal reel" }).waitFor();
  for (let cycle = 1; cycle <= 4; cycle += 1) {
    await page.evaluate(() => {
      const bag = window as Window & { __trayShifts?: number[]; __trayRaf?: number };
      bag.__trayShifts = [];
      const tick = () => {
        const tray = document.querySelector(".settings-tray");
        if (tray instanceof HTMLElement) {
          const transform = getComputedStyle(tray).transform;
          bag.__trayShifts?.push(!transform || transform === "none" ? 0 : new DOMMatrix(transform).m42);
        }
        bag.__trayRaf = requestAnimationFrame(tick);
      };
      tick();
    });
    await page.getByRole("button", { name: "Settings" }).click();
    await page.waitForTimeout(700);
    const samples = await page.evaluate(() => {
      const bag = window as Window & { __trayShifts?: number[]; __trayRaf?: number };
      if (bag.__trayRaf) cancelAnimationFrame(bag.__trayRaf);
      return bag.__trayShifts ?? [];
    });
    expect(samples[0] ?? 0, `open ${cycle} starts off-screen`).toBeGreaterThan(100);
    expect(samples.some((shift) => shift > 20 && shift < (samples[0] ?? 0) - 20), `open ${cycle} interpolates`).toBe(true);
    expect(samples.at(-1) ?? 99, `open ${cycle} docks`).toBeLessThanOrEqual(1);
    await expect(page.locator(".settings-tray.is-docked")).toBeVisible();
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page.locator(".settings-tray")).toHaveCount(0, { timeout: 2500 });
    await page.waitForTimeout(80);
  }
});

test("a tap during the Settings close slide leaves the next tap free to open", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await openSettings(page);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator(".settings-tray")).toHaveCount(0, { timeout: 2500 });
  await expect(page.getByRole("button", { name: "Settings" })).toHaveAttribute("aria-pressed", "false");
  await page.evaluate(() => {
    const bag = window as Window & { __trayShifts?: number[]; __trayRaf?: number };
    bag.__trayShifts = [];
    const tick = () => {
      const tray = document.querySelector(".settings-tray");
      if (tray instanceof HTMLElement) {
        const transform = getComputedStyle(tray).transform;
        bag.__trayShifts?.push(!transform || transform === "none" ? 0 : new DOMMatrix(transform).m42);
      }
      bag.__trayRaf = requestAnimationFrame(tick);
    };
    tick();
  });
  await page.getByRole("button", { name: "Settings" }).click();
  await page.waitForTimeout(700);
  const samples = await page.evaluate(() => {
    const bag = window as Window & { __trayShifts?: number[]; __trayRaf?: number };
    if (bag.__trayRaf) cancelAnimationFrame(bag.__trayRaf);
    return bag.__trayShifts ?? [];
  });
  expect(samples[0] ?? 0, "the next tap starts the tray off-screen").toBeGreaterThan(100);
  expect(samples.some((shift) => shift > 20 && shift < (samples[0] ?? 0) - 20), "the next tap glides the tray up").toBe(true);
  await expect(page.locator(".settings-tray.is-docked")).toBeVisible();
  await expect(page.getByRole("button", { name: "Settings" })).toHaveAttribute("aria-pressed", "true");
});

async function logoFrame(page: Page) {
  return page.evaluate(() => {
    const logo = document.querySelector(".hp-logo-coin");
    const box = logo instanceof HTMLElement ? logo.getBoundingClientRect() : null;
    return {
      scrollY: document.scrollingElement?.scrollTop ?? window.scrollY,
      logoTop: box?.top ?? 999,
      logoWidth: box?.width ?? 0,
      logos: [...document.querySelectorAll(".hp-logo-coin")].filter((node) => getComputedStyle(node).visibility !== "hidden").length,
    };
  });
}

async function sampleOpen(page: Page, coin: "Settings" | "Operator's Manual") {
  await page.evaluate(() => {
    const bag = window as Window & { __dockSamples?: { y: number; logoTop: number }[]; __dockTimer?: number };
    bag.__dockSamples = [];
    bag.__dockTimer = window.setInterval(() => {
      const logo = document.querySelector(".hp-logo-coin");
      bag.__dockSamples?.push({
        y: document.scrollingElement?.scrollTop ?? window.scrollY,
        logoTop: logo instanceof HTMLElement ? logo.getBoundingClientRect().top : 999,
      });
    }, 20);
  });
  await page.getByRole("button", { name: coin }).click();
  await page.waitForTimeout(900);
  return page.evaluate(() => {
    const bag = window as Window & { __dockSamples?: { y: number; logoTop: number }[]; __dockTimer?: number };
    if (bag.__dockTimer) window.clearInterval(bag.__dockTimer);
    return bag.__dockSamples ?? [];
  });
}

for (const start of [
  { name: "scrollTop 0", y: 0 },
  { name: "logo half-visible", y: 86 },
] as const) {
  test(`Settings open and close match Info from ${start.name}`, async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto("/");
    await page.getByRole("slider", { name: "Metal reel" }).waitFor();
    await page.evaluate((y) => window.scrollTo(0, y), start.y);
    const before = await logoFrame(page);
    const infoSamples = await sampleOpen(page, "Operator's Manual");
    await expect(page.locator(".info-plate.is-docked")).toBeVisible();
    const infoDocked = await logoFrame(page);
    await page.getByRole("button", { name: "Operator's Manual" }).click();
    await expect(page.locator(".info-plate")).toHaveCount(0, { timeout: 2500 });
    await expect.poll(async () => (await logoFrame(page)).scrollY).toBe(before.scrollY);

    await page.evaluate((y) => window.scrollTo(0, y), start.y);
    const settingsSamples = await sampleOpen(page, "Settings");
    await expect(page.locator(".settings-tray.is-docked")).toBeVisible();
    await expect(page.locator(".A-stage .settings-tray")).toHaveCount(1);
    const settingsDocked = await logoFrame(page);
    expect(settingsDocked.logos).toBe(1);
    expect(Math.abs(settingsDocked.scrollY - infoDocked.scrollY)).toBeLessThanOrEqual(1);
    expect(Math.abs(settingsDocked.logoTop - infoDocked.logoTop)).toBeLessThanOrEqual(1);
    expect(Math.abs(settingsDocked.logoWidth - infoDocked.logoWidth)).toBeLessThanOrEqual(1);
    const jumps = settingsSamples.filter((sample, index) => index > 0 && Math.abs(sample.y - (settingsSamples[index - 1]?.y ?? sample.y)) > 40);
    expect(jumps, `Settings scroll jumped ${JSON.stringify(jumps)}`).toEqual([]);
    expect(settingsSamples.some((sample) => Math.abs(sample.y - before.scrollY) > 2 || Math.abs(sample.logoTop - before.logoTop) > 2) || Math.abs(settingsDocked.scrollY - before.scrollY) <= 1).toBe(true);
    expect(infoSamples.length).toBeGreaterThan(2);

    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page.locator(".settings-tray")).toHaveCount(0, { timeout: 2500 });
    await expect.poll(async () => (await logoFrame(page)).scrollY).toBe(before.scrollY);
    const closed = await logoFrame(page);
    expect(Math.abs(closed.logoTop - before.logoTop)).toBeLessThanOrEqual(1);
  });
}

test("tapping Tune closes the Settings Tray before the Tune panel opens", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 740 });
  await page.goto("/");
  await openSettings(page);
  await expect(page.locator("html")).toHaveAttribute("data-settings-open", "1");
  await page.getByRole("button", { name: "Tune" }).click();
  await expect(page.locator(".settings-tray")).toHaveCount(0, { timeout: 2000 });
  await expect(page.locator("html")).not.toHaveAttribute("data-settings-open", "1");
  await expect(page.locator(".reel-tune-dock")).toHaveAttribute("data-open", "true");
  await expect(page.locator(".settings-tray")).toHaveCount(0);
});
