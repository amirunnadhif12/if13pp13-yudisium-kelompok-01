"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  EyeIcon as Eye,
  EyeOffIcon as EyeOff,
  LoaderIcon as Loader2,
} from "@/components/auth/auth-icons";
import { AuthAlert } from "@/components/auth/auth-alert";
import { GoogleAuthButton } from "@/components/auth/google-auth-button";
import { isValidEmail } from "@/lib/auth-constants";
import {
  hasPasswordEmoji,
  hasPasswordSpacing,
  newPasswordError,
  PASSWORD_MIN_LENGTH,
} from "@/lib/password-rules";

interface FieldErrors {
  name?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
}

const passwordStrengthStates = [
  { label: "", color: "text-[#64748B]" },
  { label: "Weak", color: "text-[#B91C1C]" },
  { label: "Medium", color: "text-[#92400E]" },
  { label: "Strong", color: "text-[#15803D]" },
];

function passwordStrengthLevel(password: string): number {
  if (!password) return 0;

  const characters = [...password].filter((character) => !hasPasswordSpacing(character) && !hasPasswordEmoji(character));
  const sample = characters.join("");
  const groups = [/\p{Lu}/u, /\p{Ll}/u, /\p{Nd}/u, /[\p{P}\p{S}]/u];
  const diversity = groups.filter((group) => group.test(sample)).length;

  if ((diversity === 4 && characters.length >= 8) || (diversity === 3 && characters.length >= 12)) return 3;
  return diversity >= 2 ? 2 : 1;
}

export function SignUpForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showConfirmationMismatch, setShowConfirmationMismatch] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [emailAlreadyRegistered, setEmailAlreadyRegistered] = useState(false);

  const passwordError = newPasswordError(password);
  const passwordFeedback = fieldErrors.password ?? (password ? passwordError : undefined);
  const strengthLevel = passwordStrengthLevel(password);
  const strength = passwordStrengthStates[strengthLevel];
  const passwordStatus = passwordFeedback ?? (password ? "" : `Minimal ${PASSWORD_MIN_LENGTH} karakter.`);
  const confirmationMismatch = "Konfirmasi kata sandi tidak cocok.";
  const confirmationError = fieldErrors.confirmPassword ?? (
    showConfirmationMismatch && confirmPassword && confirmPassword !== password ? confirmationMismatch : undefined
  );

  useEffect(() => {
    if (!confirmPassword || confirmPassword === password) return;

    const timeout = window.setTimeout(() => setShowConfirmationMismatch(true), 500);
    return () => window.clearTimeout(timeout);
  }, [confirmPassword, password]);

  function validate(): FieldErrors {
    const errors: FieldErrors = {};
    const trimmedName = name.trim();
    if (!trimmedName) {
      errors.name = "Nama lengkap wajib diisi.";
    } else if (trimmedName.length > 120) {
      errors.name = "Nama lengkap maksimal 120 karakter.";
    }

    if (!email.trim()) {
      errors.email = "Email wajib diisi.";
    } else if (!isValidEmail(email)) {
      errors.email = "Format email tidak valid.";
    }

    if (passwordError) errors.password = passwordError;

    if (!confirmPassword) {
      errors.confirmPassword = "Konfirmasi kata sandi wajib diisi.";
    } else if (confirmPassword !== password) {
      errors.confirmPassword = confirmationMismatch;
    }

    return errors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setEmailAlreadyRegistered(false);

    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/auth/sign-up", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        const code: string | undefined = payload?.error?.code;
        if (code === "EMAIL_ALREADY_REGISTERED" || response.status === 409) {
          setEmailAlreadyRegistered(true);
          setFieldErrors((prev) => ({
            ...prev,
            email: "Email ini sudah terdaftar pada sistem.",
          }));
        } else if (
          code === "VALIDATION_ERROR" &&
          Array.isArray(payload?.error?.fields)
        ) {
          const nextErrors: FieldErrors = {};
          for (const item of payload.error.fields) {
            if (item.field === "name") nextErrors.name = item.message;
            if (item.field === "email") nextErrors.email = item.message;
            if (item.field === "password") nextErrors.password = item.message;
          }
          setFieldErrors(nextErrors);
          setFormError(payload.error.message || "Periksa kembali input Anda.");
        } else if (code === "RATE_LIMITED" || response.status === 429) {
          setFormError(
            "Terlalu banyak percobaan pendaftaran. Silakan tunggu beberapa saat."
          );
        } else if (response.status === 404) {
          setFormError(
            "Endpoint pendaftaran belum aktif di server lokal. Tampilan form sudah siap dihubungkan dengan API."
          );
        } else {
          setFormError(
            payload?.error?.message ||
              "Gagal membuat akun. Silakan coba beberapa saat lagi."
          );
        }
        setIsSubmitting(false);
        return;
      }

      router.push("/sign-in?registered=1");
    } catch {
      setFormError(
        "Tidak dapat terhubung ke server. Periksa koneksi internet Anda dan coba lagi."
      );
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-[20px]">
      {/* Header */}
      <div className="flex flex-col items-start gap-[8px]">
        <div className="inline-flex items-center rounded-full border border-[#FECACA] bg-[#FEF2F2] px-[10px] py-[4px]">
          <span className="text-[11px] font-bold leading-normal text-[#C8102E]">
            Pendaftaran Khusus Mahasiswa
          </span>
        </div>
        <h2 className="text-[24px] font-bold leading-tight text-[#18181B]">
          Daftar Akun Mahasiswa
        </h2>
        <p className="text-[13px] font-normal leading-relaxed text-[#475569]">
          Buat akun Mahasiswa untuk mengajukan berkas yudisium &amp; wisuda.
          Akun Verifikator dan Admin disediakan langsung oleh pihak kampus.
        </p>
      </div>

      {/* Email Already Registered Banner */}
      {emailAlreadyRegistered ? (
        <AuthAlert variant="warning" title="Email Sudah Digunakan">
          Alamat email tersebut sudah terdaftar di SIYudisium. Silakan{" "}
          <Link
            href="/sign-in"
            className="font-bold underline underline-offset-2"
          >
            masuk ke akun Anda
          </Link>{" "}
          atau gunakan alamat email lain.
        </AuthAlert>
      ) : null}

      {formError ? <AuthAlert variant="error">{formError}</AuthAlert> : null}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex flex-col gap-[16px]"
      >
        {/* Nama Lengkap */}
        <div className="flex flex-col gap-[6px]">
          <label
            htmlFor="sign-up-name"
            className="text-[12px] font-semibold text-[#334155]"
          >
            Nama Lengkap
          </label>
          <input
            id="sign-up-name"
            name="name"
            type="text"
            autoComplete="name"
            placeholder="Muhammad Amirun Nadhif"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (fieldErrors.name) {
                setFieldErrors((prev) => ({ ...prev, name: undefined }));
              }
            }}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? "sign-up-name-error" : undefined}
            className={`h-[44px] w-full rounded-[8px] border bg-white px-[14px] text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:opacity-70 ${
              fieldErrors.name
                ? "border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/20"
                : "border-[#CBD5E1] focus:border-[#C8102E] focus:ring-[#C8102E]/20"
            }`}
          />
          {fieldErrors.name ? (
            <p
              id="sign-up-name-error"
              className="text-[12px] font-medium text-[#DC2626]"
            >
              {fieldErrors.name}
            </p>
          ) : null}
        </div>

        {/* Email */}
        <div className="flex flex-col gap-[6px]">
          <label
            htmlFor="sign-up-email"
            className="text-[12px] font-semibold text-[#334155]"
          >
            Email
          </label>
          <input
            id="sign-up-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="muhammad.nadhif23@student.uisi.ac.id"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setEmailAlreadyRegistered(false);
              if (fieldErrors.email) {
                setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }
            }}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={
              fieldErrors.email ? "sign-up-email-error" : undefined
            }
            className={`h-[44px] w-full rounded-[8px] border bg-white px-[14px] text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:opacity-70 ${
              fieldErrors.email
                ? "border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/20"
                : "border-[#CBD5E1] focus:border-[#C8102E] focus:ring-[#C8102E]/20"
            }`}
          />
          {fieldErrors.email ? (
            <p
              id="sign-up-email-error"
              className="text-[12px] font-medium text-[#DC2626]"
            >
              {fieldErrors.email}
            </p>
          ) : null}
        </div>

        {/* Kata Sandi */}
        <div className="flex flex-col gap-[6px]">
          <label
            htmlFor="sign-up-password"
            className="text-[12px] font-semibold text-[#334155]"
          >
            Kata Sandi
          </label>
          <div className="relative">
            <input
              id="sign-up-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setShowConfirmationMismatch(false);
                if (fieldErrors.password || fieldErrors.confirmPassword) {
                  setFieldErrors((prev) => ({ ...prev, password: undefined, confirmPassword: undefined }));
                }
              }}
              disabled={isSubmitting}
              aria-invalid={Boolean(passwordFeedback)}
              aria-describedby="sign-up-password-status"
              className={`h-[44px] w-full rounded-[8px] border bg-white pl-[14px] pr-[44px] text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:opacity-70 ${
                passwordFeedback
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
          <div
            role="meter"
            aria-label="Perkiraan kekuatan kata sandi"
            aria-valuemin={0}
            aria-valuemax={3}
            aria-valuenow={strengthLevel}
            aria-valuetext={strength.label || "Belum diisi"}
            className={`h-1.5 overflow-hidden rounded-full bg-[#E2E8F0] ${strength.color}`}
          >
            <div
              aria-hidden="true"
              className="h-full rounded-full bg-current motion-safe:transition-[width,color] motion-safe:duration-150"
              style={{ width: `${(strengthLevel / 3) * 100}%` }}
            />
          </div>
          <div className="flex min-h-4 items-baseline justify-between gap-3 text-[11px] font-medium">
            <p
              id="sign-up-password-status"
              aria-live="polite"
              className={passwordFeedback ? "text-[#B91C1C]" : "text-[#64748B]"}
            >
              {passwordStatus}
            </p>
            <span aria-live="polite" className={`shrink-0 ${strength.color}`}>
              {strength.label ? <><span className="sr-only">Kekuatan kata sandi: </span>{strength.label}</> : null}
            </span>
          </div>
        </div>

        {/* Konfirmasi Kata Sandi */}
        <div className="flex flex-col gap-[6px]">
          <label
            htmlFor="sign-up-confirm-password"
            className="text-[12px] font-semibold text-[#334155]"
          >
            Konfirmasi Kata Sandi
          </label>
          <div className="relative">
            <input
              id="sign-up-confirm-password"
              name="confirmPassword"
              type={showConfirmPassword ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Ulangi kata sandi"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                setShowConfirmationMismatch(false);
                if (fieldErrors.confirmPassword) {
                  setFieldErrors((prev) => ({
                    ...prev,
                    confirmPassword: undefined,
                  }));
                }
              }}
              onBlur={() => setShowConfirmationMismatch(true)}
              disabled={isSubmitting}
              aria-invalid={Boolean(confirmationError)}
              aria-describedby="sign-up-confirm-password-error"
              className={`h-[44px] w-full rounded-[8px] border bg-white pl-[14px] pr-[44px] text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:opacity-70 ${
                confirmationError
                  ? "border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/20"
                  : "border-[#CBD5E1] focus:border-[#C8102E] focus:ring-[#C8102E]/20"
              }`}
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              disabled={isSubmitting}
              aria-label={
                showConfirmPassword
                  ? "Sembunyikan konfirmasi kata sandi"
                  : "Tampilkan konfirmasi kata sandi"
              }
              className="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#334155] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8102E]/25 disabled:pointer-events-none cursor-pointer"
            >
              {showConfirmPassword ? (
                <EyeOff className="size-4" aria-hidden="true" />
              ) : (
                <Eye className="size-4" aria-hidden="true" />
              )}
            </button>
          </div>
          <p id="sign-up-confirm-password-error" aria-live="polite" className="text-[12px] font-medium text-[#B91C1C] empty:absolute">
            {confirmationError}
          </p>
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="mt-1 flex h-[46px] w-full items-center justify-center gap-2 rounded-[8px] bg-[#C8102E] px-[20px] text-[14px] font-bold text-white transition-colors hover:bg-[#A60D26] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8102E]/35 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              <span>Mendaftarkan Akun...</span>
            </>
          ) : (
            <span>Daftar Akun Mahasiswa</span>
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
        label="Daftar / Lanjutkan dengan Google"
        onError={(message) => setFormError(message)}
      />

      {/* Back to Sign In */}
      <p className="text-center text-[13px] text-[#475569]">
        Sudah memiliki akun?{" "}
        <Link
          href="/sign-in"
          className="font-semibold text-[#C8102E] underline-offset-4 hover:underline"
        >
          Masuk di sini
        </Link>
      </p>
    </div>
  );
}
