export type AuthAlertVariant = "error" | "warning" | "success" | "info";

export interface OAuthErrorDisplay {
  title: string;
  description: string;
  variant: AuthAlertVariant;
}

export const OAUTH_ERROR_MESSAGES: Record<string, OAuthErrorDisplay> = {
  ACCOUNT_FROZEN: {
    title: "Akses akun dinonaktifkan",
    description: "Hubungi Admin SIYudisium untuk mengaktifkan kembali akun Anda.",
    variant: "error",
  },
  ACCOUNT_LINK_REQUIRED: {
    title: "Akun Google belum ditautkan",
    description:
      "Masuk dengan email dan kata sandi terlebih dahulu. Setelah masuk, pilih Tautkan Google.",
    variant: "warning",
  },
  OAUTH_CANCELLED: {
    title: "Autentikasi Google Dibatalkan",
    description:
      "Anda membatalkan proses masuk dengan Google. Silakan klik tombol Lanjutkan dengan Google untuk mencoba lagi.",
    variant: "warning",
  },
  GOOGLE_EMAIL_UNVERIFIED: {
    title: "Email Google Belum Terverifikasi",
    description:
      "Akun Google yang dipilih belum memiliki email terverifikasi. Gunakan akun Google lain yang sudah terverifikasi.",
    variant: "error",
  },
  GOOGLE_ACCOUNT_CONFLICT: {
    title: "Akun Google Tidak Dapat Digunakan",
    description:
      "Akun Google ini sudah terhubung ke akun lain atau tidak cocok dengan email akun Anda.",
    variant: "error",
  },
  LINK_SESSION_EXPIRED: {
    title: "Sesi Penautan Kedaluwarsa",
    description:
      "Sesi penautan akun Google telah habis. Silakan masuk kembali dan ulangi proses penautan.",
    variant: "warning",
  },
  INVALID_OAUTH_STATE: {
    title: "Transaksi Autentikasi Tidak Valid",
    description:
      "Sesi autentikasi Google sudah kedaluwarsa atau berasal dari browser berbeda. Silakan mulai ulang proses masuk.",
    variant: "error",
  },
  OAUTH_FAILED: {
    title: "Autentikasi Google Gagal",
    description:
      "Terjadi kendala saat memproses autentikasi Google. Silakan coba beberapa saat lagi atau masuk dengan Email & Kata Sandi.",
    variant: "error",
  },
};

export function isValidEmail(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length < 3 || trimmed.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}
