import { onPinchRelease } from "@/lib/pinch-zoom";

/** A pointer event the reel gesture follows. Tests can send a plain object. */
export type ReelPointerEvent = {
  type?: string;
  button?: number;
  pointerId: number;
  clientY: number;
  timeStamp: number;
  cancelable?: boolean;
  preventDefault?: () => void;
  /** Intermediate points since the last event. Absent in tests. */
  getCoalescedEvents?: () => ReelPointerEvent[];
};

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
  pointerMove(y: number, time: number, recordSample?: boolean): void;
  pointerUp(y?: number, time?: number): void;
  /**
   * The finger crossed the top or bottom of the reel window.
   * An against-drag stops on a face. Anything else is a normal release.
   */
  pointerLeave?(y: number, time: number): void;
  /** Second finger. Put the reel back. Do not fling. */
  pointerCancel?(): void;
};

/**
 * Follow one finger on a reel.
 * `lostpointercapture` during setPointerCapture is the browser handing the
 * pointer over, not the finger leaving, so it does not end the gesture.
 * A later loss or a pointercancel does end it, which keeps the reel from
 * sitting in a drag with no listeners.
 */
export function beginReelPointer(input: {
  event: ReelPointerEvent;
  host: ReelPointerHost;
  engine: ReelPointerEngine | null;
  add(type: string, listener: (event: ReelPointerEvent) => void): void;
  remove(type: string, listener: (event: ReelPointerEvent) => void): void;
  onType?: (type: string) => void;
}): void {
  const { event, host, engine } = input;
  if (event.button !== undefined && event.button !== 0) return;
  input.onType?.("pointerdown");
  if (event.cancelable) event.preventDefault?.();
  host.focus({ preventScroll: true });
  const bounds = host.getBoundingClientRect();
  const pointerId = event.pointerId;
  let closed = false;
  let captureArmed = false;
  let stopPinch = () => {};
  const endGesture = (type: string, pinch = false, upEvent?: ReelPointerEvent) => {
    if (closed) return;
    closed = true;
    stopPinch();
    input.onType?.(type);
    input.remove("pointermove", onMove);
    input.remove("pointerup", onUp);
    input.remove("pointercancel", onUp);
    input.remove("lostpointercapture", onLost);
    if (host.hasPointerCapture?.(pointerId)) {
      try {
        host.releasePointerCapture?.(pointerId);
      } catch {
        /* The pointer is already gone. */
      }
    }
    if (pinch) engine?.pointerCancel?.();
    else engine?.pointerUp(upEvent?.clientY, upEvent?.timeStamp);
    host.blur();
  };
  const onMove = (moveEvent: ReelPointerEvent) => {
    if (moveEvent.pointerId !== pointerId) return;
    input.onType?.("pointermove");
    if (moveEvent.cancelable) moveEvent.preventDefault?.();
    // Coalesced points carry the finger's own clock. The delivered event can
    // be a paint later. Both go into the sample list; the release fit uses
    // the final motion, so one short fragment cannot set the speed.
    const points = moveEvent.getCoalescedEvents?.() ?? [];
    for (const point of points) engine?.pointerMove(point.clientY, point.timeStamp);
    const last = points[points.length - 1];
    if (!last || last.timeStamp !== moveEvent.timeStamp || last.clientY !== moveEvent.clientY) {
      engine?.pointerMove(moveEvent.clientY, moveEvent.timeStamp);
    }
    const rect = host.getBoundingClientRect();
    const top = rect.top;
    const bottom = rect.top + rect.height;
    const y = moveEvent.clientY;
    if (y < top || y > bottom) {
      engine?.pointerLeave?.(y, moveEvent.timeStamp);
      endGesture(moveEvent.type || "pointerup", false, moveEvent);
    }
  };
  const onUp = (upEvent: ReelPointerEvent) => {
    if (upEvent.pointerId !== pointerId) return;
    endGesture(upEvent.type || "pointerup", false, upEvent);
  };
  const onLost = (lostEvent: ReelPointerEvent) => {
    if (lostEvent.pointerId !== pointerId) return;
    if (!captureArmed) return;
    endGesture("lostpointercapture");
  };
  input.add("pointermove", onMove);
  input.add("pointerup", onUp);
  input.add("pointercancel", onUp);
  input.add("lostpointercapture", onLost);
  stopPinch = onPinchRelease(() => endGesture("pinch", true));
  engine?.pointerDown(event.clientY, event.timeStamp, event.clientY - bounds.top, bounds.height);
  try {
    host.setPointerCapture?.(pointerId);
  } catch {
    /* Capture is optional. The window listeners still follow the finger. */
  }
  captureArmed = true;
}
