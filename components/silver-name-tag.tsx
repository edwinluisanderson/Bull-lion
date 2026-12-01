import type { CSSProperties } from "react";

import { screwSlotDeg } from "@/lib/name-tag";

/**
 * Brushed antique-silver name tag. Stepped corners, an etched hairline,
 * and two domed slotted screws. The three text layers are the engraved stack.
 */
export function SilverNameTag({
  label,
  className,
  "data-snap": snap,
}: {
  label: string;
  className: string;
  "data-snap"?: string;
}) {
  const style = {
    "--slot-left": `${screwSlotDeg(label, "left")}deg`,
    "--slot-right": `${screwSlotDeg(label, "right")}deg`,
  } as CSSProperties;
  return (
    <span className={className} data-snap={snap} style={style} aria-hidden="true">
      <span className="name-tag-metal" aria-hidden="true">
        <span className="name-tag-etch">
          <span className="name-tag-face" />
        </span>
      </span>
      <span className="name-tag-screw is-left" aria-hidden="true">
        <i />
      </span>
      <span className="name-tag-screw is-right" aria-hidden="true">
        <i />
      </span>
      <span className="gauge-nameplate-shade">{label}</span>
      <span className="gauge-nameplate-light">{label}</span>
      <span className="gauge-nameplate-cut">{label}</span>
    </span>
  );
}
