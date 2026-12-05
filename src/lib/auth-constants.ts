export const PASSWORD_MIN_LENGTH = 15;
export const PASSWORD_MAX_LENGTH = 128;

export interface StudyProgramOption {
  code: string;
  name: string;
}

export const STUDY_PROGRAM_NAMES: Record<string, string> = {
  IF: "Informatika",
  SI: "Sistem Informasi",
  DKV: "Desain Komunikasi Visual",
  MN: "Manajemen",
  AK: "Akuntansi",
  ES: "Ekonomi Syariah",
  TK: "Teknik Kimia",
  TL: "Teknik Logistik",
  TIP: "Teknologi Industri Pertanian",
  MR: "Manajemen Rekayasa",
};

export function mapStudyProgramCodes(codes: string[]): StudyProgramOption[] {
  return codes.map((code) => ({
    code,
    name: STUDY_PROGRAM_NAMES[code] ?? code,
  }));
}

export type AuthAlertVariant = "error" | "warning" | "success" | "info";

export interface OAuthErrorDisplay {
  title: string;
  description: string;
  variant: AuthAlertVariant;
}

export const OAUTH_ERROR_MESSAGES: Record<string, OAuthErrorDisplay> = {
  ACCOUNT_LINK_REQUIRED: {
    title: "Email Sudah Terdaftar Secara Lokal",
    description:
      "Akun dengan email ini sudah terdaftar menggunakan kata sandi. Silakan masuk dengan Email & Kata Sandi terlebih dahulu, lalu tautkan akun Google melalui pengaturan akun.",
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
