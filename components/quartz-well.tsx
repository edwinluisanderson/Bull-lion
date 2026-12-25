"use client";

import type { ReactNode } from "react";

import { wellMarkup } from "@/lib/quartz-well";

/** Exact EM2 crystal cavity. Unique ids keep SVG defs from colliding across cards. */
export function QuartzWell({ id, lit, children }: { id: string; lit: boolean; children?: ReactNode }) {
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <span className="qz">
      <span
        className={lit ? "qz-svg is-lit" : "qz-svg"}
        dangerouslySetInnerHTML={{ __html: wellMarkup(`${safe}${lit ? "L" : "D"}`, lit) }}
      />
      {children}
    </span>
  );
}
