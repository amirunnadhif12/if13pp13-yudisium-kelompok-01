/** The version in the address changes with every photo, so a replaced photo shows up at once. */
export function userAvatarUrl(userId: string, updatedAt: Date | string | null): string | null {
  return updatedAt ? `/api/users/${encodeURIComponent(userId)}/avatar?v=${new Date(updatedAt).getTime()}` : null;
}

export const AVATAR_MAX_BYTES = 512 * 1024;
/** Avatars are cropped and re-encoded to this square size in the browser before upload. */
export const AVATAR_PIXELS = 320;
export const AVATAR_MIME_TYPES = ["image/jpeg", "image/png"] as const;
export type AvatarMimeType = (typeof AVATAR_MIME_TYPES)[number];

export interface AccountSettings {
  phone: string | null;
  /** Changes with every upload, so it doubles as the cache key of the image URL. */
  avatarUpdatedAt: string | null;
  nim: string | null;
  studyProgramCode: string | null;
}

/** Returns E.164, or null when the input is not a usable number. Local numbers are read as Indonesian. */
export function normalizePhone(value: string): string | null {
  const compact = value.trim().replace(/[\s().-]/g, "");
  if (!/^\+?[0-9]+$/.test(compact)) return null;
  const phone = compact.startsWith("+") ? compact
    : compact.startsWith("0") ? "+62" + compact.slice(1)
      : compact.startsWith("62") ? "+" + compact
        : compact.startsWith("8") ? "+62" + compact : null;
  if (!phone) return null;
  return phone.startsWith("+62")
    ? /^\+62[1-9][0-9]{7,11}$/.test(phone) ? phone : null
    : /^\+[1-9][0-9]{7,14}$/.test(phone) ? phone : null;
}
