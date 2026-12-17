import { expect, test, type Page } from "@playwright/test";

const FACE = 86;
const REELS = ["Metal", "Weight", "Count"] as const;

type ReelRead = { position: number; velocity: number; index: number };

async function read(page: Page, label: string): Promise<ReelRead> {
  return page.evaluate((name) => {
    const reel = window.__reelDebug?.reels[name];
    if (!reel) throw new Error(`missing reel ${name}`);
    return reel;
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

/** Pointer events with exact client coordinates, spaced like a phone or a fast frame. */
async function pointerStroke(page: Page, from: { x: number; y: number }, dy: number, gap: number, pause: number) {
  const steps = Math.max(1, Math.round(Math.abs(dy) / 8));
  await point(page, "pointerdown", from.x, from.y);
  for (let step = 1; step <= steps; step += 1) {
    await page.waitForTimeout(gap);
    await point(page, "pointermove", from.x, from.y + (dy * step) / steps);
  }
  if (pause > 0) await page.waitForTimeout(pause);
  await point(page, "pointerup", from.x, from.y + dy);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/?debug=1");
  await page.getByRole("slider", { name: "Metal reel" }).scrollIntoViewIfNeeded();
  await expect.poll(async () => page.evaluate(() => Object.keys(window.__reelDebug?.reels ?? {})).catch(() => [])).toEqual(
    expect.arrayContaining(["Metal", "Weight", "Count"]),
  );
});

test("nudges leave the start face and tiny touches stay", async ({ page }) => {
  for (const label of REELS) {
    for (const gap of [16, 80]) {
      for (const dir of [1, -1]) {
        for (const distance of [3, 5, 10, 20, 30, 45]) {
          const start = await read(page, label);
          const spot = await center(page, label);
          await pointerStroke(page, spot, dir * distance, gap, 160);
          await page.waitForTimeout(100);
          await waitStill(page, label);
          const landed = await read(page, label);
          const ahead = dir === 1 ? -1 : 1;
          const count = await page.evaluate((name) => {
            const node = document.querySelector(`[aria-label="${name} reel"]`);
            return Number(node?.getAttribute("aria-valuemax")) + 1;
          }, label);
          const expected = (start.index + ahead + count) % count;
          expect(landed.index, `${label} ${distance}px dir ${dir} gap ${gap}`).toBe(expected);
          expect(Math.abs(landed.position - Math.round(landed.position)), label).toBeLessThan(1e-3);
        }
        for (const distance of [1, 2]) {
          for (const pause of [0, 150]) {
            const start = await read(page, label);
            const spot = await center(page, label);
            await pointerStroke(page, spot, dir * distance, gap, pause);
            await waitStill(page, label);
            const landed = await read(page, label);
            expect(landed.index, `${label} touch ${distance}px`).toBe(start.index);
            expect(Math.abs(landed.position - Math.round(landed.position)), `${label} touch center`).toBeLessThan(1e-3);
          }
        }
      }
    }
  }
});

test("slow drags follow the finger on every reel", async ({ page }) => {
  for (const label of REELS) {
    for (const gap of [16, 80]) {
      for (const speed of [30, 60]) {
        for (const dir of [1, -1]) {
          await waitStill(page, label);
          const spot = await center(page, label);
          const worst = await page.evaluate(
            async ({ name, x, y, gap, speed, dir }) => {
              const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
              const fire = (type: string, clientY: number) => {
                const hit = document.elementFromPoint(x, y);
                const slider = hit?.closest("[role=slider]") ?? window;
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
              const distance = dir * 100;
              const steps = Math.max(2, Math.round((100 / speed) * 1000 / gap));
              fire("pointerdown", y);
              let worst = 0;
              let at = 0;
              const start = window.__reelDebug?.reels[name]?.position ?? 0;
              for (let step = 1; step <= steps; step += 1) {
                await sleep(gap);
                const clientY = y + (distance * step) / steps;
                fire("pointermove", clientY);
                const position = window.__reelDebug?.reels[name]?.position ?? start;
                const reelPx = (start - position) * 86;
                const fingerPx = clientY - y;
                const err = Math.abs(reelPx - fingerPx);
                if (err > worst) {
                  worst = err;
                  at = step;
                }
              }
              fire("pointerup", y + distance);
              return { worst, at };
            },
            { name: label, x: spot.x, y: spot.y, gap, speed, dir },
          );
          expect(worst.worst, `${label} ${speed}px/s gap ${gap} dir ${dir} at step ${worst.at}`).toBeLessThan(1);
        }
      }
    }
  }
});

test("a paused drag settles, then the next drag does not overshoot", async ({ page }) => {
  for (const label of REELS) {
    const start = await read(page, label);
    const spot = await center(page, label);
    await point(page, "pointerdown", spot.x, spot.y);
    const first = 40;
    for (let step = 1; step <= 4; step += 1) {
      await page.waitForTimeout(80);
      await point(page, "pointermove", spot.x, spot.y + (first * step) / 4);
    }
    const dragged = await read(page, label);
    await page.waitForTimeout(400);
    await waitStill(page, label);
    const landed = await read(page, label);
    const offsetPx = (dragged.position - landed.position) * FACE;
    const more = 30;
    for (let step = 1; step <= 3; step += 1) {
      await page.waitForTimeout(80);
      await point(page, "pointermove", spot.x, spot.y + first + (more * step) / 3);
    }
    const end = await read(page, label);
    const finger = first + more;
    const reelPx = (start.position - end.position) * FACE;
    expect(Math.abs(reelPx - (finger + offsetPx)), label).toBeLessThan(0.5);
    await point(page, "pointerup", spot.x, spot.y + finger);
  }
});

test("gauge slow nudges and 30 px/s drags on a phone", async ({ page }) => {
  const nudges = [
    { px: 3, ms: 60, pause: 0 },
    { px: 3, ms: 400, pause: 0 },
    { px: 10, ms: 400, pause: 0 },
    { px: 30, ms: 300, pause: 0 },
    { px: 5, ms: 400, pause: 100 },
  ];
  for (const label of REELS) {
    for (const dir of [1, -1]) {
      for (const nudge of nudges) {
        await waitStill(page, label);
        const spot = await center(page, label);
        const start = await read(page, label);
        const count = await page.evaluate((name) => {
          const node = document.querySelector(`[aria-label="${name} reel"]`);
          return Number(node?.getAttribute("aria-valuemax")) + 1;
        }, label);
        await page.evaluate(
          async ({ x, y, dy, ms, pause }) => {
            const sleep = (gap: number) => new Promise((resolve) => setTimeout(resolve, gap));
            const fire = (type: string, clientY: number) => {
              const hit = document.elementFromPoint(x, y);
              const slider = hit?.closest("[role=slider]") ?? window;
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
            const steps = Math.max(1, Math.round(ms / 75));
            fire("pointerdown", y);
            for (let step = 1; step <= steps; step += 1) {
              await sleep(75);
              fire("pointermove", y + (dy * step) / steps);
            }
            if (pause > 0) await sleep(pause);
            fire("pointerup", y + dy);
          },
          { x: spot.x, y: spot.y, dy: dir * nudge.px, ms: nudge.ms, pause: nudge.pause },
        );
        await page.waitForTimeout(80);
        await waitStill(page, label);
        const landed = await read(page, label);
        const ahead = dir === 1 ? -1 : 1;
        const expected = (start.index + ahead + count) % count;
        expect(landed.index, `${label} ${nudge.px}/${nudge.ms}/${nudge.pause} dir ${dir}`).toBe(expected);
      }
      await waitStill(page, label);
      const spot = await center(page, label);
      const worst = await page.evaluate(
        async ({ name, x, y, dir }) => {
          const sleep = (gap: number) => new Promise((resolve) => setTimeout(resolve, gap));
          const fire = (type: string, clientY: number) => {
            const hit = document.elementFromPoint(x, y);
            const slider = hit?.closest("[role=slider]") ?? window;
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
          const steps = Math.max(2, Math.round((100 / 30) * 1000 / 75));
          const origin = window.__reelDebug?.reels[name]?.position ?? 0;
          fire("pointerdown", y);
          let worst = 0;
          for (let step = 1; step <= steps; step += 1) {
            await sleep(75);
            const clientY = y + (dir * 100 * step) / steps;
            fire("pointermove", clientY);
            const position = window.__reelDebug?.reels[name]?.position ?? origin;
            const reelPx = (origin - position) * 86;
            const fingerPx = clientY - y;
            worst = Math.max(worst, Math.abs(reelPx - fingerPx));
          }
          fire("pointerup", y + dir * 100);
          return worst;
        },
        { name: label, x: spot.x, y: spot.y, dir },
      );
      expect(worst, `${label} 30px/s dir ${dir}`).toBeLessThan(0.5);
    }
  }
});

test("gray faces are skipped on a nudge", async ({ page }) => {
  for (const label of REELS) {
    for (const gray of [1, 2]) {
      const start = await read(page, label);
      const count = await page.evaluate((name) => {
        const node = document.querySelector(`[aria-label="${name} reel"]`);
        return Number(node?.getAttribute("aria-valuemax")) + 1;
      }, label);
      const blocked = [1, 2].slice(0, gray).map((step) => (start.index - step + count) % count);
      await page.evaluate(
        ({ name, indices }) => window.__reelDebug?.setDisabled(name, indices),
        { name: label, indices: blocked },
      );
      const spot = await center(page, label);
      await pointerStroke(page, spot, 20, 80, 180);
      await waitStill(page, label);
      const landed = await read(page, label);
      const expected = (start.index - (gray + 1) + count) % count;
      expect(landed.index, `${label} gray ${gray}`).toBe(expected);
      await page.evaluate((name) => window.__reelDebug?.setDisabled(name, []), label);
    }
  }
});
