"use client";

import { useState } from "react";
import { LoaderIcon } from "@/components/auth/auth-icons";
import { cn } from "@/lib/utils";

interface GoogleAuthButtonProps {
  disabled?: boolean;
  label?: string;
  onError?: (message: string) => void;
  className?: string;
}

export function GoogleAuthButton({
  disabled = false,
  label = "Lanjutkan dengan Google",
  onError,
  className,
}: GoogleAuthButtonProps) {
  const [isRedirecting, setIsRedirecting] = useState(false);

  async function handleGoogleAuth() {
    if (disabled || isRedirecting) return;
    setIsRedirecting(true);

    try {
      const response = await fetch("/api/auth/google/authorize", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        const message =
          payload?.error?.message ||
          (response.status === 404
            ? "Endpoint Google OAuth belum tersedia di lingkungan ini."
            : "Gagal memulai autentikasi Google. Silakan coba lagi.");
        onError?.(message);
        setIsRedirecting(false);
        return;
      }

      const authorizationUrl: string | undefined =
        payload?.data?.authorizationUrl;
      if (!authorizationUrl) {
        onError?.("URL autentikasi Google tidak diterima dari server.");
        setIsRedirecting(false);
        return;
      }

      window.location.assign(authorizationUrl);
    } catch {
      onError?.(
        "Tidak dapat terhubung ke layanan autentikasi Google. Periksa koneksi Anda dan coba lagi."
      );
      setIsRedirecting(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleGoogleAuth}
      disabled={disabled || isRedirecting}
      className={cn(
        "flex h-[46px] w-full items-center justify-center gap-2.5 rounded-[8px] border border-[#CBD5E1] bg-white px-4 text-[14px] font-semibold text-[#1E293B] transition-colors hover:bg-[#F8FAFC] hover:border-[#94A3B8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8102E]/25 focus-visible:border-[#C8102E] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer",
        className
      )}
    >
      {isRedirecting ? (
        <>
          <LoaderIcon className="size-4 animate-spin text-[#475569]" />
          <span>Menghubungkan ke Google...</span>
        </>
      ) : (
        <>
          <svg
            width="18"
            height="18"
            viewBox="0 0 18 18"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className="shrink-0"
          >
            <path
              d="M17.64 9.20455C17.64 8.56636 17.5827 7.95273 17.4764 7.36364H9V10.845H13.8436C13.635 11.97 13.0009 12.9232 12.0477 13.5614V15.8195H14.9564C16.6582 14.2527 17.64 11.9455 17.64 9.20455Z"
              fill="#4285F4"
            />
            <path
              d="M9 18C11.43 18 13.4673 17.1941 14.9564 15.8195L12.0477 13.5614C11.2418 14.1014 10.2109 14.4205 9 14.4205C6.65591 14.4205 4.67182 12.8373 3.96409 10.71H0.957275V13.0418C2.43818 15.9832 5.48182 18 9 18Z"
              fill="#34A853"
            />
            <path
              d="M3.96409 10.71C3.78409 10.17 3.68182 9.59318 3.68182 9C3.68182 8.40682 3.78409 7.83 3.96409 7.29V4.95818H0.957275C0.347727 6.17318 0 7.54773 0 9C0 10.4523 0.347727 11.8268 0.957275 13.0418L3.96409 10.71Z"
              fill="#FBBC05"
            />
            <path
              d="M9 3.57955C10.3214 3.57955 11.5077 4.03364 12.4405 4.92545L15.0218 2.34409C13.4632 0.891818 11.4259 0 9 0C5.48182 0 2.43818 2.01682 0.957275 4.95818L3.96409 7.29C4.67182 5.16273 6.65591 3.57955 9 3.57955Z"
              fill="#EA4335"
            />
          </svg>
          <span>{label}</span>
        </>
      )}
    </button>
  );
}
