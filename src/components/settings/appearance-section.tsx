"use client";

import { useAuth } from "@/components/auth/auth-provider";
import { DASHBOARD_FONTS } from "@/components/dashboard/dashboard-fonts";
import { useDashboardPreferences } from "@/components/dashboard/dashboard-preferences";
import { ADMIN_NAV_GROUPS, THEME_OPTIONS, type Theme } from "@/components/dashboard/workspace-shell";
import { cn } from "@/lib/utils";
import { SettingsGroup, SettingsSection, SwitchRow } from "./settings-section";

const choice = "flex cursor-pointer rounded-lg border has-checked:border-primary has-checked:ring-1 has-checked:ring-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--control-focus)";

function ThemePreview({ scheme, className }: { scheme: "light" | "dark"; className?: string }) {
  return (
    <span aria-hidden style={{ colorScheme: scheme }} className={cn("grid h-24 min-w-0 flex-1 content-start gap-2 bg-(--secondary) p-2", className)}>
      <span className="grid gap-2 rounded-md border bg-(--background) p-2">
        <span className="h-2 w-3/5 rounded-full bg-(--muted-foreground)" /><span className="h-2 w-4/5 rounded-full bg-(--input)" />
      </span>
      <span className="flex items-center gap-2 rounded-md border bg-(--background) p-2">
        <span className="size-3 shrink-0 rounded-full bg-(--primary)" /><span className="h-2 w-3/5 rounded-full bg-(--input)" />
      </span>
    </span>
  );
}

const schemes: Record<Theme, ("light" | "dark")[]> = { light: ["light"], dark: ["dark"], system: ["light", "dark"] };

export function AppearanceSection() {
  const { theme, setTheme, font, setFont } = useDashboardPreferences();
  return (
    <SettingsSection title="Tampilan" description="Tema dan font dashboard. Pilihan langsung berlaku dan tersimpan di browser ini.">
      <SettingsGroup title="Tema">
        <div role="radiogroup" aria-label="Tema" className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {THEME_OPTIONS.map(({ value, label }) => (
            <label key={value} className={cn(choice, "flex-col overflow-hidden")}>
              <input type="radio" name="theme" value={value} checked={theme === value} onChange={() => setTheme(value)} className="sr-only" />
              <span className="flex">{schemes[value].map((scheme) => <ThemePreview key={scheme} scheme={scheme} />)}</span>
              <span className="border-t px-3 py-2 text-center font-medium">{label}</span>
            </label>
          ))}
        </div>
      </SettingsGroup>
      <SettingsGroup title="Font">
        <div role="radiogroup" aria-label="Font" className="grid grid-cols-2 gap-3">
          {DASHBOARD_FONTS.map(({ value, label, family }) => (
            <label key={value} className={cn(choice, "items-center gap-3 p-3")} style={{ fontFamily: family ?? "GeistSans, sans-serif" }}>
              <input type="radio" name="font" value={value} checked={font === value} onChange={() => setFont(value)} className="sr-only" />
              <span aria-hidden className="text-2xl leading-8 font-semibold">Aa</span><span className="min-w-0 font-medium">{label}</span>
            </label>
          ))}
        </div>
      </SettingsGroup>
    </SettingsSection>
  );
}

export function DisplaySection() {
  const { user } = useAuth();
  const { sidebarOpen, setSidebarOpen, display, setDisplay } = useDashboardPreferences();
  const menus = ADMIN_NAV_GROUPS.flatMap((group) => group.items).filter(({ href }) => href !== "/dashboard/admin");
  return (
    <SettingsSection title="Layar" description="Tata letak dashboard. Pilihan langsung berlaku dan tersimpan di browser ini.">
      <div className="grid gap-3">
        <SwitchRow label="Sidebar terbuka" description="Tampilkan nama menu. Matikan untuk menyisakan ikon saja di layar lebar." checked={sidebarOpen} onChange={setSidebarOpen} />
        <SwitchRow label="Teks lebih besar" description="Perbesar teks di seluruh dashboard." checked={display.largeText} onChange={(largeText) => setDisplay({ largeText })} />
      </div>
      {user?.role === "admin" && (
        <SettingsGroup title="Menu sidebar" description="Pilih menu yang tampil. Menu lain tetap dapat dibuka lewat pencarian Ctrl+K.">
          <div className="grid gap-1">
            {menus.map(({ href, label }) => {
              const visible = !display.hiddenMenus.includes(href);
              return (
                <label key={href} className="flex min-h-11 cursor-pointer items-center gap-3 md:min-h-8">
                  <input type="checkbox" checked={visible} className="control-focus size-4 accent-(--primary)"
                    onChange={() => setDisplay({ hiddenMenus: visible ? [...display.hiddenMenus, href] : display.hiddenMenus.filter((item) => item !== href) })} />
                  {label}
                </label>
              );
            })}
          </div>
        </SettingsGroup>
      )}
    </SettingsSection>
  );
}
