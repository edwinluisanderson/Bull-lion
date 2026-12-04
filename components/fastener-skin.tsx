"use client";

import { useLayoutEffect } from "react";

import { sprite } from "@/lib/fasteners.js";
import { FASTENER } from "@/lib/reel-ring";

/** Paint the antique-silver family onto the rivets that already exist. Scrap-plate rivets stay brass. */
export function FastenerSkin() {
  useLayoutEffect(() => {
    const { cabinet, glass, nameplate, stack, angles } = FASTENER;

    for (const [corner, angle] of Object.entries(angles.cabinet)) {
      const el = document.querySelector<HTMLElement>(`.cabinet > .rivet[data-corner="${corner}"]`);
      if (!el) continue;
      const url = sprite("hexBolt", { washerD: cabinet.washerD, hexD: cabinet.hexD, angle }, cabinet.box, 8);
      el.style.background = `url("${url}") center / ${cabinet.box}px ${cabinet.box}px no-repeat`;
    }

    for (const host of document.querySelectorAll<HTMLElement>(".nixie-glass")) {
      for (const [corner, angle] of Object.entries(angles.glass)) {
        const el = host.querySelector<HTMLElement>(`:scope > .rivet[data-corner="${corner}"]`);
        if (!el) continue;
        const url = sprite(
          "thumb",
          { gasketD: glass.gasketD, headD: glass.headD, angle, teeth: glass.teeth, gasket: "redbrown" },
          glass.box,
          8,
        );
        el.style.background = `url("${url}") center / ${glass.box}px ${glass.box}px no-repeat`;
      }
    }

    for (const host of document.querySelectorAll<HTMLElement>(".nameplate, .hp-fit")) {
      for (const [corner, angle] of Object.entries(angles.nameplate)) {
        const el = host.querySelector<HTMLElement>(`:scope > .rivet[data-corner="${corner}"]`);
        if (!el) continue;
        const url = sprite("round", { diameter: nameplate.size, washerD: nameplate.washerD, angle }, nameplate.box, 8);
        el.style.background = `url("${url}") center / ${nameplate.box}px ${nameplate.box}px no-repeat`;
      }
    }

    for (const [corner, angle] of Object.entries(angles.stack)) {
      const el = document.querySelector<HTMLElement>(`.split-stack-head > .rivet[data-corner="${corner}"]`);
      if (!el) continue;
      const url = sprite("round", { diameter: stack.size, washerD: stack.washerD, angle }, stack.box, 8);
      el.style.background = `url("${url}") center / ${stack.box}px ${stack.box}px no-repeat`;
    }
  }, []);

  return null;
}
