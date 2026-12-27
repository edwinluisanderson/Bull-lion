/** Settings tray casting: brushed-brass Info-panel shell with a lion cradle and a gear-coin notch. */

export const SETTINGS_ORANGE = "#FF8E25";
export const SETTINGS_PACK_ICE = "#6ebbe8";
export const SETTINGS_DELETE_RED = "#B5121B";
export const SETTINGS_ROW_W = 103.1;
export const SETTINGS_ROW_H = 88.25;
export const SETTINGS_NOTCH_R = 25.5;
export const SETTINGS_BOTTOM_R = 16;
export const SETTINGS_DOME_R = 42;
export const SETTINGS_LION_R = 46;

export type SettingsPlateBox = {
  w: number;
  h: number;
  /** Gear-coin centre, measured from the tray's left edge. */
  cx: number;
};

/** Lion cradle in the top arch, gear notch on the right shoulder, straight sides, rounded base. */
export function settingsPlateOutline({ w, h, cx }: SettingsPlateBox): string {
  const r = SETTINGS_NOTCH_R;
  const b = SETTINGS_BOTTOM_R;
  const dome = SETTINGS_DOME_R;
  const lion = Math.min(78, w * 0.22);
  const lionCx = w * 0.5;
  const lionCy = -lion + 32;
  const shoulder = 10;
  const half = Math.sqrt(Math.max(0, lion * lion - (shoulder - lionCy) * (shoulder - lionCy)));
  const lionL = lionCx - half;
  const lionR = lionCx + half;
  const left = Math.max(r + 18, Math.min(w - r - 18, cx));
  const notchL = left - r;
  const notchR = left + r;
  return [
    `M0 ${h - b}`,
    `L0 ${dome}`,
    `Q${(w * 0.18).toFixed(2)} ${shoulder} ${lionL.toFixed(2)} ${shoulder.toFixed(2)}`,
    `A${lion.toFixed(2)} ${lion.toFixed(2)} 0 0 1 ${lionR.toFixed(2)} ${shoulder.toFixed(2)}`,
    `Q${(w * 0.74).toFixed(2)} ${shoulder} ${notchL.toFixed(2)} 0`,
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
    <clipPath id="settings-clip"><path d="${d}"/></clipPath>
  </defs>
  <path d="${d}" fill="#c4923a"/>
  <g clip-path="url(#settings-clip)" fill="none" stroke-linejoin="round">
    <path d="${d}" stroke="#a87a26" stroke-width="20"/>
    <path d="${d}" stroke="#c99a3c" stroke-width="17"/>
    <path d="${d}" stroke="#ecd08a" stroke-width="13"/>
    <path d="${d}" stroke="#e0b24a" stroke-width="8"/>
    <path d="${d}" stroke="#b8862f" stroke-width="4.5"/>
    <path d="${d}" stroke="#3a2406" stroke-width="2.4"/>
  </g>
  <path d="${d}" fill="none" stroke="#2a1804" stroke-width="1.1"/>
</svg>`;
}
