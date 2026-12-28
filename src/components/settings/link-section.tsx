"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { DashboardAlert } from "@/components/dashboard/dashboard-alert";
import { AuthField } from "@/components/auth/auth-field";
import { useAuth } from "@/components/auth/auth-provider";
import { GoogleMark } from "@/components/auth/google-mark";
import { WorkspaceButton } from "@/components/dashboard/workspace-controls";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { SettingsSection } from "./settings-section";

// The sign-in page has its own texts for these codes. Here each one says what happened to the link and what to do next.
const messages: Record<string, { variant: "error" | "warning"; title: string; description: string }> = {
  OAUTH_CANCELLED: {
    variant: "warning", title: "Akun Google belum tertaut",
    description: "Anda membatalkan proses di halaman Google. Untuk mencoba lagi, masukkan kata sandi di bawah.",
  },
  LINK_SESSION_EXPIRED: {
    variant: "warning", title: "Akun Google belum tertaut",
    description: "Waktu penautan habis atau sesi masuk Anda berubah. Masukkan kata sandi di bawah untuk mengulang.",
  },
  GOOGLE_EMAIL_UNVERIFIED: {
    variant: "error", title: "Email Google belum terverifikasi",
    description: "Verifikasi email tersebut di akun Google Anda, lalu tautkan lagi.",
  },
  GOOGLE_ACCOUNT_CONFLICT: {
    variant: "error", title: "Akun Google ini tidak dapat ditautkan",
    description: "Pilih akun Google yang emailnya sama dengan akun SIYudisium dan belum dipakai akun lain.",
  },
  OAUTH_FAILED: {
    variant: "error", title: "Akun Google belum tertaut",
    description: "Terjadi kendala saat menghubungi Google. Tunggu sebentar, lalu coba lagi.",
  },
};

function LinkForm({ onStart }: { onStart: () => void }) {
  const router = useRouter();
  const { user, clearAuth, retryGoogleLinkCheck } = useAuth();
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string>();
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const input = event.currentTarget.querySelector<HTMLInputElement>("#settings-link-password");
    setFailure(null);
    if (!password) {
      setPasswordError("Masukkan kata sandi akun Anda.");
      input?.focus();
      return;
    }
    setPending(true);
    onStart();
    try {
      const response = await fetch("/api/auth/google/link", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }),
      });
      if (response.status === 401) {
        clearAuth();
        router.replace("/sign-in");
        return;
      }
      const payload = await response.json().catch(() => null);
      const url: unknown = payload?.data?.authorizationUrl;
      if (response.ok && typeof url === "string") return window.location.assign(url);
      if (payload?.error?.code === "REAUTHENTICATION_FAILED") setPasswordError("Kata sandi tidak sesuai.");
      else if (payload?.error?.code === "GOOGLE_ACCOUNT_CONFLICT") retryGoogleLinkCheck();
      else setFailure(payload?.error?.message ?? "Penautan Google gagal dimulai. Coba lagi.");
    } catch {
      setFailure("Server tidak dapat dihubungi. Periksa koneksi, lalu coba lagi.");
    }
    setPending(false);
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 border-t p-4">
      {failure && <DashboardAlert variant="error">{failure}</DashboardAlert>}
      <p className="text-muted-foreground">Masukkan kata sandi SIYudisium, lalu pilih akun Google dengan email <span className="font-medium wrap-anywhere text-foreground">{user?.email}</span>.</p>
      <AuthField id="settings-link-password" name="password" label="Kata sandi" type="password" autoComplete="current-password"
        value={password} disabled={pending} error={passwordError}
        onChange={(event) => { setPassword(event.currentTarget.value); setPasswordError(undefined); }} />
      <WorkspaceButton type="submit" pending={pending} className="justify-self-start px-4">Lanjutkan ke Google</WorkspaceButton>
    </form>
  );
}

export function LinkSection() {
  const params = useSearchParams();
  const { googleLinkStatus, googleLinkCheck, retryGoogleLinkCheck } = useAuth();
  const [started, setStarted] = useState(false);
  const code = params.get("authError");
  const banner = code && !started ? messages[code] ?? messages.OAUTH_FAILED : null;
  const linked = googleLinkStatus?.googleLinked === true;

  return (
    <SettingsSection title="Tautkan akun" description="Hubungkan akun lain agar bisa dipakai untuk masuk.">
      {banner && !linked && <DashboardAlert variant={banner.variant} title={banner.title}>{banner.description}</DashboardAlert>}
      {linked && params.get("status") === "linked" && <DashboardAlert variant="success">Akun Google berhasil ditautkan.</DashboardAlert>}
      <div className="rounded-lg border">
        <div className="flex items-center gap-3 p-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-md border bg-white [&_svg]:size-4"><GoogleMark /></span>
          <div className="min-w-0 flex-1">
            <h3 className="font-medium">Google</h3>
            <p className="text-muted-foreground">Masuk tanpa mengetik kata sandi.</p>
          </div>
          {googleLinkStatus && <Badge variant={linked ? "default" : "outline"}>{linked ? "Tertaut" : "Belum tertaut"}</Badge>}
        </div>
        {googleLinkCheck === "loading" ? <div role="status" className="border-t p-4"><span className="sr-only">Memeriksa status penautan…</span><Skeleton className="h-24" /></div>
          : !googleLinkStatus ? (
            <div className="grid gap-3 border-t p-4">
              <DashboardAlert variant="error">Status penautan belum dapat diperiksa.</DashboardAlert>
              <WorkspaceButton variant="outline" className="justify-self-start" onClick={retryGoogleLinkCheck}>Coba lagi</WorkspaceButton>
            </div>
          ) : googleLinkStatus.canLinkGoogle && <LinkForm onStart={() => setStarted(true)} />}
      </div>
    </SettingsSection>
  );
}
