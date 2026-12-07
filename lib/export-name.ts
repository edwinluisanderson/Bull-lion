/** The Download list's name slot. "Bull-lion - " is locked in gold. Only the part after it is editable. */
export const EXPORT_NAME_PREFIX = "Bull-lion";
/** A spaced hyphen joins the locked prefix and the name, in the slot and in the file name. */
export const EXPORT_NAME_SEPARATOR = " - ";
/** Only the editable part counts; "Bull-lion - " does not. */
export const EXPORT_NAME_MAX = 33;

/** Characters phones and the other places a file may land refuse in a name: / \ : * ? " < > | and control codes. */
// eslint-disable-next-line no-control-regex
const FORBIDDEN = /[\\/:*?"<>|\u0000-\u001f\u007f]/g;

/** "My Stack 2026-12-04" in the local calendar day. */
export function defaultExportName(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `My Stack ${year}-${month}-${day}`;
}

/** Strip forbidden characters while typing. Spaces stay so the name can be typed; nothing is trimmed here. */
export function stripForbidden(raw: string): string {
  return raw.replace(FORBIDDEN, "").replace(/\s+/g, " ");
}

/** Typing stops at the limit. `full` is true when the text had to be cut, so the slot can pulse once. */
export function limitExportName(raw: string): { text: string; full: boolean } {
  const chars = [...stripForbidden(raw)];
  return chars.length > EXPORT_NAME_MAX
    ? { text: chars.slice(0, EXPORT_NAME_MAX).join(""), full: true }
    : { text: chars.join(""), full: false };
}

/** The final editable part. An empty name reverts to the default. */
export function finalExportName(raw: string, date: Date): string {
  const text = [...stripForbidden(raw).trim().replace(/^\.+/, "").trim()].slice(0, EXPORT_NAME_MAX).join("").trim();
  return text || defaultExportName(date);
}

/** The app adds the extension for the picked type, so the box never shows it. */
export function exportFilename(raw: string, extension: string, date: Date): string {
  return `${EXPORT_NAME_PREFIX}${EXPORT_NAME_SEPARATOR}${finalExportName(raw, date)}.${extension}`;
}
