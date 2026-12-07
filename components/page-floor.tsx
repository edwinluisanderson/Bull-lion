"use client";

import { useEffect } from "react";

import { floorGap, floorScroll } from "@/lib/page-floor";

let pendingPush = 0;

/** Measure the stack and set the spacer so the floor stop is reachable. `push` is the Download stretch. */
export function syncPageFloor(push = pendingPush): void {
  pendingPush = Math.max(0, push);
  const root = document.scrollingElement;
  const stack = document.querySelector(".stack-plate");
  const head = document.querySelector(".split-stack-head");
  const snap = document.querySelector(".stack-snap");
  const spacer = document.querySelector(".page-floor");
  if (!root || !(stack instanceof HTMLElement) || !(head instanceof HTMLElement)) return;
  if (!(snap instanceof HTMLElement) || !(spacer instanceof HTMLElement)) return;
  spacer.style.height = "0px";
  spacer.style.marginBottom = "0px";
  snap.style.top = `${-pendingPush}px`;
  const headTop = head.getBoundingClientRect().top + root.scrollTop;
  const stackBottom = stack.getBoundingClientRect().bottom + root.scrollTop;
  const view = root.clientHeight;
  const floor = floorScroll({
    stackTop: headTop,
    stackHeight: Math.max(0, stackBottom - headTop),
    viewHeight: view,
    push: pendingPush,
  });
  const extra = floorGap(root.scrollHeight, floor, view);
  if (extra >= 0) spacer.style.height = `${extra}px`;
  else spacer.style.marginBottom = `${extra}px`;
}

export function PageFloor() {
  useEffect(() => {
    const stack = document.querySelector(".stack-plate");
    const apply = () => syncPageFloor();
    apply();
    const observer = new ResizeObserver(apply);
    if (stack) observer.observe(stack);
    window.addEventListener("resize", apply);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", apply);
    };
  }, []);

  return <div className="page-floor" aria-hidden="true" />;
}
