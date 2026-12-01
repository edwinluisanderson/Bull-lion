import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { bindPageSnap } from "@/components/page-snap";
import { pausePageScroll, resumePageScroll } from "@/lib/page-scroll-lock";
import {
  advanceOwnedGlide,
  aimedSpeed,
  beginPageGesture,
  flingStop,
  notePageScroll,
  notePageTouchMove,
  noteRestStop,
  pageGestureVelocity,
  softCloseTransform,
  startOwnedGlide,
} from "@/lib/page-snap";

/**
 * The soft-close sheet is the page content, moved by the compositor while
 * scrollTop stays put. These gestures run that path the way a finger would.
 */

type Listener = (event: {
  type: string;
  target: object;
  key?: string;
  cancelable: boolean;
  preventDefault: () => void;
  touches: { clientX: number; clientY: number }[];
  changedTouches: { clientX: number; clientY: number }[];
}) => void;

type TraceEvent =
  | { event: "scroll"; value: number; transform: string }
  | { event: "transform"; value: string; scrollTop: number };

class FakeElement {
  parentElement: FakeElement | null = null;
  children: FakeElement[] = [];
  className = "";
  attrs: Record<string, string> = {};
  dataset: Record<string, string> = {};
  ownerDocument: FakeDocument | null = null;
  scrollHeight = 0;
  clientHeight = 0;
  scrollTop = 0;
  style: { transform: string } = { transform: "" };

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
  documentElement = new FakeElement();
  body = new FakeElement();
  scrollingElement: FakeElement;
  listeners = new Map<string, Set<Listener>>();

  constructor() {
    this.body.ownerDocument = this;
    this.documentElement.ownerDocument = this;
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

  querySelector(selector: string) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

function pointer(type: string, x: number, y: number, target: object) {
  const touch = { clientX: x, clientY: y };
  return {
    type,
    key: "",
    target,
    cancelable: true,
    preventDefault() {},
    touches: type === "touchend" || type === "touchcancel" ? [] : type === "touchstart" || type === "touchmove" ? [touch] : [],
    changedTouches: type === "wheel" || type === "keydown" ? [] : [touch],
  };
}

function mount(start: number) {
  resumePageScroll();
  let scrollTop = start;
  let now = 5_000;
  const frames = new Map<number, (time: number) => void>();
  let frameId = 0;
  const trace: TraceEvent[] = [];
  const doc = new FakeDocument();
  const root = doc.scrollingElement;
  const sheet = new FakeElement();
  sheet.className = "workshop";
  let transform = "";
  Object.defineProperty(sheet.style, "transform", {
    configurable: true,
    get: () => transform,
    set: (value: string) => {
      trace.push({ event: "transform", value, scrollTop });
      transform = value;
    },
  });
  doc.body.appendChild(sheet);
  const overlay = new FakeElement();
  overlay.style = { transform: "" };
  const fireScroll = () => {
    const event = {
      type: "scroll",
      target: {},
      cancelable: false,
      preventDefault() {},
      touches: [],
      changedTouches: [],
    };
    for (const listener of [...(doc.listeners.get("scroll") ?? [])]) listener(event);
  };
  let writes = 0;
  Object.defineProperty(root, "scrollTop", {
    configurable: true,
    get: () => scrollTop,
    set: (value: number) => {
      if (value === scrollTop) return;
      trace.push({ event: "scroll", value, transform });
      scrollTop = value;
      writes += 1;
      fireScroll();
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
  const timers = new Map<number, () => void>();
  let timerId = 0;
  const view = {
    visualViewport: null,
    location: { search: "" },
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
    frameId += 1;
    frames.set(frameId, callback);
    return frameId;
  }) as typeof requestAnimationFrame;
  globalThis.cancelAnimationFrame = ((id: number) => {
    frames.delete(id);
  }) as typeof cancelAnimationFrame;
  Object.assign(globalThis, {
    window: view,
    document: doc,
    Element: FakeElement,
    HTMLElement: FakeElement,
    Node: FakeElement,
  });

  const stop = bindPageSnap();
  const fire = (type: string, x: number, y: number, target: object = sheet) => {
    const event = pointer(type, x, y, target);
    if (type === "keydown") event.key = "ArrowDown";
    for (const listener of [...(listeners.get(type) ?? [])]) listener(event);
  };
  const pump = (max = 1) => {
    for (let i = 0; i < max; i += 1) {
      const batch = [...frames.entries()];
      frames.clear();
      if (batch.length === 0) break;
      now += 16;
      for (const [, callback] of batch) callback(now);
    }
  };
  const points = () => {
    const limit = root.scrollHeight - root.clientHeight;
    return [
      { at: 190, always: true, name: "melt" },
      { at: 946, always: false, name: "stack" },
      { at: 0, always: true, name: "top" },
      { at: limit, always: true, name: "bottom" },
    ];
  };

  /**
   * Finger down moves the page up. One move, long enough to be a flick,
   * then the glide is left running.
   */
  const release = (fingerDy: number) => {
    const client = 480;
    const scroll0 = scrollTop;
    now += 30;
    const t0 = now;
    fire("touchstart", 24, client);
    now += 40;
    const t1 = now;
    fire("touchmove", 24, client + fingerDy);
    const scroll1 = scrollTop;
    now += 20;
    const t2 = now;
    fire("touchend", 24, client + fingerDy);
    let gesture = beginPageGesture(t0, scroll0, client);
    gesture = notePageTouchMove(gesture, t1, client + fingerDy);
    gesture = notePageScroll(gesture, t1, scroll1);
    gesture = notePageTouchMove(gesture, t2, client + fingerDy);
    const velocity = pageGestureVelocity(gesture);
    const maxScroll = root.scrollHeight - root.clientHeight;
    const disabledStop = noteRestStop({
      y: scroll0,
      maxScroll,
      points: points(),
      disabledStop: null,
    });
    const target = flingStop({
      start: scroll0,
      released: scrollTop,
      velocity,
      maxScroll,
      points: points(),
      reduced: false,
      disabledStop,
    });
    const origin = scrollTop;
    const speed = target == null ? 0 : aimedSpeed(velocity, origin, target);
    return { origin, velocity, speed, target, maxScroll, disabledStop };
  };

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    stop();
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

  return {
    doc,
    root,
    sheet,
    overlay,
    trace,
    fire,
    pump,
    release,
    close,
    get scrollTop() {
      return scrollTop;
    },
    set scrollTop(value: number) {
      root.scrollTop = value;
    },
    get transform() {
      return transform;
    },
    get writes() {
      return writes;
    },
    scroll() {
      fireScroll();
    },
  };
}

function assertCommitted(trace: TraceEvent[], base: number, at: number) {
  let moved = false;
  let cleared = false;
  let landed = false;
  for (const event of trace) {
    if (event.event === "transform" && event.value !== "") {
      moved = true;
      assert.equal(event.scrollTop, base, "the sheet moved after scrollTop had already left the hold");
    }
    if (moved && event.event === "transform" && event.value === "") {
      assert.equal(event.scrollTop, base, "scrollTop moved before the sheet transform was cleared");
      cleared = true;
    }
    if (event.event === "scroll" && event.value === at) {
      assert.equal(event.transform, "", "scrollTop landed while the sheet was still translated");
      if (cleared) landed = true;
    }
  }
  assert.equal(moved, true, "the sheet never translated");
  assert.equal(cleared, true, "the sheet transform was never cleared");
  assert.equal(landed, true, "scrollTop was not committed after the sheet was cleared");
}

test("the soft-close offset is the sub-pixel travel from the held scrollTop", () => {
  assert.equal(softCloseTransform(320, 320), "");
  assert.equal(softCloseTransform(320, 296), "translate3d(0, 24px, 0)");
  assert.equal(softCloseTransform(320, 190.5), "translate3d(0, 129.5px, 0)");
  assert.equal(softCloseTransform(100, 130.25), "translate3d(0, -30.25px, 0)");
  assert.equal(softCloseTransform(Number.NaN, 10), "");
});

test("an active soft close translates .workshop in sub-pixels and leaves scrollTop held", () => {
  const page = mount(400);
  try {
    const flick = page.release(80);
    assert.equal(flick.target, 190);
    assert.ok(flick.origin < 400 && flick.origin > 190);
    const heldWrites = page.writes;
    let sim = startOwnedGlide(flick.origin, flick.speed, flick.target, flick.maxScroll);
    let frames = 0;
    while (frames < 24 && !sim.done && Math.abs(sim.y - Math.round(sim.y)) < 1e-6) {
      sim = advanceOwnedGlide(sim, 0.016, sim.y).state;
      frames += 1;
    }
    assert.ok(frames > 0);
    assert.ok(Math.abs(sim.y - Math.round(sim.y)) > 1e-6, `expected a fractional glide position, at ${sim.y}`);
    page.pump(frames);
    assert.equal(page.scrollTop, flick.origin, "scrollTop stays at the release position during the glide");
    assert.equal(page.writes, heldWrites, "the glide must not write scrollTop while the sheet is translating");
    assert.equal(page.transform, softCloseTransform(flick.origin, sim.y));
    assert.match(page.transform, /^translate3d\(0, -?\d+\.\d+px, 0\)$/);
    assert.equal(page.doc.documentElement.style.transform, "");
    assert.equal(page.doc.body.style.transform, "");
    const before = page.transform;
    page.scroll();
    assert.equal(page.scrollTop, flick.origin);
    assert.equal(page.transform, before, "a scroll event must not clear the sheet mid-glide");
  } finally {
    page.close();
  }
});

test("landing, the scroll edge, and an interrupt commit scrollTop and clear the sheet together", () => {
  {
    const page = mount(400);
    try {
      const flick = page.release(80);
      assert.equal(flick.target, 190);
      page.pump(900);
      assert.equal(page.scrollTop, 190);
      assert.equal(page.transform, "");
      assertCommitted(page.trace, flick.origin, 190);
      page.scrollTop = 198;
      assert.equal(page.scrollTop, 190, "the resting hold still pins after the sheet is gone");
    } finally {
      page.close();
    }
  }
  {
    const page = mount(150);
    try {
      const flick = page.release(40);
      assert.equal(flick.target, 0, "an upward flick above melt runs to the top edge");
      let sawSheet = false;
      const framesBefore = () => {
        let sim = startOwnedGlide(flick.origin, flick.speed, flick.target ?? 0, flick.maxScroll);
        let frames = 0;
        while (frames < 30 && !sim.done) {
          const next = advanceOwnedGlide(sim, 0.016, sim.y);
          if (!next.state.done) sawSheet = true;
          sim = next.state;
          frames += 1;
          if (!next.state.done && softCloseTransform(flick.origin, sim.y) !== "") return frames;
        }
        return frames;
      };
      const partial = framesBefore();
      page.pump(partial);
      assert.notEqual(page.transform, "", "the edge glide travels on the sheet before it lands");
      assert.equal(page.scrollTop, flick.origin);
      page.pump(900);
      assert.equal(page.scrollTop, 0);
      assert.equal(page.transform, "");
      assertCommitted(page.trace, flick.origin, 0);
      assert.equal(sawSheet, true);
    } finally {
      page.close();
    }
  }
  {
    const page = mount(1000);
    try {
      const flick = page.release(-40);
      assert.equal(flick.target, flick.maxScroll);
      page.pump(3);
      assert.equal(page.scrollTop, flick.origin);
      assert.notEqual(page.transform, "");
      page.pump(900);
      assert.equal(page.scrollTop, flick.maxScroll);
      assert.equal(page.transform, "");
      assertCommitted(page.trace, flick.origin, flick.maxScroll);
    } finally {
      page.close();
    }
  }
});

test("a new touch, wheel, or key commits the glide and clears the sheet with no jump", () => {
  const interrupt = (kind: "touch" | "wheel" | "key") => {
    const page = mount(400);
    try {
      const flick = page.release(80);
      let sim = startOwnedGlide(flick.origin, flick.speed, flick.target ?? 190, flick.maxScroll);
      for (let i = 0; i < 4 && !sim.done; i += 1) sim = advanceOwnedGlide(sim, 0.016, sim.y).state;
      page.pump(4);
      assert.equal(page.transform, softCloseTransform(flick.origin, sim.y));
      assert.notEqual(sim.y, Math.round(sim.y));
      assert.equal(page.scrollTop, flick.origin);
      if (kind === "touch") page.fire("touchstart", 30, 200);
      else if (kind === "wheel") page.fire("wheel", 0, 0);
      else page.fire("keydown", 0, 0);
      assert.equal(page.scrollTop, sim.y, `${kind} commit`);
      assert.equal(page.transform, "", `${kind} transform`);
      assertCommitted(page.trace, flick.origin, sim.y);
      page.pump(5);
      assert.equal(page.scrollTop, sim.y, `${kind} must not keep gliding`);
      assert.equal(page.transform, "");
    } finally {
      page.close();
    }
  };
  interrupt("touch");
  interrupt("wheel");
  interrupt("key");
});

test("opening a dialog or pausing the page commits the glide and drops the sheet", () => {
  {
    const page = mount(400);
    try {
      const flick = page.release(80);
      let sim = startOwnedGlide(flick.origin, flick.speed, flick.target ?? 190, flick.maxScroll);
      for (let i = 0; i < 4 && !sim.done; i += 1) sim = advanceOwnedGlide(sim, 0.016, sim.y).state;
      page.pump(4);
      assert.equal(page.scrollTop, flick.origin);
      assert.equal(page.transform, softCloseTransform(flick.origin, sim.y));
      page.overlay.setAttribute("data-slot", "dialog-overlay");
      page.doc.body.appendChild(page.overlay);
      page.pump(1);
      assert.equal(page.scrollTop, sim.y, "dialog commit stays on the frame already shown");
      assert.equal(page.transform, "");
      assert.equal(page.overlay.style.transform, "");
      assertCommitted(page.trace, flick.origin, sim.y);
      page.pump(8);
      assert.equal(page.scrollTop, sim.y);
      assert.equal(page.transform, "");
    } finally {
      page.close();
    }
  }
  {
    const page = mount(400);
    try {
      const flick = page.release(80);
      let sim = startOwnedGlide(flick.origin, flick.speed, flick.target ?? 190, flick.maxScroll);
      for (let i = 0; i < 4 && !sim.done; i += 1) sim = advanceOwnedGlide(sim, 0.016, sim.y).state;
      page.pump(4);
      const shown = softCloseTransform(flick.origin, sim.y);
      assert.equal(page.transform, shown);
      pausePageScroll();
      assert.equal(page.scrollTop, sim.y);
      assert.equal(page.transform, "");
      assertCommitted(page.trace, flick.origin, sim.y);
      page.scrollTop = sim.y + 24;
      assert.equal(page.scrollTop, sim.y, "a lifted board still pins the committed position");
      page.pump(4);
      assert.equal(page.transform, "");
      resumePageScroll();
      assert.equal(page.scrollTop, sim.y);
      assert.equal(page.transform, "");
    } finally {
      resumePageScroll();
      page.close();
    }
  }
});

test("unmounting PageSnap commits the glide and leaves no sheet transform", () => {
  const page = mount(400);
  try {
    const flick = page.release(80);
    let sim = startOwnedGlide(flick.origin, flick.speed, flick.target ?? 190, flick.maxScroll);
    for (let i = 0; i < 4 && !sim.done; i += 1) sim = advanceOwnedGlide(sim, 0.016, sim.y).state;
    page.pump(4);
    assert.equal(page.transform, softCloseTransform(flick.origin, sim.y));
    page.close();
    assert.equal(page.scrollTop, sim.y);
    assert.equal(page.transform, "");
    assertCommitted(page.trace, flick.origin, sim.y);
  } catch (error) {
    page.close();
    throw error;
  }
});

test("the glide sheet is .workshop and not the document scroller", () => {
  const source = readFileSync(new URL("../components/page-snap.tsx", import.meta.url), "utf8");
  const glide = readFileSync(new URL("../lib/page-snap.ts", import.meta.url), "utf8");
  assert.match(source, /querySelector\("\.workshop"\)/);
  assert.match(source, /softCloseTransform/);
  assert.match(glide, /translate3d\(0, \$\{offset\}px, 0\)/);
  assert.equal(source.includes("documentElement.style.transform"), false);
  assert.equal(source.includes("body.style.transform"), false);
});
