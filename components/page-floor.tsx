"use client";

import { useEffect } from "react";

import { floorGap, floorScroll, pageReachHeight, slideInflation, stackReachFloor } from "@/lib/page-floor";

let pendingPush = 0;
/** Extra floor while the Download tray is open, so a short screen can still show the whole tray. */
let pendingTrayFloor = 0;

function largeViewportPx(): number {
  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;left:0;top:0;width:0;height:100lvh;visibility:hidden;pointer-events:none";
  document.documentElement.appendChild(probe);
  const height = probe.getBoundingClientRect().height;
  probe.remove();
  return height;
}

function layoutBottom(node: HTMLElement): number {
  let y = 0;
  let cursor: HTMLElement | null = node;
  while (cursor) {
    y += cursor.offsetTop;
    cursor = cursor.offsetParent instanceof HTMLElement ? cursor.offsetParent : null;
  }
  return y + node.offsetHeight;
}

/**
 * Size the page so max scroll is the floor stop. The Download panel's in-flight
 * translate is ignored: only its docked box counts, and the result is recomputed
 * when the stack or the sound settings panel changes size.
 */
export function syncPageFloor(push = pendingPush, trayFloor = pendingTrayFloor): void {
  pendingPush = Math.max(0, push);
  pendingTrayFloor = Math.max(0, trayFloor);
  const root = document.scrollingElement;
  const head = document.querySelector(".split-stack-head");
  const settings = document.querySelector(".gear-panel") ?? document.querySelector(".stack-plate");
  const stackSnap = document.querySelector(".stack-snap");
  const floorSnap = document.querySelector(".settings-snap");
  const spacer = document.querySelector(".page-floor");
  if (!root || !(head instanceof HTMLElement) || !(settings instanceof HTMLElement)) return;
  if (!(stackSnap instanceof HTMLElement) || !(floorSnap instanceof HTMLElement) || !(spacer instanceof HTMLElement)) return;
  spacer.style.height = "0px";
  spacer.style.marginBottom = "0px";
  const panel = document.querySelector(".stack-export");
  const inflation =
    panel instanceof HTMLElement
      ? slideInflation(panel.getBoundingClientRect().bottom + root.scrollTop, layoutBottom(panel))
      : 0;
  const headTop = head.getBoundingClientRect().top + root.scrollTop;
  const settingsBottom = settings.getBoundingClientRect().bottom + root.scrollTop;
  const scrap = document.querySelector(".scrap-dock");
  const scrapBottom =
    scrap instanceof HTMLElement ? scrap.getBoundingClientRect().bottom + root.scrollTop : settingsBottom;
  const contentBottom = Math.max(settingsBottom, scrapBottom);
  const breath = 40;
  const view = root.clientHeight;
  const stackTop = headTop - pendingPush;
  const floor = Math.max(
    stackReachFloor(stackTop, floorScroll({ stackTop, settingsBottom: contentBottom + breath, viewHeight: view })),
    pendingTrayFloor,
  );
  const long = contentBottom - stackTop > view;
  const workshop = document.querySelector(".workshop");
  // The 1.5rem padding is inside .workshop, so the spacer's negative margin cannot cancel it.
  if (workshop instanceof HTMLElement) workshop.style.paddingBottom = long ? "0px" : "";
  const reachView = pageReachHeight([
    view,
    window.innerHeight,
    document.documentElement.clientHeight,
    window.visualViewport?.height ?? 0,
    largeViewportPx(),
  ]);
  // Short stacks rest on My Stack's top. Size that tail to the tallest viewport so
  // the plate can still reach the top stop after the address bar collapses.
  const gapView = pendingTrayFloor <= 0 && floor <= stackTop + 1 ? Math.max(view, reachView) : view;
  // A docked Download tray is absolutely positioned and can stick out past
  // My Stack. That overflow is already in scrollHeight, so counting it again
  // would leave the spacer too short for the centering scroll.
  const trayLayoutBottom = panel instanceof HTMLElement ? layoutBottom(panel) : 0;
  const trayOverflow = Math.max(0, trayLayoutBottom - contentBottom);
  const extra = floorGap(root.scrollHeight - inflation - trayOverflow, floor, gapView);
  if (extra >= 0) spacer.style.height = `${extra}px`;
  else spacer.style.marginBottom = `${extra}px`;
  stackSnap.style.top = `${-pendingPush}px`;
  // The floor mark is absolutely positioned. Its containing block is the
  // nearest positioned ancestor, which is no longer the removed scrap plate.
  const floorParent = floorSnap.offsetParent;
  const floorParentTop =
    floorParent instanceof HTMLElement ? floorParent.getBoundingClientRect().top + root.scrollTop : 0;
  floorSnap.style.top = `${floor - floorParentTop}px`;
}

export function PageFloor() {
  useEffect(() => {
    const apply = () => syncPageFloor();
    apply();
    const observer = new ResizeObserver(apply);
    for (const selector of [".stack-plate", ".gear-panel", ".scrap-dock", ".split-stack"]) {
      const node = document.querySelector(selector);
      if (node) observer.observe(node);
    }
    window.addEventListener("resize", apply);
    window.visualViewport?.addEventListener("resize", apply);
    window.visualViewport?.addEventListener("scroll", apply);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", apply);
      window.visualViewport?.removeEventListener("resize", apply);
      window.visualViewport?.removeEventListener("scroll", apply);
    };
  }, []);

  return <div className="page-floor" aria-hidden="true" />;
}
