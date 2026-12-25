"use client";

import type { ReactNode } from "react";

import { wellMarkup } from "@/lib/quartz-well";

/** Sharp smoky-quartz cavity inside the antique-brass bezel. No hidden gears. */
export function QuartzWell({ id, lit, children }: { id: string; lit: boolean; children?: ReactNode }) {
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <>
      <span className="qz-bezel-shade" aria-hidden="true" />
      <span className="qz">
        <span
          className={lit ? "qz-svg is-lit" : "qz-svg"}
          dangerouslySetInnerHTML={{ __html: wellMarkup(`${safe}${lit ? "L" : "D"}`, lit) }}
        />
        <span className="qz-vig" aria-hidden="true" />
        {children}
        <span className="qz-lip" aria-hidden="true" />
      </span>
    </>
  );
}
