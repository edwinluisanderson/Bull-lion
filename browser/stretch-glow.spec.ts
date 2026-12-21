import { expect, test, type Page } from "@playwright/test";

const FACE = 86;

type Sample = { value: number; rim: number; role: string };

async function readIndex(page: Page, label: string) {
  return page.evaluate((name) => {
    const reel = window.__reelDebug?.reels[name];
    if (!reel) throw new Error(`missing reel ${name}`);
    return reel.index;
  }, label);
}

async function waitStill(page: Page, label: string) {
  await page.waitForFunction(
    (name) => {
      const reel = window.__reelDebug?.reels[name];
      return !!reel && Math.abs(reel.velocity) < 1e-4 && Math.abs(reel.position - Math.round(reel.position)) < 1e-3;
    },
    label,
    { timeout: 8_000 },
  );
}

async function center(page: Page, label: string) {
  const slider = page.getByRole("slider", { name: `${label} reel` });
  await slider.scrollIntoViewIfNeeded();
  const box = await slider.boundingBox();
  if (!box) throw new Error(`no box for ${label}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function shown(page: Page, label: string) {
  const raw = await page.getByRole("slider", { name: `${label} reel` }).getAttribute("aria-valuenow");
  return Number(raw);
}

async function mark(page: Page, label: string) {
  return page.getByRole("slider", { name: `${label} reel` }).getAttribute("data-count");
}

/** One face at a time, so a flick cannot skip the printed 100. */
async function rollTo(page: Page, label: string, target: number) {
  const slider = page.getByRole("slider", { name: `${label} reel` });
  await slider.focus();
  for (let guard = 0; guard < 24; guard += 1) {
    await waitStill(page, label);
    const here = await readIndex(page, label);
    if (here === target) return;
    await slider.press(here < target ? "ArrowDown" : "ArrowUp");
  }
  throw new Error(`${label} did not reach index ${target}`);
}

async function gesture(
  page: Page,
  label: string,
  dy: number,
  holdMs: number,
): Promise<Sample[]> {
  const spot = await center(page, label);
  return page.evaluate(
    async ({ name, x, y, dy, holdMs }) => {
      const sleep = (gap: number) => new Promise((resolve) => setTimeout(resolve, gap));
      const slider = document.querySelector(`[aria-label="${name} reel"]`);
      if (!(slider instanceof HTMLElement)) throw new Error(`missing ${name}`);
      const fire = (type: string, clientY: number) => {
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
      const read = (): Sample => {
        const rim = slider.querySelector(".stretch-rim");
        const opacity = rim ? Number(getComputedStyle(rim).opacity) : 0;
        const role = rim?.closest("[data-stretch-role]")?.getAttribute("data-stretch-role") ?? "";
        return {
          value: Number(slider.getAttribute("aria-valuenow")),
          rim: Number.isFinite(opacity) ? opacity : 0,
          role,
        };
      };
      const samples: Sample[] = [];
      let sampling = true;
      const watch = () => {
        if (!sampling) return;
        samples.push(read());
        requestAnimationFrame(watch);
      };
      requestAnimationFrame(watch);
      fire("pointerdown", y);
      if (holdMs > 0) await sleep(holdMs);
      const steps = Math.max(8, Math.round(Math.abs(dy) / 4));
      for (let step = 1; step <= steps; step += 1) {
        await sleep(16);
        fire("pointermove", y + (dy * step) / steps);
      }
      await sleep(280);
      fire("pointerup", y + dy);
      sampling = false;
      return samples;
    },
    { name: label, x: spot.x, y: spot.y, dy, holdMs },
  );
}

test("an existing 76 never flashes the stretch rim on Count or Weight", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/?debug=1");
  await page.getByRole("slider", { name: "Count reel" }).scrollIntoViewIfNeeded();

  for (const label of ["Count", "Weight"] as const) {
    await rollTo(page, label, 7);
    expect(await mark(page, label), `${label} starts at 100`).toMatch(/100/);

    await gesture(page, label, 3 * FACE, 460);
    await waitStill(page, label);
    expect(await shown(page, label), `${label} lands on 70`).toBe(70);

    await gesture(page, label, -6 * FACE, 460);
    await waitStill(page, label);
    expect(await shown(page, label), `${label} lands on 76`).toBe(76);

    await gesture(page, label, -FACE, 0);
    await waitStill(page, label);
    expect(await shown(page, label), `${label} shifts to 80`).toBe(80);

    const samples = await gesture(page, label, 8 * FACE, 460);
    const fresh = samples.filter((sample) => sample.value === 79 || sample.value === 78 || sample.value === 77);
    const caught = samples.filter((sample) => sample.value === 76 || sample.value === 75 || sample.value === 74 || sample.value === 73);
    const lit = fresh.filter((sample) => sample.rim > 0);
    expect(lit.length, `${label} new stops glow`).toBeGreaterThan(0);
    expect(lit.every((sample) => sample.role === "pin"), `${label} rim stays on the pin`).toBe(true);
    expect(caught.some((sample) => sample.value === 75), `${label} slides past 76`).toBe(true);
    expect(caught.some((sample) => sample.value === 74), `${label} reaches 74`).toBe(true);
    expect(caught.some((sample) => sample.value === 73), `${label} reaches 73`).toBe(true);
    const flashed = caught.filter((sample) => sample.rim > 0);
    expect(flashed, `${label} pass-through rim ${JSON.stringify(flashed.slice(0, 4))}`).toEqual([]);
  }
});
