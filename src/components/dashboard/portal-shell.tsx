"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { AuthAlert } from "@/components/auth/auth-alert";
import { useAuth } from "@/components/auth/auth-provider";
import { LogoutButton } from "@/components/auth/logout-button";
import { buttonVariants } from "@/components/ui/button";
import { ToastSlot } from "@/components/ui/toast";
import { VERIFIER_UNIT_LABELS } from "@/lib/auth-types";

interface PortalShellProps {
  portalTitle: string;
  portalSubtitle: string;
  roleBadge: string;
  children?: ReactNode;
}

export function PortalShell({
  portalTitle,
  portalSubtitle,
  roleBadge,
  children,
}: PortalShellProps) {
  const { user, googleLinkStatus } = useAuth();
  const [logoutError, setLogoutError] = useState<string | null>(null);

  const unitLabel =
    user?.verifierUnit && user.verifierUnit in VERIFIER_UNIT_LABELS
      ? VERIFIER_UNIT_LABELS[user.verifierUnit]
      : null;

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC]">
      {/* Top Navbar */}
      <header className="border-b border-[#E2E8F0] bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div
              className="flex size-10 shrink-0 items-center justify-center rounded-[10px]"
              style={{
                backgroundImage:
                  "linear-gradient(115.8deg, rgb(200, 16, 46) 0%, rgb(153, 27, 27) 71.429%)",
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/assets/logo-siyudisium.svg"
                alt="Logo SIYudisium UISI"
                width={26}
                height={26}
                className="h-[26px] w-[26px]"
              />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[15px] font-bold text-[#0F172A]">
                  SIYudisium UISI
                </span>
                <span className="rounded-full border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-0.5 text-[11px] font-bold text-[#C8102E]">
                  {roleBadge}
                </span>
              </div>
              <p className="text-[12px] text-[#64748B]">{portalTitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {googleLinkStatus?.canLinkGoogle && !googleLinkStatus.googleLinked ? (
              <Link
                href="/auth/link"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Tautkan Google
              </Link>
            ) : null}
            <LogoutButton onError={(msg) => setLogoutError(msg)} />
          </div>
        </div>
      </header>

      <ToastSlot className="px-4 pt-4 empty:hidden sm:px-6 lg:px-8" />

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
        {logoutError ? (
          <AuthAlert variant="error" title="Gagal Keluar">
            {logoutError}
          </AuthAlert>
        ) : null}

        <section className="rounded-[16px] border border-[#E2E8F0] bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-8">
          <div className="flex flex-col gap-2 border-b border-[#E2E8F0] pb-5">
            <h1 className="text-[22px] font-bold text-[#18181B]">
              {portalTitle}
            </h1>
            <p className="text-[14px] text-[#475569]">{portalSubtitle}</p>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                Nama Pengguna
              </p>
              <p className="mt-1 text-[14px] font-bold text-[#0F172A]">
                {user?.name || "-"}
              </p>
            </div>
            <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                Email Akun
              </p>
              <p className="mt-1 truncate text-[14px] font-semibold text-[#0F172A]">
                {user?.email || "-"}
              </p>
            </div>
            <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                Peran Aktif
              </p>
              <p className="mt-1 text-[14px] font-bold capitalize text-[#C8102E]">
                {user?.role || "-"}
                {unitLabel ? ` — ${unitLabel}` : ""}
              </p>
            </div>
            <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                Tujuan Navigasi (nextPath)
              </p>
              <p className="mt-1 truncate font-mono text-[12px] font-semibold text-[#334155]">
                {user?.nextPath || "-"}
              </p>
            </div>
          </div>

          {children ? <div className="mt-6">{children}</div> : null}
        </section>
      </main>
    </div>
  );
}
