"use client";

import { Dialog } from "@animate-ui/react/primitives/base-ui/dialog";
import { Slide } from "@animate-ui/react/primitives/effects/slide";
import * as Sidebar from "@animate-ui/react/primitives/sidebar";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { Menu } from "@base-ui/react/menu";
import {
  CalendarDays,
  ChevronDown,
  ClipboardList,
  FilePenLine,
  FileText,
  GraduationCap,
  House,
  LayoutDashboard,
  Link2,
  ListChecks,
  LogOut,
  Menu as MenuIcon,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Sun,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { MotionConfig, motion, useReducedMotion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { PanelImperativeHandle } from "react-resizable-panels";
import { useAuth } from "@/components/auth/auth-provider";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { Spinner } from "@/components/ui/spinner";
import { ToastSlot, useToast } from "@/components/ui/toast";
import { STUDENT_APPLICATION_PATH, STUDENT_HOME_PATH, STUDENT_REVISION_PATH } from "@/lib/student-paths";
import { WorkspaceButton, WorkspaceTooltip } from "./workspace-controls";

export type Theme = "light" | "dark" | "system";
export const THEME_OPTIONS: { value: Theme; label: string }[] = [
  { value: "light", label: "Terang" },
  { value: "dark", label: "Gelap" },
  { value: "system", label: "Ikuti perangkat" },
];
export const darkScheme = "(prefers-color-scheme: dark)";

interface NavItem {
  href: string;
  label: string;
  Icon: LucideIcon;
  badgeKey?: "applications" | "revisions";
}

export interface NavGroup {
  label?: string;
  items: NavItem[];
}

interface AdminNavBadgeContextValue {
  attentionCount: number | null;
  setAttentionCount: (count: number | null) => void;
}

export const AdminNavBadgeContext = createContext<AdminNavBadgeContextValue>({
  attentionCount: null,
  setAttentionCount: () => {},
});

export function useAdminNavBadge() {
  return useContext(AdminNavBadgeContext);
}

const numberFormat = new Intl.NumberFormat("id-ID");

export const STUDENT_NAV_GROUPS: NavGroup[] = [
  {
    items: [
      { href: STUDENT_HOME_PATH, label: "Beranda", Icon: House },
      { href: STUDENT_APPLICATION_PATH, label: "Pengajuan", Icon: FileText },
      { href: STUDENT_REVISION_PATH, label: "Perbaikan Berkas", Icon: FilePenLine, badgeKey: "revisions" },
    ],
  },
];

export const ADMIN_NAV_GROUPS: NavGroup[] = [
  {
    items: [
      { href: "/dashboard/admin", label: "Dashboard", Icon: LayoutDashboard },
    ],
  },
  {
    label: "Yudisium",
    items: [
      {
        href: "/dashboard/admin/applications",
        label: "Pengajuan",
        Icon: ClipboardList,
        badgeKey: "applications",
      },
      { href: "/dashboard/admin/periods", label: "Periode Yudisium", Icon: CalendarDays },
      { href: "/dashboard/admin/requirements", label: "Persyaratan Yudisium", Icon: ListChecks },
    ],
  },
  {
    label: "Akses",
    items: [
      { href: "/dashboard/admin/users", label: "Manajemen Pengguna", Icon: Users },
    ],
  },
];

export function getInitials(name: string | undefined, fallback: string): string {
  if (!name?.trim()) return fallback;
  const parts = name.trim().split(/\s+/).slice(0, 2);
  const initials = parts.map((part) => Array.from(part)[0]).join("").toUpperCase();
  return initials || fallback;
}

export function subscribeToSystemTheme(listener: () => void) {
  const media = window.matchMedia(darkScheme);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

function SidebarNav({
  compact,
  path,
  role,
  title,
  mobile = false,
  onToggleDesktop,
}: {
  compact: boolean;
  path: string;
  role: string;
  title: string;
  mobile?: boolean;
  onToggleDesktop?: () => void;
}) {
  const { setOpenMobile } = Sidebar.useSidebar();
  const { attentionCount } = useAdminNavBadge();
  const reduced = useReducedMotion();
  const pathname = usePathname();

  const groups: NavGroup[] =
    role === "Admin"
      ? ADMIN_NAV_GROUPS
      : [
          {
            items: [
              {
                href: path,
                label: title,
                Icon: role.startsWith("Verifikator") ? ListChecks : GraduationCap,
              },
            ],
          },
        ];

  return (
    <Sidebar.Highlight animateOnHover={false} className="flex h-full min-h-0 min-w-0 flex-col">
      {/* Desktop logo header aligned with topbar height (h-14) */}
      {!mobile && (
        <div
          className={`flex h-14 shrink-0 items-center border-b px-2 ${
            compact ? "justify-center" : "justify-between gap-3 pl-3 pr-2"
          }`}
        >
          {compact ? (
            <WorkspaceTooltip
              label="Perluas sidebar"
              trigger={
                <WorkspaceButton
                  variant="ghost"
                  aria-label="Perluas sidebar"
                  aria-expanded={false}
                  onClick={onToggleDesktop}
                  className="size-8 p-0"
                >
                  <PanelLeftOpen className="size-4" aria-hidden />
                </WorkspaceButton>
              }
            />
          ) : (
            <>
              <div role="img" aria-label="SIYudisium UISI" className="min-w-0 flex-1">
                <Image
                  src="/assets/auth/LogoSIYudisium5.png"
                  alt=""
                  width={2818}
                  height={1408}
                  sizes="80px"
                  loading="eager"
                  className="h-10 w-auto max-w-[170px] object-contain object-left"
                />
              </div>
              <WorkspaceTooltip
                label="Ciutkan sidebar"
                trigger={
                  <WorkspaceButton
                    variant="ghost"
                    aria-label="Ciutkan sidebar"
                    aria-expanded={true}
                    onClick={onToggleDesktop}
                    className="size-8 shrink-0 p-0 text-muted-foreground hover:text-foreground"
                  >
                    <PanelLeftClose className="size-4" aria-hidden />
                  </WorkspaceButton>
                }
              />
            </>
          )}
        </div>
      )}

      {/* Scrollable navigation area */}
      <div
        className={`flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-gutter:stable] overscroll-contain ${
          mobile ? "p-3 text-sm [--workspace-control:2.75rem]" : "px-2 py-3"
        }`}
      >
        <nav aria-label="Menu portal" className="flex flex-col">
          {groups.map((group, groupIndex) => (
            <div key={group.label ?? groupIndex} className={groupIndex > 0 ? "mt-2 pt-2 border-t" : undefined}>
              {!compact && group.label && (
                <p
                  className={`px-2 pb-1 text-[11px] leading-4 font-medium tracking-wider uppercase text-muted-foreground ${
                    mobile ? "px-3 pt-1" : "pt-0.5"
                  }`}
                >
                  {group.label}
                </p>
              )}
              <div className="flex flex-col gap-1">
                {group.items.map(({ href, label, Icon, badgeKey }) => {
                  const itemActive = pathname === href;
                  const badgeValue =
                    badgeKey === "applications" && attentionCount !== null && attentionCount > 0
                      ? attentionCount
                      : null;
                  const tooltipLabel =
                    badgeValue !== null
                      ? `${label} (${numberFormat.format(badgeValue)} menunggu / revisi)`
                      : label;

                  const link = (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setOpenMobile(false)}
                      aria-label={badgeValue !== null ? `${label}, ${numberFormat.format(badgeValue)} perlu perhatian` : label}
                      aria-current={itemActive ? "page" : undefined}
                      className={`control-focus relative flex min-h-(--workspace-control) shrink-0 items-center gap-2 rounded-md font-medium motion-safe:transition-colors motion-safe:duration-150 ${
                        mobile ? "px-3" : "px-2.5"
                      } ${
                        itemActive
                          ? "bg-selection-surface text-primary"
                          : "text-foreground/85 hover:bg-selection-surface/80 hover:text-foreground"
                      } ${compact ? "justify-center px-0" : ""}`}
                      style={reduced ? { transition: "none" } : undefined}
                    >
                      {itemActive && (
                        <motion.span
                          layoutId={mobile ? undefined : "admin-sidebar-active-indicator"}
                          transition={{ duration: reduced ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
                          aria-hidden="true"
                          className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-primary"
                        />
                      )}
                      <Icon className="size-4 shrink-0" aria-hidden />
                      {!compact && (
                        <>
                          <span className={mobile ? "min-w-0 flex-1 wrap-anywhere" : "min-w-0 flex-1 truncate"}>
                            {label}
                          </span>
                          {badgeValue !== null && (
                            <span
                              title="Pengajuan menunggu verifikasi / perlu revisi"
                              aria-hidden="true"
                              className={`inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] leading-none font-semibold tabular-nums ${
                                itemActive
                                  ? "bg-primary/15 text-primary"
                                  : "bg-secondary text-foreground ring-1 ring-border"
                              }`}
                            >
                              {numberFormat.format(badgeValue)}
                            </span>
                          )}
                        </>
                      )}
                    </Link>
                  );
                  return compact ? <WorkspaceTooltip key={href} label={tooltipLabel} trigger={link} /> : link;
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>
    </Sidebar.Highlight>
  );
}

export function AdminCommandPalette({
  open,
  onOpenChange,
  canLink = false,
  settings = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canLink?: boolean;
  settings?: boolean;
}) {
  const router = useRouter();
  const { attentionCount } = useAdminNavBadge();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onOpenChange, open]);

  function navigate(href: string) {
    onOpenChange(false);
    router.push(href);
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Cari menu admin"
      description="Ketik nama halaman untuk berpindah cepat."
      className="max-w-md"
    >
      <Command label="Navigasi cepat admin">
        <CommandInput placeholder="Cari menu halaman admin…" className="text-sm" />
        <CommandList className="p-1">
          <CommandEmpty className="py-6 text-center text-xs text-muted-foreground">
            Menu tidak ditemukan.
          </CommandEmpty>
          {ADMIN_NAV_GROUPS.map((group) => (
            <CommandGroup key={group.label ?? "Utama"} heading={group.label ?? "Utama"}>
              {group.items.map(({ href, label, Icon, badgeKey }) => {
                const badgeValue =
                  badgeKey === "applications" && attentionCount !== null && attentionCount > 0
                    ? attentionCount
                    : null;
                return (
                  <CommandItem
                    key={href}
                    value={label}
                    onSelect={() => navigate(href)}
                    className="min-h-10 cursor-pointer gap-2.5 text-[13px]"
                  >
                    <Icon className="size-4 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                    {badgeValue !== null && (
                      <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-secondary px-1.5 text-[11px] font-semibold tabular-nums text-foreground ring-1 ring-border">
                        {numberFormat.format(badgeValue)}
                      </span>
                    )}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          ))}
          {settings && (
            <CommandGroup heading="Akun">
              <CommandItem
                value="Pengaturan akun"
                onSelect={() => navigate("/dashboard/settings")}
                className="min-h-10 cursor-pointer gap-2.5 text-[13px]"
              >
                <Settings className="size-4 text-muted-foreground" aria-hidden />
                <span>Pengaturan</span>
              </CommandItem>
            </CommandGroup>
          )}
          {canLink && (
            <CommandGroup heading="Akun">
              <CommandItem
                value="Tautkan Google"
                onSelect={() => navigate("/auth/link")}
                className="min-h-10 cursor-pointer gap-2.5 text-[13px]"
              >
                <Link2 className="size-4 text-muted-foreground" aria-hidden />
                <span>Tautkan Google</span>
              </CommandItem>
            </CommandGroup>
          )}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}

function AccountMenu({ role }: { role: string }) {
  const router = useRouter();
  const { user, logout, googleLinkStatus } = useAuth();
  const pathname = usePathname();
  const notify = useToast();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const canLink = role !== "Verifikator" && pathname !== "/auth/link" && googleLinkStatus?.canLinkGoogle && !googleLinkStatus.googleLinked;
  const fallbackInitials = role.slice(0, 2).toUpperCase();
  const initials = getInitials(user?.name, fallbackInitials);
  const displayName = user?.name?.trim() || role;
  const displayEmail = user?.email?.trim() || "";

  async function handleLogout() {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    const result = await logout();
    if (!result.ok) {
      notify({ variant: "error", title: result.message });
      setIsLoggingOut(false);
      return;
    }
    router.replace("/sign-in");
  }

  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        aria-label={`Menu profil ${displayName}`}
        className="control-focus inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1 rounded-full px-1 hover:bg-secondary md:min-h-9 md:min-w-0 md:rounded-md md:px-1.5"
      >
        <Avatar size="default" className="size-7 after:hidden">
          <AvatarFallback className="bg-secondary text-[11px] font-semibold text-foreground ring-1 ring-border">
            {initials}
          </AvatarFallback>
        </Avatar>
        <ChevronDown aria-hidden className="hidden size-3.5 text-muted-foreground md:block" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={6} className="z-50">
          <Menu.Popup className="min-w-48 max-w-[min(17rem,calc(100vw-1rem))] origin-top-right rounded-xl border bg-popover p-1 text-popover-foreground shadow-lg outline-none motion-safe:transition-[opacity,translate,scale] motion-safe:duration-150 motion-safe:ease-out motion-safe:data-starting-style:-translate-y-0.5 motion-safe:data-starting-style:scale-[0.97] motion-safe:data-ending-style:-translate-y-0.5 motion-safe:data-ending-style:scale-[0.97] data-starting-style:opacity-0 data-ending-style:opacity-0">
            <div className="px-2.5 py-2 wrap-anywhere">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 text-[13px] leading-4 font-semibold text-foreground">{displayName}</p>
                <span className="shrink-0 rounded-full bg-secondary px-1.5 py-0.5 text-[10px] leading-none font-medium text-secondary-foreground">
                  {role}
                </span>
              </div>
              {displayEmail && (
                <p className="mt-1 text-xs leading-4 text-muted-foreground">{displayEmail}</p>
              )}
            </div>
            <Menu.Separator className="my-1 border-t" />
            {canLink && (
              <Menu.Item
                className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] outline-none data-highlighted:bg-secondary md:min-h-8"
                onClick={() => router.push("/auth/link")}
              >
                <Link2 className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span>Tautkan Google</span>
              </Menu.Item>
            )}
            <Menu.Separator className="my-1 border-t" />
            <Menu.Item
              disabled={isLoggingOut}
              closeOnClick={false}
              className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-rejected-text outline-none data-highlighted:bg-rejected-surface data-disabled:cursor-not-allowed data-disabled:opacity-60 md:min-h-8"
              onClick={() => void handleLogout()}
            >
              {isLoggingOut ? <Spinner aria-hidden className="size-4 shrink-0" /> : <LogOut className="size-4 shrink-0" aria-hidden />}
              <span>{isLoggingOut ? "Sedang keluar…" : "Keluar"}</span>
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function WorkspacePanels({
  children,
  path,
  role,
  title,
  navTitle,
  detailLabel,
  dark,
  toggleTheme,
}: {
  children: ReactNode;
  path: string;
  role: string;
  title: string;
  navTitle: string;
  detailLabel?: string;
  dark: boolean;
  toggleTheme: () => void;
}) {
  const { isMobile, open, openMobile, setOpenMobile, toggleSidebar } = Sidebar.useSidebar();
  const { googleLinkStatus } = useAuth();
  const pathname = usePathname();
  const reduced = useReducedMotion();
  const panel = useRef<PanelImperativeHandle>(null);
  const sidebarTrigger = useRef<HTMLButtonElement>(null);
  const expandedWidth = useRef(232);
  const [commandOpen, setCommandOpen] = useState(false);

  const isAdmin = role === "Admin";
  const canLink = Boolean(
    pathname !== "/auth/link" && googleLinkStatus?.canLinkGoogle && !googleLinkStatus.googleLinked,
  );

  useEffect(() => {
    const storedWidth = Number(localStorage.getItem("siyudisium-sidebar-width"));
    if (storedWidth >= 224 && storedWidth <= 240) expandedWidth.current = storedWidth;
  }, []);
  useEffect(() => {
    if (!isMobile) panel.current?.resize(open ? `${expandedWidth.current}px` : "52px");
  }, [isMobile, open]);

  return (
    <>
      {isAdmin && (
        <AdminCommandPalette open={commandOpen} onOpenChange={setCommandOpen} canLink={canLink} />
      )}

      {/* Mobile navigation drawer */}
      <Dialog.Root open={isMobile && openMobile} onOpenChange={setOpenMobile}>
        <Dialog.Portal>
          <Dialog.Backdrop transition={{ duration: reduced ? 0 : 0.16 }} className="fixed inset-0 z-40 bg-black/35" />
          <BaseDialog.Popup
            finalFocus={sidebarTrigger}
            hidden={false}
            render={<Slide direction="right" offset={280} transition={{ duration: reduced ? 0 : 0.18, ease: "easeOut" }} />}
            className="fixed inset-y-0 left-0 z-50 flex w-[clamp(264px,74vw,296px)] max-w-[calc(100vw-2rem)] flex-col border-r bg-background text-foreground data-closed:pointer-events-none"
          >
            <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b px-3">
              <Dialog.Title className="sr-only">Menu</Dialog.Title>
              <div role="img" aria-label="SIYudisium UISI" className="min-w-0 flex-1">
                <Image
                  src="/assets/auth/LogoSIYudisium5.png"
                  alt=""
                  width={2818}
                  height={1408}
                  sizes="80px"
                  loading="eager"
                  className="h-10 w-auto max-w-[170px] object-contain object-left"
                />
              </div>
              <Dialog.Close
                render={
                  <WorkspaceButton variant="ghost" className="size-11 shrink-0 [&_svg]:size-4" aria-label="Tutup menu">
                    <X />
                  </WorkspaceButton>
                }
              />
            </div>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <SidebarNav mobile compact={false} path={path} role={role} title={navTitle} />
            </div>
          </BaseDialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>

      <ResizablePanelGroup
        orientation="horizontal"
        style={{ overflow: "visible" }}
        className="min-h-screen supports-[height:100dvh]:min-h-dvh"
        onLayoutChanged={() => {
          const width = Math.round(panel.current?.getSize().inPixels ?? 0);
          if (!isMobile && open && width >= 224 && width <= 240 && width !== expandedWidth.current) {
            expandedWidth.current = width;
            localStorage.setItem("siyudisium-sidebar-width", String(width));
          }
        }}
      >
        <ResizablePanel
          id="workspace-navigation"
          panelRef={panel}
          defaultSize={isMobile ? "0px" : open ? "232px" : "52px"}
          minSize={isMobile ? "0px" : open ? "224px" : "52px"}
          maxSize={isMobile ? "0px" : open ? "240px" : "52px"}
          groupResizeBehavior="preserve-pixel-size"
          disabled={isMobile || !open}
          className="bg-background"
          style={{ overflow: "visible" }}
        >
          <aside
            inert={isMobile}
            className="sticky top-0 flex h-screen flex-col overflow-hidden bg-background supports-[height:100dvh]:h-dvh"
          >
            {!isMobile && (
              <SidebarNav
                compact={!open}
                path={path}
                role={role}
                title={navTitle}
                onToggleDesktop={toggleSidebar}
              />
            )}
          </aside>
        </ResizablePanel>

        <ResizableHandle
          aria-label="Ubah lebar sidebar"
          disabled={isMobile || !open}
          className={isMobile || !open ? "hidden" : "control-focus w-px hover:bg-primary"}
        />

        <ResizablePanel id="workspace-main" minSize="0px" style={{ overflow: "visible" }}>
          <div className="flex min-h-screen min-w-0 flex-col bg-surface supports-[height:100dvh]:min-h-dvh">
            <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-surface px-2.5 md:px-5">
              <div className="flex min-w-0 items-center gap-2">
                {isMobile && (
                  <WorkspaceButton
                    ref={sidebarTrigger}
                    variant="ghost"
                    aria-label="Buka menu"
                    aria-expanded={openMobile}
                    onClick={toggleSidebar}
                    className="size-11 shrink-0 p-0 [&_svg]:size-5"
                  >
                    <MenuIcon aria-hidden />
                  </WorkspaceButton>
                )}

                {isAdmin ? (
                  <button
                    type="button"
                    onClick={() => setCommandOpen(true)}
                    aria-label="Cari menu (Ctrl+K)"
                    className="control-focus hidden h-9 w-56 cursor-pointer items-center justify-between gap-2 rounded-md border border-border bg-secondary/50 px-2.5 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground md:inline-flex lg:w-64"
                  >
                    <span className="inline-flex min-w-0 items-center gap-2">
                      <Search className="size-3.5 shrink-0" aria-hidden />
                      <span className="truncate">Cari menu…</span>
                    </span>
                    <kbd className="shrink-0 rounded border bg-surface px-1.5 py-0.5 font-mono text-[10px] leading-none text-muted-foreground">
                      Ctrl K
                    </kbd>
                  </button>
                ) : null}

                <Breadcrumb aria-label="Lokasi halaman" className={isAdmin ? "md:hidden" : undefined}>
                  <BreadcrumbList className={detailLabel ? "min-w-0 flex-nowrap gap-1 text-xs" : "text-xs"}>
                    {(!isMobile || detailLabel) && title !== role && (
                      <>
                        <BreadcrumbItem className={detailLabel ? "shrink-0" : undefined}>{role}</BreadcrumbItem>
                        <BreadcrumbSeparator />
                      </>
                    )}
                    <BreadcrumbItem className={detailLabel ? "shrink-0" : undefined}>
                      {detailLabel ? <span>{title}</span> : <BreadcrumbPage className="font-medium md:font-normal">{title}</BreadcrumbPage>}
                    </BreadcrumbItem>
                    {detailLabel && <>
                      <BreadcrumbSeparator />
                      <BreadcrumbItem className="min-w-0">
                        <BreadcrumbPage title={detailLabel} className="block truncate">{detailLabel}</BreadcrumbPage>
                      </BreadcrumbItem>
                    </>}
                  </BreadcrumbList>
                </Breadcrumb>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {isAdmin && (
                  <WorkspaceButton
                    type="button"
                    variant="ghost"
                    aria-label="Cari menu"
                    onClick={() => setCommandOpen(true)}
                    className="size-11 p-0 md:hidden [&_svg]:size-4"
                  >
                    <Search aria-hidden />
                  </WorkspaceButton>
                )}
                <WorkspaceButton type="button" variant="ghost" aria-label={dark ? "Ubah ke tema terang" : "Ubah ke tema gelap"} onClick={toggleTheme} className="size-11 p-0 md:size-9">
                  <motion.span key={dark ? "dark" : "light"} initial={reduced ? false : { opacity: 0, rotate: -90 }} animate={{ opacity: 1, rotate: 0 }} transition={{ duration: reduced ? 0 : 0.2 }} className="inline-flex">{dark ? <Sun aria-hidden className="size-4" /> : <Moon aria-hidden className="size-4" />}</motion.span>
                </WorkspaceButton>
                <AccountMenu role={role} />
              </div>
            </header>
            <ToastSlot className="relative z-30 h-0" />
            {children}
          </div>
        </ResizablePanel>
      </ResizablePanelGroup>
    </>
  );
}

export function WorkspaceShell({
  children,
  path,
  role,
  title,
  navTitle = title,
  detailLabel,
}: {
  children: ReactNode;
  path: string;
  role: string;
  title: string;
  navTitle?: string;
  detailLabel?: string;
}) {
  const [theme, setTheme] = useState<Theme>(() => {
    if (typeof window === "undefined") return "system";
    const stored = localStorage.getItem("siyudisium-workspace-theme");
    return stored === "light" || stored === "dark" ? stored : "system";
  });
  const [open, setOpen] = useState(
    () => typeof window === "undefined" || localStorage.getItem("siyudisium-sidebar-open") !== "false",
  );
  const [attentionCount, setAttentionCount] = useState<number | null>(null);
  const systemDark = useSyncExternalStore(
    subscribeToSystemTheme,
    () => window.matchMedia(darkScheme).matches,
    () => false,
  );
  const dark = theme === "dark" || (theme === "system" && systemDark);
  const badgeContext = useMemo(
    () => ({ attentionCount, setAttentionCount }),
    [attentionCount],
  );

  return (
    <MotionConfig reducedMotion="user">
      <AdminNavBadgeContext.Provider value={badgeContext}>
        <Sidebar.Provider
          open={open}
          onOpenChange={(value) => {
            setOpen(value);
            localStorage.setItem("siyudisium-sidebar-open", String(value));
          }}
          data-workspace-theme={theme}
          className="min-h-screen bg-background text-(length:--workspace-text) leading-5 text-foreground supports-[height:100dvh]:min-h-dvh"
        >
          <WorkspacePanels
            path={path}
            role={role}
            title={title}
            navTitle={navTitle}
            detailLabel={detailLabel}
            dark={dark}
            toggleTheme={() => {
              const next = dark ? "light" : "dark";
              setTheme(next);
              localStorage.setItem("siyudisium-workspace-theme", next);
            }}
          >
            {children}
          </WorkspacePanels>
        </Sidebar.Provider>
      </AdminNavBadgeContext.Provider>
    </MotionConfig>
  );
}

