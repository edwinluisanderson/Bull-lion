"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type CompositionEvent, type FormEvent, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";

import { SplitFlap } from "@/components/split-flap";
import {
  DESC_FLAP_COUNT,
  layoutDescBoard,
  type DescDraft,
} from "@/lib/edit-mode";
import { cursorFromTap } from "@/lib/flap-edit";

export function CustomDescription({
  weightLabel,
  purityLabel,
  draft,
  editing,
  cursor,
  onActivate,
  onMove,
  onType,
  onBackspace,
  onPaste,
  onBlur,
}: {
  weightLabel: string;
  purityLabel: string;
  draft: DescDraft;
  editing: boolean;
  cursor: number;
  onActivate: (index: number) => void;
  onMove: (index: number) => void;
  onType: (raw: string) => void;
  onBackspace: () => void;
  onPaste: (raw: string) => void;
  onBlur: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const boardRef = useRef<HTMLElement>(null);
  const echo = useRef(false);
  const composing = useRef(false);
  const [focused, setFocused] = useState(false);

  function markEcho() {
    echo.current = true;
    queueMicrotask(() => {
      echo.current = false;
    });
  }

  const layout = layoutDescBoard(weightLabel, draft.text, purityLabel);
  const weightLen = [...layout.weight].length;
  const descStart = weightLen;
  const descEnd = descStart + layout.descriptionCap;

  useLayoutEffect(() => {
    const field = inputRef.current;
    if (!field || !focused) return;
    const shown = layout.description.padEnd(layout.descriptionCap, " ");
    if (field.value !== shown) field.value = shown;
    const caret = Math.max(0, Math.min(layout.descriptionCap, cursor));
    field.setSelectionRange(caret, caret);
  }, [cursor, focused, layout.description, layout.descriptionCap]);

  useEffect(() => {
    if (!focused) {
      const root = document.documentElement;
      if (!root.classList.contains("is-desc-keyboard")) return;
      const slack = Number.parseFloat(root.style.getPropertyValue("--desc-keyboard-slack")) || 0;
      const before = window.scrollY;
      root.classList.remove("is-desc-keyboard");
      root.style.removeProperty("--desc-keyboard-slack");
      const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      if (before > max) window.scrollTo(0, max);
      else if (slack > 0 && before > 0) window.scrollTo(0, Math.min(before, max));
      return;
    }
    const slack = () => {
      const view = window.visualViewport;
      const covered = view ? Math.max(0, window.innerHeight - view.height - view.offsetTop) : 0;
      const room = Math.max(covered + 24, 280);
      document.documentElement.style.setProperty("--desc-keyboard-slack", `${Math.round(room)}px`);
      document.documentElement.classList.add("is-desc-keyboard");
    };
    const lift = () => {
      const board = boardRef.current;
      if (!board) return;
      slack();
      const view = window.visualViewport;
      const rect = board.getBoundingClientRect();
      const top = (view?.offsetTop ?? 0) + 8;
      const floor = (view ? view.offsetTop + view.height : window.innerHeight) - 12;
      if (rect.bottom > floor) window.scrollBy(0, rect.bottom - floor);
      else if (rect.top < top) window.scrollBy(0, rect.top - top);
    };
    lift();
    const view = window.visualViewport;
    view?.addEventListener("resize", lift);
    view?.addEventListener("scroll", lift);
    const timers = [150, 350, 550].map((delay) => window.setTimeout(lift, delay));
    return () => {
      view?.removeEventListener("resize", lift);
      view?.removeEventListener("scroll", lift);
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [focused]);

  function placeCursor(clientX: number, target: EventTarget | null, trough: HTMLElement) {
    const tile = target instanceof Element ? target.closest("[data-flap-index]") : null;
    const raw = tile instanceof HTMLElement ? Number(tile.dataset.flapIndex) : Number.NaN;
    const rect = trough.getBoundingClientRect();
    const index = cursorFromTap(Number.isFinite(raw) ? raw : null, clientX - rect.left, rect.width, DESC_FLAP_COUNT);
    const local = Math.max(0, Math.min(Math.max(0, layout.descriptionCap - 1), index - descStart));
    if (index < descStart || index >= descEnd) {
      inputRef.current?.focus({ preventScroll: true });
      return;
    }
    if (document.activeElement === inputRef.current) onMove(local);
    else onActivate(local);
    const field = inputRef.current;
    field?.focus({ preventScroll: true });
    field?.setSelectionRange(local, local);
  }

  function tap(event: ReactPointerEvent<HTMLElement>) {
    const trough = event.currentTarget.closest(".desc-board-trough");
    if (!(trough instanceof HTMLElement)) return;
    placeCursor(event.clientX, event.target, trough);
  }

  function takeTyped(raw: string, field: HTMLInputElement) {
    field.value = "";
    if (!raw || composing.current) return;
    onType(raw);
    markEcho();
  }

  function takeDelete(field: HTMLInputElement) {
    field.value = "";
    onBackspace();
    markEcho();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace" || event.key === "Delete") {
      event.preventDefault();
      takeDelete(event.currentTarget);
      return;
    }
    if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      takeTyped(event.key, event.currentTarget);
    }
  }

  function onBeforeInput(event: FormEvent<HTMLInputElement>) {
    const native = event.nativeEvent as InputEvent;
    if (native.inputType === "insertText" || native.inputType === "insertCompositionText") {
      event.preventDefault();
      if (echo.current) {
        event.currentTarget.value = "";
        return;
      }
      takeTyped(native.data ?? "", event.currentTarget);
      return;
    }
    if (native.inputType === "deleteContentBackward" || native.inputType === "deleteContentForward") {
      event.preventDefault();
      if (echo.current) {
        event.currentTarget.value = "";
        return;
      }
      takeDelete(event.currentTarget);
    }
  }

  function onInput(event: FormEvent<HTMLInputElement> | ChangeEvent<HTMLInputElement>) {
    const field = event.currentTarget;
    const native = event.nativeEvent as InputEvent;
    if (echo.current) {
      field.value = "";
      return;
    }
    if (native.inputType === "deleteContentBackward" || native.inputType === "deleteContentForward") {
      takeDelete(field);
      return;
    }
    takeTyped(field.value, field);
  }

  function onCompositionEnd(event: CompositionEvent<HTMLInputElement>) {
    composing.current = false;
    if (echo.current) {
      event.currentTarget.value = "";
      return;
    }
    takeTyped(event.data || event.currentTarget.value, event.currentTarget);
  }

  return (
    <section
      ref={boardRef}
      className={`desc-board${editing ? " is-editing" : ""}${draft.custom ? " is-custom" : ""}${focused ? " is-focused" : ""}`}
      data-desc-board=""
      data-custom={draft.custom ? "true" : "false"}
      data-desc-text={layout.description}
      data-desc-weight={layout.weight}
      data-desc-purity={layout.purity}
      data-desc-cap={String(layout.descriptionCap)}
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
            <SplitFlap key={`weight-${[...layout.weight].length}`} text={layout.weight} width={[...layout.weight].length || 1} instant />
          </span>
          <span className="desc-board-text" data-editable="description" data-cursor={cursor}>
            <SplitFlap
              key={`desc-${layout.descriptionCap}`}
              text={layout.description}
              width={layout.descriptionCap}
              instant={false}
              cursor={focused ? cursor : null}
            />
          </span>
          {layout.purity ? (
            <span className="desc-board-weight desc-board-purity" data-locked="purity">
              <SplitFlap key={`purity-${[...layout.purity].length}`} text={layout.purity} width={[...layout.purity].length} instant />
            </span>
          ) : null}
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
            onPointerDown={tap}
            onClick={(event) => {
              const trough = event.currentTarget.closest(".desc-board-trough");
              if (trough instanceof HTMLElement) placeCursor(event.clientX, event.target, trough);
            }}
            onPaste={(event) => {
              event.preventDefault();
              onPaste(event.clipboardData.getData("text"));
            }}
            onBeforeInput={onBeforeInput}
            onKeyDown={onKeyDown}
            onInput={onInput}
            onChange={onInput}
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={onCompositionEnd}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              setFocused(false);
              onBlur();
            }}
          />
        </div>
      </div>
    </section>
  );
}
