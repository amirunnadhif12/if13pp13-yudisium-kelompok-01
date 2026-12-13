"use client";

import { useState } from "react";
import { Button as PressButton } from "@animate-ui/react/primitives/buttons/button";
import { buttonVariants } from "@/components/ui/button";
import { GoogleMark } from "./google-mark";
import { cn } from "@/lib/utils";
import { Spinner } from "@/components/ui/spinner";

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
    <PressButton
      type="button"
      tapScale={0.985}
      onClick={handleGoogleAuth}
      disabled={disabled || isRedirecting}
      aria-busy={isRedirecting}
      className={cn(buttonVariants({ variant: "outline" }), "border-border", className)}
    >
      {isRedirecting ? (
        <><Spinner aria-hidden /> Membuka Google…</>
      ) : (
        <>
          <GoogleMark className="shrink-0" />
          <span>{label}</span>
        </>
      )}
    </PressButton>
  );
}
