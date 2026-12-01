"use client";

import type { ReactElement } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function AssayInfoIcon() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <circle cx="16" cy="16" r="12.2" fill="#2a1c10" stroke="#e6cb82" strokeWidth="1.7" />
      <circle cx="16" cy="16" r="9.3" fill="none" stroke="#6e5318" strokeWidth="0.9" />
      <circle cx="16" cy="11.15" r="1.35" fill="#f0d78c" />
      <path
        d="M16 14.35v7.15"
        fill="none"
        stroke="#f0d78c"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function AssayDialog({ trigger }: { trigger: ReactElement }) {
  return (
    <Dialog>
      <DialogTrigger render={trigger} />
      <DialogContent
        aria-label="The Bull-lion Operator's Manual"
        className="assay-dialog max-h-[min(85dvh,calc(100svh-1rem),42rem)] overflow-y-auto overscroll-contain touch-pan-y landscape:max-h-[min(90dvh,calc(100svh-0.5rem))] sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle className="assay-dialog-title gap-2 pr-8">
            <span className="assay-dialog-mark">
              <AssayInfoIcon />
            </span>
            <span>{"The Bull-lion Operator's Manual"}</span>
          </DialogTitle>
          <DialogDescription>
            <em>{"Est. 2026. No refunds on gold you don't actually own."}</em>
          </DialogDescription>
        </DialogHeader>
        <div className="assay-copy">
          <h3>1. Choose thy metal.</h3>
          <p>Spin the first reel. Gold, silver, platinum, palladium, or copper for the humble.</p>
          <h3>2. Weigh thy treasure.</h3>
          <p>{"Spin the second reel to the weight of one piece. Grams, troy ounces, or kilos — the machine doesn't judge."}</p>
          <h3>3. Count thy hoard.</h3>
          <p>Spin the third reel. Missing a weight or a number? Press and hold the weight or quantity reel to stretch it to whatever you need. You can even go past 100. Show-off.</p>
          <h3>4. Behold the melt plate.</h3>
          <p>{"That's what your stack is worth if you melted it down. Please don't melt it down."}</p>
          <h3>5. Pull the lever to stack it.</h3>
          <p>{"That's how your treasure goes onto My Stack. Pull hard. The lion respects commitment."}</p>
          <h3>6. Manage My Stack.</h3>
          <p>Every pull drops a flop board onto the pile. Swipe right to toss one, swipe left to rewrite history, or press and hold to lift and reorder your hoard.</p>
          <h3>7. Mind the Live Wire.</h3>
          <p>Green means fresh, yellow is getting stale, red means the prices took a nap.</p>
          <h3>The fine print</h3>
          <p>{"Pure metal at spot price only. Dealers, taxes, and your uncle's opinion not included. Prices supplied by Gold API, not by the lion."}</p>
          <p>
            <strong>Final warning:</strong> This machine contains hidden tricks. Poke things. Hold things. The lion is watching.
          </p>
          <p>
            <em>Built by Winged Creations. Hecho con cariño.</em>
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
