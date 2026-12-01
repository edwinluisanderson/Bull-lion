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
 * The first finger owns the gesture. A second finger cannot steer it or
 * end it while the first finger is still down.
 * Returns a teardown for unmount. It drops the listeners and does not
 * invent a lift.
 */
export function beginReelPointer(input: {
  event: ReelPointerEvent;
  host: ReelPointerHost;
  engine: ReelPointerEngine | null;
  /** Touch identifier captured on the host before this pointerdown. */
  touchId?: number;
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
  let touchOwned = event.pointerType === "touch" || input.touchId != null;
  let touchId: number | undefined = input.touchId;
  let lastSample = { y: event.clientY, t: event.timeStamp ?? 0 };

  const containsId = (list: ReelTouchList | undefined, id: number | undefined): boolean => {
    if (!list || id == null) return false;
    for (let index = 0; index < list.length; index += 1) {
      if (readTouch(list, index)?.identifier === id) return true;
    }
    return false;
  };
  const findId = (list: ReelTouchList | undefined, id: number | undefined): ReelTouchPoint | undefined => {
    if (!list || id == null) return undefined;
    for (let index = 0; index < list.length; index += 1) {
      const touch = readTouch(list, index);
      if (touch?.identifier === id) return touch;
    }
    return undefined;
  };
  /** Nearest finger to the tracked point, optionally skipping identifiers in `skip`. */
  const pickNearest = (list: ReelTouchList | undefined, skip?: ReelTouchList): ReelTouchPoint | undefined => {
    if (!list) return undefined;
    let best: ReelTouchPoint | undefined;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let index = 0; index < list.length; index += 1) {
      const touch = readTouch(list, index);
      if (!touch) continue;
      if (touch.identifier != null && containsId(skip, touch.identifier)) continue;
      const distance = Math.abs(touch.clientY - lastSample.y);
      if (distance < bestDist) {
        best = touch;
        bestDist = distance;
      }
    }
    return best;
  };
  const claim = (touch: ReelTouchPoint | undefined) => {
    if (!touch || touchId != null) return;
    if (touch.identifier != null) touchId = touch.identifier;
    touchOwned = true;
    sawTouch = true;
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
    if (touchId != null) return;
    const touches = touchEvent.touches;
    const changed = touchEvent.changedTouches;
    // A later finger arrives in changedTouches. The finger already down is
    // the one in touches that did not just start. Never claim the new one.
    if (touches && touches.length > 1) {
      claim(pickNearest(touches, changed) ?? pickNearest(touches));
      return;
    }
    if (touches && touches.length === 1) {
      claim(readTouch(touches, 0));
      return;
    }
    if (changed && changed.length === 1) claim(readTouch(changed, 0));
  };
  const onTouchMove = (touchEvent: ReelPointerEvent) => {
    const touches = touchEvent.touches;
    if (touchId == null) claim(pickNearest(touches));
    const touch = touchId == null ? (touches ? readTouch(touches, 0) : undefined) : findId(touches, touchId);
    if (!touch) return;
    if (touchEvent.cancelable) touchEvent.preventDefault?.();
    touchOwned = true;
    sawTouch = true;
    noteMove(touch.clientY, touchEvent.timeStamp ?? lastSample.t, "touchmove");
  };
  const onTouchEnd = (touchEvent: ReelPointerEvent) => {
    const changed = touchEvent.changedTouches;
    const still = touchEvent.touches;
    if (touchId != null) {
      if (!containsId(changed, touchId)) return;
      if (containsId(still, touchId)) return;
      const lifted = findId(changed, touchId);
      finish(touchEvent.type || "touchend", lifted?.clientY ?? lastSample.y, touchEvent.timeStamp ?? lastSample.t);
      return;
    }
    if (still && still.length > 0) return;
    if (changed && changed.length > 1) return;
    const lifted = changed && changed.length === 1 ? readTouch(changed, 0) : undefined;
    finish(touchEvent.type || "touchend", lifted?.clientY ?? lastSample.y, touchEvent.timeStamp ?? lastSample.t);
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
