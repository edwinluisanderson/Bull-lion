import { pausePageScroll, resumePageScroll } from "@/lib/page-scroll-lock";

type SavedScroll = {
  y: number;
  htmlOverflow: string;
  bodyOverflow: string;
  htmlOverscroll: string;
  bodyPaddingRight: string;
};

let saved: SavedScroll | null = null;

function blockTouchScroll(event: TouchEvent): void {
  if (!saved) return;
  event.preventDefault();
}

/** Freeze page scroll while a Purity or Haggle dial gesture is active. */
export function lockDialPageScroll(): void {
  if (typeof window === "undefined" || saved) return;
  const gap = Math.max(0, window.innerWidth - document.documentElement.clientWidth);
  saved = {
    y: window.scrollY,
    htmlOverflow: document.documentElement.style.overflow,
    bodyOverflow: document.body.style.overflow,
    htmlOverscroll: document.documentElement.style.overscrollBehavior,
    bodyPaddingRight: document.body.style.paddingRight,
  };
  document.documentElement.style.overflow = "hidden";
  document.body.style.overflow = "hidden";
  document.documentElement.style.overscrollBehavior = "none";
  if (gap > 0) document.body.style.paddingRight = `${gap}px`;
  pausePageScroll();
  window.addEventListener("touchmove", blockTouchScroll, { passive: false });
  window.addEventListener("touchend", unlockDialPageScroll);
  window.addEventListener("touchcancel", unlockDialPageScroll);
  window.addEventListener("blur", unlockDialPageScroll);
}

/** Restore page scroll after the dial gesture ends or the controls unmount. */
export function unlockDialPageScroll(): void {
  if (typeof window === "undefined" || !saved) return;
  const previous = saved;
  saved = null;
  document.documentElement.style.overflow = previous.htmlOverflow;
  document.body.style.overflow = previous.bodyOverflow;
  document.documentElement.style.overscrollBehavior = previous.htmlOverscroll;
  document.body.style.paddingRight = previous.bodyPaddingRight;
  window.scrollTo(0, previous.y);
  if (document.documentElement.dataset.settingsOpen !== "1") resumePageScroll();
  window.removeEventListener("touchmove", blockTouchScroll);
  window.removeEventListener("touchend", unlockDialPageScroll);
  window.removeEventListener("touchcancel", unlockDialPageScroll);
  window.removeEventListener("blur", unlockDialPageScroll);
}
