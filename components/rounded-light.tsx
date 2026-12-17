"use client";

import { useLayoutEffect, useRef } from "react";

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
  const plateRef = useRef<HTMLSpanElement>(null);
  const amountRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const plate = plateRef.current;
    const amount = amountRef.current;
    if (!open || !lit || !plate || !amount || !plate.closest(".melt-figure")) return;
    const fit = () => {
      amount.style.fontSize = "21px";
      const style = getComputedStyle(plate);
      const available = plate.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const needed = amount.getBoundingClientRect().width;
      if (!(available > 0) || needed <= available + 0.5) return;
      const size = (21 * available) / needed;
      amount.style.fontSize = `${size}px`;
      const again = amount.getBoundingClientRect().width;
      if (again > available + 0.5) {
        amount.style.fontSize = `${(size * available) / again}px`;
      }
    };
    fit();
    let cancelled = false;
    document.fonts.ready.then(() => {
      if (!cancelled) fit();
    });
    const observer = new ResizeObserver(() => fit());
    observer.observe(plate);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [exact, open, lit]);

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
      {lit && open ? (
        <span ref={plateRef} className="rounded-exact">
          <span className="rounded-exact-label" aria-hidden="true">Exact Melt</span>
          <span ref={amountRef} className="rounded-exact-amount">{exact}</span>
        </span>
      ) : null}
    </span>
  );
}
