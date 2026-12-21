import { expect, test } from "@playwright/test";

test("touches on the Stack reel side of the PULL ball go to the reel", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("slider", { name: "Count reel" }).scrollIntoViewIfNeeded();
  await page.waitForFunction(() => {
    const ball = document.querySelector(".pull-ball");
    return ball instanceof HTMLElement && Number(ball.dataset.reelCut) > 0;
  });
  const hit = await page.evaluate(() => {
    const views = [...document.querySelectorAll(".reel-viewport")];
    const stack = views[views.length - 1];
    const ball = document.querySelector(".pull-ball");
    if (!(stack instanceof HTMLElement) || !(ball instanceof HTMLElement)) return null;
    const reel = stack.getBoundingClientRect();
    const box = ball.getBoundingClientRect();
    const owner = (x: number, y: number) => {
      const node = document.elementFromPoint(x, y);
      if (node?.closest(".pull-ball")) return "ball";
      if (node?.closest("[aria-label='Count reel']")) return "count";
      return node?.className?.toString?.() ?? "other";
    };
    const layer = ball.querySelector(".pull-ball-hit");
    const x = Math.min(box.right - 2, reel.right - 3);
    return {
      overlap: reel.right - box.left,
      ballClip: getComputedStyle(ball).clipPath,
      hitClip: layer instanceof HTMLElement ? layer.style.clipPath : "",
      paintedEvents: getComputedStyle(ball).pointerEvents,
      cut: ball.getAttribute("data-reel-cut"),
      ballLeft: box.left,
      reelRight: reel.right,
      x,
      onReel: owner(x, box.top + box.height / 2),
      onBall: owner(box.right - 4, box.top + box.height / 2),
      onTop: owner(Math.max(reel.right + 4, box.left + box.width / 2), box.top - 6),
      onRight: owner(box.right + 6, box.top + box.height / 2),
    };
  });
  expect(hit).not.toBeNull();
  expect(hit!.overlap).toBeGreaterThan(0);
  expect(hit!.ballClip, JSON.stringify(hit)).toBe("none");
  expect(hit!.paintedEvents).toBe("none");
  expect(hit!.hitClip).toContain("inset");
  expect(hit!.onReel, JSON.stringify(hit)).toBe("count");
  expect(hit!.onBall).toBe("ball");
  expect(hit!.onTop).toBe("ball");
  expect(hit!.onRight).toBe("ball");
});
