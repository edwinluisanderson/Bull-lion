/** Settings tray casting: brushed-brass Info-panel shell with a gear-coin notch on the right. */

export const SETTINGS_ORANGE = "#FF8E25";
export const SETTINGS_PACK_ICE = "#6ebbe8";
export const SETTINGS_DELETE_RED = "#B5121B";
export const SETTINGS_ROW_W = 103.1;
export const SETTINGS_ROW_H = 88.25;
export const SETTINGS_NOTCH_R = 25.5;
export const SETTINGS_BOTTOM_R = 16;
export const SETTINGS_DOME_R = 42;

export type SettingsPlateBox = {
  w: number;
  h: number;
  /** Gear-coin centre, measured from the tray's left edge. */
  cx: number;
};

/** Domed brass top, gear notch on the right shoulder, straight sides, rounded base. */
export function settingsPlateOutline({ w, h, cx }: SettingsPlateBox): string {
  const r = SETTINGS_NOTCH_R;
  const b = SETTINGS_BOTTOM_R;
  const dome = SETTINGS_DOME_R;
  const left = Math.max(r + 18, Math.min(w - r - 18, cx));
  const notchL = left - r;
  const notchR = left + r;
  return [
    `M0 ${h - b}`,
    `L0 ${dome}`,
    `Q${(w * 0.18).toFixed(2)} 0 ${(w * 0.5).toFixed(2)} 0`,
    `Q${(w * 0.82).toFixed(2)} 0 ${notchL.toFixed(2)} 0`,
    `A${r} ${r} 0 0 0 ${notchR.toFixed(2)} 0`,
    `L${w} ${dome}`,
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
    <linearGradient id="settings-brass" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f3d98a"/>
      <stop offset="0.18" stop-color="#e0b24a"/>
      <stop offset="0.55" stop-color="#c4923a"/>
      <stop offset="1" stop-color="#8a5a16"/>
    </linearGradient>
    <clipPath id="settings-clip"><path d="${d}"/></clipPath>
  </defs>
  <path d="${d}" fill="url(#settings-brass)"/>
  <g clip-path="url(#settings-clip)" fill="none" stroke-linejoin="round">
    <path d="${d}" stroke="#a87a26" stroke-width="20"/>
    <path d="${d}" stroke="#c99a3c" stroke-width="16"/>
    <path d="${d}" stroke="#ecd08a" stroke-width="11"/>
    <path d="${d}" stroke="#f6e2a6" stroke-width="6"/>
    <path d="${d}" stroke="#c79736" stroke-width="3.2"/>
  </g>
  <path d="${d}" fill="none" stroke="#2a1804" stroke-width="1.1"/>
</svg>`;
}
