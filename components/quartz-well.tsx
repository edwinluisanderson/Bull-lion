"use client";

import type { ReactNode } from "react";

import { wellMarkup } from "@/lib/quartz-well";

/** Exact EM2 crystal cavity. Lit and unlit art stay mounted so the glow can switch on frame 0. */
export function QuartzWell({ id, lit, children }: { id: string; lit: boolean; children?: ReactNode }) {
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <span className="qz" data-lit={lit ? "true" : "false"}>
      <span className="qz-svg" dangerouslySetInnerHTML={{ __html: wellMarkup(`${safe}D`, false) }} />
      <span className="qz-svg is-lit" dangerouslySetInnerHTML={{ __html: wellMarkup(`${safe}L`, true) }} />
      {children}
    </span>
  );
}
