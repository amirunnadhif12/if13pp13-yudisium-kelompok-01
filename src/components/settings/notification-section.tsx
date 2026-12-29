"use client";

import { useAuth } from "@/components/auth/auth-provider";
import { useDashboardPreferences } from "@/components/dashboard/dashboard-preferences";
import type { UserRole } from "@/lib/auth-types";
import { ComingSoonBadge, SettingsGroup, SettingsSection, SwitchRow } from "./settings-section";

/** Sent by the server on every rejection and on the sixth approval. They cannot be turned off yet. */
const sent: Partial<Record<UserRole, { label: string; description: string }[]>> = {
  mahasiswa: [
    { label: "Berkas ditolak", description: "Saat unit menolak berkas Anda, beserta alasannya." },
    { label: "Semua berkas disetujui", description: "Saat keenam unit sudah menyetujui pengajuan." },
  ],
};

/** Planned emails. These stay disabled until the server sends them. */
const planned: Record<UserRole, { label: string; description: string }[]> = {
  mahasiswa: [
    { label: "Jadwal periode", description: "Saat periode dibuka dan menjelang penutupan." },
  ],
  verifikator: [
    { label: "Pengajuan baru", description: "Saat mahasiswa mengirim berkas ke unit Anda." },
    { label: "Antrean terlalu lama", description: "Saat pengajuan menunggu pemeriksaan beberapa hari." },
  ],
  admin: [
    { label: "Pengajuan baru", description: "Saat mahasiswa mengirim pengajuan yudisium." },
    { label: "Periode akan ditutup", description: "Menjelang batas akhir penerimaan." },
  ],
};

export function NotificationSection() {
  const { user } = useAuth();
  const { display, setDisplay } = useDashboardPreferences();
  if (!user) return null;
  return (
    <SettingsSection title="Notifikasi" description="Pemberitahuan yang Anda terima dari SIYudisium.">
      {user.role === "admin" && (
        <SettingsGroup title="Di Portal">
          <SwitchRow label="Angka pada menu Pengajuan" description="Jumlah pengajuan yang menunggu atau perlu revisi. Tersimpan di browser ini."
            checked={display.attentionBadge} onChange={(attentionBadge) => setDisplay({ attentionBadge })} />
        </SettingsGroup>
      )}
      <SettingsGroup title="Email Keamanan">
        <SwitchRow label="Verifikasi dan pengaturan ulang kata sandi" description="Selalu aktif karena diperlukan untuk masuk ke akun." checked disabled />
      </SettingsGroup>
      {sent[user.role] && (
        <SettingsGroup title="Email Hasil Pemeriksaan" description="Selalu aktif agar Anda tidak melewatkan perbaikan.">
          <div className="grid gap-3">
            {sent[user.role]?.map((item) => <SwitchRow key={item.label} {...item} checked disabled />)}
          </div>
        </SettingsGroup>
      )}
      <SettingsGroup title="Email Yudisium Lainnya" description="Belum tersedia. Untuk sementara, pantau status langsung di portal." badge={<ComingSoonBadge />}>
        <div className="grid gap-3">
          {planned[user.role].map((item) => <SwitchRow key={item.label} {...item} checked={false} disabled />)}
        </div>
      </SettingsGroup>
    </SettingsSection>
  );
}
