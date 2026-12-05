"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  EyeIcon as Eye,
  EyeOffIcon as EyeOff,
  LoaderIcon as Loader2,
} from "@/components/auth/auth-icons";
import { AuthAlert } from "@/components/auth/auth-alert";
import { useAuth } from "@/components/auth/auth-provider";
import { GoogleAuthButton } from "@/components/auth/google-auth-button";
import {
  isValidEmail,
  OAUTH_ERROR_MESSAGES,
} from "@/lib/auth-constants";
import { passwordLength, PASSWORD_MAX_LENGTH } from "@/lib/password-rules";
import { resolveSafeNextPath, type CurrentUser } from "@/lib/auth-types";

interface SignInFormProps {
  initialAuthError?: string;
  justRegistered?: boolean;
}

interface FieldErrors {
  email?: string;
  password?: string;
}

export function SignInForm({
  initialAuthError,
  justRegistered = false,
}: SignInFormProps) {
  const router = useRouter();
  const { setAuthenticatedUser } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const oauthBanner = initialAuthError
    ? OAUTH_ERROR_MESSAGES[initialAuthError] ??
    OAUTH_ERROR_MESSAGES.OAUTH_FAILED
    : null;

  function validate(): FieldErrors {
    const errors: FieldErrors = {};
    if (!email.trim()) {
      errors.email = "Email wajib diisi.";
    } else if (!isValidEmail(email)) {
      errors.email = "Masukkan alamat email yang valid.";
    }

    if (!password) {
      errors.password = "Kata sandi wajib diisi.";
    } else if (passwordLength(password) > PASSWORD_MAX_LENGTH) {
      errors.password = `Kata sandi maksimal ${PASSWORD_MAX_LENGTH} karakter.`;
    }
    return errors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setSuccessMessage(null);

    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/auth/sign-in", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        const code: string | undefined = payload?.error?.code;
        if (code === "INVALID_CREDENTIALS" || response.status === 401) {
          setFormError(
            "Email atau kata sandi tidak sesuai. Periksa kembali kredensial Anda atau gunakan Lanjutkan dengan Google."
          );
        } else if (code === "VALIDATION_ERROR" && Array.isArray(payload?.error?.fields)) {
          const nextErrors: FieldErrors = {};
          for (const item of payload.error.fields) {
            if (item.field === "email") nextErrors.email = item.message;
            if (item.field === "password") nextErrors.password = item.message;
          }
          setFieldErrors(nextErrors);
          setFormError(payload.error.message || "Periksa kembali input Anda.");
        } else if (code === "RATE_LIMITED" || response.status === 429) {
          setFormError(
            "Terlalu banyak percobaan masuk. Silakan tunggu beberapa saat sebelum mencoba lagi."
          );
        } else if (response.status === 404) {
          setFormError(
            "Endpoint autentikasi belum aktif di server lokal. Tampilan form sudah siap dihubungkan dengan API."
          );
        } else {
          setFormError(
            payload?.error?.message ||
            "Terjadi kesalahan saat masuk. Silakan coba beberapa saat lagi."
          );
        }
        setIsSubmitting(false);
        return;
      }

      const currentUser: CurrentUser | undefined = payload?.data;
      const nextPath: string = currentUser
        ? currentUser.nextPath || resolveSafeNextPath(currentUser)
        : "/dashboard/mahasiswa";
      if (currentUser) {
        setAuthenticatedUser({ ...currentUser, nextPath });
      }
      setSuccessMessage("Berhasil masuk. Mengarahkan ke halaman tujuan...");
      router.push(nextPath);
      router.refresh();
    } catch {
      setFormError(
        "Tidak dapat terhubung ke server. Periksa koneksi internet Anda dan coba lagi."
      );
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-[22px]">
      {/* Header matching Figma 56:35 */}
      <div className="flex flex-col items-start gap-[8px]">
        <div className="inline-flex items-center rounded-full border border-[#FECACA] bg-[#FEF2F2] px-[10px] py-[4px]">
          <span className="text-[11px] font-bold leading-normal text-[#C8102E]">
            Portal Terpadu UISI
          </span>
        </div>
        <h2 className="text-[24px] font-bold leading-tight text-[#18181B]">
          Masuk ke SIYudisium
        </h2>
        <p className="text-[13px] font-normal leading-relaxed text-[#475569]">
          Masuk dengan akun UISI Anda (Mahasiswa, Verifikator, atau Admin).
        </p>
      </div>

      {/* Contextual Status / OAuth Banners */}
      {justRegistered && !formError && !successMessage ? (
        <AuthAlert variant="success" title="Pendaftaran Berhasil">
          Akun Mahasiswa Anda berhasil dibuat. Silakan masuk menggunakan email
          dan kata sandi yang baru didaftarkan.
        </AuthAlert>
      ) : null}

      {oauthBanner && !formError ? (
        <AuthAlert variant={oauthBanner.variant} title={oauthBanner.title}>
          {oauthBanner.description}
        </AuthAlert>
      ) : null}

      {formError ? <AuthAlert variant="error">{formError}</AuthAlert> : null}

      {successMessage ? (
        <AuthAlert variant="success">{successMessage}</AuthAlert>
      ) : null}

      {/* Form */}
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-[18px]">
        <div className="flex flex-col gap-[6px]">
          <label
            htmlFor="sign-in-email"
            className="text-[12px] font-semibold text-[#334155]"
          >
            Email
          </label>
          <input
            id="sign-in-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="muhammad.nadhif23@student.uisi.ac.id"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (fieldErrors.email) {
                setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }
            }}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "sign-in-email-error" : undefined}
            className={`h-[44px] w-full rounded-[8px] border bg-white px-[14px] text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:opacity-70 ${fieldErrors.email
              ? "border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/20"
              : "border-[#CBD5E1] focus:border-[#C8102E] focus:ring-[#C8102E]/20"
              }`}
          />
          {fieldErrors.email ? (
            <p
              id="sign-in-email-error"
              className="text-[12px] font-medium text-[#DC2626]"
            >
              {fieldErrors.email}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-[6px]">
          <label
            htmlFor="sign-in-password"
            className="text-[12px] font-semibold text-[#334155]"
          >
            Kata Sandi
          </label>
          <div className="relative">
            <input
              id="sign-in-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Masukkan kata sandi"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) {
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }
              }}
              disabled={isSubmitting}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={
                fieldErrors.password ? "sign-in-password-error" : undefined
              }
              className={`h-[44px] w-full rounded-[8px] border bg-white pl-[14px] pr-[44px] text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:opacity-70 ${fieldErrors.password
                ? "border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/20"
                : "border-[#CBD5E1] focus:border-[#C8102E] focus:ring-[#C8102E]/20"
                }`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              disabled={isSubmitting}
              aria-label={
                showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"
              }
              className="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#334155] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8102E]/25 disabled:pointer-events-none cursor-pointer"
            >
              {showPassword ? (
                <EyeOff className="size-4" aria-hidden="true" />
              ) : (
                <Eye className="size-4" aria-hidden="true" />
              )}
            </button>
          </div>
          {fieldErrors.password ? (
            <p
              id="sign-in-password-error"
              className="text-[12px] font-medium text-[#DC2626]"
            >
              {fieldErrors.password}
            </p>
          ) : null}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="mt-1 flex h-[46px] w-full items-center justify-center gap-2 rounded-[8px] bg-[#C8102E] px-[20px] text-[14px] font-bold text-white transition-colors hover:bg-[#A60D26] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8102E]/35 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              <span>Memproses...</span>
            </>
          ) : (
            <span>Masuk</span>
          )}
        </button>
      </form>

      {/* Divider + Google OAuth */}
      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-[#E2E8F0]" />
        <span className="text-[12px] font-medium text-[#64748B]">atau</span>
        <div className="h-px flex-1 bg-[#E2E8F0]" />
      </div>

      <GoogleAuthButton
        disabled={isSubmitting}
        onError={(message) => setFormError(message)}
      />

      {/* Sign Up Navigation (Mahasiswa only) */}
      <p className="text-center text-[13px] text-[#475569]">
        Belum punya akun Mahasiswa?{" "}
        <Link
          href="/sign-up"
          className="font-semibold text-[#C8102E] underline-offset-4 hover:underline"
        >
          Daftar sekarang
        </Link>
      </p>

      {/* Role Detection Info Box matching Figma 56:50 */}
      <div className="rounded-[8px] border border-[#FED7AA] bg-[#FFF7ED] px-[14px] py-[12px]">
        <p className="text-[11px] font-medium leading-relaxed text-[#9A3412]">
          {/* Deteksi Peran Otomatis (NFR-01): */}
          Setelah berhasil masuk, sistem
          otomatis mengarahkan Anda ke Portal Mahasiswa, Portal Verifikator
          (sesuai 6 unit), atau Dashboard Admin.
        </p>
      </div>
    </div>
  );
}
