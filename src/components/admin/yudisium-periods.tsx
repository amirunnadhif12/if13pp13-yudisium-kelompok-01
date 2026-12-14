"use client";

import { Root as Pagination } from "@animate-ui/react/primitives/pagination";
import { Menu } from "@base-ui/react/menu";
import { ChevronLeft, ChevronRight, EllipsisVertical, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Lock } from "@/components/animate-ui/icons/lock";
import { LockOpen } from "@/components/animate-ui/icons/lock-open";
import { Pencil } from "@/components/animate-ui/icons/pencil";
import { AuthAlert } from "@/components/auth/auth-alert";
import { useAuth } from "@/components/auth/auth-provider";
import { WorkspaceButton } from "@/components/dashboard/workspace-controls";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { periodStatusAction, YUDISIUM_PERIOD_PAGE_SIZE, YUDISIUM_TIME_ZONE, type YudisiumPeriod, type YudisiumPeriodPage } from "@/lib/yudisium-periods";
import { AdminCard, AdminCardField, adminCardFields, AdminCardSkeletons, AdminResults } from "./admin-results";
import { YudisiumPeriodDialog, type PeriodAction } from "./yudisium-period-dialog";

const date = new Intl.DateTimeFormat("id-ID", { timeZone: YUDISIUM_TIME_ZONE, dateStyle: "medium" });
const time = new Intl.DateTimeFormat("id-ID", { timeZone: YUDISIUM_TIME_ZONE, timeStyle: "short", hourCycle: "h23" });
const tableHead = "px-3 text-xs font-medium text-muted-foreground";
const tableCell = "px-3 py-2 whitespace-normal";

function PeriodStatus({ period }: { period: YudisiumPeriod }) {
  const open = period.status === "open";
  const Icon = open ? LockOpen : Lock;
  return <Badge variant="secondary" className={`h-6 gap-1.5 rounded-sm text-xs font-medium ${open ? "bg-verified-surface text-verified-text" : ""}`}>
    <span aria-hidden className="inline-flex"><Icon className="size-4" /></span>{open ? "Terbuka" : "Tertutup"}
    {period.status === "scheduled" && <span className="sr-only">, akan dibuka sesuai jadwal</span>}
  </Badge>;
}

function PeriodTime({ value, compact }: { value: string | null; compact?: boolean }) {
  return value
    ? <time dateTime={value} className={`block leading-5 tabular-nums ${compact ? "text-[13px]" : "text-sm"}`}>
      <span className="block">{date.format(new Date(value))}</span>
      <span className="block text-xs leading-4 text-muted-foreground">{time.format(new Date(value))} WIB</span>
    </time>
    : <span className="text-xs text-muted-foreground">Belum diatur</span>;
}

function PeriodMenu({ period, onAction, mobile }: { period: YudisiumPeriod; onAction: (action: PeriodAction) => void; mobile?: boolean }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const StatusIcon = period.isActive ? Lock : LockOpen;
  const itemClass = "flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-[13px] font-normal outline-none data-highlighted:bg-secondary";
  function openDialog(kind: "schedule" | "status") {
    if (trigger.current) onAction({ kind, period, trigger: trigger.current });
  }
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger ref={trigger} render={<WorkspaceButton small variant="ghost" className={mobile ? "size-11 shrink-0 [&_svg]:size-4" : "px-2 [&_svg]:size-4"}
        aria-label={`Menu periode ${period.name}`} />}><EllipsisVertical aria-hidden /></Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={5} className="z-40">
          <Menu.Popup className="min-w-44 rounded-md border bg-popover p-1 text-foreground motion-safe:transition-opacity motion-safe:duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0">
            <Menu.Item className={itemClass} onClick={() => openDialog("schedule")}><Pencil className="size-4 text-muted-foreground" aria-hidden />Ubah jadwal</Menu.Item>
            <Menu.Item className={itemClass} onClick={() => openDialog("status")}><StatusIcon className="size-4 text-muted-foreground" aria-hidden />{periodStatusAction(period)}</Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function YudisiumPeriods() {
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: YudisiumPeriodPage; error?: string }>();
  const [action, setAction] = useState<PeriodAction>();
  const { refreshUser } = useAuth();
  const notify = useToast();
  const key = `${page}:${revision}`;
  const pending = result?.key !== key;
  const data = result?.data;

  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        if (abort.signal.aborted) return;
        const response = await fetch(`/api/admin/yudisium-periods?page=${page}`, { signal: abort.signal, cache: "no-store" });
        const body = await response.json();
        if (abort.signal.aborted) return;
        if (response.status === 401 || response.status === 403) {
          setResult({ key, error: "Akses daftar periode berakhir." });
          void refreshUser();
        } else if (!response.ok) {
          setResult((previous) => ({ key, data: previous?.data, error: body.error?.message ?? "Daftar periode gagal dimuat." }));
        } else {
          const lastPage = Math.max(1, Math.ceil(body.data.total / YUDISIUM_PERIOD_PAGE_SIZE));
          if (page > lastPage) {
            setPage(lastPage);
            return;
          }
          setResult({ key, data: body.data });
        }
      } catch {
        if (!abort.signal.aborted) setResult((previous) => ({ key, data: previous?.data, error: "Daftar periode gagal dimuat." }));
      }
    }
    queueMicrotask(() => void load());
    return () => abort.abort();
  }, [key, page, refreshUser]);

  const refresh = () => setRevision((value) => value + 1);
  const error = pending ? undefined : result?.error;
  const periods = data?.periods ?? [];
  useEffect(() => {
    if (pending || !data || error) return;
    const now = Date.now();
    const boundaries = data.periods.map((period) => period.status === "scheduled" ? period.startsAt : period.status === "open" ? period.endsAt : null);
    const next = Math.min(...boundaries.flatMap((value) => value && Date.parse(value) > now ? [Date.parse(value)] : []));
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => setRevision((value) => value + 1), Math.min(next - now + 100, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [data, error, pending]);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-(length:--workspace-title) leading-7 font-semibold tracking-tight">Periode Yudisium</h1>
        <WorkspaceButton className="min-h-11 shrink-0 sm:min-h-(--workspace-control)"
          onClick={(event) => setAction({ kind: "create", trigger: event.currentTarget })}><Plus aria-hidden />Buat periode</WorkspaceButton>
      </div>
      {error && <div className="space-y-2">
        <AuthAlert variant="error" role="alert">{error}</AuthAlert>
        <WorkspaceButton variant="outline" onClick={refresh}>Coba lagi</WorkspaceButton>
      </div>}
      {pending && !data && <><span className="sr-only" role="status">Memuat daftar periode…</span><AdminCardSkeletons /></>}
      {data && (periods.length === 0 ? (
        <p className="rounded-lg border px-4 py-6 text-center text-sm text-muted-foreground">Belum ada periode yudisium.</p>
      ) : (
        <AdminResults pending={pending}
          renderTable={() => (
            <div className="rounded-lg border">
              <Table scrollLabel="Daftar periode yudisium" className="text-[13px]">
                <TableHeader className="bg-secondary">
                  <TableRow><TableHead scope="col" className={tableHead}>Periode Yudisium</TableHead>
                    <TableHead scope="col" className={`${tableHead} whitespace-normal`}>Mulai pendaftaran</TableHead>
                    <TableHead scope="col" className={`${tableHead} whitespace-normal`}>Batas pendaftaran</TableHead>
                    <TableHead scope="col" className={tableHead}>Status</TableHead>
                    <TableHead scope="col" className="w-px text-center text-xs"><span className="sr-only">Tindakan</span></TableHead></TableRow>
                </TableHeader>
                <TableBody>{periods.map((period) => (
                  <TableRow key={period.id}>
                    <TableCell className={`${tableCell} wrap-anywhere`}>
                      <span className="block text-[13px] leading-5 font-semibold">{period.name}</span>
                      <span className="block text-xs leading-4 text-muted-foreground">{period.code}</span>
                    </TableCell>
                    <TableCell className={tableCell}><PeriodTime compact value={period.startsAt} /></TableCell>
                    <TableCell className={tableCell}><PeriodTime compact value={period.endsAt} /></TableCell>
                    <TableCell className={tableCell}><PeriodStatus period={period} /></TableCell>
                    <TableCell className="px-2 text-center"><PeriodMenu period={period} onAction={setAction} /></TableCell>
                  </TableRow>
                ))}</TableBody>
              </Table>
            </div>
          )}
          renderCards={() => (
            <ul role="list" aria-label="Daftar periode yudisium" className="space-y-3">
              {periods.map((period) => (
                <AdminCard key={period.id}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 wrap-anywhere">
                      <h2 className="text-sm font-semibold">{period.name}</h2>
                      <p className="text-xs text-muted-foreground">{period.code}</p>
                    </div>
                    <PeriodMenu period={period} onAction={setAction} mobile />
                  </div>
                  <PeriodStatus period={period} />
                  <dl className={adminCardFields}>
                    <AdminCardField label="Mulai pendaftaran"><PeriodTime value={period.startsAt} /></AdminCardField>
                    <AdminCardField label="Batas daftar"><PeriodTime value={period.endsAt} /></AdminCardField>
                  </dl>
                </AdminCard>
              ))}
            </ul>
          )} />
      ))}
      {data && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" lang="en" className="text-xs text-muted-foreground">Showing {periods.length} of {data.total} periods</p>
          {data.total > YUDISIUM_PERIOD_PAGE_SIZE && (
            <Pagination aria-label="Halaman daftar periode" className="flex items-center gap-1 max-md:[--workspace-small-control:2.5rem]">
              <WorkspaceButton small variant="ghost" aria-label="Halaman sebelumnya" disabled={pending || page === 1} onClick={() => setPage(page - 1)}><ChevronLeft aria-hidden /></WorkspaceButton>
              <span className="px-2 text-xs text-muted-foreground">Halaman {page} dari {Math.ceil(data.total / YUDISIUM_PERIOD_PAGE_SIZE)}</span>
              <WorkspaceButton small variant="ghost" aria-label="Halaman berikutnya" disabled={pending || !data.hasNext} onClick={() => setPage(page + 1)}><ChevronRight aria-hidden /></WorkspaceButton>
            </Pagination>
          )}
        </div>
      )}
      {action && <YudisiumPeriodDialog action={action} onClose={() => setAction(undefined)} onReload={() => { setAction(undefined); refresh(); }}
        onSaved={(period) => {
          const title = action.kind === "create" ? "Periode dibuat." : action.kind === "schedule" ? "Jadwal disimpan."
            : period.status === "open" ? "Pendaftaran dibuka." : period.isActive ? "Perubahan pendaftaran disimpan." : "Pendaftaran ditutup.";
          notify({ variant: "success", title });
          if (action.kind === "create") setPage(1);
          setAction(undefined);
          refresh();
        }} />}
    </section>
  );
}
