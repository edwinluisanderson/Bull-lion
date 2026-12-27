"use client";

import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";

import { SplitFlap } from "@/components/split-flap";
import {
  DESC_FLAP_COUNT,
  layoutDescBoard,
  type DescDraft,
} from "@/lib/edit-mode";
import { cursorFromTap } from "@/lib/flap-edit";

export function CustomDescription({
  weightLabel,
  draft,
  editing,
  cursor,
  onActivate,
  onMove,
  onType,
  onBackspace,
  onPaste,
}: {
  weightLabel: string;
  draft: DescDraft;
  editing: boolean;
  cursor: number;
  onActivate: (index: number) => void;
  onMove: (index: number) => void;
  onType: (raw: string) => void;
  onBackspace: () => void;
  onPaste: (raw: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const swallowed = useRef(false);

  function markSwallowed() {
    swallowed.current = true;
    window.setTimeout(() => {
      swallowed.current = false;
    }, 0);
  }
  const layout = layoutDescBoard(weightLabel, draft.text);
  const weightLen = [...layout.weight].length;
  const gapLen = layout.gap ? 1 : 0;
  const descStart = weightLen + gapLen;

  useEffect(() => {
    if (!editing) return;
    inputRef.current?.focus({ preventScroll: true });
  }, [editing]);

  function tap(event: ReactPointerEvent<HTMLDivElement>) {
    const tile = event.target instanceof Element ? event.target.closest("[data-flap-index]") : null;
    const raw = tile instanceof HTMLElement ? Number(tile.dataset.flapIndex) : Number.NaN;
    const rect = event.currentTarget.getBoundingClientRect();
    const index = cursorFromTap(Number.isFinite(raw) ? raw : null, event.clientX - rect.left, rect.width, DESC_FLAP_COUNT);
    const local = Math.max(0, index - descStart);
    if (document.activeElement === inputRef.current) onMove(local);
    else onActivate(local);
    inputRef.current?.focus({ preventScroll: true });
  }

  return (
    <section
      className={`desc-board${editing ? " is-editing" : ""}${draft.custom ? " is-custom" : ""}`}
      data-desc-board=""
      data-custom={draft.custom ? "true" : "false"}
      data-desc-text={layout.description}
      aria-label="Customizable description"
    >
      <div className="desc-board-plate">
        <span className="rivet" data-corner="tl" />
        <span className="rivet" data-corner="tr" />
        <span className="rivet" data-corner="bl" />
        <span className="rivet" data-corner="br" />
        <p className="desc-board-label">CUSTOMIZABLE DESCRIPTION</p>
        <div
          className="desc-board-trough"
          data-flap-count={DESC_FLAP_COUNT}
          onPointerDown={tap}
        >
          <span className="desc-board-weight" data-locked="weight">
            <SplitFlap text={layout.weight} width={[...layout.weight].length || 1} instant />
          </span>
          {layout.gap ? (
            <span className="desc-board-gap" data-locked="gap">
              <SplitFlap text=" " width={1} instant />
            </span>
          ) : null}
          <span className="desc-board-text" data-editable="description" data-cursor={cursor}>
            <SplitFlap
              text={layout.description}
              width={layout.descriptionCap}
              instant={false}
              cursor={null}
            />
          </span>
          <input
            ref={inputRef}
            className="desc-board-key"
            aria-label="Customizable description"
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="done"
            inputMode="text"
            onPaste={(event) => {
              event.preventDefault();
              onPaste(event.clipboardData.getData("text"));
            }}
            onBeforeInput={(event) => {
              const native = event.nativeEvent as InputEvent;
              if (native.inputType === "insertText" || native.inputType === "insertCompositionText") {
                event.preventDefault();
                if (swallowed.current) return;
                markSwallowed();
                onType(native.data ?? "");
                event.currentTarget.value = "";
                return;
              }
              if (native.inputType === "deleteContentBackward" || native.inputType === "deleteContentForward") {
                event.preventDefault();
                if (swallowed.current) return;
                markSwallowed();
                onBackspace();
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Backspace" || event.key === "Delete") {
                event.preventDefault();
                if (swallowed.current) return;
                markSwallowed();
                onBackspace();
                return;
              }
              if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
                event.preventDefault();
                if (swallowed.current) return;
                markSwallowed();
                onType(event.key);
                event.currentTarget.value = "";
              }
            }}
          />
        </div>
      </div>
    </section>
  );
}
