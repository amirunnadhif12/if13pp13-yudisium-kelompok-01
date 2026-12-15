"use client";

import { Dialog } from "@animate-ui/react/primitives/base-ui/dialog";
import { Slide } from "@animate-ui/react/primitives/effects/slide";
import * as Sidebar from "@animate-ui/react/primitives/sidebar";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { CalendarDays, ClipboardList, GraduationCap, Link2, ListChecks, Moon, PanelLeftClose, PanelLeftOpen, Sun, Users, X } from "lucide-react";
import { MotionConfig, useReducedMotion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { PanelImperativeHandle } from "react-resizable-panels";
import { AuthAlert } from "@/components/auth/auth-alert";
import { useAuth } from "@/components/auth/auth-provider";
import { LogoutButton } from "@/components/auth/logout-button";
import { Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { ToastSlot } from "@/components/ui/toast";
import { WorkspaceButton, WorkspaceTooltip } from "./workspace-controls";

type Theme = "light" | "dark" | "system";
const darkScheme = "(prefers-color-scheme: dark)";

function subscribeToSystemTheme(listener: () => void) {
  const media = window.matchMedia(darkScheme);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

function SidebarContent({ compact, dark, path, role, title, mobile = false }: {
  compact: boolean; dark: boolean; path: string; role: string; title: string; mobile?: boolean;
}) {
  const { setOpenMobile } = Sidebar.useSidebar();
  const { googleLinkStatus } = useAuth();
  const pathname = usePathname();
  const canLink = pathname !== "/auth/link" && googleLinkStatus?.canLinkGoogle && !googleLinkStatus.googleLinked;
  const [error, setError] = useState("");
  const navItems =
    role === "Admin"
      ? [
          { href: "/dashboard/admin/users", label: "Manajemen Pengguna", Icon: Users },
          { href: "/dashboard/admin/applications", label: "Pemantauan Pengajuan", Icon: ClipboardList },
          { href: "/dashboard/admin/periods", label: "Periode Yudisium", Icon: CalendarDays },
          { href: "/dashboard/admin/requirements", label: "Persyaratan Yudisium", Icon: ListChecks },
        ]
      : [
          {
            href: path,
            label: title,
            Icon: role.startsWith("Verifikator") ? ListChecks : GraduationCap,
          },
        ];
  return (
    <Sidebar.Highlight animateOnHover={false} className={`flex h-full min-w-0 flex-col gap-3 ${mobile ? "p-3 text-sm [--workspace-control:2.75rem]" : "p-2"}`}>
      <div role="img" aria-label="SIYudisium UISI" className="relative h-12 shrink-0">
        <Image src={dark ? "/assets/auth/LogoSIYudisium3.png" : "/assets/auth/LogoSIYudisium1.png"} alt="" width={709} height={354} sizes="140px" loading="eager"
          className={`absolute top-1/2 left-0 h-auto w-35 max-w-none -translate-y-1/2 motion-safe:transition-opacity motion-safe:duration-150 ${compact ? "opacity-0" : "opacity-100 motion-safe:delay-40"}`} />
        <Image src="/assets/auth/LogoSIYudisium2.png" alt="" width={32} height={32} loading="eager"
          className={`absolute top-1/2 left-0.5 h-auto w-8 max-w-none -translate-y-1/2 motion-safe:transition-opacity motion-safe:duration-150 ${compact ? "opacity-100" : "opacity-0"}`} />
      </div>
      <nav aria-label="Menu portal" className="flex flex-col gap-1">
        {navItems.map(({ href, label, Icon }) => {
          const itemActive = pathname === href;
          const link = (
            <Link key={href} href={href} onClick={() => setOpenMobile(false)} aria-label={label} aria-current={itemActive ? "page" : undefined}
              className={`control-focus flex min-h-(--workspace-control) items-center gap-2 rounded-md font-medium ${mobile ? "px-3" : "px-2"} ${itemActive ? "bg-selection-surface text-primary" : "hover:bg-selection-surface"} ${compact ? "justify-center" : ""}`}>
              <Icon className="size-4 shrink-0" aria-hidden />
              {!compact && <span className={mobile ? "min-w-0 wrap-anywhere" : "min-w-0 truncate"}>{label}</span>}
            </Link>
          );
          return compact ? <WorkspaceTooltip key={href} label={label} trigger={link} /> : link;
        })}
      </nav>
      {!compact && canLink && (
        <Link href="/auth/link" className="control-focus flex min-h-(--workspace-control) items-center rounded-md px-2 hover:bg-selection-surface"><span className="min-w-0 truncate">Tautkan Google</span></Link>
      )}
      {compact && canLink && (
        <WorkspaceTooltip label="Tautkan Google" trigger={<Link href="/auth/link" aria-label="Tautkan Google"
          className="control-focus grid min-h-(--workspace-control) place-items-center rounded-md hover:bg-selection-surface"><Link2 className="size-4" aria-hidden /></Link>} />
      )}
      <div className="mt-auto min-w-0">
        {error && !compact && <AuthAlert variant="error" role="alert">{error}</AuthAlert>}
        {error && compact && <p role="alert" className="sr-only">{error}</p>}
        <LogoutButton compact iconOnly={compact} onError={setError} className={mobile ? "px-3 text-sm [&_svg]:size-4" : undefined} />
      </div>
    </Sidebar.Highlight>
  );
}

function WorkspacePanels({ children, path, role, title, navTitle, dark, toggleTheme }: {
  children: ReactNode; path: string; role: string; title: string; navTitle: string; dark: boolean; toggleTheme: () => void;
}) {
  const { isMobile, open, openMobile, setOpenMobile, toggleSidebar } = Sidebar.useSidebar();
  const reduced = useReducedMotion();
  const panel = useRef<PanelImperativeHandle>(null);
  const sidebarTrigger = useRef<HTMLButtonElement>(null);
  const expandedWidth = useRef(232);

  useEffect(() => {
    const storedWidth = Number(localStorage.getItem("siyudisium-sidebar-width"));
    if (storedWidth >= 224 && storedWidth <= 240) expandedWidth.current = storedWidth;
  }, []);
  useEffect(() => {
    if (!isMobile) panel.current?.resize(open ? `${expandedWidth.current}px` : "52px");
  }, [isMobile, open]);

  return (
    <>
      <Dialog.Root open={isMobile && openMobile} onOpenChange={setOpenMobile}>
        <Dialog.Portal>
          <Dialog.Backdrop transition={{ duration: reduced ? 0 : 0.16 }} className="fixed inset-0 z-40 bg-black/35" />
          <BaseDialog.Popup finalFocus={sidebarTrigger} hidden={false}
            render={<Slide direction="right" offset={280} transition={{ duration: reduced ? 0 : 0.18, ease: "easeOut" }} />}
            className="fixed inset-y-0 left-0 z-50 flex w-[clamp(260px,65vw,280px)] max-w-[calc(100vw-2rem)] flex-col border-r bg-background text-foreground data-closed:pointer-events-none">
            <div className="flex shrink-0 items-center justify-between gap-2 px-3 pt-2">
              <Dialog.Title className="text-sm font-semibold">Menu</Dialog.Title>
              <Dialog.Close render={<WorkspaceButton variant="ghost" className="size-11 [&_svg]:size-4" aria-label="Tutup menu"><X /></WorkspaceButton>} />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <SidebarContent mobile compact={false} dark={dark} path={path} role={role} title={navTitle} />
            </div>
          </BaseDialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
      <ResizablePanelGroup orientation="horizontal" className="min-h-svh" onLayoutChanged={() => {
        const width = Math.round(panel.current?.getSize().inPixels ?? 0);
        if (!isMobile && open && width >= 224 && width <= 240 && width !== expandedWidth.current) {
          expandedWidth.current = width;
          localStorage.setItem("siyudisium-sidebar-width", String(width));
        }
      }}>
        <ResizablePanel id="workspace-navigation" panelRef={panel}
          defaultSize={isMobile ? "0px" : open ? "232px" : "52px"}
          minSize={isMobile ? "0px" : open ? "224px" : "52px"}
          maxSize={isMobile ? "0px" : open ? "240px" : "52px"}
          groupResizeBehavior="preserve-pixel-size" disabled={isMobile || !open}>
          <aside inert={isMobile} className="h-svh overflow-x-hidden overflow-y-auto bg-background">
            {!isMobile && <SidebarContent compact={!open} dark={dark} path={path} role={role} title={navTitle} />}
          </aside>
        </ResizablePanel>
        <ResizableHandle aria-label="Ubah lebar sidebar" disabled={isMobile || !open}
          className={isMobile || !open ? "hidden" : "control-focus w-px hover:bg-primary"} />
        <ResizablePanel id="workspace-main" minSize="0px">
          <div className="flex min-h-svh min-w-0 flex-col bg-surface">
            <header className="flex min-h-12 flex-wrap items-center justify-between gap-1 border-b px-3 md:px-5">
              <div className="flex min-w-0 items-center gap-2">
                <WorkspaceButton ref={sidebarTrigger} variant="ghost" aria-label={isMobile ? "Buka menu" : open ? "Ciutkan sidebar" : "Perluas sidebar"}
                  aria-expanded={isMobile ? openMobile : open} onClick={toggleSidebar}>
                  <Sidebar.TriggerIcon open={<PanelLeftClose />} closed={<PanelLeftOpen />} transition={{ duration: reduced ? 0 : 0.16 }} />
                  {isMobile && "Menu"}
                </WorkspaceButton>
                <Breadcrumb aria-label="Lokasi halaman">
                  <BreadcrumbList className="text-xs">
                    {title !== role && <><BreadcrumbItem>{role}</BreadcrumbItem><BreadcrumbSeparator /></>}
                    <BreadcrumbItem><BreadcrumbPage>{title}</BreadcrumbPage></BreadcrumbItem>
                  </BreadcrumbList>
                </Breadcrumb>
              </div>
              <WorkspaceTooltip label="Ganti tema" trigger={
                <WorkspaceButton type="button" variant="ghost" aria-label="Ganti tema" aria-pressed={dark} onClick={toggleTheme}>
                  {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
                </WorkspaceButton>
              } />
            </header>
            <ToastSlot className="relative z-30 h-0" />
            {children}
          </div>
        </ResizablePanel>
      </ResizablePanelGroup>
    </>
  );
}

export function WorkspaceShell({ children, path, role, title, navTitle = title }: {
  children: ReactNode; path: string; role: string; title: string; navTitle?: string;
}) {
  const [theme, setTheme] = useState<Theme>(() => {
    if (typeof window === "undefined") return "system";
    const stored = localStorage.getItem("siyudisium-workspace-theme");
    return stored === "light" || stored === "dark" ? stored : "system";
  });
  const [open, setOpen] = useState(() => typeof window === "undefined" || localStorage.getItem("siyudisium-sidebar-open") !== "false");
  const systemDark = useSyncExternalStore(subscribeToSystemTheme, () => window.matchMedia(darkScheme).matches, () => false);
  const dark = theme === "dark" || (theme === "system" && systemDark);

  return (
    <MotionConfig reducedMotion="user">
      <Sidebar.Provider open={open} onOpenChange={(value) => { setOpen(value); localStorage.setItem("siyudisium-sidebar-open", String(value)); }}
        data-workspace-theme={theme} className="min-h-svh bg-background text-(length:--workspace-text) leading-5 text-foreground">
        <WorkspacePanels path={path} role={role} title={title} navTitle={navTitle} dark={dark} toggleTheme={() => {
          const next = dark ? "light" : "dark";
          setTheme(next);
          localStorage.setItem("siyudisium-workspace-theme", next);
        }}>{children}</WorkspacePanels>
      </Sidebar.Provider>
    </MotionConfig>
  );
}
