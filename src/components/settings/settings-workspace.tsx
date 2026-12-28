"use client";

import { Bell, Link2, Monitor, Palette, UserCog, Wrench, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ComponentType } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { highlightSpring } from "@/components/dashboard/micro-motion";
import { PageHeader } from "@/components/dashboard/page-header";
import { ADMIN_USER_ROLE_LABELS } from "@/lib/admin-users";
import { VERIFIER_UNIT_LABELS } from "@/lib/auth-types";
import { cn } from "@/lib/utils";
import { AccountSection } from "./account-section";
import { AppearanceSection, DisplaySection } from "./appearance-section";
import { LinkSection } from "./link-section";
import { NotificationSection } from "./notification-section";
import { ProfileSection } from "./profile-section";

const sections: { id: string; label: string; Icon: LucideIcon; Content: ComponentType }[] = [
  { id: "profil", label: "Profil", Icon: UserCog, Content: ProfileSection },
  { id: "akun", label: "Akun", Icon: Wrench, Content: AccountSection },
  { id: "tautan", label: "Tautkan akun", Icon: Link2, Content: LinkSection },
  { id: "tampilan", label: "Tampilan", Icon: Palette, Content: AppearanceSection },
  { id: "notifikasi", label: "Notifikasi", Icon: Bell, Content: NotificationSection },
  { id: "layar", label: "Layar", Icon: Monitor, Content: DisplaySection },
];

export function SettingsWorkspace() {
  const { user } = useAuth();
  const requested = useSearchParams().get("bagian");
  if (!user) return null;
  const active = sections.find(({ id }) => id === requested) ?? sections[0];
  const navTitle = user.role === "admin" ? "Dashboard"
    : user.verifierUnit ? VERIFIER_UNIT_LABELS[user.verifierUnit] : "Portal Mahasiswa";

  return (
    <DashboardShell path={user.nextPath} role={ADMIN_USER_ROLE_LABELS[user.role]} title="Pengaturan" navTitle={navTitle} detailLabel={active.label}>
      <main className="min-w-0 px-4 py-6">
        <PageHeader title="Pengaturan" description="Atur kontak, keamanan akun, dan tampilan portal." />
        <div className="mt-4 flex flex-col gap-6 border-t pt-4 lg:mt-6 lg:flex-row lg:gap-12 lg:pt-6">
          <nav aria-label="Bagian pengaturan" className="shrink-0 lg:w-52">
            <motion.ul layoutRoot className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:sticky lg:top-20 lg:grid-cols-1">
              {sections.map(({ id, label, Icon }) => (
                <li key={id}>
                  <Link
                    href={`/dashboard/settings?bagian=${id}`}
                    replace
                    scroll={false}
                    aria-current={id === active.id ? "page" : undefined}
                    className={cn(
                      "control-focus relative flex min-h-11 items-center gap-2 rounded-md px-3 font-medium hover:bg-selection-surface lg:min-h-9 motion-safe:transition-colors",
                    )}
                  >
                    {id === active.id && <motion.span aria-hidden layoutId="settings-active" layoutDependency={active.id} transition={highlightSpring}
                      className="absolute inset-0 rounded-md bg-selection-surface" />}
                    <Icon aria-hidden className="relative size-4 shrink-0" /><span className="relative">{label}</span>
                  </Link>
                </li>
              ))}
            </motion.ul>
          </nav>
          <active.Content key={active.id} />
        </div>
      </main>
    </DashboardShell>
  );
}
