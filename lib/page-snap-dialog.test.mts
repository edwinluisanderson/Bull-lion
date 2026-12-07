import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { bindPageSnap } from "@/components/page-snap";
import { pausePageScroll, resumePageScroll } from "@/lib/page-scroll-lock";
import {
  documentHasOpenOverlay,
  eventInNativeScroll,
  overlayGesture,
} from "@/lib/page-snap";

type Listener = (event: Record<string, unknown>) => void;

class FakeElement {
  parentElement: FakeElement | null = null;
  children: FakeElement[] = [];
  className = "";
  attrs: Record<string, string> = {};
  ownerDocument: FakeDocument | null = null;
  scrollHeight = 0;
  clientHeight = 0;
  scrollTop = 0;

  setAttribute(name: string, value: string) {
    this.attrs[name] = value;
  }

  getAttribute(name: string) {
    return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
  }

  hasAttribute(name: string) {
    return Object.prototype.hasOwnProperty.call(this.attrs, name);
  }

  appendChild(child: FakeElement) {
    child.parentElement = this;
    child.ownerDocument = this.ownerDocument;
    this.children.push(child);
    return child;
  }

  matches(selector: string) {
    return selector.split(",").some((part) => this.matchesOne(part.trim()));
  }

  matchesOne(selector: string) {
    if (selector.startsWith(".")) return this.className.split(/\s+/).filter(Boolean).includes(selector.slice(1));
    const attr = selector.match(/^\[([^\]]+)\]$/);
    if (!attr) return false;
    const body = attr[1];
    const eq = body.indexOf("=");
    if (eq === -1) return this.hasAttribute(body);
    const name = body.slice(0, eq);
    const raw = body.slice(eq + 1).trim().replace(/^['"]|['"]$/g, "");
    return this.getAttribute(name) === raw;
  }

  closest(selector: string): FakeElement | null {
    let node: FakeElement | null = this;
    while (node) {
      if (node.matches(selector)) return node;
      node = node.parentElement;
    }
    return null;
  }
}

class FakeHTMLElement extends FakeElement {}

class FakeDocument {
  documentElement = { style: {} as Record<string, string> };
  body = new FakeHTMLElement();
  scrollingElement: FakeHTMLElement;
  listeners = new Map<string, Set<Listener>>();

  constructor() {
    this.body.ownerDocument = this;
    this.scrollingElement = new FakeHTMLElement();
    this.scrollingElement.ownerDocument = this;
    this.scrollingElement.scrollHeight = 2400;
    this.scrollingElement.clientHeight = 800;
  }

  addEventListener(type: string, listener: Listener) {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: Listener) {
    this.listeners.get(type)?.delete(listener);
  }

  querySelectorAll(selector: string) {
    const found: FakeElement[] = [];
    const walk = (node: FakeElement) => {
      if (node.matches(selector)) found.push(node);
      for (const child of node.children) walk(child);
    };
    walk(this.body);
    return found;
  }
}

function asNode(doc: FakeDocument): ParentNode {
  return doc as unknown as ParentNode;
}

function asTarget(node: FakeElement): EventTarget {
  return node as unknown as EventTarget;
}

function element(className = "", attrs: Record<string, string> = {}) {
  const node = new FakeHTMLElement();
  node.className = className;
  node.attrs = { ...attrs };
  return node;
}

function installDom(doc: FakeDocument, view: { listeners: Map<string, Set<Listener>> }) {
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement,
    Node: globalThis.Node,
  };
  Object.assign(globalThis, {
    window: view,
    document: doc,
    Element: FakeElement,
    HTMLElement: FakeHTMLElement,
    Node: FakeElement,
  });
  return () => {
    Object.assign(globalThis, previous);
  };
}

test("an open manual keeps its own touch, wheel, and keys and leaves the page still", () => {
  resumePageScroll();
  const doc = new FakeDocument();
  const root = doc.scrollingElement;
  let scrollTop = 640;
  let writes = 0;
  Object.defineProperty(root, "scrollTop", {
    configurable: true,
    get: () => scrollTop,
    set: (value: number) => {
      writes += 1;
      scrollTop = value;
    },
  });
  const listeners = new Map<string, Set<Listener>>();
  const view = {
    listeners,
    matchMedia: () => ({ matches: false }),
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    addEventListener(type: string, listener: Listener) {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener(type: string, listener: Listener) {
      listeners.get(type)?.delete(listener);
    },
  };
  const restore = installDom(doc, view);
  const prevented = { n: 0 };
  const fire = (bucket: Map<string, Set<Listener>>, type: string, event: Record<string, unknown>) => {
    for (const listener of [...(bucket.get(type) ?? [])]) listener(event);
  };
  const pointer = (type: string, target: FakeElement, x: number, y: number) => ({
    type,
    target,
    cancelable: true,
    preventDefault() {
      prevented.n += 1;
    },
    touches: type === "touchend" || type === "touchcancel" ? [] : [{ clientX: x, clientY: y }],
    changedTouches: [{ clientX: x, clientY: y }],
  });

  try {
    const page = element();
    doc.body.appendChild(page);
    const stop = bindPageSnap();

    const before = { scrollTop, writes, prevented: prevented.n };
    fire(listeners, "touchstart", pointer("touchstart", page, 40, 300));
    fire(listeners, "touchmove", pointer("touchmove", page, 40, 180));
    assert.ok(prevented.n > before.prevented, "a vertical swipe on the page still cancels native scrolling");
    assert.ok(writes > before.writes, "a vertical swipe on the page still moves scrollTop");
    assert.equal(scrollTop, 760);

    const dialog = element("assay-dialog", { role: "dialog", "data-slot": "dialog-content" });
    const copy = element();
    dialog.appendChild(copy);
    const overlay = element("", { "data-slot": "dialog-overlay" });
    doc.body.appendChild(overlay);
    doc.body.appendChild(dialog);
    assert.equal(documentHasOpenOverlay(asNode(doc)), true);
    assert.equal(eventInNativeScroll(asTarget(copy)), true);
    assert.equal(overlayGesture({ target: asTarget(copy), overlayOpen: true }), "native");
    assert.equal(overlayGesture({ target: asTarget(overlay), overlayOpen: true }), "hold");

    const parked = { scrollTop, writes, prevented: prevented.n };
    fire(listeners, "touchstart", pointer("touchstart", copy, 30, 280));
    fire(listeners, "touchmove", pointer("touchmove", copy, 28, 80));
    fire(listeners, "touchmove", pointer("touchmove", copy, 28, 20));
    fire(listeners, "touchend", pointer("touchend", copy, 28, 20));
    assert.equal(prevented.n, parked.prevented, "touch inside the manual must not call preventDefault");
    assert.equal(writes, parked.writes, "touch inside the manual must not write scrollTop");
    assert.equal(scrollTop, parked.scrollTop);

    fire(view.listeners, "wheel", {
      target: copy,
      cancelable: true,
      preventDefault() {
        prevented.n += 1;
      },
    });
    fire(view.listeners, "keydown", {
      key: "ArrowDown",
      target: copy,
      cancelable: true,
      preventDefault() {
        prevented.n += 1;
      },
    });
    fire(view.listeners, "keydown", {
      key: " ",
      target: copy,
      cancelable: true,
      preventDefault() {
        prevented.n += 1;
      },
    });
    assert.equal(prevented.n, parked.prevented, "wheel and scroll keys inside the manual stay native");
    assert.equal(writes, parked.writes);
    assert.equal(scrollTop, parked.scrollTop);

    const behind = { scrollTop, writes, prevented: prevented.n };
    fire(listeners, "touchstart", pointer("touchstart", overlay, 12, 240));
    fire(listeners, "touchmove", pointer("touchmove", overlay, 12, 40));
    fire(view.listeners, "wheel", {
      target: overlay,
      cancelable: true,
      preventDefault() {
        prevented.n += 1;
      },
    });
    fire(view.listeners, "keydown", {
      key: "PageDown",
      target: page,
      cancelable: true,
      preventDefault() {
        prevented.n += 1;
      },
    });
    assert.ok(prevented.n > behind.prevented, "the page behind an open dialog does not take the gesture");
    assert.equal(writes, behind.writes, "the page behind an open dialog does not move");
    assert.equal(scrollTop, behind.scrollTop);

    overlay.parentElement = null;
    dialog.parentElement = null;
    doc.body.children = doc.body.children.filter((child) => child !== overlay && child !== dialog);
    assert.equal(documentHasOpenOverlay(asNode(doc)), false);
    const again = { scrollTop, writes, prevented: prevented.n };
    fire(listeners, "touchstart", pointer("touchstart", page, 40, 300));
    fire(listeners, "touchmove", pointer("touchmove", page, 40, 180));
    assert.ok(prevented.n > again.prevented);
    assert.equal(scrollTop, again.scrollTop + 120);

    const menu = element("stack-export", { role: "dialog" });
    const choice = element();
    menu.appendChild(choice);
    doc.body.appendChild(menu);
    assert.equal(documentHasOpenOverlay(asNode(doc)), false);
    assert.equal(overlayGesture({ target: asTarget(choice), overlayOpen: false }), "native");
    const menuParked = { scrollTop, writes, prevented: prevented.n };
    fire(listeners, "touchstart", pointer("touchstart", choice, 20, 200));
    fire(listeners, "touchmove", pointer("touchmove", choice, 20, 40));
    assert.equal(prevented.n, menuParked.prevented);
    assert.equal(scrollTop, menuParked.scrollTop);

    stop();
  } finally {
    restore();
    resumePageScroll();
  }
});

test("a closed or hidden dialog does not keep the page locked", () => {
  const previous = {
    Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement,
    Node: globalThis.Node,
  };
  Object.assign(globalThis, { Element: FakeElement, HTMLElement: FakeHTMLElement, Node: FakeElement });
  try {
    const doc = new FakeDocument();
    const hidden = element("assay-dialog", { role: "dialog", hidden: "" });
    const closed = element("", { role: "alertdialog", "data-closed": "" });
    doc.body.appendChild(hidden);
    doc.body.appendChild(closed);
    assert.equal(documentHasOpenOverlay(asNode(doc)), false);
    assert.equal(eventInNativeScroll(asTarget(hidden)), false);
    assert.equal(overlayGesture({ target: asTarget(hidden), overlayOpen: false }), "page");

    const open = element("assay-dialog", { role: "dialog", "data-open": "" });
    doc.body.appendChild(open);
    assert.equal(documentHasOpenOverlay(asNode(doc)), true);
    assert.equal(overlayGesture({ target: asTarget(open), overlayOpen: true }), "native");
  } finally {
    Object.assign(globalThis, previous);
  }
});

test("the operator manual plate scrolls inside its well while the page behind stays locked", () => {
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const sheet = css.slice(css.indexOf(".info-plate-scroll {"), css.indexOf(".info-plate-scroll .assay-sub {"));
  assert.match(sheet, /overflow-y:\s*auto/);
  assert.match(sheet, /overscroll-behavior:\s*contain/);
  assert.match(sheet, /touch-action:\s*pan-y/);
  assert.match(sheet, /-webkit-overflow-scrolling:\s*touch/);
  assert.match(sheet, /font-size:\s*calc\(18px \/ var\(--hp-s\)\)/);
  assert.match(css, /\.info-plate-well \{[^}]*bottom:\s*78px/);
  assert.match(css, /\.info-plate-credit \{[^}]*text-align:\s*center/);
  const header = readFileSync(new URL("../components/header-nameplate.tsx", import.meta.url), "utf8");
  assert.match(header, /if \(!infoOpen\) return;\s*pausePageScroll\(\);\s*return \(\) => resumePageScroll\(\);/);
  const source = readFileSync(new URL("../components/assay-dialog.tsx", import.meta.url), "utf8");
  assert.equal(source.includes("Built by Winged Creations"), true);
  assert.equal(source.includes("Hecho con cariño"), true);
  assert.equal(source.includes("Built by Winged Creations."), false);
  assert.equal(source.includes("Hecho con cariño."), false);
  const creditAt = source.indexOf("info-plate-credit");
  const scrollAt = source.indexOf("info-plate-scroll");
  assert.ok(creditAt > scrollAt);
  assert.equal(source.slice(scrollAt, creditAt).includes("Winged Creations"), false);
  assert.match(source, /role="dialog"/);
  assert.match(source, /plate\.addEventListener\("wheel", hold, \{ passive: false \}\)/);
  assert.match(source, /plate\.addEventListener\("touchmove", hold, \{ passive: false \}\)/);
  assert.match(source, /overflow-y-auto/);
  assert.match(source, /overscroll-contain/);
  assert.match(source, /touch-pan-y/);
  assert.equal(source.includes("assay-dialog\""), false, "the plate is not the modal class; the lock is the page-scroll pause");
  const previous = { Element: globalThis.Element, HTMLElement: globalThis.HTMLElement, Node: globalThis.Node };
  Object.assign(globalThis, { Element: FakeElement, HTMLElement: FakeHTMLElement, Node: FakeElement });
  try {
    const doc = new FakeDocument();
    const panel = element("info-plate", { role: "dialog" });
    doc.body.appendChild(panel);
    assert.equal(documentHasOpenOverlay(asNode(doc)), false);
    assert.equal(eventInNativeScroll(asTarget(panel)), true);
  } finally {
    Object.assign(globalThis, previous);
  }
});

test("a tap on the Info coin while the page is paused does not cancel the click", () => {
  resumePageScroll();
  const doc = new FakeDocument();
  const root = doc.scrollingElement;
  let scrollTop = 640;
  Object.defineProperty(root, "scrollTop", {
    configurable: true,
    get: () => scrollTop,
    set: (value: number) => {
      scrollTop = value;
    },
  });
  const listeners = new Map<string, Set<Listener>>();
  const view = {
    listeners,
    matchMedia: () => ({ matches: false }),
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    addEventListener(type: string, listener: Listener) {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener(type: string, listener: Listener) {
      listeners.get(type)?.delete(listener);
    },
  };
  const restore = installDom(doc, view);
  let prevented = 0;
  const fire = (bucket: Map<string, Set<Listener>>, type: string, event: Record<string, unknown>) => {
    for (const listener of [...(bucket.get(type) ?? [])]) listener(event);
  };
  const pointer = (type: string, target: FakeElement, x: number, y: number) => ({
    type,
    target,
    cancelable: true,
    preventDefault() {
      prevented += 1;
    },
    touches: type === "touchend" || type === "touchcancel" ? [] : [{ clientX: x, clientY: y }],
    changedTouches: [{ clientX: x, clientY: y }],
  });

  try {
    const plate = element("info-plate", { role: "dialog" });
    const coin = element("hp-coin");
    doc.body.appendChild(plate);
    doc.body.appendChild(coin);
    assert.equal(documentHasOpenOverlay(asNode(doc)), false);
    assert.equal(eventInNativeScroll(asTarget(plate)), true);
    assert.equal(eventInNativeScroll(asTarget(coin)), false);
    assert.equal(overlayGesture({ target: asTarget(coin), overlayOpen: false }), "page");

    const stop = bindPageSnap();
    pausePageScroll();
    assert.equal(scrollTop, 640);

    fire(listeners, "touchstart", pointer("touchstart", coin, 40, 40));
    fire(listeners, "touchend", pointer("touchend", coin, 40, 40));
    assert.equal(prevented, 0, "touchend must not preventDefault, or the synthetic click never fires");
    assert.equal(scrollTop, 640, "a tap while paused leaves the page where it was pinned");

    fire(listeners, "touchstart", pointer("touchstart", coin, 40, 200));
    fire(listeners, "touchmove", pointer("touchmove", coin, 40, 40));
    assert.equal(prevented, 1, "a drag while paused still cancels native scrolling");
    assert.equal(scrollTop, 640, "a drag while paused does not move the page");

    stop();
  } finally {
    restore();
    resumePageScroll();
  }
});

test("at the ends of the reading well a paused touch does not chain, and the middle still scrolls", () => {
  resumePageScroll();
  const doc = new FakeDocument();
  const root = doc.scrollingElement;
  let scrollTop = 640;
  Object.defineProperty(root, "scrollTop", {
    configurable: true,
    get: () => scrollTop,
    set: (value: number) => {
      scrollTop = value;
    },
  });
  const listeners = new Map<string, Set<Listener>>();
  const view = {
    listeners,
    matchMedia: () => ({ matches: false }),
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    getComputedStyle(node: FakeElement) {
      const scrolls = /info-plate-scroll|stack-export|drop-tray/.test(node.className);
      return { overflowY: scrolls ? "auto" : "visible" };
    },
    addEventListener(type: string, listener: Listener) {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener(type: string, listener: Listener) {
      listeners.get(type)?.delete(listener);
    },
  };
  const restore = installDom(doc, view);
  let prevented = 0;
  const fire = (bucket: Map<string, Set<Listener>>, type: string, event: Record<string, unknown>) => {
    for (const listener of [...(bucket.get(type) ?? [])]) listener(event);
  };
  const pointer = (type: string, target: FakeElement, x: number, y: number) => ({
    type,
    target,
    cancelable: true,
    preventDefault() {
      prevented += 1;
    },
    touches: type === "touchend" || type === "touchcancel" ? [] : [{ clientX: x, clientY: y }],
    changedTouches: [{ clientX: x, clientY: y }],
  });

  try {
    const plate = element("info-plate", { role: "dialog" });
    const well = element("info-plate-scroll");
    well.scrollHeight = 1000;
    well.clientHeight = 400;
    well.scrollTop = 600;
    plate.appendChild(well);
    doc.body.appendChild(plate);
    const stop = bindPageSnap();
    pausePageScroll();
    assert.equal(doc.documentElement.style.overscrollBehaviorY, "none");

    const atBottom = prevented;
    fire(listeners, "touchstart", pointer("touchstart", well, 20, 300));
    fire(listeners, "touchmove", pointer("touchmove", well, 20, 180));
    assert.equal(prevented, atBottom + 1, "an upward swipe at the bottom is cancelled");
    assert.equal(scrollTop, 640);

    well.scrollTop = 200;
    const mid = prevented;
    fire(listeners, "touchstart", pointer("touchstart", well, 20, 300));
    fire(listeners, "touchmove", pointer("touchmove", well, 20, 180));
    assert.equal(prevented, mid, "the well still scrolls while it has room");
    assert.equal(scrollTop, 640);

    well.scrollTop = 0;
    const atTop = prevented;
    fire(listeners, "touchstart", pointer("touchstart", well, 20, 80));
    fire(listeners, "touchmove", pointer("touchmove", well, 20, 200));
    assert.equal(prevented, atTop + 1, "a downward swipe at the top is cancelled");

    const tap = prevented;
    fire(listeners, "touchstart", pointer("touchstart", well, 20, 40));
    fire(listeners, "touchend", pointer("touchend", well, 20, 40));
    assert.equal(prevented, tap, "a tap is not cancelled");

    stop();
  } finally {
    restore();
    resumePageScroll();
  }
});
