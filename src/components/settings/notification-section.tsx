"use client";

import { useAuth } from "@/components/auth/auth-provider";
import { useDashboardPreferences } from "@/components/dashboard/dashboard-preferences";
import type { UserRole } from "@/lib/auth-types";
import { ComingSoonBadge, SettingsGroup, SettingsSection, SwitchRow } from "./settings-section";

/** The application only sends security emails today. These describe the planned ones and stay disabled. */
const planned: Record<UserRole, { label: string; description: string }[]> = {
  mahasiswa: [
    { label: "Keputusan unit", description: "Saat unit menyetujui atau menolak berkas Anda." },
    { label: "Jadwal periode", description: "Saat periode dibuka dan menjelang penutupan." },
    { label: "Yudisium selesai", description: "Saat keenam unit sudah menyetujui pengajuan." },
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
        <SettingsGroup title="Di dashboard">
          <SwitchRow label="Angka pada menu Pengajuan" description="Jumlah pengajuan yang menunggu atau perlu revisi. Tersimpan di browser ini."
            checked={display.attentionBadge} onChange={(attentionBadge) => setDisplay({ attentionBadge })} />
        </SettingsGroup>
      )}
      <SettingsGroup title="Email keamanan">
        <SwitchRow label="Verifikasi dan reset kata sandi" description="Selalu aktif karena diperlukan untuk masuk ke akun." checked disabled />
      </SettingsGroup>
      <SettingsGroup title="Email yudisium" description="Belum tersedia. Untuk sementara, pantau status langsung di dashboard." badge={<ComingSoonBadge />}>
        <div className="grid gap-3">
          {planned[user.role].map((item) => <SwitchRow key={item.label} {...item} checked={false} disabled />)}
        </div>
      </SettingsGroup>
    </SettingsSection>
  );
}
