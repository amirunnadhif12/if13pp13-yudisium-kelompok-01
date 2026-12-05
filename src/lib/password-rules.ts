export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

const spacing = /[\s\u0085\u200B]/u;
const emoji = /[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u20E3]/u;

export function passwordLength(value: string): number {
  return [...value].length;
}

export function hasPasswordSpacing(value: string): boolean {
  return spacing.test(value);
}

export function hasPasswordEmoji(value: string): boolean {
  return emoji.test(value);
}

export function newPasswordError(value: string): string | undefined {
  if (!value) return "Kata sandi wajib diisi.";
  if (!value.isWellFormed()) return "Kata sandi berisi karakter yang tidak valid.";
  if (hasPasswordSpacing(value)) return "Kata sandi tidak boleh berisi spasi.";
  if (hasPasswordEmoji(value)) return "Kata sandi tidak boleh berisi emoji.";
  const length = passwordLength(value);
  if (length < PASSWORD_MIN_LENGTH) return `Kata sandi minimal ${PASSWORD_MIN_LENGTH} karakter.`;
  if (length > PASSWORD_MAX_LENGTH) return `Kata sandi maksimal ${PASSWORD_MAX_LENGTH} karakter.`;
}
