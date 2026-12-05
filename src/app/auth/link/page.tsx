"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AuthAlert } from "@/components/auth/auth-alert";
import { EyeIcon, EyeOffIcon, LoaderIcon } from "@/components/auth/auth-icons";
import { useAuth } from "@/components/auth/auth-provider";
import { ProtectedRouteGuard } from "@/components/auth/route-guard";
import { AuthShell } from "@/components/auth/auth-shell";
import { OAUTH_ERROR_MESSAGES } from "@/lib/auth-constants";
import { resolveSafeNextPath } from "@/lib/auth-types";

function LinkGoogleContent() {
  const searchParams = useSearchParams();
  const { user, googleLinkStatus } = useAuth();
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const statusParam = searchParams.get("status");
  const authErrorParam = searchParams.get("authError");
  const oauthBanner = authErrorParam
    ? OAUTH_ERROR_MESSAGES[authErrorParam] ?? OAUTH_ERROR_MESSAGES.OAUTH_FAILED
    : null;

  const linked = statusParam === "linked" && googleLinkStatus?.googleLinked;

  const backHref = user ? user.nextPath || resolveSafeNextPath(user) : "/dashboard";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    if (!password) {
      setErrorMessage("Masukkan kata sandi akun lokal Anda untuk verifikasi.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/auth/google/link", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ password }),
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        const code: string | undefined = payload?.error?.code;
        if (code === "REAUTHENTICATION_FAILED") {
          setErrorMessage("Kata sandi yang Anda masukkan tidak sesuai.");
        } else if (code === "GOOGLE_ACCOUNT_CONFLICT") {
          setErrorMessage(
            "Akun ini sudah terhubung ke identitas Google atau konflik dengan akun lain."
          );
        } else {
          setErrorMessage(
            payload?.error?.message ||
              "Gagal memulai penautan akun Google. Silakan coba lagi."
          );
        }
        setIsSubmitting(false);
        return;
      }

      const authorizationUrl: string | undefined =
        payload?.data?.authorizationUrl;
      if (!authorizationUrl) {
        setErrorMessage("URL autentikasi Google tidak diterima dari server.");
        setIsSubmitting(false);
        return;
      }

      window.location.assign(authorizationUrl);
    } catch {
      setErrorMessage(
        "Tidak dapat terhubung ke server. Periksa koneksi Anda dan coba lagi."
      );
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-[20px]">
      <div className="flex flex-col items-start gap-[8px]">
        <div className="inline-flex items-center rounded-full border border-[#FECACA] bg-[#FEF2F2] px-[10px] py-[4px]">
          <span className="text-[11px] font-bold text-[#C8102E]">
            Keamanan Akun
          </span>
        </div>
        <h2 className="text-[24px] font-bold leading-tight text-[#18181B]">
          Tautkan Akun Google
        </h2>
        <p className="text-[13px] leading-relaxed text-[#475569]">
          Masukkan kembali kata sandi lokal Anda ({user?.email}) untuk menautkan
          login Google secara aman.
        </p>
      </div>

      {linked ? (
        <AuthAlert variant="success" title="Akun Google Berhasil Ditautkan">
          Akun Google Anda kini terhubung. Anda dapat menggunakannya untuk masuk
          di sesi berikutnya.
        </AuthAlert>
      ) : null}

      {oauthBanner && !errorMessage ? (
        <AuthAlert variant={oauthBanner.variant} title={oauthBanner.title}>
          {oauthBanner.description}
        </AuthAlert>
      ) : null}

      {errorMessage ? <AuthAlert variant="error">{errorMessage}</AuthAlert> : null}

      {!googleLinkStatus ? (
        <AuthAlert variant="info">Status penautan Google belum dapat dipastikan.</AuthAlert>
      ) : !googleLinkStatus.canLinkGoogle && !linked ? (
        <AuthAlert variant="info" title="Penautan Google Tidak Diperlukan">
          {googleLinkStatus.googleLinked
            ? "Akun ini sudah terhubung dengan Google."
            : "Akun ini belum memiliki kata sandi lokal untuk penautan."}
        </AuthAlert>
      ) : googleLinkStatus.canLinkGoogle ? (
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-[16px]">
          <div className="flex flex-col gap-[6px]">
            <label
              htmlFor="link-password"
              className="text-[12px] font-semibold text-[#334155]"
            >
              Konfirmasi Kata Sandi Lokal
            </label>
            <div className="relative">
              <input
                id="link-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Masukkan kata sandi Anda"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isSubmitting}
                className="h-[44px] w-full rounded-[8px] border border-[#CBD5E1] bg-white pl-[14px] pr-[44px] text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#C8102E] focus:outline-none focus:ring-2 focus:ring-[#C8102E]/20 disabled:opacity-70"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                disabled={isSubmitting}
                aria-label={
                  showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"
                }
                className="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-[#64748B] hover:bg-[#F1F5F9] cursor-pointer"
              >
                {showPassword ? (
                  <EyeOffIcon className="size-4" />
                ) : (
                  <EyeIcon className="size-4" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex h-[46px] w-full items-center justify-center gap-2 rounded-[8px] bg-[#C8102E] px-[20px] text-[14px] font-bold text-white transition-colors hover:bg-[#A60D26] disabled:opacity-60 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <LoaderIcon className="size-4 animate-spin" />
                <span>Memverifikasi...</span>
              </>
            ) : (
              <span>Verifikasi &amp; Lanjutkan ke Google</span>
            )}
          </button>
        </form>
      ) : null}

      <Link
        href={backHref}
        className="text-center text-[13px] font-semibold text-[#C8102E] underline-offset-4 hover:underline"
      >
        Kembali ke Portal
      </Link>
    </div>
  );
}

export default function AuthLinkPage() {
  return (
    <ProtectedRouteGuard>
      <AuthShell
        periodTitle="Penautan Akun Google"
        periodSubtitle="Penautan eksplisit menjaga peran, unit verifikator, dan profil akademik Anda tetap aman."
      >
        <Suspense fallback={<div className="py-8 text-center text-[13px] text-[#64748B]">Memuat...</div>}>
          <LinkGoogleContent />
        </Suspense>
      </AuthShell>
    </ProtectedRouteGuard>
  );
}
