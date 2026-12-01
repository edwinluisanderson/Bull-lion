/** A pointer or touch event the reel gesture follows. Tests can send a plain object. */
export type ReelTouchPoint = { clientY: number; identifier?: number };

/**
 * A browser `TouchList` or a plain array. `TouchList` is array-like: it has
 * `length`, indexes, and `item()`, and it does not have array methods.
 */
export type ReelTouchList = {
  readonly length: number;
  readonly [index: number]: ReelTouchPoint | undefined;
  item?(index: number): ReelTouchPoint | null;
};

export type ReelPointerEvent = {
  type?: string;
  button?: number;
  pointerId?: number;
  pointerType?: string;
  clientY?: number;
  timeStamp?: number;
  cancelable?: boolean;
  preventDefault?: () => void;
  touches?: ReelTouchList;
  changedTouches?: ReelTouchList;
};

function readTouch(list: ReelTouchList, index: number): ReelTouchPoint | undefined {
  if (typeof list.item === "function") {
    const touch = list.item(index);
    return touch ?? undefined;
  }
  return list[index];
}

export type ReelPointerHost = {
  focus(options?: { preventScroll?: boolean }): void;
  blur(): void;
  getBoundingClientRect(): { top: number; height: number };
  setPointerCapture?(pointerId: number): void;
  releasePointerCapture?(pointerId: number): void;
  hasPointerCapture?(pointerId: number): boolean;
};

export type ReelPointerEngine = {
  pointerDown(y: number, time: number, localY?: number, height?: number): void;
  pointerMove(y: number, time: number): void;
  pointerUp(y?: number, time?: number): void;
};

/**
 * Follow one finger on a reel until it really lifts.
 * Chrome sends `pointercancel` when the finger crosses the reel box. The
 * finger is still down, so that event and `lostpointercapture` do not end
 * the flick. `touchmove` on the window keeps feeding the reel, and
 * A touch stays on the touch stream: Chrome's `pointerup` arrives first,
 * often with the same timestamp or a stale `clientY`, so it does not end
 * the flick. `pointerUp` runs for `touchend` / `touchcancel`, or for
 * `pointerup` when the pointer is a mouse or a pen.
 * Returns a teardown for unmount. It drops the listeners and does not
 * invent a lift.
 */
export function beginReelPointer(input: {
  event: ReelPointerEvent;
  host: ReelPointerHost;
  engine: ReelPointerEngine | null;
  add(type: string, listener: (event: ReelPointerEvent) => void, options?: { passive?: boolean }): void;
  remove(type: string, listener: (event: ReelPointerEvent) => void): void;
  onType?: (type: string) => void;
}): () => void {
  const { event, host, engine } = input;
  if (event.button !== undefined && event.button !== 0) return () => {};
  if (event.pointerId == null || event.clientY == null) return () => {};
  input.onType?.("pointerdown");
  if (event.cancelable) event.preventDefault?.();
  host.focus({ preventScroll: true });
  const bounds = host.getBoundingClientRect();
  const pointerId = event.pointerId;
  let closed = false;
  let captureArmed = false;
  let sawTouch = false;
  let touchOwned = event.pointerType === "touch";
  let touchId: number | undefined;
  let lastSample = { y: event.clientY, t: event.timeStamp ?? 0 };

  const selectTouch = (list: ReelTouchList | undefined): ReelTouchPoint | undefined => {
    if (!list || !(list.length > 0)) return undefined;
    let identified = 0;
    let matched: ReelTouchPoint | undefined;
    let firstIdentified: ReelTouchPoint | undefined;
    let nearest: ReelTouchPoint | undefined;
    let nearestDist = Number.POSITIVE_INFINITY;
    for (let index = 0; index < list.length; index += 1) {
      const touch = readTouch(list, index);
      if (!touch || touch.identifier == null) continue;
      identified += 1;
      if (identified === 1) firstIdentified = touch;
      if (touchId != null && touch.identifier === touchId) matched = touch;
      const distance = Math.abs(touch.clientY - lastSample.y);
      if (distance < nearestDist) {
        nearest = touch;
        nearestDist = distance;
      }
    }
    if (touchId != null && identified > 0) return matched;
    if (identified === 0) return readTouch(list, 0);
    const chosen = identified === 1 ? firstIdentified : nearest;
    if (chosen?.identifier != null) touchId = chosen.identifier;
    return chosen;
  };

  const teardown = () => {
    input.remove("pointermove", onPointerMove);
    input.remove("pointerup", onPointerUp);
    input.remove("pointercancel", onPointerCancel);
    input.remove("lostpointercapture", onLost);
    input.remove("touchstart", onTouchStart);
    input.remove("touchmove", onTouchMove);
    input.remove("touchend", onTouchEnd);
    input.remove("touchcancel", onTouchEnd);
    if (host.hasPointerCapture?.(pointerId)) {
      try {
        host.releasePointerCapture?.(pointerId);
      } catch {
        /* The pointer is already gone. */
      }
    }
  };
  const cancel = () => {
    if (closed) return;
    closed = true;
    teardown();
  };
  const finish = (type: string, y: number, time: number) => {
    if (closed) return;
    closed = true;
    input.onType?.(type);
    teardown();
    engine?.pointerUp(y, time);
    host.blur();
  };
  const noteMove = (y: number, time: number, type: string) => {
    if (closed) return;
    if (!(time > lastSample.t)) return;
    if (time - lastSample.t < 2 && Math.abs(y - lastSample.y) < 2) return;
    lastSample = { y, t: time };
    input.onType?.(type);
    engine?.pointerMove(y, time);
  };
  const onPointerMove = (moveEvent: ReelPointerEvent) => {
    if (moveEvent.pointerId !== pointerId || touchOwned || sawTouch) return;
    if (moveEvent.clientY == null) return;
    if (moveEvent.cancelable) moveEvent.preventDefault?.();
    noteMove(moveEvent.clientY, moveEvent.timeStamp ?? lastSample.t, "pointermove");
  };
  const onPointerUp = (upEvent: ReelPointerEvent) => {
    if (upEvent.pointerId !== pointerId) return;
    if (touchOwned || sawTouch) return;
    finish("pointerup", upEvent.clientY ?? lastSample.y, upEvent.timeStamp ?? lastSample.t);
  };
  const onPointerCancel = (cancelEvent: ReelPointerEvent) => {
    if (cancelEvent.pointerId !== pointerId) return;
    input.onType?.("pointercancel");
  };
  const onLost = (lostEvent: ReelPointerEvent) => {
    if (lostEvent.pointerId !== pointerId || !captureArmed) return;
    input.onType?.("lostpointercapture");
  };
  const onTouchStart = (touchEvent: ReelPointerEvent) => {
    const touch = selectTouch(touchEvent.changedTouches ?? touchEvent.touches);
    if (!touch) return;
    touchOwned = true;
    sawTouch = true;
  };
  const onTouchMove = (touchEvent: ReelPointerEvent) => {
    const touch = selectTouch(touchEvent.touches);
    if (!touch) return;
    if (touchEvent.cancelable) touchEvent.preventDefault?.();
    sawTouch = true;
    touchOwned = true;
    noteMove(touch.clientY, touchEvent.timeStamp ?? lastSample.t, "touchmove");
  };
  const onTouchEnd = (touchEvent: ReelPointerEvent) => {
    const list = touchEvent.changedTouches;
    if (list && list.length > 0) {
      const touch = selectTouch(list);
      if (!touch) return;
      sawTouch = true;
      touchOwned = true;
      finish(touchEvent.type || "touchend", touch.clientY, touchEvent.timeStamp ?? lastSample.t);
      return;
    }
    finish(touchEvent.type || "touchend", lastSample.y, touchEvent.timeStamp ?? lastSample.t);
  };

  input.add("pointermove", onPointerMove);
  input.add("pointerup", onPointerUp);
  input.add("pointercancel", onPointerCancel);
  input.add("lostpointercapture", onLost);
  input.add("touchstart", onTouchStart);
  input.add("touchmove", onTouchMove, { passive: false });
  input.add("touchend", onTouchEnd);
  input.add("touchcancel", onTouchEnd);
  engine?.pointerDown(event.clientY, event.timeStamp ?? 0, event.clientY - bounds.top, bounds.height);
  try {
    host.setPointerCapture?.(pointerId);
  } catch {
    /* Capture is optional. The window listeners still follow the finger. */
  }
  captureArmed = true;
  return cancel;
}
