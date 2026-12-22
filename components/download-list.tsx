"use client";

import { useId, useLayoutEffect, useRef, useState, type RefObject } from "react";

import {
  EXPORT_NAME_MAX,
  EXPORT_NAME_PREFIX,
  EXPORT_NAME_SEPARATOR,
  defaultExportName,
  finalExportName,
  limitExportName,
} from "@/lib/export-name";
import { downloadPlateSvg, downloadTraySvg, type DownloadPlateBox } from "@/lib/download-plate";
import { SHEETS_LIVE_CHOICE, stackExportChoices, type StackExportKind } from "@/lib/stack-export";

/** A small brass quill at the right end of the name slot. It only hints that the name is editable. */
function Quill() {
  return (
    <svg className="name-quill" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M20.4 2.6C14.2 3 9.6 6.6 7.8 12.4L6.6 16.6 3.4 20.6l.9.7 3.6-2.8 4.1-1.3c5.3-1.8 8.6-6.4 8.4-14.6Z"
        fill="#d9a93f"
        stroke="#4a2e08"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path d="M19.2 4.6 7.2 19" fill="none" stroke="#fff1bd" strokeWidth="1" strokeLinecap="round" opacity=".85" />
    </svg>
  );
}

const QUILL_PATH = "M20.4 2.6C14.2 3 9.6 6.6 7.8 12.4L6.6 16.6 3.4 20.6l.9.7 3.6-2.8 4.1-1.3c5.3-1.8 8.6-6.4 8.4-14.6Z";

/**
 * The same quill cut as a Pack-ice crystal, like the crystal symbols inlaid in the header coins. The facets are
 * flat steps of blue from the --pack-ice ramp: pale on the lit tip, Pack ice (#6ebbe8) across the upper blade,
 * soft and deep blues down the lower blade and a dark cut at the foot. A bright edge runs the lit side, a dark
 * bevel the other, and a crisp outline closes it. It fades in over the brass quill while the name is edited.
 */
function QuillCrystal() {
  const id = useId().replace(/:/g, "");
  const pale = "var(--pack-ice-pale)";
  const ice = "var(--pack-ice)";
  const soft = "var(--pack-ice-soft)";
  const deep = "var(--pack-ice-deep)";
  const dark = "var(--pack-ice-dark)";
  return (
    <svg className="name-quill-ice" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={`${id}c`}>
          <path d={QUILL_PATH} />
        </clipPath>
      </defs>
      <path d={QUILL_PATH} fill={ice} />
      <g clipPath={`url(#${id}c)`}>
        <path d="M20.4 2.6L14.5 4.2L16.3 7.2Z" fill={pale} />
        <path d="M10.1 7.8L7.8 12.4L6.6 16.6L3.4 20.6L3.8 21L12.1 11.8Z" fill={soft} opacity=".55" />
        <path d="M20.4 2.6L16.3 7.2L18.3 12.3C20.6 10.8 20.5 6 20.4 2.6Z" fill={soft} />
        <path d="M18.3 12.3L16.3 7.2L12.1 11.8L15.6 15.3Z" fill={deep} opacity=".8" />
        <path d="M15.6 15.3L12.1 11.8L3.8 21L4.3 21.3L7.9 18.5L12 17.2Z" fill={deep} />
        <path d="M12.1 11.8L3.8 21L4.3 21.3L7.9 18.5Z" fill={dark} opacity=".55" />
        <path d="M20.4 2.6L3.8 21" stroke={dark} strokeWidth=".7" opacity=".55" fill="none" />
        <path d="M20.1 2.4L3.5 20.8" stroke={pale} strokeWidth=".55" fill="none" />
        <path
          d="M14.5 4.2L16.3 7.2M10.1 7.8L12.1 11.8M18.3 12.3L16.3 7.2M16.3 7.2L12.1 11.8M15.6 15.3L12.1 11.8"
          stroke={dark}
          strokeWidth=".45"
          opacity=".5"
          fill="none"
        />
      </g>
      <path d="M20.2 3.1C14.4 3.6 10 6.9 8.2 12.4" fill="none" stroke={pale} strokeWidth=".9" strokeLinecap="round" />
      <path
        d="M20.2 3.6C20.3 10.6 17.4 15 12 16.8L7.9 18"
        fill="none"
        stroke={dark}
        strokeWidth=".8"
        strokeLinecap="round"
        opacity=".7"
      />
      <circle cx="17.3" cy="5.2" r=".6" fill="#fff" />
      <path d={QUILL_PATH} fill="none" stroke={dark} strokeWidth="1.1" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * The Download list: a name slot, then one plate per file type. Opening, closing, and the coin's press
 * rhythm live in the caller. Tapping outside does not close it, and neither does tapping the name slot.
 */
export function DownloadList({
  onPick,
  docked,
  glow,
  panelRef,
}: {
  onPick: (kind: StackExportKind, name: string) => void;
  /** The panel has slid up and sits on the nameplate. Before that it waits below the screen. */
  docked: boolean;
  /** The slide has finished. The notch crescent fades in only then. */
  glow: boolean;
  panelRef: RefObject<HTMLDivElement | null>;
}) {
  const [name, setName] = useState(() => defaultExportName(new Date()));
  const [pulse, setPulse] = useState(0);
  const [box, setBox] = useState<DownloadPlateBox | null>(null);
  const field = useRef<HTMLInputElement | null>(null);
  const slot = useRef<HTMLDivElement | null>(null);
  const prefix = useRef<HTMLSpanElement | null>(null);
  const labelId = useId();

  /**
   * The casting is drawn at the panel's real size and notch position, and the slide starts from just below the
   * bottom of the screen. The coin sits in the nameplate, so its centre gives the notch and the top edge.
   */
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const measure = () => {
      const head = panel.parentElement;
      const coin = head?.querySelector<HTMLElement>(".stack-download");
      if (!head || !coin) return;
      const w = panel.offsetWidth;
      const h = panel.offsetHeight;
      const cx = coin.offsetLeft + coin.offsetWidth / 2 - panel.offsetLeft;
      setBox((prev) => (prev && prev.w === w && prev.h === h && prev.cx === cx ? prev : { w, h, cx }));
      const top = head.getBoundingClientRect().top + head.offsetHeight / 2;
      panel.style.setProperty("--dl-from", `${Math.ceil(window.innerHeight - top + 16)}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [panelRef]);

  /** The editable area starts where the gold prefix ends: a straight cut edge in the name slot. */
  useLayoutEffect(() => {
    const cut = () => {
      const label = prefix.current;
      if (!label || !slot.current) return;
      slot.current.style.setProperty("--name-cut", `${label.offsetLeft + label.offsetWidth + 3}px`);
    };
    cut();
    void document.fonts?.ready.then(cut);
  }, []);

  function change(raw: string) {
    const next = limitExportName(raw);
    setName(next.text);
    if (next.full) setPulse((count) => count + 1);
  }

  function leave() {
    if (name.trim() === "") setName(defaultExportName(new Date()));
  }

  return (
    <div
      ref={panelRef}
      className={`stack-export drop-panel${docked ? " is-docked" : ""}${glow ? " is-glow" : ""}`}
      role="dialog"
      aria-label="Download My Stack"
    >
      {box ? <span className="drop-cast" dangerouslySetInnerHTML={{ __html: downloadPlateSvg(box) }} /> : null}
      {box ? <span className="drop-tray-wall" dangerouslySetInnerHTML={{ __html: downloadTraySvg(box) }} /> : null}
      <div className="drop-tray">
        <div className="drop-hoard">
          <p className="drop-hoard-title">Download My Hoard</p>
          <p className="drop-hoard-sub">to keep it safe</p>
        </div>
        <p className="name-label" id={labelId}>
          Name your file
        </p>
        <div ref={slot} className="name-slot">
          <label className="name-field">
            <span className="name-line">
              <span ref={prefix} className="name-prefix" aria-hidden="true">
                {EXPORT_NAME_PREFIX + EXPORT_NAME_SEPARATOR.trimEnd()}
              </span>
              <input
                ref={field}
                type="text"
                value={name}
                aria-labelledby={labelId}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                enterKeyHint="done"
                data-max={EXPORT_NAME_MAX}
                onChange={(event) => change(event.target.value)}
                onBlur={leave}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
              />
            </span>
            <span className="name-quill-wrap">
              <Quill />
              <QuillCrystal />
            </span>
          </label>
          <span key={pulse} className="name-rim" data-pulse={pulse > 0 ? "true" : undefined} aria-hidden="true" />
        </div>
        {stackExportChoices().map((choice) => (
          <button
            key={choice.id}
            type="button"
            className="drop-plate"
            onClick={() => onPick(choice.id, finalExportName(name, new Date()))}
          >
            <strong className="plate-name">{choice.label}</strong>
            {choice.detail ? <span className="plate-line">{choice.detail}</span> : null}
          </button>
        ))}
        <div className="drop-plate is-soon" role="note">
          <span className="plate-top">
            <strong className="plate-name">{SHEETS_LIVE_CHOICE.label}</strong>
            <span className="plate-tag">{SHEETS_LIVE_CHOICE.tag}</span>
          </span>
          <span className="plate-line">{SHEETS_LIVE_CHOICE.detail}</span>
        </div>
      </div>
    </div>
  );
}
