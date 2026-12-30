import { pausePageScroll, resumePageScroll } from "@/lib/page-scroll-lock";

type SavedLock = {
  scrollY: number;
  htmlOverflow: string;
  bodyOverflow: string;
  htmlOverscroll: string;
  bodyOverscroll: string;
  htmlTouchAction: string;
  bodyTouchAction: string;
  htmlPosition: string;
  bodyPosition: string;
  htmlTop: string;
  bodyTop: string;
  htmlLeft: string;
  bodyLeft: string;
  htmlRight: string;
  bodyRight: string;
  htmlWidth: string;
  bodyWidth: string;
};

let saved: SavedLock | null = null;
let pendingScrollY: number | null = null;
let guardArmed = false;
let glideFrame = 0;
let glideActive = false;

/** Remember the scroll position before the smooth glide to the top. */
export function rememberSettingsScroll(): void {
  if (typeof window === "undefined" || pendingScrollY != null || saved) return;
  pendingScrollY = pageScrollTop();
}

function scrollingNodes(): HTMLElement[] {
  const nodes: HTMLElement[] = [];
  const root = document.scrollingElement;
  if (root instanceof HTMLElement) nodes.push(root);
  if (document.documentElement instanceof HTMLElement) nodes.push(document.documentElement);
  if (document.body instanceof HTMLElement) nodes.push(document.body);
  for (const node of document.querySelectorAll<HTMLElement>(".workshop, .playfield, .stack-plate")) {
    nodes.push(node);
  }
  return nodes;
}

function pageScrollTop(): number {
  return document.scrollingElement?.scrollTop ?? window.scrollY;
}

/** Jump every page scroller to the top. Used only after the smooth glide has landed. */
export function jumpSettingsPageToTop(): void {
  if (typeof window === "undefined") return;
  window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
  for (const node of scrollingNodes()) node.scrollTop = 0;
}

function writeScrollTop(next: number): void {
  const root = document.scrollingElement;
  if (root) root.scrollTop = next;
  document.documentElement.scrollTop = next;
  document.body.scrollTop = next;
}

/** One cubic-out glide from the current scroll position to the top. */
export function glideSettingsPageToTop(ms = 300): void {
  if (typeof window === "undefined") return;
  if (glideFrame) window.clearInterval(glideFrame);
  const start = pageScrollTop();
  if (start <= 0 || ms <= 0) {
    glideActive = false;
    if (start > 0) writeScrollTop(0);
    return;
  }
  glideActive = true;
  let progress = 0;
  let last = start;
  const step = () => {
    if (saved) {
      glideActive = false;
      window.clearInterval(glideFrame);
      glideFrame = 0;
      return;
    }
    progress = Math.min(1, progress + 16 / ms);
    const eased = 1 - (1 - progress) ** 3;
    const next = progress >= 1 ? 0 : Math.min(last, Math.max(0, Math.round(start * (1 - eased))));
    last = next;
    writeScrollTop(next);
    if (progress < 1) return;
    window.clearInterval(glideFrame);
    glideFrame = 0;
    glideActive = false;
    writeScrollTop(0);
  };
  glideFrame = window.setInterval(step, 16);
  window.requestAnimationFrame(step);
}

export function settingsScrollGliding(): boolean {
  return glideActive;
}

export function settingsPageAtTop(): boolean {
  return typeof window === "undefined" || pageScrollTop() <= 0;
}

function drumOrKnob(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(".settings-drum, .settings-knob") != null;
}

function blockBackgroundTouch(event: TouchEvent): void {
  if (!saved && !guardArmed) return;
  if (drumOrKnob(event.target)) return;
  if (event.cancelable) event.preventDefault();
}

function blockBackgroundWheel(event: WheelEvent): void {
  if (!saved && !guardArmed) return;
  if (drumOrKnob(event.target)) return;
  if (event.cancelable) event.preventDefault();
}

/** Block user scrolling as soon as Settings starts opening, before the fixed lock. */
export function armSettingsScrollGuard(): void {
  if (typeof window === "undefined" || guardArmed) return;
  guardArmed = true;
  document.documentElement.style.overscrollBehavior = "none";
  window.addEventListener("touchmove", blockBackgroundTouch, { passive: false });
  window.addEventListener("wheel", blockBackgroundWheel, { passive: false });
}

function releaseSettingsScrollGuard(): void {
  if (!guardArmed) return;
  guardArmed = false;
  window.removeEventListener("touchmove", blockBackgroundTouch);
  window.removeEventListener("wheel", blockBackgroundWheel);
}

/** Freeze mobile page scroll under the open Settings tray. Call only once scrollY is 0. */
export function lockSettingsPageScroll(): void {
  if (typeof window === "undefined" || saved) return;
  if (pageScrollTop() > 0) return;
  if (glideFrame) window.clearInterval(glideFrame);
  glideFrame = 0;
  glideActive = false;
  const html = document.documentElement;
  const body = document.body;
  const scrollY = pendingScrollY ?? 0;
  pendingScrollY = null;
  saved = {
    scrollY,
    htmlOverflow: html.style.overflow,
    bodyOverflow: body.style.overflow,
    htmlOverscroll: html.style.overscrollBehavior,
    bodyOverscroll: body.style.overscrollBehavior,
    htmlTouchAction: html.style.touchAction,
    bodyTouchAction: body.style.touchAction,
    htmlPosition: html.style.position,
    bodyPosition: body.style.position,
    htmlTop: html.style.top,
    bodyTop: body.style.top,
    htmlLeft: html.style.left,
    bodyLeft: body.style.left,
    htmlRight: html.style.right,
    bodyRight: body.style.right,
    htmlWidth: html.style.width,
    bodyWidth: body.style.width,
  };
  html.style.overflow = "hidden";
  body.style.overflow = "hidden";
  html.style.overscrollBehavior = "none";
  body.style.overscrollBehavior = "none";
  html.style.touchAction = "none";
  body.style.touchAction = "none";
  html.style.position = "fixed";
  body.style.position = "fixed";
  html.style.top = "0";
  body.style.top = "0";
  html.style.left = "0";
  body.style.left = "0";
  html.style.right = "0";
  body.style.right = "0";
  html.style.width = "100%";
  body.style.width = "100%";
  pausePageScroll();
  armSettingsScrollGuard();
}

/** Put the page scroll styles back after the Settings tray closes. */
export function unlockSettingsPageScroll(): void {
  if (typeof window === "undefined") return;
  if (glideFrame) window.clearInterval(glideFrame);
  glideFrame = 0;
  glideActive = false;
  if (!saved) {
    const restore = pendingScrollY;
    pendingScrollY = null;
    releaseSettingsScrollGuard();
    if (restore != null) window.scrollTo(0, restore);
    return;
  }
  const previous = saved;
  saved = null;
  releaseSettingsScrollGuard();
  const html = document.documentElement;
  const body = document.body;
  html.style.overflow = previous.htmlOverflow;
  body.style.overflow = previous.bodyOverflow;
  html.style.overscrollBehavior = previous.htmlOverscroll;
  body.style.overscrollBehavior = previous.bodyOverscroll;
  html.style.touchAction = previous.htmlTouchAction;
  body.style.touchAction = previous.bodyTouchAction;
  html.style.position = previous.htmlPosition;
  body.style.position = previous.bodyPosition;
  html.style.top = previous.htmlTop;
  body.style.top = previous.bodyTop;
  html.style.left = previous.htmlLeft;
  body.style.left = previous.bodyLeft;
  html.style.right = previous.htmlRight;
  body.style.right = previous.bodyRight;
  html.style.width = previous.htmlWidth;
  body.style.width = previous.bodyWidth;
  resumePageScroll();
  jumpSettingsPageToTop();
  window.scrollTo(0, previous.scrollY);
}
