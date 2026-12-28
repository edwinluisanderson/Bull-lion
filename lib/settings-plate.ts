/** Settings tray casting: the Info plate shell mirrored so the gear coin sits in the right notch. */

import { PLAQUE_RX, PLAQUE_RY, PLAQUE_W } from "@/lib/header-plate";
import { PLATE_HEADROOM, RIM_BANDS, plateNotchPoints } from "@/lib/info-plate";

export const SETTINGS_ORANGE = "#FF8E25";
export const SETTINGS_PACK_ICE = "#6ebbe8";
export const SETTINGS_DELETE_RED = "#B5121B";
export const SETTINGS_ROW_W = 103.1;
export const SETTINGS_ROW_H = 88.25;
export const SETTINGS_NOTCH_R = 25.5;
export const SETTINGS_BOTTOM_R = 14;
export const SETTINGS_DOME_R = 42;
export const SETTINGS_LION_R = 46;

export type SettingsPlateBox = {
  w: number;
  h: number;
  /** Gear-coin centre, measured from the tray's left edge. */
  cx: number;
  /** Plaque left edge, measured from the tray's left edge. */
  plaqueLeft?: number;
  /** Plaque top edge (coin centre line), measured from the tray's top edge. */
  plaqueTop?: number;
  /** Screen pixels per plaque pixel. */
  scale?: number;
};

const n = (value: number) => value.toFixed(2);

/**
 * Info plate top, mirrored left-to-right, then placed on the plaque.
 * The Info notch lands on the gear coin; the logo notch stays the lion cradle;
 * the old gear side becomes the plain left arch.
 */
export function settingsPlateOutline({ w, h, cx, plaqueLeft, plaqueTop, scale }: SettingsPlateBox): string {
  const s = scale && scale > 0 ? scale : 1;
  const left = plaqueLeft ?? cx - (PLAQUE_W - 52) * s;
  const top = plaqueTop ?? PLATE_HEADROOM * s;
  const { info, logo, i0, i1, l0, l1 } = plateNotchPoints();
  const mx = (x: number) => left + (PLAQUE_W - x) * s;
  const my = (y: number) => top + y * s;
  const rx = PLAQUE_RX * s;
  const ry = PLAQUE_RY * s;
  const b = SETTINGS_BOTTOM_R;
  const shoulder = my(PLAQUE_RY);
  const plaqueRight = left + PLAQUE_W * s;
  const flare = Math.min(18, Math.max(8, left));
  // Mirror flips every sweep. Walking the Info top from right to left flips them again,
  // so the mirrored top keeps the Info plate's sweep flags.
  return [
    `M0 ${n(h - b)}`,
    `L0 ${n(shoulder + flare)}`,
    `Q0 ${n(shoulder)} ${n(flare)} ${n(shoulder)}`,
    `L${n(left)} ${n(shoulder)}`,
    `A${n(rx)} ${n(ry)} 0 0 1 ${n(mx(l1[0]))} ${n(my(l1[1]))}`,
    `A${n(logo.r * s)} ${n(logo.r * s)} 0 0 0 ${n(mx(l0[0]))} ${n(my(l0[1]))}`,
    `A${n(rx)} ${n(ry)} 0 0 1 ${n(mx(i1[0]))} ${n(my(i1[1]))}`,
    `A${n(info.r * s)} ${n(info.r * s)} 0 0 0 ${n(mx(i0[0]))} ${n(my(i0[1]))}`,
    `A${n(rx)} ${n(ry)} 0 0 1 ${n(plaqueRight)} ${n(shoulder)}`,
    `L${n(w - flare)} ${n(shoulder)}`,
    `Q${n(w)} ${n(shoulder)} ${n(w)} ${n(shoulder + flare)}`,
    `L${n(w)} ${n(h - b)}`,
    `A${b} ${b} 0 0 1 ${n(w - b)} ${n(h)}`,
    `L${n(b)} ${n(h)}`,
    `A${b} ${b} 0 0 1 0 ${n(h - b)}`,
    "Z",
  ].join("");
}

export function settingsPlateSvg(box: SettingsPlateBox): string {
  const d = settingsPlateOutline(box);
  const bands = RIM_BANDS;
  return `<svg class="settings-plate-art" viewBox="0 0 ${box.w} ${box.h}" width="${box.w}" height="${box.h}" aria-hidden="true" focusable="false" preserveAspectRatio="none" style="overflow:visible">
  <defs>
    <clipPath id="settings-clip"><path d="${d}"/></clipPath>
  </defs>
  <path d="${d}" fill="#d4a845"/>
  <g clip-path="url(#settings-clip)" fill="none" stroke-linejoin="round">
    ${bands.map(([sw, c]) => `<path d="${d}" stroke="${c}" stroke-width="${sw}"/>`).join("")}
  </g>
  <path d="${d}" fill="none" stroke="#2a1804" stroke-width=".9"/>
</svg>`;
}
