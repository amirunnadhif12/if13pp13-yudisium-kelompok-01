import type { ReactNode } from "react";

interface AuthShellProps {
  children: ReactNode;
  periodTitle?: string;
  periodSubtitle?: string;
}

export function AuthShell({
  children,
  periodTitle = "Periode Yudisium Gasal 2026/2027",
  periodSubtitle = "Gunakan akun SSO / Email UISI resmi Anda untuk masuk.",
}: AuthShellProps) {
  return (
    <div className="flex min-h-screen w-full flex-col bg-[#F8FAFC] lg:flex-row">
      {/* Mobile Compact Brand Header */}
      <header
        className="flex items-center justify-between px-5 py-4 text-white lg:hidden"
        style={{
          backgroundImage:
            "linear-gradient(115.8deg, rgb(200, 16, 46) 0%, rgb(153, 27, 27) 71.429%)",
        }}
      >
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/assets/logo-siyudisium.svg"
            alt="Logo SIYudisium UISI"
            width={38}
            height={38}
            className="h-[38px] w-[38px] shrink-0"
          />
          <div className="flex flex-col leading-tight">
            <span className="text-[16px] font-bold text-white">
              SIYudisium UISI
            </span>
            <span className="text-[11px] font-medium text-[#FED7AA]">
              Universitas Internasional Semen Indonesia
            </span>
          </div>
        </div>
        <span className="hidden rounded-full border border-white/25 bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white sm:inline-flex">
          Gasal 2026/2027
        </span>
      </header>

      {/* Desktop Left Brand Panel (exact Figma 580px split panel) */}
      <aside
        className="hidden lg:flex lg:w-[580px] lg:shrink-0 lg:flex-col lg:justify-between lg:p-[56px]"
        style={{
          backgroundImage:
            "linear-gradient(115.8deg, rgb(200, 16, 46) 0%, rgb(153, 27, 27) 71.429%)",
        }}
      >
        <div className="flex flex-col items-start gap-[26px]">
          <div className="flex items-center gap-[14px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/assets/logo-siyudisium.svg"
              alt="Logo SIYudisium UISI"
              width={46}
              height={46}
              className="h-[46px] w-[46px] shrink-0"
            />
            <div className="flex flex-col gap-[2px] leading-normal">
              <p className="text-[20px] font-bold text-white">
                SIYudisium UISI
              </p>
              <p className="text-[12px] font-medium text-[#FED7AA]">
                Universitas Internasional Semen Indonesia
              </p>
            </div>
          </div>

          <div className="h-[4px] w-[72px] rounded-full bg-[#FDBA74]" />

          <h1 className="max-w-[468px] text-[28px] font-bold leading-snug text-white">
            Yudisium &amp; Wisuda Management
          </h1>

          <p className="max-w-[468px] text-[14px] font-normal leading-relaxed text-[#FEE2E2]">
            Sistem Informasi Pengajuan, Verifikasi Berkas, dan Pelacakan Status
            Yudisium serta Wisuda. Satu pintu masuk untuk Mahasiswa, 6 Unit
            Verifikator, dan Admin.
          </p>

          <ul className="flex max-w-[468px] flex-col gap-[12px] text-[13px] font-medium leading-relaxed text-[#FFF7ED]">
            <li>
              • Verifikasi paralel 6 pihak (Kaprodi, Perpus, Keuangan,
              Kemahasiswaan, Lab, Admin)
            </li>
            <li>
              • Notifikasi email otomatis &amp; catatan penolakan inline tanpa
              pop-up
            </li>
            <li>
              • Akses Daftar Wisudawan terbuka otomatis setelah 6/6 disetujui
            </li>
          </ul>
        </div>

        <div className="flex w-full items-center gap-[16px] rounded-[14px] border border-white/28 bg-white/14 px-[18px] py-[16px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/assets/badge-yudisium-period.svg"
            alt="Ilustrasi Periode Yudisium"
            width={98}
            height={70}
            className="h-[70px] w-[98px] shrink-0"
          />
          <div className="flex flex-col gap-[4px] leading-snug">
            <p className="text-[13px] font-bold text-white">{periodTitle}</p>
            <p className="max-w-[310px] text-[12px] font-normal text-[#FDBA74]">
              {periodSubtitle}
            </p>
          </div>
        </div>
      </aside>

      {/* Right Content Area */}
      <main className="flex flex-1 flex-col items-center justify-center bg-[#F8FAFC] px-4 py-8 sm:px-6 lg:px-10">
        <div className="w-full max-w-[480px] rounded-[16px] border border-[#E2E8F0] bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-[40px]">
          {children}
        </div>
      </main>
    </div>
  );
}
