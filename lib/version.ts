/** Preview builds append `-r1`, `-r2`, and so on. Production releases omit that suffix. */
export const APP_VERSION = "v8.14";

/** Round shown on Vercel preview builds so the top-corner badge can be checked against this change. */
export const PREVIEW_ROUND = 13;

/** Preview badge text. Production, local, and CI keep {@link APP_VERSION}. */
export const APP_PREVIEW_VERSION = `${APP_VERSION}-${PREVIEW_ROUND}`;

/** Top-corner badge. Preview builds show the round; every other environment shows the release version. */
export function appVersionBadge(vercelEnv = process.env.NEXT_PUBLIC_VERCEL_ENV ?? ""): string {
  return vercelEnv === "preview" ? APP_PREVIEW_VERSION : APP_VERSION;
}
