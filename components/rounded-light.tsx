"use client";

/** A small pilot lamp. It opens the exact figure the flaps had to round. */
export function RoundedLight({
  exact,
  open,
  onToggle,
  lit = true,
}: {
  exact: string;
  open: boolean;
  onToggle: () => void;
  /** False keeps the lamp mounted and dark. A tap does nothing. */
  lit?: boolean;
}) {
  return (
    <span className="rounded-light">
      <button
        type="button"
        className="rounded-lamp"
        data-lit={lit ? "true" : "false"}
        aria-label={lit ? `Rounded. Exact amount ${exact}` : "Melt overflow lamp"}
        aria-expanded={lit ? open : undefined}
        aria-disabled={lit ? undefined : true}
        onClick={() => {
          if (lit) onToggle();
        }}
      >
        <span className="sr-only">{lit ? "rounded" : "unlit"}</span>
      </button>
      {lit && open ? <span className="rounded-exact">{exact}</span> : null}
    </span>
  );
}
