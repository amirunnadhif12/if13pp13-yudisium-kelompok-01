"use client";

import { ImagePlus, Trash2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { DashboardAlert } from "@/components/dashboard/dashboard-alert";
import { AuthField } from "@/components/auth/auth-field";
import { useAuth } from "@/components/auth/auth-provider";
import { AccountRequestError, useAccount } from "@/components/dashboard/account-settings-data";
import { UserAvatar } from "@/components/dashboard/user-avatar";
import { WorkspaceButton } from "@/components/dashboard/workspace-controls";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { AVATAR_PIXELS, normalizePhone } from "@/lib/account-settings";
import { SettingsGroup, SettingsSection } from "./settings-section";

const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
const message = (error: unknown) => error instanceof AccountRequestError ? error.message : "Perubahan belum tersimpan. Coba lagi.";

/** Crops the centre square and re-encodes it, which also drops metadata such as the photo location. */
async function cropAvatar(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  try {
    const side = Math.min(image.width, image.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = AVATAR_PIXELS;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, AVATAR_PIXELS, AVATAR_PIXELS);
    context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, AVATAR_PIXELS, AVATAR_PIXELS);
    return await new Promise((resolve, reject) =>
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Encoding failed")), "image/jpeg", 0.88));
  } finally {
    image.close();
  }
}

function PhotoSetting() {
  const { avatarUrl, request } = useAccount();
  const notify = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<"upload" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setError(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return setError("Pilih foto JPG, PNG, atau WebP.");
    if (file.size > MAX_SOURCE_BYTES) return setError("Ukuran foto maksimal 10 MB.");
    setPending("upload");
    try {
      const photo = await cropAvatar(file).catch(() => { throw new AccountRequestError("Foto tidak dapat dibaca. Pilih berkas lain."); });
      await request("/avatar", { method: "PUT", headers: { "Content-Type": photo.type }, body: photo });
      notify({ variant: "success", title: "Foto profil tersimpan." });
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPending(null);
    }
  }

  async function remove() {
    setError(null);
    setPending("delete");
    try {
      await request("/avatar", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: "{}" });
      notify({ variant: "success", title: "Foto profil dihapus." });
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPending(null);
    }
  }

  return (
    <SettingsGroup title="Foto profil" description="JPG, PNG, atau WebP hingga 10 MB. Foto dipotong menjadi persegi dan hanya tampil di akun Anda.">
      <div className="flex flex-wrap items-center gap-4">
        <UserAvatar className="size-20 rounded-full text-xl" />
        <div className="flex flex-wrap gap-2">
          <input
            ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-label="Pilih foto profil"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void upload(file);
            }}
          />
          <WorkspaceButton variant="outline" pending={pending === "upload"} disabled={pending !== null} onClick={() => input.current?.click()}>
            {pending !== "upload" && <ImagePlus aria-hidden />}{avatarUrl ? "Ganti foto" : "Unggah foto"}
          </WorkspaceButton>
          {avatarUrl && (
            <WorkspaceButton variant="ghost" pending={pending === "delete"} disabled={pending !== null} onClick={() => void remove()}>
              {pending !== "delete" && <Trash2 aria-hidden />}Hapus foto
            </WorkspaceButton>
          )}
        </div>
      </div>
      {error && <DashboardAlert variant="error">{error}</DashboardAlert>}
    </SettingsGroup>
  );
}

function ContactForm({ savedPhone }: { savedPhone: string | null }) {
  const { user } = useAuth();
  const { request } = useAccount();
  const notify = useToast();
  const [phone, setPhone] = useState(savedPhone ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const next = phone.trim() ? normalizePhone(phone) : null;
    if (phone.trim() && !next) {
      setError("Masukkan nomor yang valid, misalnya 0812 3456 7890.");
      event.currentTarget.querySelector<HTMLInputElement>("#settings-phone")?.focus();
      return;
    }
    setError(undefined);
    setPending(true);
    try {
      await request("", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone: next }) });
      setPhone(next ?? "");
      notify({ variant: "success", title: next ? "Nomor telepon tersimpan." : "Nomor telepon dihapus." });
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-6">
      <div>
        <AuthField id="settings-email" label="Email" type="email" value={user?.email ?? ""} readOnly aria-describedby="settings-email-help" className="bg-secondary/50" />
        <p id="settings-email-help" className="pt-2 text-muted-foreground">Email dipakai untuk masuk dan tidak dapat diubah di sini.</p>
      </div>
      <div>
        <AuthField
          id="settings-phone" name="phone" label="Nomor telepon" type="tel" inputMode="tel" autoComplete="tel" maxLength={32}
          placeholder="0812 3456 7890" value={phone} error={error} disabled={pending} aria-describedby="settings-phone-help"
          onChange={(event) => { setPhone(event.currentTarget.value); setError(undefined); }}
        />
        <p id="settings-phone-help" className="pt-2 text-muted-foreground">Gunakan nomor WhatsApp yang aktif. Kosongkan untuk menghapus nomor.</p>
      </div>
      <WorkspaceButton type="submit" pending={pending} className="justify-self-start px-4">Simpan profil</WorkspaceButton>
    </form>
  );
}

export function ProfileSection() {
  const { account, failed, reload } = useAccount();
  return (
    <SettingsSection title="Profil" description="Foto dan kontak akun Anda.">
      {account ? <><PhotoSetting /><ContactForm savedPhone={account.phone} /></>
        : failed ? (
          <div className="grid gap-3">
            <DashboardAlert variant="error">Profil belum dapat dimuat.</DashboardAlert>
            <WorkspaceButton variant="outline" className="justify-self-start" onClick={reload}>Coba lagi</WorkspaceButton>
          </div>
        ) : (
          <div role="status" className="grid gap-6">
            <span className="sr-only">Memuat profil…</span>
            <Skeleton className="size-20 rounded-full" /><Skeleton className="h-16" /><Skeleton className="h-16" />
          </div>
        )}
    </SettingsSection>
  );
}
