/** Closed gold eyelids over the medallion while the cabinet is asleep. */
export function BullLionLids({ awake }: { awake: boolean }) {
  return (
    <span className={`hp-logo-lids${awake ? " is-awake" : ""}`} data-awake={awake ? "1" : "0"} aria-hidden="true">
      <span className="hp-logo-lid is-left" />
      <span className="hp-logo-lid is-right" />
    </span>
  );
}
