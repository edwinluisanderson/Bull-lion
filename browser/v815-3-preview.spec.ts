import { expect, test } from "@playwright/test";

test("purity LED stays solid while gold crossfades after the release beat", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  const led = page.locator('[data-unit="purity"] .mk-led');
  await expect(led).toHaveAttribute("data-lit", "emerald");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity-face", "karat");
  await expect(page.locator('[data-unit="purity"] .mk-bezel > .mk-led')).toHaveCount(1);
  await expect(led).toHaveCSS("opacity", "1");
  await expect(page.locator(".melt-controls")).toHaveAttribute("data-purity-face", "decimal", { timeout: 2500 });
  await expect(led).toHaveAttribute("data-lit", "emerald");
  await expect(page.locator('[data-unit="purity"] .mk-bezel > .mk-led')).toHaveCount(1);
});

test("a vertical drag on the Info coin scrolls and does not open the manual", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  const coin = page.getByRole("button", { name: "Operator's Manual" });
  const box = await coin.boundingBox();
  if (!box) throw new Error("missing info coin");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.evaluate(
    ({ x, y }) => {
      const target = document.elementFromPoint(x, y);
      if (!(target instanceof Element)) throw new Error("missing info coin target");
      const fire = (type: string, clientY: number) => {
        target.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId: 1,
            pointerType: "touch",
            clientX: x,
            clientY,
            button: 0,
            buttons: type === "pointerup" ? 0 : 1,
          }),
        );
      };
      fire("pointerdown", y);
      fire("pointermove", y - 24);
      fire("pointerup", y - 24);
    },
    { x, y },
  );
  await expect(coin).not.toHaveClass(/is-pressing/);
  await expect(coin).toHaveAttribute("aria-expanded", "false");
});

test("empty My Stack reaches the plate top after the floor uses the tall viewport", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem("bull-lion-stack");
    localStorage.setItem("bull-lion:steam-hint-dismissed", "1");
  });
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/");
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const root = document.scrollingElement;
        const plate = document.querySelector(".stack-plate");
        if (!root || !(plate instanceof HTMLElement)) return false;
        const plateTop = plate.getBoundingClientRect().top + root.scrollTop;
        return root.scrollHeight - root.clientHeight + 1 >= plateTop;
      }),
    )
    .toBe(true);
});
