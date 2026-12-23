/**
 * Optional stops must be at least this far from a stop already kept.
 * Always-stops are not dropped when a short screen packs them closer.
 */
export const SNAP_MIN_GAP_PX = 200;

/** A lift slower than this is not a fling. The page stays where the finger left it. */
export const FLING_MIN_PX_PER_SEC = 280;

/** Distance before the target where the cushion takes over from the fling. */
export const CUSHION_ZONE_PX = 60;
/** First stretch of the cushion. Ease from the fling speed down to the glide. */
export const CATCH_PX = 20;
/** Last stretch. Ease from the approach speed down to zero on the stop. */
export const SETTLE_PX = 10;
/** The page never travels faster than this, in either direction. */
export const FLING_SPEED_CAP = 1500;
/**
 * The owned glide has arrived. A device pixel can round scrollTop a full
 * pixel off a fractional stop, so the settle ends here rather than on equality.
 */
export const LAND_EPS_PX = 1;
/** A hitch longer than this is clamped so one late frame cannot jump the catch. */
export const GLIDE_MAX_FRAME_SEC = 0.032;
/** Middle of the cushion. The zone minus the catch and the settle. */
export const GLIDE_PX = CUSHION_ZONE_PX - CATCH_PX - SETTLE_PX;
/**
 * Speed at the end of the catch, in px/s.
 * A 120Hz frame is about 8ms, so this stays at or above one CSS pixel per frame.
 * The approach eases from here down to {@link GLIDE_EASE}.
 */
export const GLIDE_SPEED = 130;
/** Speed where the settle begins. The settle eases from here to zero. */
export const GLIDE_EASE = 120;

/**
 * Release speed uses the last moments of the finger, inside this window.
 * Long enough to be a real flick, short enough to ignore the slow start.
 */
export const RELEASE_SAMPLE_MS = 90;

/**
 * Always-stops closer than this are one stop for targeting and pass ticks.
 * A short screen can park the wheels and the page bottom a few pixels apart.
 */
export const COINCIDENT_STOP_PX = 8;

/** The melt plate is the only content stop that is always measured. */
export const ALWAYS_SNAP_NAMES = ["melt"] as const;

export type SnapMark = {
  at: number;
  always: boolean;
  name?: string;
};

export type SnapSettle = {
  scrollTop: number;
  maxScroll: number;
  points: readonly SnapMark[];
  reduced: boolean;
};

export type MagneticPull = {
  target: number;
  distance: number;
  strength: number;
  name: string;
};

type Stop = {
  at: number;
  name: string;
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function clampScroll(point: number, limit: number): number {
  return Math.min(limit, Math.max(0, point));
}

function smoothstep(unit: number): number {
  const u = clamp01(unit);
  return u * u * (3 - 2 * u);
}

/** Last sample that actually moved. A stationary touchend is not part of the speed. */
function movingEnd(samples: readonly { t: number; y: number }[]): number {
  let last = samples.length - 1;
  while (last > 0 && samples[last].y === samples[last - 1].y) last -= 1;
  return last;
}

/** Speed from the last moments of a drag. `y` grows as the page moves down. Too short a sample is not a fling. */
export function releaseVelocity(samples: readonly { t: number; y: number }[]): number {
  if (samples.length < 2) return 0;
  const lastIndex = movingEnd(samples);
  if (lastIndex === 0) return 0;
  const end = samples[lastIndex];
  let firstIndex = 0;
  for (let index = lastIndex; index >= 0; index -= 1) {
    firstIndex = index;
    if (end.t - samples[index].t >= RELEASE_SAMPLE_MS) break;
  }
  const dt = (end.t - samples[firstIndex].t) / 1000;
  if (!(dt >= 0.016)) return 0;
  return (end.y - samples[firstIndex].y) / dt;
}

/**
 * Finger samples. `y` is clientY, so a finger moving up is a downward fling.
 * The window is the same {@link RELEASE_SAMPLE_MS} as a scroll sample.
 */
export function touchScrollVelocity(samples: readonly { t: number; y: number }[]): number {
  return releaseVelocity(samples.map((sample) => ({ t: sample.t, y: -sample.y })));
}

export type PageGesture = {
  /** The finger is still down. A pointercancel does not clear this. */
  active: boolean;
  scrollSamples: { t: number; y: number }[];
  /** `y` is clientY. */
  touchSamples: { t: number; y: number }[];
};

const SAMPLE_KEEP_MS = 140;

function remember(samples: readonly { t: number; y: number }[], sample: { t: number; y: number }) {
  const next = [...samples, sample];
  const cutoff = sample.t - SAMPLE_KEEP_MS;
  while (next.length > 2 && next[0].t < cutoff) next.shift();
  return next;
}

function sampleTravel(samples: readonly { t: number; y: number }[]): number {
  if (samples.length < 2) return 0;
  return Math.abs(samples[samples.length - 1].y - samples[0].y);
}

export function beginPageGesture(t: number, scrollTop: number, clientY: number): PageGesture {
  return {
    active: true,
    scrollSamples: [{ t, y: scrollTop }],
    touchSamples: [{ t, y: clientY }],
  };
}

export function notePageTouchMove(gesture: PageGesture, t: number, clientY: number): PageGesture {
  if (!gesture.active) return gesture;
  return { ...gesture, touchSamples: remember(gesture.touchSamples, { t, y: clientY }) };
}

export function notePageScroll(gesture: PageGesture, t: number, scrollTop: number): PageGesture {
  if (!gesture.active) return gesture;
  return { ...gesture, scrollSamples: remember(gesture.scrollSamples, { t, y: scrollTop }) };
}

/** Chrome fires this mid-pan. The finger is still down, so the gesture stays open. */
export function notePagePointerCancel(gesture: PageGesture): PageGesture {
  return gesture;
}

/** Only the touch stream ends the gesture. pointerup and pointercancel do not. */
export function gestureLift(type: string): boolean {
  return type === "touchend" || type === "touchcancel";
}

/**
 * Where the fling starts.
 * A native jump between the last finger sample and lift would aim past the
 * next stop. The tracked position is the one the finger actually reached.
 */
export function releaseOrigin(tracked: number, scrolled: number, velocity: number): number {
  if (!Number.isFinite(tracked) || !Number.isFinite(scrolled)) return scrolled;
  const jumped = scrolled - tracked;
  if (Math.abs(jumped) > 1 && Math.sign(jumped) === Math.sign(velocity || jumped)) return tracked;
  return scrolled;
}

/**
 * Page speed at lift, from the finger.
 * `clientY` is never clamped, so a flick that pins against the bottom still
 * counts, and a short flick is not judged by a slow last scroll sample.
 * A finger that never moved (a reel, the lever) is not a fling. If the touch
 * stream was cancelled and only scroll positions remain, those are the fallback.
 */
export function pageGestureVelocity(gesture: PageGesture): number {
  const finger = sampleTravel(gesture.touchSamples) > 1 ? touchScrollVelocity(gesture.touchSamples) : 0;
  const scrolled = sampleTravel(gesture.scrollSamples) > 1 ? releaseVelocity(gesture.scrollSamples) : 0;
  return Math.abs(finger) >= Math.abs(scrolled) ? finger : scrolled;
}

export type FlingPlan = {
  /** Null when the page should stay exactly where the finger lifted. */
  target: number | null;
};

export type StopCluster = { from: number; to: number };

/** Stops a few pixels apart are one cluster. The pair is not two targets. */
export function clusterStops(stops: readonly number[], gap = COINCIDENT_STOP_PX): StopCluster[] {
  const sorted = [...stops].filter((at) => Number.isFinite(at)).sort((a, b) => a - b);
  const clusters: StopCluster[] = [];
  for (const at of sorted) {
    const last = clusters[clusters.length - 1];
    if (last && at - last.to <= gap) {
      last.to = at;
      continue;
    }
    clusters.push({ from: at, to: at });
  }
  return clusters;
}

/**
 * The page is still on a stop this close.
 * Address-bar chrome can shift scrollTop by a pixel or two without leaving it.
 */
export const REST_STOP_PX = 2;

/**
 * A slow drag that ends in open space must travel farther than this from the
 * resting stop before that stop turns back on. A shorter nudge leaves it off.
 */
export const REST_LEAVE_PX = 80;

/**
 * The edge of a cluster still ahead of `y`.
 * A stop ahead is never skipped. A stop the page is already on, within half a
 * pixel, is not a target. A pixel or two of chrome drift is wider than that,
 * so a stop the page has settled on is turned off until the page leaves it.
 */
export function clusterTarget(cluster: StopCluster, y: number, dir: 1 | -1): number | null {
  if (dir > 0) {
    if (cluster.from > y + 0.5) return cluster.from;
    if (cluster.to > y + 0.5) return cluster.to;
    return null;
  }
  if (cluster.to < y - 0.5) return cluster.to;
  if (cluster.from < y - 0.5) return cluster.from;
  return null;
}

/** A soft stop the page has settled on. It stays out of the next flick. */
export type DisabledStop = {
  /** Names in the cluster, so a stack that changes height still matches. */
  names: readonly string[];
  from: number;
  to: number;
};

type NamedCluster = StopCluster & { names: readonly string[] };

function stopClusters(stops: readonly Stop[]): NamedCluster[] {
  return clusterStops(stops.map((stop) => stop.at)).map((cluster) => ({
    ...cluster,
    names: stops
      .filter((stop) => stop.at >= cluster.from - 0.5 && stop.at <= cluster.to + 0.5)
      .map((stop) => stop.name),
  }));
}

function stopTokens(names: readonly string[]): Set<string> {
  const tokens = new Set<string>();
  for (const name of names) {
    for (const token of name.split("/")) {
      if (token) tokens.add(token);
    }
  }
  return tokens;
}

/** Same cluster by name, or by a span that chrome has shifted a pixel or two. */
function sameStopCluster(cluster: NamedCluster, disabled: DisabledStop): boolean {
  const live = stopTokens(cluster.names);
  for (const token of stopTokens(disabled.names)) {
    if (live.has(token)) return true;
  }
  return cluster.from <= disabled.to + REST_STOP_PX && disabled.from <= cluster.to + REST_STOP_PX;
}

function gapToCluster(y: number, cluster: { from: number; to: number }): number {
  if (y < cluster.from) return cluster.from - y;
  if (y > cluster.to) return y - cluster.to;
  return 0;
}

/**
 * A complete stop. Landing on a soft stop turns that cluster off.
 * Open space within {@link REST_LEAVE_PX} of the disabled stop leaves it off.
 * Open space farther than that, with no stop under the page, turns it back on.
 * A different stop under the page replaces it, so the previous one is on again.
 */
export function noteRestStop(input: {
  y: number;
  maxScroll: number;
  points: readonly SnapMark[];
  disabledStop: DisabledStop | null;
}): DisabledStop | null {
  const limit = Math.max(0, input.maxScroll);
  const y = clampScroll(input.y, limit);
  const clusters = stopClusters(collectStops(input.points, limit));
  let resting: NamedCluster | null = null;
  let restingGap = Infinity;
  for (const cluster of clusters) {
    const gap = gapToCluster(y, cluster);
    if (gap <= REST_STOP_PX && gap < restingGap) {
      resting = cluster;
      restingGap = gap;
    }
  }
  if (resting) return { names: resting.names, from: resting.from, to: resting.to };
  if (!input.disabledStop) return null;
  if (gapToCluster(y, input.disabledStop) > REST_LEAVE_PX) return null;
  return input.disabledStop;
}

/**
 * Next stop in the flick direction from where the gesture started.
 * A real flick that drags past that stop still lands on it.
 * A slow drag stays where the finger lifts, even if it crossed a stop.
 * A stop the page has settled on is not a target, in either direction,
 * even when scrollTop has drifted a pixel or two off it.
 */
export function flingStop(input: {
  start: number;
  released: number;
  velocity: number;
  maxScroll: number;
  points: readonly SnapMark[];
  reduced: boolean;
  disabledStop?: DisabledStop | null;
}): number | null {
  if (input.reduced || Math.abs(input.velocity) < FLING_MIN_PX_PER_SEC) return null;
  return planFling({
    scrollTop: input.start,
    velocity: input.velocity,
    maxScroll: input.maxScroll,
    points: input.points,
    reduced: false,
    disabledStop: input.disabledStop,
  }).target;
}

/**
 * Where a release is going.
 * No fling stays put. Every fling, however hard, takes the next stop in its
 * direction. Nothing is skipped. With no stop ahead, the page goes to the
 * edge it is already heading toward.
 * The choice is made once, from the release velocity, and is not revised.
 * Reduced motion never starts a glide.
 * `disabledStop`, when set, is invisible: the flick only sees the other stops.
 */
export function planFling(input: {
  scrollTop: number;
  velocity: number;
  maxScroll: number;
  points: readonly SnapMark[];
  reduced: boolean;
  disabledStop?: DisabledStop | null;
}): FlingPlan {
  const stay = { target: null };
  if (input.reduced || Math.abs(input.velocity) < FLING_MIN_PX_PER_SEC) return stay;
  const limit = Math.max(0, input.maxScroll);
  const y = clampScroll(input.scrollTop, limit);
  const dir: 1 | -1 = input.velocity > 0 ? 1 : -1;
  const clusters = stopClusters(collectStops(input.points, limit));
  const blocked = (cluster: NamedCluster) =>
    input.disabledStop != null && sameStopCluster(cluster, input.disabledStop);
  const ahead = clusters
    .filter((cluster) => !blocked(cluster))
    .map((cluster) => clusterTarget(cluster, y, dir))
    .filter((at): at is number => at != null)
    .sort((a, b) => dir * (a - b));
  if (ahead.length > 0) return { target: ahead[0] };
  const edge = dir > 0 ? limit : 0;
  if (Math.abs(y - edge) <= 0.5) return stay;
  if (clusters.some((cluster) => blocked(cluster) && gapToCluster(edge, cluster) <= REST_STOP_PX)) return stay;
  return { target: edge };
}

/**
 * Speed cap inside the cushion for a fling that is already heading toward the stop.
 * About 600px/s at 30px out, and the glide speed in the last {@link SETTLE_PX}.
 */
export function zoneEntryCap(remainingPx: number): number {
  const remaining = Math.max(0, remainingPx);
  if (remaining >= CUSHION_ZONE_PX) return FLING_SPEED_CAP;
  if (remaining <= SETTLE_PX) return GLIDE_SPEED;
  const u = (remaining - SETTLE_PX) / (CUSHION_ZONE_PX - SETTLE_PX);
  const shaped = u ** 1.065;
  return GLIDE_SPEED + (FLING_SPEED_CAP - GLIDE_SPEED) * shaped;
}

/**
 * Release speed. Never faster than {@link FLING_SPEED_CAP}.
 * Inside the cushion and heading toward the stop, the sliding cap applies.
 * Heading away keeps the full cap and the plan's next stop.
 */
export function aimedSpeed(velocity: number, scrollTop: number, target: number): number {
  const magnitude = Math.min(FLING_SPEED_CAP, Math.abs(velocity));
  let sign = Math.sign(velocity) || (target >= scrollTop ? 1 : -1);
  // The finger can drag past the stop it still owes. Come back to it
  // instead of keeping a speed that points further away.
  if ((target - scrollTop) * sign < -0.5) sign = Math.sign(target - scrollTop) || sign;
  const remaining = Math.abs(target - scrollTop);
  const toward = (target - scrollTop) * sign >= -0.5;
  if (toward && remaining < CUSHION_ZONE_PX) {
    return sign * Math.min(magnitude || FLING_MIN_PX_PER_SEC, zoneEntryCap(remaining));
  }
  return sign * (magnitude || FLING_MIN_PX_PER_SEC);
}

/**
 * Speed toward the stop, in px/s, from the distance still left.
 * Outside the cushion this is the fling speed. The catch eases that speed
 * down to {@link GLIDE_SPEED}. The approach keeps easing from there down to
 * {@link GLIDE_EASE}, so the page does not sit on a sub-pixel crawl.
 * The settle eases from {@link GLIDE_EASE} to zero. `catchFrom` is the
 * remaining distance where this ease began, so a release inside the cushion
 * is continuous there.
 */
export function cushionSpeed(remainingPx: number, flingSpeed: number, catchFrom = CUSHION_ZONE_PX): number {
  const remaining = Math.max(0, remainingPx);
  const entry = Math.max(0, flingSpeed);
  if (remaining > CUSHION_ZONE_PX) return entry;
  if (remaining <= SETTLE_PX) {
    const u = (SETTLE_PX - remaining) / SETTLE_PX;
    return GLIDE_EASE * (1 - smoothstep(u));
  }
  const catchEnd = CUSHION_ZONE_PX - CATCH_PX;
  if (remaining > catchEnd) {
    const from = Math.min(CUSHION_ZONE_PX, Math.max(remaining, catchFrom));
    const span = Math.max(0.001, from - catchEnd);
    const u = (from - remaining) / span;
    return entry + (GLIDE_SPEED - entry) * smoothstep(u);
  }
  const from = Math.min(catchEnd, Math.max(remaining, catchFrom));
  const span = Math.max(0.001, from - SETTLE_PX);
  const u = (from - remaining) / span;
  const approach = catchFrom <= catchEnd ? entry : GLIDE_SPEED;
  return approach + (GLIDE_EASE - approach) * smoothstep(u);
}

/** A stop counts as crossed when the rounded scroll positions pass it. */
export const PASS_TOLERANCE_PX = 1;

/**
 * Stops the finger dragged across, in travel order.
 * Integer scrollTop values still count when they straddle a fractional stop.
 * A coincident cluster counts once.
 */
export function stopsPassed(from: number, to: number, stops: readonly number[]): number[] {
  if (!(Math.abs(to - from) > 0.01)) return [];
  const dir = to >= from ? 1 : -1;
  const hits: number[] = [];
  for (const cluster of clusterStops(stops)) {
    const edge = dir > 0 ? cluster.from : cluster.to;
    const before = Math.round(from);
    const after = Math.round(to);
    const at = Math.round(edge);
    const rounded = dir > 0 ? before < at && after >= at : before > at && after <= at;
    const spanned =
      dir > 0
        ? from < edge && to >= edge - PASS_TOLERANCE_PX
        : from > edge && to <= edge + PASS_TOLERANCE_PX;
    if (rounded || spanned) hits.push(edge);
  }
  return hits.sort((a, b) => dir * (a - b));
}

/**
 * Pass ticks for a drag. A stop the page is leaving is not a pass: landing
 * already cued it, and integer `scrollTop` can sit a pixel off that stop so
 * the first departure sample would otherwise look like a crossing.
 */
export function stopsPassedLeaving(
  from: number,
  to: number,
  stops: readonly number[],
  restAt: number | null,
): number[] {
  const passed = stopsPassed(from, to, stops);
  if (restAt == null || !Number.isFinite(restAt)) return passed;
  return passed.filter((stop) => Math.abs(stop - restAt) > REST_STOP_PX);
}

/**
 * Drag-pass ticks use only the active stops that sit inside the page.
 * The natural top, the bottom edge, and marks such as the wheel window do not.
 */
export function passStopPositions(points: readonly SnapMark[], maxScroll: number): number[] {
  const limit = Math.max(0, maxScroll);
  return collectStops(points, limit)
    .map((stop) => stop.at)
    .filter((at) => at > PASS_TOLERANCE_PX && at < limit - PASS_TOLERANCE_PX);
}

/** A finish on the natural top is an edge, not a stop, so it does not land. */
export function landsOnStop(y: number, target: number): boolean {
  return target > LAND_EPS_PX && Math.abs(y - target) <= LAND_EPS_PX;
}

/** How far the finger must travel before the gesture is vertical, horizontal, or a pull. */
export const PAGE_GESTURE_SLOP_PX = 8;

/**
 * Whether this touch should move the page itself.
 * Pull-to-refresh (already at the top, finger moving down), a horizontal
 * swipe, reduced motion, and controls that drag on their own stay native.
 */
export function pageOwnsTouch(input: {
  reduced: boolean;
  interactive: boolean;
  scrollTop: number;
  originX: number;
  originY: number;
  x: number;
  y: number;
}): boolean {
  if (input.reduced || input.interactive) return false;
  const dx = input.x - input.originX;
  const dy = input.y - input.originY;
  if (Math.hypot(dx, dy) < PAGE_GESTURE_SLOP_PX) return false;
  if (Math.abs(dx) > Math.abs(dy)) return false;
  if (input.scrollTop <= 0 && dy > 0) return false;
  return true;
}

/**
 * Dialogs scroll on their own. A touch, wheel, or key that starts inside
 * one of these stays with the browser. The backdrop is not in this list:
 * while a modal is open, events on the scrim are held so the page behind
 * the dialog stays where it is.
 */
export const NATIVE_SCROLL_SELECTOR = [
  '[role="dialog"]',
  '[role="alertdialog"]',
  '[data-slot="dialog-content"]',
  ".assay-dialog",
].join(", ");

/**
 * A modal is covering the page. The download menu is `role="dialog"` too,
 * but it is an inline list, so it does not freeze the page around it.
 * Its own events still match {@link NATIVE_SCROLL_SELECTOR}.
 */
export const MODAL_SCROLL_SELECTOR = [
  '[role="alertdialog"]',
  '[data-slot="dialog-content"]',
  '[data-slot="dialog-overlay"]',
  ".assay-dialog",
].join(", ");

/** Closed popups that stay mounted must not keep the page locked. */
export function overlayNodeOpen(node: Element): boolean {
  if (node.closest("[hidden], [aria-hidden='true']")) return false;
  const open = node.getAttribute("data-open");
  if (open === "false") return false;
  if (node.hasAttribute("data-closed") && open !== "true") return false;
  return true;
}

export function eventElement(target: EventTarget | null): Element | null {
  if (typeof Element === "undefined") return null;
  if (target instanceof Element) return target;
  if (typeof Node !== "undefined" && target instanceof Node) return target.parentElement;
  return null;
}

/** The event target is inside an open dialog, overlay, or manual. */
export function eventInNativeScroll(target: EventTarget | null): boolean {
  const element = eventElement(target);
  if (!element) return false;
  const host = element.closest(NATIVE_SCROLL_SELECTOR);
  return host != null && overlayNodeOpen(host);
}

/** An open modal is on screen, so the page behind it has to stay put. */
export function documentHasOpenOverlay(doc: ParentNode): boolean {
  if (typeof doc.querySelectorAll !== "function") return false;
  for (const node of doc.querySelectorAll(MODAL_SCROLL_SELECTOR)) {
    if (node instanceof Element && overlayNodeOpen(node)) return true;
  }
  return false;
}

/**
 * `native` — inside an open dialog. Leave the event alone and do not write scrollTop.
 * `hold` — a modal is open and this event would move the page behind it.
 * `page` — PageSnap may handle the gesture.
 */
export type OverlayClaim = "native" | "hold" | "page";

export function overlayGesture(input: { target: EventTarget | null; overlayOpen: boolean }): OverlayClaim {
  if (eventInNativeScroll(input.target)) return "native";
  if (input.overlayOpen) return "hold";
  return "page";
}

export type OwnedGlide = {
  y: number;
  /** Release speed. Kept for the free stretch; the catch does not speed back up to it. */
  speed: number;
  /** Speed locked on the frame the cushion is entered. */
  entrySpeed: number | null;
  dir: 1 | -1;
  /** Chosen once at release. A later sample must not replace it. */
  target: number;
  catchFrom: number;
  done: boolean;
  /** Commanded speed of the latest slice, for the catch continuity check. */
  pace: number;
  /** Set when the settle phase begins. The phase runs to the target on its own clock. */
  settleFrom: number | null;
  settleTotal: number;
  settleElapsed: number;
  /** Bottom edge. Touching it, or the top, ends the glide and holds there. */
  maxScroll: number;
};

export function startOwnedGlide(
  y: number,
  velocity: number,
  target: number,
  maxScroll = Number.POSITIVE_INFINITY,
): OwnedGlide {
  const aimed = aimedSpeed(velocity, y, target);
  const remaining = Math.abs(target - y);
  const inside = remaining <= CUSHION_ZONE_PX && (target - y) * aimed >= -0.5;
  const speed = Math.abs(aimed);
  return {
    y,
    speed,
    entrySpeed: inside ? speed : null,
    dir: target >= y ? 1 : -1,
    target,
    catchFrom: inside ? remaining : CUSHION_ZONE_PX,
    done: false,
    pace: speed,
    settleFrom: null,
    settleTotal: 0,
    settleElapsed: 0,
    maxScroll,
  };
}

function edgeHit(from: number, to: number, maxScroll: number): number | null {
  if (from > 0 && to <= 0) return 0;
  if (Number.isFinite(maxScroll) && from < maxScroll && to >= maxScroll) return maxScroll;
  return null;
}

function settleEase(unit: number): number {
  const t = clamp01(unit);
  // Quadratic. A cubic tail over the last 10px stayed under half a pixel per
  // frame on a 120Hz screen. This still starts at the approach speed and is done sooner.
  return 1 - (1 - t) ** 2;
}

function sliceSpeed(state: OwnedGlide, remaining: number): number {
  if (remaining > CUSHION_ZONE_PX) return state.speed;
  return cushionSpeed(remaining, state.entrySpeed ?? state.speed, state.catchFrom);
}

/**
 * One owned frame. Full release speed until the cushion, then catch, glide, and settle.
 * The plan's target stays put. `observed` is the scroller's scrollTop and may be an
 * integer a pixel off the stop; it does not move `y` or end the glide.
 * Landing is the settle finishing, once, within {@link LAND_EPS_PX} of the target.
 * A long frame is clamped, then the catch is integrated in short slices so the
 * speed on entry is the speed of the slice that reached the zone.
 */
export function advanceOwnedGlide(
  state: OwnedGlide,
  dt: number,
  observed: number,
): { state: OwnedGlide; landed: boolean } {
  void observed;
  if (state.done) return { state, landed: false };
  const stepDt = Math.min(GLIDE_MAX_FRAME_SEC, Math.max(0, dt));
  if (Math.abs(state.target - state.y) <= LAND_EPS_PX) {
    return { state: { ...state, y: state.target, done: true, pace: 0 }, landed: true };
  }
  let y = state.y;
  let entrySpeed = state.entrySpeed;
  let catchFrom = state.catchFrom;
  let pace = state.pace;
  let settleFrom = state.settleFrom;
  let settleTotal = state.settleTotal;
  let settleElapsed = state.settleElapsed;
  let left = stepDt;
  const slice = 0.004;
  const finishAt = (at: number, landed: boolean) => ({
    state: {
      ...state,
      y: at,
      entrySpeed,
      catchFrom,
      done: true,
      pace: 0,
      settleFrom,
      settleTotal,
      settleElapsed: settleTotal,
    },
    landed,
  });
  const finish = () => finishAt(state.target, landsOnStop(state.target, state.target));
  const holdEdge = (from: number, to: number) => {
    const edge = edgeHit(from, to, state.maxScroll);
    if (edge == null) return null;
    return finishAt(edge, landsOnStop(edge, state.target));
  };
  while (left > 1e-6) {
    const remaining = Math.abs(state.target - y);
    if (remaining <= LAND_EPS_PX) return finish();
    if (settleFrom != null || remaining <= SETTLE_PX) {
      if (settleFrom == null) {
        settleFrom = y;
        settleTotal = Math.max(0.05, (2 * remaining) / GLIDE_EASE);
        settleElapsed = 0;
      }
      const step = Math.min(left, slice);
      settleElapsed += step;
      const u = settleTotal > 0 ? Math.min(1, settleElapsed / settleTotal) : 1;
      const next = settleFrom + (state.target - settleFrom) * settleEase(u);
      if (u >= 1 || Math.abs(state.target - next) <= LAND_EPS_PX) return finish();
      const held = holdEdge(y, next);
      if (held) return held;
      const previous = y;
      y = next;
      pace = step > 0 ? Math.abs(y - previous) / step : 0;
      left -= step;
      continue;
    }
    const outside = remaining > CUSHION_ZONE_PX;
    const speed = outside ? state.speed : sliceSpeed({ ...state, entrySpeed, catchFrom }, remaining);
    const step = Math.min(left, slice);
    const dist = speed * step;
    if (outside && remaining - dist <= CUSHION_ZONE_PX) {
      const toZone = remaining - CUSHION_ZONE_PX;
      const boundary = y + state.dir * toZone;
      const held = holdEdge(y, boundary);
      if (held) return held;
      y = boundary;
      left -= state.speed > 0 ? toZone / state.speed : step;
      entrySpeed = state.speed;
      catchFrom = CUSHION_ZONE_PX;
      pace = state.speed;
      continue;
    }
    const next = y + state.dir * Math.min(dist, remaining);
    const crossed = (state.target - y) * (state.target - next) <= 0;
    if (crossed || Math.abs(state.target - next) <= LAND_EPS_PX) return finish();
    const held = holdEdge(y, next);
    if (held) return held;
    y = next;
    pace = speed;
    left -= step;
  }
  return {
    state: { ...state, y, entrySpeed, catchFrom, pace, settleFrom, settleTotal, settleElapsed },
    landed: false,
  };
}

export type PageCue = "pass" | "land";

/** A fling only lands. Dragging past a stop is the pass tick; nothing is skipped. */
export function flingCues(): PageCue[] {
  return ["land"];
}

/** One pass cue for each stop a finger drags across. A drag does not land. */
export function dragCues(passed: number): PageCue[] {
  return Array.from({ length: Math.max(0, passed) }, () => "pass" as const);
}

/**
 * Words for the optional `?magnet=1` caption.
 */
export function magnetCaption(distancePx: number, stopName: string): string {
  const distance = Math.max(0, Math.round(distancePx));
  const zone = distance <= CUSHION_ZONE_PX ? "cushion" : "free";
  return `${distance}px from ${stopName} · ${zone}`;
}

/**
 * Three stops. The melt plate, the reel name plates, then My Stack or the
 * bottom edge, whichever the finger reaches first. The page top and the wheel
 * window are not stops. A mark past `maxScroll` cannot be reached, so the
 * bottom edge stands in for My Stack, and a name-plate row past the end is left out.
 */
export function collectStops(points: readonly SnapMark[], maxScroll: number, _minGap = SNAP_MIN_GAP_PX): Stop[] {
  const limit = Math.max(0, maxScroll);
  let melt: number | null = null;
  let names: number | null = null;
  let stack: number | null = null;
  let floorAt: number | null = null;
  for (const point of points) {
    const name = point.name ?? "";
    if (name === "melt" || (point.always && name === "melt")) melt = point.at;
    if (name === "names" && Number.isFinite(point.at)) names = names == null ? point.at : Math.min(names, point.at);
    if (name === "stack") stack = point.at;
    if (name === "floor" && Number.isFinite(point.at)) floorAt = point.at;
  }
  const stops: Stop[] = [];
  const push = (at: number, name: string) => {
    const twin = stops.find((stop) => Math.abs(stop.at - at) <= 0.5);
    if (twin) {
      if (name && !twin.name.includes(name)) twin.name = twin.name ? `${name}/${twin.name}` : name;
      return;
    }
    stops.push({ at, name });
  };
  if (melt != null && Number.isFinite(melt)) push(clampScroll(melt, limit), "melt");
  if (names != null && Number.isFinite(names)) push(clampScroll(names, limit), "names");
  const stackReachable = stack != null && stack <= limit + 0.5;
  if (stackReachable && stack != null) {
    const at = clampScroll(stack, limit);
    push(at, Math.abs(at - limit) <= 0.5 ? "stack/bottom" : "stack");
  } else if (limit > 0 && floorAt == null) {
    push(limit, "bottom");
  }
  // Interim floor: the sound settings panel. See lib/page-floor.ts.
  if (floorAt != null && Number.isFinite(floorAt)) {
    const at = clampScroll(floorAt, limit);
    push(at, Math.abs(at - limit) <= 0.5 ? "floor/bottom" : "floor");
  }
  stops.sort((a, b) => a.at - b.at);
  return stops;
}

export function snapStops(points: readonly SnapMark[], maxScroll: number, minGap = SNAP_MIN_GAP_PX): number[] {
  return collectStops(points, maxScroll, minGap).map((stop) => stop.at);
}

/** Nearest kept stop. A tie keeps the earlier stop (the one higher on the page). */
export function nearestStop(
  scrollTop: number,
  points: readonly SnapMark[],
  maxScroll: number,
): { at: number; distance: number; name: string } {
  const limit = Math.max(0, maxScroll);
  const y = clampScroll(scrollTop, limit);
  const stops = collectStops(points, limit);
  let nearest = stops[0] ?? { at: 0, name: "top" };
  let best = Math.abs(y - nearest.at);
  for (const stop of stops) {
    const distance = Math.abs(y - stop.at);
    if (distance < best) {
      nearest = stop;
      best = distance;
    }
  }
  return { at: nearest.at, distance: best, name: nearest.name || "stop" };
}

