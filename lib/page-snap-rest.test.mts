import assert from "node:assert/strict";
import test from "node:test";

import { bindPageSnap } from "@/components/page-snap";
import { pausePageScroll, resumePageScroll } from "@/lib/page-scroll-lock";

/**
 * The resting-stop state lives in the page binder, so these gestures run it
 * the way a finger would: settle, drift a pixel or two, then flick.
 */

type Listener = (event: {
  type: string;
  target: object;
  cancelable: boolean;
  preventDefault: () => void;
  touches: { clientX: number; clientY: number }[];
  changedTouches: { clientX: number; clientY: number }[];
}) => void;

class FakeElement {
  parentElement: FakeElement | null = null;
  children: FakeElement[] = [];
  className = "";
  attrs: Record<string, string> = {};
  dataset: Record<string, string> = {};
  ownerDocument: FakeDocument | null = null;
  scrollHeight = 0;
  clientHeight = 0;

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

class SnapMark extends FakeElement {
  documentY = 0;
  readScroll = () => 0;

  getBoundingClientRect() {
    const top = this.documentY - this.readScroll();
    return { top, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: top, toJSON() { return {}; } };
  }
}

class FakeDocument {
  documentElement = { style: {} as Record<string, string> };
  body = new FakeElement();
  scrollingElement: FakeElement;
  listeners = new Map<string, Set<Listener>>();

  constructor() {
    this.body.ownerDocument = this;
    this.scrollingElement = new FakeElement();
    this.scrollingElement.ownerDocument = this;
    this.scrollingElement.scrollHeight = 2000;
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

function pointer(type: string, x: number, y: number) {
  const touch = { clientX: x, clientY: y };
  return {
    type,
    target: {},
    cancelable: true,
    preventDefault() {},
    touches: type === "touchend" || type === "touchcancel" ? [] : [touch],
    changedTouches: [touch],
  };
}

function mount(start: number) {
  resumePageScroll();
  let scrollTop = start;
  let now = 5_000;
  const frames: Array<(time: number) => void> = [];
  const timers = new Map<number, () => void>();
  let timerId = 1;
  const doc = new FakeDocument();
  const root = doc.scrollingElement;
  Object.defineProperty(root, "scrollTop", {
    configurable: true,
    get: () => scrollTop,
    set: (value: number) => {
      scrollTop = value;
    },
  });
  for (const [name, at] of [
    ["melt", 190],
    ["stack", 946],
  ] as const) {
    const mark = new SnapMark();
    mark.documentY = at;
    mark.readScroll = () => scrollTop;
    mark.dataset = { snap: name };
    mark.setAttribute("data-snap", name);
    doc.body.appendChild(mark);
  }
  const listeners = new Map<string, Set<Listener>>();
  const view = {
    visualViewport: null,
    matchMedia: () => ({ matches: false }),
    setTimeout(fn: () => void) {
      timerId += 1;
      timers.set(timerId, fn);
      return timerId;
    },
    clearTimeout(id: number) {
      timers.delete(id);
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
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement,
    Node: globalThis.Node,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
  };
  const originalNow = performance.now.bind(performance);
  Object.defineProperty(performance, "now", { configurable: true, writable: true, value: () => now });
  globalThis.requestAnimationFrame = ((callback: (time: number) => void) => {
    frames.push(callback);
    return frames.length;
  }) as typeof requestAnimationFrame;
  globalThis.cancelAnimationFrame = (() => {}) as typeof cancelAnimationFrame;
  Object.assign(globalThis, {
    window: view,
    document: doc,
    Element: FakeElement,
    HTMLElement: FakeElement,
    Node: FakeElement,
  });

  const restore = () => {
    Object.defineProperty(performance, "now", { configurable: true, writable: true, value: originalNow });
    globalThis.requestAnimationFrame = previous.requestAnimationFrame;
    globalThis.cancelAnimationFrame = previous.cancelAnimationFrame;
    Object.assign(globalThis, {
      window: previous.window,
      document: previous.document,
      Element: previous.Element,
      HTMLElement: previous.HTMLElement,
      Node: previous.Node,
    });
    resumePageScroll();
  };

  try {
    const stop = bindPageSnap();
    const fire = (type: string, x: number, y: number) => {
      for (const listener of [...(listeners.get(type) ?? [])]) listener(pointer(type, x, y));
    };
    const pump = (max = 900) => {
      for (let frame = 0; frame < max && frames.length > 0; frame += 1) {
        const callback = frames.shift();
        if (!callback) break;
        now += 16;
        callback(now);
      }
    };
    return {
      get y() {
        return scrollTop;
      },
      set y(value: number) {
        scrollTop = value;
      },
      /** Finger down moves the page up. 80px in 40ms is a flick. */
      flick(dy: number, framesToRun = 900) {
        const startY = 420;
        now += 30;
        fire("touchstart", 24, startY);
        now += 40;
        fire("touchmove", 24, startY + dy);
        now += 20;
        fire("touchend", 24, startY + dy);
        pump(framesToRun);
      },
      pump,
      scroll() {
        const event = {
          type: "scroll",
          target: {},
          cancelable: false,
          preventDefault() {},
          touches: [],
          changedTouches: [],
        };
        for (const listener of [...(doc.listeners.get("scroll") ?? [])]) listener(event);
      },
      /** Page moves down by `pixels` across more than half a second. */
      slow(pixels: number) {
        const startY = 640;
        now += 30;
        fire("touchstart", 24, startY);
        now += 40;
        fire("touchmove", 24, startY - 20);
        now += 560;
        fire("touchmove", 24, startY - pixels);
        now += 40;
        fire("touchend", 24, startY - pixels);
      },
      flush() {
        const due = [...timers.values()];
        timers.clear();
        for (const fn of due) fn();
      },
      close() {
        stop();
        restore();
      },
    };
  } catch (error) {
    restore();
    throw error;
  }
}

test("a resting soft stop stays off for the next flick until the page leaves it", () => {
  {
    const page = mount(192);
    try {
      page.flick(80);
      assert.equal(page.y, 0, "an upward flick from 2px below melt must not yank back onto it");
      page.flick(-80);
      assert.equal(page.y, 190, "coasting to the top, more than 80px away, turns melt back on");
    } finally {
      page.close();
    }
  }
  {
    const page = mount(188);
    try {
      page.flick(-80);
      assert.equal(page.y, 946, "a downward flick from 2px above melt must skip it");
    } finally {
      page.close();
    }
  }
  {
    const page = mount(190);
    try {
      page.slow(40);
      page.flick(80);
      assert.equal(page.y, 0, "a slow drag within 80px keeps the resting stop off");
    } finally {
      page.close();
    }
  }
  {
    const page = mount(190);
    try {
      page.slow(90);
      page.flick(80);
      assert.equal(page.y, 190, "a slow drag past 80px into open space turns the stop back on");
    } finally {
      page.close();
    }
  }
  {
    const page = mount(190);
    try {
      page.flick(-80);
      assert.equal(page.y, 946, "the flick off melt lands on My Stack");
      page.flush();
      page.y = 948;
      page.flick(80);
      assert.equal(page.y, 190, "landing on stack turns melt back on and leaves stack off");
    } finally {
      page.close();
    }
  }
  {
    const page = mount(190);
    try {
      page.flick(-80);
      assert.equal(page.y, 946);
      page.flush();
      page.y = 944;
      page.flick(-80);
      assert.equal(page.y, 1200, "a downward flick must not yank back onto the stack just left");
    } finally {
      page.close();
    }
  }
});

test("a scroll event does not fight an active glide, and pins again once it has rested", () => {
  const page = mount(400);
  try {
    page.flick(80, 3);
    const mid = page.y;
    assert.ok(mid < 400 && mid > 190, `glide should still be on the way, at ${mid}`);
    page.y = mid + 4;
    page.scroll();
    assert.equal(page.y, mid + 4, "onScroll must not rewrite scrollTop while the glide is running");
    page.pump();
    assert.equal(page.y, 190);
    page.y = 198;
    page.scroll();
    assert.equal(page.y, 190, "after the glide, the resting hold pins the page again");
  } finally {
    page.close();
  }
});

test("a paused page still pins scroll while a glide does not", () => {
  const page = mount(220);
  try {
    pausePageScroll();
    page.y = 248;
    page.scroll();
    assert.equal(page.y, 220);
  } finally {
    resumePageScroll();
    page.close();
  }
});
