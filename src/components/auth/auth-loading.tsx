"use client";

import { AuthAlert } from "@/components/auth/auth-alert";
import { useAuth } from "@/components/auth/auth-provider";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export function AuthLoading({
  label = "Memeriksa sesi…",
  shape = "form",
}: {
  label?: string;
  shape?: "form" | "onboarding" | "portal";
}) {
  return (
    <div className="grid gap-6">
      <p role="status" className="text-sm text-muted-foreground">{label}</p>
      <div aria-hidden className="grid gap-4">
        <Skeleton className="h-8 w-2/3" />
        {shape === "portal" ? (
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </div>
        ) : (
          <>
            <Skeleton className="h-11" />
            <Skeleton className="h-11" />
            {shape === "onboarding" && <Skeleton className="h-11" />}
            <Skeleton className="h-11" />
          </>
        )}
      </div>
    </div>
  );
}

export function SessionUnavailable({ inline = false }: { inline?: boolean } = {}) {
  const { errorMessage, refreshUser } = useAuth();

  const content = (
    <div className="grid gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">Sesi belum dapat diperiksa</h1>
      <AuthAlert variant="error">{errorMessage ?? "Layanan masuk sedang tidak tersedia."}</AuthAlert>
      <Button onClick={() => void refreshUser()}>Coba lagi</Button>
    </div>
  );
  return inline ? content : <AuthShell>{content}</AuthShell>;
}
