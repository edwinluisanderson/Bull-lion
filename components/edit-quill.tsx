"use client";

import { quillSVG, scoredLeftEdge } from "@/lib/edit-quill";
import { wellMarkup } from "@/lib/quartz-well";

/** Q4 quill sitting flush in the W3 well, scored on the inside (left) crystal edge. */
export function EditQuill({ id }: { id: string }) {
  const safe = id.replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <span className="qb" aria-hidden="true">
      <span className="qb-shade" />
      <span className="qb-stone" dangerouslySetInnerHTML={{ __html: wellMarkup(`${safe}Q`, true) }} />
      <span className="qb-vig" />
      <span className="qb-score" dangerouslySetInnerHTML={{ __html: scoredLeftEdge(`${safe}S`) }} />
      <span className="qb-quill" dangerouslySetInnerHTML={{ __html: quillSVG(`${safe}F`) }} />
      <span className="qb-lip" />
    </span>
  );
}
