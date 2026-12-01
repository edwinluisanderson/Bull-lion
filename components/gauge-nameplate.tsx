import { SilverNameTag } from "@/components/silver-name-tag";

/** Engraved label under a round gauge. Same silver plate as Melt Price. */
export function GaugeNamePlate({ label }: { label: string }) {
  return <SilverNameTag className="gauge-nameplate" label={label} data-snap="names" />;
}
