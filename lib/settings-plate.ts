/** Settings tray casting: hazard-stripe frame with a gear-coin notch on the top edge. */

export const SETTINGS_ORANGE = "#FF8E25";
export const SETTINGS_PACK_ICE = "#6ebbe8";
export const SETTINGS_DELETE_RED = "#B5121B";
export const SETTINGS_ROW_W = 103.1;
export const SETTINGS_ROW_H = 88.25;
export const SETTINGS_NOTCH_R = 25.5;
export const SETTINGS_BOTTOM_R = 14;

export type SettingsPlateBox = {
  w: number;
  h: number;
  /** Gear-coin centre, measured from the tray's left edge. */
  cx: number;
};

/** Top edge with a round gear notch, straight sides, rounded base. */
export function settingsPlateOutline({ w, h, cx }: SettingsPlateBox): string {
  const r = SETTINGS_NOTCH_R;
  const b = SETTINGS_BOTTOM_R;
  const left = Math.max(r + 8, Math.min(w - r - 8, cx));
  return [
    `M0 ${h - b}`,
    `L0 0`,
    `L${(left - r).toFixed(2)} 0`,
    `A${r} ${r} 0 0 0 ${(left + r).toFixed(2)} 0`,
    `L${w} 0`,
    `L${w} ${h - b}`,
    `A${b} ${b} 0 0 1 ${w - b} ${h}`,
    `L${b} ${h}`,
    `A${b} ${b} 0 0 1 0 ${h - b}`,
    "Z",
  ].join("");
}

export function settingsPlateSvg(box: SettingsPlateBox): string {
  const d = settingsPlateOutline(box);
  return `<svg class="settings-plate-art" viewBox="0 0 ${box.w} ${box.h}" width="${box.w}" height="${box.h}" aria-hidden="true" focusable="false" preserveAspectRatio="none">
  <defs>
    <pattern id="settings-hazard" width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="18" height="18" fill="#111"/>
      <rect width="9" height="18" fill="${SETTINGS_ORANGE}"/>
    </pattern>
    <clipPath id="settings-clip"><path d="${d}"/></clipPath>
  </defs>
  <path d="${d}" fill="#1a1008"/>
  <path d="${d}" fill="none" stroke="url(#settings-hazard)" stroke-width="16" stroke-linejoin="round"/>
  <path d="${d}" fill="none" stroke="#2a1804" stroke-width="1.2"/>
</svg>`;
}
