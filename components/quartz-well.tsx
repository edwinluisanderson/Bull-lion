"use client";

import type { ReactNode } from "react";

import { wellMarkup } from "@/lib/quartz-well";

/** Exact EM2 crystal cavity. The Pack-Ice well stays lit in every card state. */
export function QuartzWell({ id, children }: { id: string; lit?: boolean; children?: ReactNode }) {
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <span className="qz" data-lit="true">
      <span className="qz-svg is-lit" dangerouslySetInnerHTML={{ __html: wellMarkup(`${safe}L`, true) }} />
      <span className="qz-edit-lock-core" aria-hidden="true" />
      <span className="qz-edit-lock-rim" aria-hidden="true" />
      {children}
    </span>
  );
}
