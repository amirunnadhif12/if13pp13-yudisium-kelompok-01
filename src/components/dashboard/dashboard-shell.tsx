"use client";

import { Dialog } from "@animate-ui/react/primitives/base-ui/dialog";
import { Slide } from "@animate-ui/react/primitives/effects/slide";
import * as Sidebar from "@animate-ui/react/primitives/sidebar";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { Menu } from "@base-ui/react/menu";
import {
  Check,
  ChevronsUpDown,
  ListChecks,
  LogOut,
  PanelLeft,
  Search,
  Settings,
  Settings2,
  X,
} from "lucide-react";
import { MotionConfig, motion, useReducedMotion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useAuth } from "@/components/auth/auth-provider";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Spinner } from "@/components/ui/spinner";
import { ToastSlot, useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { AccountProvider } from "./account-settings-data";
import { DASHBOARD_FONTS, DEFAULT_DASHBOARD_FONT, isDashboardFont, type DashboardFont } from "./dashboard-fonts";
import {
  DashboardPreferencesContext,
  readDisplayPreferences,
  saveDisplayPreferences,
  useDashboardPreferences,
  type DashboardPreferences,
} from "./dashboard-preferences";
import { CountUp, highlightSpring, ThemeIcon } from "./micro-motion";
import { UserAvatar } from "./user-avatar";
import { WorkspaceButton, WorkspaceTooltip } from "./workspace-controls";
import {
  ADMIN_NAV_GROUPS,
  AdminCommandPalette,
  AdminNavBadgeContext,
  darkScheme,
  STUDENT_NAV_GROUPS,
  subscribeToSystemTheme,
  THEME_OPTIONS,
  type NavGroup,
  type Theme,
} from "./workspace-shell";

const THEME_KEY = "siyudisium-workspace-theme";
const SIDEBAR_KEY = "siyudisium-sidebar-open";
const FONT_KEY = "siyudisium-dashboard-font";

const numberFormat = new Intl.NumberFormat("id-ID");

const menuPopupClass =
  "min-w-56 max-w-[min(18rem,calc(100vw-1rem))] rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-overlay outline-none motion-safe:transition-opacity motion-safe:duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0";
const menuItemClass =
  "flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2 py-2 outline-none data-highlighted:bg-secondary data-disabled:cursor-not-allowed data-disabled:opacity-60 md:min-h-8 [&_svg]:size-4 [&_svg]:shrink-0";
const headerIconClass = "size-11 rounded-full p-0 md:size-9 [&_svg]:size-4.5";

function Brand({ role, compact = false }: { role: string; compact?: boolean }) {
  return (
    <div className={cn("flex h-12 min-w-0 items-center gap-2", compact ? "justify-center" : "px-2")}>
      {/* The PNG has transparent corners. Its own red fills them, and the slight zoom crops its rough edge. */}
      <span className="size-8 shrink-0 overflow-hidden rounded-md bg-[#b71e36]">
        <Image
          src="/assets/auth/LogoSIYudisium2.png"
          alt={compact ? "SIYudisium UISI" : ""}
          width={64}
          height={64}
          loading="eager"
          className="size-full scale-110"
        />
      </span>
      {!compact && (
        <div className="grid min-w-0 flex-1 text-sm leading-tight">
          <span className="truncate font-semibold">SIYudisium UISI</span>
          <span className="truncate text-xs text-muted-foreground">Portal {role}</span>
        </div>
      )}
    </div>
  );
}

const formatCount = (value: number) => numberFormat.format(value);

function DashboardNav({ compact, mobile = false, path, role, title }: {
  compact: boolean;
  mobile?: boolean;
  path: string;
  role: string;
  title: string;
}) {
  const { setOpenMobile } = Sidebar.useSidebar();
  const { attentionCount } = useContext(AdminNavBadgeContext);
  const pathname = usePathname();
  const { display } = useDashboardPreferences();
  const groups: NavGroup[] = role === "Admin"
    ? ADMIN_NAV_GROUPS.map((group) => ({ ...group, items: group.items.filter(({ href }) => !display.hiddenMenus.includes(href)) }))
      .filter((group) => group.items.length > 0)
    : role === "Mahasiswa" ? STUDENT_NAV_GROUPS
      : [{ items: [{ href: path, label: title, Icon: ListChecks }] }];

  return (
    <motion.nav layoutRoot layoutScroll aria-label="Menu portal" className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain">
      {groups.map((group, index) => (
        <div key={group.label ?? index} className="flex flex-col p-2">
          {!compact && (
            <p className="flex h-8 shrink-0 items-center px-2 text-xs font-medium text-muted-foreground">{group.label ?? "Umum"}</p>
          )}
          <ul className="flex flex-col gap-1">
            {group.items.map(({ href, label, Icon, badgeKey }) => {
              const active = pathname === href;
              const count = badgeKey === "revisions" || (badgeKey === "applications" && display.attentionBadge) ? attentionCount : null;
              const badgeMeaning = badgeKey === "revisions" ? "perlu dikirim ulang" : "menunggu / revisi";
              const badge = count ? formatCount(count) : null;
              const link = (
                <Link
                  href={href}
                  onClick={() => setOpenMobile(false)}
                  aria-label={compact ? badge ? `${label}, ${badge} ${badgeMeaning}` : label : undefined}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "control-focus relative flex items-center gap-2 rounded-md text-sm hover:bg-selection-surface motion-safe:transition-colors",
                    mobile ? "min-h-11 px-3" : "h-8 px-2 pointer-coarse:h-11",
                    compact && "justify-center px-0",
                    active && "font-medium",
                  )}
                >
                  {active && <motion.span aria-hidden layoutId={mobile ? "drawer-active" : "sidebar-active"} layoutDependency={pathname} transition={highlightSpring}
                    className="absolute inset-0 rounded-md bg-selection-surface" />}
                  <Icon className="relative size-4 shrink-0" aria-hidden />
                  {!compact && <span className="relative min-w-0 flex-1 truncate">{label}</span>}
                  {!compact && badge && count && <>
                    <span aria-hidden className="relative shrink-0 rounded-full bg-primary-fill px-2 text-xs leading-5 font-medium text-primary-foreground tabular-nums"><CountUp value={count} format={formatCount} /></span>
                    <span className="sr-only">, {badge} {badgeMeaning}</span>
                  </>}
                </Link>
              );
              return (
                <li key={href}>
                  {compact ? <WorkspaceTooltip label={badge ? `${label} (${badge} ${badgeMeaning})` : label} trigger={link} /> : link}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </motion.nav>
  );
}

function AccountMenu({ role, placement, compact = false }: {
  role: string;
  placement: "header" | "sidebar" | "drawer";
  compact?: boolean;
}) {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { setOpenMobile } = Sidebar.useSidebar();
  const notify = useToast();
  const [leaving, setLeaving] = useState(false);
  const name = user?.name?.trim() || role;
  const email = user?.email?.trim() ?? "";

  async function handleLogout() {
    if (leaving) return;
    setLeaving(true);
    const result = await logout();
    if (!result.ok) {
      notify({ variant: "error", title: result.message });
      setLeaving(false);
      return;
    }
    router.replace("/sign-in");
  }

  const identity = (
    <span className="grid min-w-0 flex-1 text-left text-sm leading-tight">
      <span className="truncate font-semibold">{name}</span>
      <span className="truncate text-xs text-muted-foreground">{email}</span>
    </span>
  );

  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        aria-label={`Menu profil ${name}`}
        className={cn(
          "control-focus flex cursor-pointer items-center",
          placement === "header"
            ? "size-11 justify-center rounded-full md:size-9"
            : "h-12 w-full gap-2 rounded-md hover:bg-selection-surface data-popup-open:bg-selection-surface",
          placement !== "header" && (compact ? "justify-center" : "px-2"),
        )}
      >
        <UserAvatar className={placement === "header" ? "rounded-full" : "rounded-lg"} />
        {placement !== "header" && !compact && <>{identity}<ChevronsUpDown aria-hidden className="size-4 shrink-0" /></>}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner
          side={placement === "sidebar" ? "right" : placement === "drawer" ? "top" : "bottom"}
          align="end"
          sideOffset={6}
          className="z-60"
        >
          <Menu.Popup className={menuPopupClass}>
            <div className="flex items-center gap-2 px-2 py-2">
              <UserAvatar className="rounded-lg" />
              <div className="min-w-0 wrap-anywhere">
                <p className="leading-tight font-semibold">{name}</p>
                <p className="text-xs text-muted-foreground">{email}</p>
                <p className="text-xs text-muted-foreground">{role}</p>
              </div>
            </div>
            <Menu.Separator className="-mx-1 my-1 border-t" />
            <Menu.Item className={menuItemClass} onClick={() => { setOpenMobile(false); router.push("/dashboard/settings"); }}>
              <Settings aria-hidden />Pengaturan
            </Menu.Item>
            <Menu.Separator className="-mx-1 my-1 border-t" />
            <Menu.Item
              disabled={leaving}
              closeOnClick={false}
              className={cn(menuItemClass, "text-rejected-text data-highlighted:bg-rejected-surface")}
              onClick={() => void handleLogout()}
            >
              {leaving ? <Spinner aria-hidden /> : <LogOut aria-hidden />}
              {leaving ? "Sedang keluar…" : "Keluar"}
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function ChoiceItem({ value, label, fontFamily }: { value: string; label: string; fontFamily?: string }) {
  return (
    <Menu.RadioItem value={value} closeOnClick={false} className={menuItemClass}>
      <span className="flex-1" style={fontFamily ? { fontFamily } : undefined}>{label}</span>
      <Menu.RadioItemIndicator><Check aria-hidden /></Menu.RadioItemIndicator>
    </Menu.RadioItem>
  );
}

function AppearanceMenu() {
  const { theme, setTheme, font, setFont } = useDashboardPreferences();
  const labelClass = "px-2 py-2 text-xs font-medium text-muted-foreground";
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger render={<WorkspaceButton variant="ghost" aria-label="Atur tema dan font" className={headerIconClass} />}>
        <Settings2 aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={6} className="z-60">
          <Menu.Popup className={menuPopupClass}>
            <Menu.Group>
              <Menu.GroupLabel className={labelClass}>Font</Menu.GroupLabel>
              <Menu.RadioGroup value={font} onValueChange={(value) => { if (isDashboardFont(value)) setFont(value); }}>
                {DASHBOARD_FONTS.map(({ value, label, family }) => (
                  <ChoiceItem key={value} value={value} label={label} fontFamily={family ?? "GeistSans, sans-serif"} />
                ))}
              </Menu.RadioGroup>
            </Menu.Group>
            <Menu.Separator className="-mx-1 my-1 border-t" />
            <Menu.Group>
              <Menu.GroupLabel className={labelClass}>Tema</Menu.GroupLabel>
              <Menu.RadioGroup value={theme} onValueChange={(value: Theme) => setTheme(value)}>
                {THEME_OPTIONS.map((option) => <ChoiceItem key={option.value} {...option} />)}
              </Menu.RadioGroup>
            </Menu.Group>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function Panels({ children, path, role, title, navTitle, detailLabel, dark }: {
  children: ReactNode;
  path: string;
  role: string;
  title: string;
  navTitle: string;
  detailLabel?: string;
  dark: boolean;
}) {
  const { isMobile, open, openMobile, setOpenMobile, toggleSidebar } = Sidebar.useSidebar();
  const { setTheme } = useDashboardPreferences();
  const reduced = useReducedMotion();
  const trigger = useRef<HTMLButtonElement>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const isAdmin = role === "Admin";
  const width = open ? "w-64" : "w-12";

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="flex min-h-svh w-full">
      <a href="#dashboard-content" className="control-focus fixed top-2 left-2 z-60 -translate-y-20 rounded-md bg-primary-fill px-4 py-2 text-sm font-medium text-primary-foreground focus:translate-y-0">
        Langsung ke isi
      </a>
      {isAdmin && (
        <AdminCommandPalette
          open={commandOpen}
          onOpenChange={setCommandOpen}
          settings
        />
      )}

      <Dialog.Root open={isMobile && openMobile} onOpenChange={setOpenMobile}>
        <Dialog.Portal>
          <Dialog.Backdrop transition={{ duration: reduced ? 0 : 0.16 }} className="fixed inset-0 z-40 bg-black/50" />
          <BaseDialog.Popup
            finalFocus={trigger}
            hidden={false}
            render={<Slide direction="right" offset={288} transition={{ duration: reduced ? 0 : 0.18, ease: "easeOut" }} />}
            className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[calc(100vw-2rem)] flex-col border-r bg-chrome text-foreground data-closed:pointer-events-none"
          >
            <Dialog.Title className="sr-only">Menu</Dialog.Title>
            <div className="flex items-center gap-2 p-2">
              <div className="min-w-0 flex-1"><Brand role={role} /></div>
              <Dialog.Close render={<WorkspaceButton variant="ghost" className="size-11 shrink-0 [&_svg]:size-4" aria-label="Tutup menu"><X /></WorkspaceButton>} />
            </div>
            <DashboardNav mobile compact={false} path={path} role={role} title={navTitle} />
            <div className="p-2"><AccountMenu role={role} placement="drawer" /></div>
          </BaseDialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>

      <div className={cn("hidden shrink-0 md:block motion-safe:transition-[width] motion-safe:duration-200", width)}>
        <aside className={cn("fixed inset-y-0 left-0 z-20 flex flex-col overflow-hidden border-r bg-chrome motion-safe:transition-[width] motion-safe:duration-200", width)}>
          {!isMobile && <>
            <div className={open ? "p-2" : "py-2"}><Brand role={role} compact={!open} /></div>
            <DashboardNav compact={!open} path={path} role={role} title={navTitle} />
            <div className={open ? "p-2" : "py-2"}><AccountMenu role={role} placement="sidebar" compact={!open} /></div>
          </>}
        </aside>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className={cn(
          "sticky top-0 z-20 flex h-16 shrink-0 items-center gap-3 border-b bg-chrome/85 px-4 backdrop-blur-lg motion-safe:transition-shadow sm:gap-4",
          scrolled && "shadow-card",
        )}>
          <WorkspaceButton
            ref={trigger}
            variant="outline"
            aria-label={isMobile ? "Buka menu" : open ? "Ciutkan sidebar" : "Perluas sidebar"}
            aria-expanded={isMobile ? openMobile : open}
            onClick={toggleSidebar}
            className="size-11 shrink-0 p-0 aria-expanded:not-hover:bg-chrome md:size-8 md:min-h-8 [&_svg]:size-4"
          >
            <PanelLeft aria-hidden />
          </WorkspaceButton>
          <span aria-hidden className="h-6 w-px shrink-0 bg-border" />

          <Breadcrumb aria-label="Lokasi halaman" className="min-w-0 flex-1">
            <BreadcrumbList className="min-w-0 flex-nowrap gap-2 text-sm">
              {title !== role && <>
                <BreadcrumbItem className="hidden shrink-0 lg:inline-flex">{role}</BreadcrumbItem>
                <BreadcrumbSeparator className="hidden lg:block" />
              </>}
              <BreadcrumbItem className={detailLabel ? "shrink-0" : "min-w-0"}>
                {detailLabel ? title : <BreadcrumbPage className="truncate font-medium">{title}</BreadcrumbPage>}
              </BreadcrumbItem>
              {detailLabel && <>
                <BreadcrumbSeparator />
                <BreadcrumbItem className="min-w-0">
                  <BreadcrumbPage title={detailLabel} className="truncate font-medium">{detailLabel}</BreadcrumbPage>
                </BreadcrumbItem>
              </>}
            </BreadcrumbList>
          </Breadcrumb>

          <div className="flex shrink-0 items-center gap-1 md:gap-2">
            {isAdmin && <>
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                aria-label="Cari menu (Ctrl+K)"
                className="control-focus hidden h-8 w-48 cursor-pointer items-center gap-2 rounded-md border bg-secondary/40 px-3 text-sm text-muted-foreground hover:bg-secondary md:flex lg:w-64"
              >
                <Search className="size-4 shrink-0" aria-hidden />
                <span className="flex-1 text-left">Cari menu</span>
                <kbd className="rounded border bg-secondary px-2 font-mono text-[10px] leading-5">Ctrl K</kbd>
              </button>
              <WorkspaceButton variant="ghost" aria-label="Cari menu" onClick={() => setCommandOpen(true)} className={cn(headerIconClass, "md:hidden")}>
                <Search aria-hidden />
              </WorkspaceButton>
            </>}
            <WorkspaceButton
              variant="ghost"
              aria-label={dark ? "Ubah ke tema terang" : "Ubah ke tema gelap"}
              onClick={() => setTheme(dark ? "light" : "dark")}
              className={cn(headerIconClass, "max-sm:hidden")}
            >
              <ThemeIcon dark={dark} />
            </WorkspaceButton>
            <AppearanceMenu />
            <AccountMenu role={role} placement="header" />
          </div>
        </header>
        <ToastSlot className="relative z-30 h-0" />
        <div id="dashboard-content" tabIndex={-1} className="mx-auto w-full max-w-7xl min-w-0 flex-1 outline-none">{children}</div>
      </div>
    </div>
  );
}

export function DashboardShell({ children, path, role, title, navTitle = title, detailLabel }: {
  children: ReactNode;
  path: string;
  role: string;
  title: string;
  navTitle?: string;
  detailLabel?: string;
}) {
  const [theme, setTheme] = useState<Theme>(() => {
    if (typeof window === "undefined") return "system";
    const stored = localStorage.getItem(THEME_KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  });
  const [font, setFont] = useState<DashboardFont>(() => {
    if (typeof window === "undefined") return DEFAULT_DASHBOARD_FONT;
    const stored = localStorage.getItem(FONT_KEY);
    return isDashboardFont(stored) ? stored : DEFAULT_DASHBOARD_FONT;
  });
  const [open, setOpen] = useState(() => typeof window === "undefined" || localStorage.getItem(SIDEBAR_KEY) !== "false");
  const [display, setDisplay] = useState(readDisplayPreferences);
  const [attentionCount, setAttentionCount] = useState<number | null>(null);
  const badge = useMemo(() => ({ attentionCount, setAttentionCount }), [attentionCount]);
  const systemDark = useSyncExternalStore(subscribeToSystemTheme, () => window.matchMedia(darkScheme).matches, () => false);
  const family = DASHBOARD_FONTS.find((option) => option.value === font)?.family;
  function setSidebarOpen(value: boolean) {
    setOpen(value);
    localStorage.setItem(SIDEBAR_KEY, String(value));
  }
  const preferences: DashboardPreferences = {
    theme,
    setTheme: (value) => { setTheme(value); localStorage.setItem(THEME_KEY, value); },
    font,
    setFont: (value) => { setFont(value); localStorage.setItem(FONT_KEY, value); },
    sidebarOpen: open,
    setSidebarOpen,
    display,
    setDisplay: (change) => {
      const next = { ...display, ...change };
      setDisplay(next);
      saveDisplayPreferences(next);
    },
  };

  return (
    <DashboardPreferencesContext.Provider value={preferences}>
    <AccountProvider>
    <MotionConfig reducedMotion="user">
      {/* Set on <html> so dialogs and menus rendered in portals use the same font. Unmounts with the dashboard. */}
      {family && <style dangerouslySetInnerHTML={{ __html: `html:has([data-dashboard-ui]){--font-geist-sans:${family}}` }} />}
      <AdminNavBadgeContext.Provider value={badge}>
        <Sidebar.Provider
          open={open}
          onOpenChange={setSidebarOpen}
          data-workspace-theme={theme}
          data-dashboard-ui=""
          data-large-text={display.largeText ? "" : undefined}
          className="min-h-svh bg-background text-(length:--workspace-text) leading-5 text-foreground"
        >
          <Panels
            path={path}
            role={role}
            title={title}
            navTitle={navTitle}
            detailLabel={detailLabel}
            dark={theme === "dark" || (theme === "system" && systemDark)}
          >
            {children}
          </Panels>
        </Sidebar.Provider>
      </AdminNavBadgeContext.Provider>
    </MotionConfig>
    </AccountProvider>
    </DashboardPreferencesContext.Provider>
  );
}
