"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthAlert } from "@/components/auth/auth-alert";
import { AuthField } from "@/components/auth/auth-field";
import { AuthLoading } from "@/components/auth/auth-loading";
import { useAuth } from "@/components/auth/auth-provider";
import { ProtectedRouteGuard } from "@/components/auth/route-guard";
import { WorkspaceShell } from "@/components/dashboard/workspace-shell";
import { WorkspaceButton as Button } from "@/components/dashboard/workspace-controls";
import { Skeleton } from "@/components/ui/skeleton";
import { OAUTH_ERROR_MESSAGES } from "@/lib/auth-constants";
import { resolveSafeNextPath, VERIFIER_UNIT_LABELS } from "@/lib/auth-types";
import { ADMIN_USER_ROLE_LABELS } from "@/lib/admin-users";

function LinkGoogleContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, googleLinkStatus, googleLinkCheck, retryGoogleLinkCheck, clearAuth } = useAuth();
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string>();

  const authError = searchParams.get("authError");
  const oauthBanner = authError
    ? OAUTH_ERROR_MESSAGES[authError] ?? OAUTH_ERROR_MESSAGES.OAUTH_FAILED
    : null;
  const linked = googleLinkStatus?.googleLinked === true;
  const canLink = !linked && googleLinkStatus?.canLinkGoogle === true;
  const backHref = user ? user.nextPath || resolveSafeNextPath(user) : "/dashboard";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canLink || isSubmitting) return;
    setErrorMessage(null);
    setPasswordError(undefined);

    if (!password) {
      setPasswordError("Masukkan kata sandi akun Anda.");
      event.currentTarget.querySelector("input")?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/auth/google/link", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

      if (response.status === 401) {
        clearAuth();
        router.replace("/sign-in");
        return;
      }

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        const code = payload?.error?.code;
        if (code === "REAUTHENTICATION_FAILED") {
          setPasswordError("Kata sandi tidak sesuai.");
        } else if (code === "GOOGLE_ACCOUNT_CONFLICT") {
          setErrorMessage("Akun sudah tertaut atau identitas Google digunakan oleh akun lain.");
          retryGoogleLinkCheck();
        } else {
          setErrorMessage(payload?.error?.message || "Penautan Google gagal dimulai. Coba lagi.");
        }
        setIsSubmitting(false);
        return;
      }

      const authorizationUrl: string | undefined = payload?.data?.authorizationUrl;
      if (!authorizationUrl) {
        setErrorMessage("Penautan Google gagal dimulai. Coba lagi.");
        setIsSubmitting(false);
        return;
      }

      window.location.assign(authorizationUrl);
    } catch {
      setErrorMessage("Layanan penautan Google tidak dapat dihubungi. Coba lagi.");
      setIsSubmitting(false);
    }
  }

  const role = user?.role ? ADMIN_USER_ROLE_LABELS[user.role] : "Portal";
  const home = user?.role === "admin" ? "/dashboard/admin/users" : backHref;
  const navTitle = user?.role === "admin" ? "Manajemen Pengguna"
    : user?.verifierUnit ? VERIFIER_UNIT_LABELS[user.verifierUnit] : "Portal Mahasiswa";

  return (
    <WorkspaceShell path={home} role={role} title="Tautkan Google" navTitle={navTitle}>
    <main className="grid max-w-lg gap-4 p-(--workspace-padding)">
      <h1 className="text-[length:var(--workspace-title)] leading-7 font-semibold">Tautkan akun Google</h1>
      {oauthBanner && !errorMessage && (
        <AuthAlert variant={oauthBanner.variant} title={oauthBanner.title}>{oauthBanner.description}</AuthAlert>
      )}
      {errorMessage && <AuthAlert variant="error">{errorMessage}</AuthAlert>}

      {googleLinkCheck === "loading" ? (
        <div className="grid gap-2">
          <p role="status" className="text-sm text-muted-foreground">Memeriksa status penautan Google…</p>
          <Skeleton aria-hidden className="h-11" />
        </div>
      ) : googleLinkCheck === "unavailable" ? (
        <div className="grid gap-3">
          <AuthAlert variant="error">Status penautan Google belum dapat diperiksa.</AuthAlert>
          <Button variant="outline" className="justify-self-start" onClick={retryGoogleLinkCheck}>Coba lagi</Button>
        </div>
      ) : linked ? (
        <AuthAlert variant="success">Akun Google sudah tertaut. Anda dapat menggunakannya untuk masuk.</AuthAlert>
      ) : canLink ? (
        <form onSubmit={handleSubmit} noValidate className="grid gap-3">
          <p className="text-muted-foreground">Verifikasi kata sandi akun SIYudisium sebelum melanjutkan ke Google.</p>
          <AuthField
            id="link-password" name="password" label="Kata sandi" type="password" autoComplete="current-password"
            className="min-h-(--workspace-control) md:text-[length:var(--workspace-text)]"
            value={password} disabled={isSubmitting} error={passwordError}
            onChange={(event) => {
              setPassword(event.currentTarget.value);
              setPasswordError(undefined);
            }}
          />
          <Button type="submit" pending={isSubmitting}>
            {isSubmitting ? "Memverifikasi kata sandi…" : "Verifikasi & lanjutkan ke Google"}
          </Button>
        </form>
      ) : (
        <AuthAlert variant="info">Penautan Google memerlukan kata sandi pada akun SIYudisium.</AuthAlert>
      )}

      <Link href={backHref} className="control-focus justify-self-start text-sm font-semibold text-primary underline underline-offset-4">
        Kembali ke portal
      </Link>
    </main>
    </WorkspaceShell>
  );
}

export default function AuthLinkPage() {
  return (
    <ProtectedRouteGuard>
      <Suspense fallback={<AuthLoading label="Memuat halaman penautan Google…" />}>
        <LinkGoogleContent />
      </Suspense>
    </ProtectedRouteGuard>
  );
}
