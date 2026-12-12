export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_TOO_SHORT_ERROR = `Kata sandi minimal ${PASSWORD_MIN_LENGTH} karakter.`;

const unsupportedSpacing = /[^\S ]|[\u0085\u200B]/u;
const emoji = /[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u20E3]/u;

export function passwordLength(value: string): number {
  return [...value].length;
}

export function hasPasswordEmoji(value: string): boolean {
  return emoji.test(value);
}

export function newPasswordError(value: string): string | undefined {
  if (!value) return "Kata sandi wajib diisi.";
  if (!value.isWellFormed()) return "Kata sandi berisi karakter yang tidak valid.";
  if (value.startsWith(" ") || value.endsWith(" ")) return "Kata sandi tidak boleh diawali atau diakhiri spasi.";
  if (unsupportedSpacing.test(value)) return "Gunakan spasi biasa di tengah kata sandi.";
  if (hasPasswordEmoji(value)) return "Kata sandi tidak boleh berisi emoji.";
  const length = passwordLength(value);
  if (length < PASSWORD_MIN_LENGTH) return PASSWORD_TOO_SHORT_ERROR;
  if (length > PASSWORD_MAX_LENGTH) return `Kata sandi maksimal ${PASSWORD_MAX_LENGTH} karakter.`;
}
