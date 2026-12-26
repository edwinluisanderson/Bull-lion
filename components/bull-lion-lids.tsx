import { LOGO_ASSET } from "@/lib/header-plate";

/** Sleeping medallion layered 1:1 over the awake gold coin until the cabinet wakes. */
export function BullLionLids({ awake }: { awake: boolean }) {
  return (
    <span className={`hp-logo-lids${awake ? " is-awake" : ""}`} data-awake={awake ? "1" : "0"} aria-hidden="true">
      {/* Same raw img as the awake coin, so the sleeping medallion stays pixel-aligned. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="hp-logo hp-logo-sleeping"
        src="/bull-lion-coin-gold-sleeping.png"
        alt=""
        width={LOGO_ASSET.width}
        height={LOGO_ASSET.height}
        draggable={false}
      />
    </span>
  );
}
