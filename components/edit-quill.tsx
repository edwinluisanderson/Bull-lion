"use client";

import { quillSVG } from "@/lib/edit-quill";

/** Q4 quill flush in the crystal cavity, with the EM2-v3 vertical V-cut divider. */
export function EditQuill({ id }: { id: string }) {
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <span className="qb-flush" aria-hidden="true">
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
