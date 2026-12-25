"use client";

import { useLayoutEffect, useRef } from "react";

import { QUILL_FEATHER, QUILL_NIB, quillSVG } from "@/lib/edit-quill";

const CORNER_PAD = 0.12;

/** Q4 quill flush in the crystal cavity, with the EM2-v3 vertical V-cut divider. */
export function EditQuill({ id }: { id: string }) {
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, "");
  const rootRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const button = root?.closest(".stack-swipe-edit");
    const svg = root?.querySelector("svg");
    if (!(button instanceof HTMLElement) || !(svg instanceof SVGSVGElement)) return;

    const align = () => {
      svg.style.transform = "none";
      const box = button.getBoundingClientRect();
      const raw = svg.getBoundingClientRect();
      if (box.width < 2 || box.height < 2 || raw.width < 2 || raw.height < 2) return;
      const map = (point: [number, number]) => ({
        x: raw.left + (point[0] / 100) * raw.width,
        y: raw.top + (point[1] / 100) * raw.height,
      });
      const nib = map(QUILL_NIB);
      const feather = map(QUILL_FEATHER);
      const midX = (nib.x + feather.x) / 2;
      const midY = (nib.y + feather.y) / 2;
      const currentAngle = Math.atan2(feather.y - nib.y, feather.x - nib.x);
      const targetAngle = Math.atan2(-box.height, box.width);
      const currentLen = Math.hypot(feather.x - nib.x, feather.y - nib.y);
      const diagonal = Math.hypot(box.width, box.height);
      const scale = (diagonal * (1 - 2 * CORNER_PAD)) / currentLen;
      const rotate = ((targetAngle - currentAngle) * 180) / Math.PI;
      const originX = ((midX - raw.left) / raw.width) * 100;
      const originY = ((midY - raw.top) / raw.height) * 100;
      const dx = box.left + box.width / 2 - midX;
      const dy = box.top + box.height / 2 - midY;
      svg.style.transformOrigin = `${originX}% ${originY}%`;
      svg.style.transform = `translate(${dx}px, ${dy}px) rotate(${rotate}deg) scale(${scale})`;
      svg.dataset.nib = `${QUILL_NIB[0]},${QUILL_NIB[1]}`;
      svg.dataset.feather = `${QUILL_FEATHER[0]},${QUILL_FEATHER[1]}`;
    };

    align();
    const observer = new ResizeObserver(align);
    observer.observe(button);
    return () => observer.disconnect();
  }, [safe]);

  return (
    <span ref={rootRef} className="qb-flush" aria-hidden="true">
      <span className="qb-tile" />
      <span className="qb-cut">
        <span className="qb-cut-approach" />
        <span className="qb-cut-facet-l" />
        <span className="qb-cut-seam" />
        <span className="qb-cut-facet-r" />
        <span className="qb-cut-inset" />
      </span>
      <span className="qb-quill" dangerouslySetInnerHTML={{ __html: quillSVG(`${safe}F`) }} />
    </span>
  );
}
