"use client";

import { Dialog } from "@animate-ui/react/primitives/base-ui/dialog";
import { Progress } from "@animate-ui/react/primitives/base-ui/progress";
import { Select } from "@animate-ui/react/primitives/base-ui/select";
import { Tabs } from "@animate-ui/react/primitives/base-ui/tabs";
import { Slide } from "@animate-ui/react/primitives/effects/slide";
import { Root as Pagination } from "@animate-ui/react/primitives/pagination";
import { SlidingNumber } from "@animate-ui/react/primitives/texts/sliding-number";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { CheckCircle2, ChevronDown, CircleX, Clock, RotateCcw, Search, SlidersHorizontal, X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { DashboardAlert } from "@/components/dashboard/dashboard-alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Empty, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { TableSort, VerifierQueueSortField } from "@/lib/table-sort";
import { cn } from "@/lib/utils";
import {
  listUrl, queueStatuses, rememberVerifierReturn, shimmer, updateQueueUrl, useVerifierData,
  type QueueFilters, type QueueStatus, type UnitStatus, type VerifierList, type VerifierRequestError,
} from "./verifier-applications-data";
import { highlightSpring, useRowMotion } from "./micro-motion";
import { PersonAvatar } from "./person-avatar";
import { SortField, SortHead } from "./table-sort";
import { WorkspaceTooltip } from "./workspace-controls";

const labels = { all: "Total", menunggu: "Menunggu", resubmitted: "Sudah diperbaiki", disetujui: "Disetujui", ditolak: "Ditolak" };
const ALL_PERIODS_VALUE = "__all__";
const statusStyle = {
  menunggu: { icon: Clock, className: "bg-revision-surface text-revision-text" },
  disetujui: { icon: CheckCircle2, className: "bg-verified-surface text-verified-text" },
  ditolak: { icon: CircleX, className: "bg-rejected-surface text-rejected-text" },
};
const defaultFilters: QueueFilters = { q: "", status: "all", periodId: "", page: 1, pageSize: "20", sort: "", direction: "asc" };
const sortColumns: { value: VerifierQueueSortField; label: string; className: string }[] = [
  { value: "student", label: "Mahasiswa / NIM", className: "w-[19%]" },
  { value: "period", label: "Periode", className: "w-[13%]" },
  { value: "files", label: "Progres berkas", className: "w-[13%] text-center" },
  { value: "status", label: "Status", className: "w-[23%]" },
  { value: "waitingDays", label: "Lama menunggu", className: "w-[14%] text-center" },
];
const statusOptions = queueStatuses.map((value) => ({ value, label: value === "all" ? "Semua" : labels[value] }));

function buildPeriodOptions(periods: VerifierList["periods"] | undefined, selectedPeriodId: string) {
  const options = [
    { value: ALL_PERIODS_VALUE, label: "Semua periode" },
    ...(periods ?? []).map((period) => ({
      value: period.id,
      label: period.isOpen ? period.name : `${period.name} (Ditutup)`,
    })),
  ];
  if (selectedPeriodId && !options.some((option) => option.value === selectedPeriodId)) {
    options.push({ value: selectedPeriodId, label: "Periode dipilih" });
  }
  return options;
}

function RevisionBadge({ row }: { row: Row }) {
  if (row.status !== "menunggu" || !row.resubmittedAt || row.revisionCount <= 0) return null;
  return (
    <Badge variant="outline" className="gap-1 border-transparent bg-waiting-surface text-xs text-waiting-text tabular-nums">
      <RotateCcw className="size-3" aria-hidden />
      Perbaikan ke-{row.revisionCount}
    </Badge>
  );
}

export function ActionStatusBadge({ status }: { status: UnitStatus }) {
  const { icon: Icon, className } = statusStyle[status];
  return (
    <Badge className={cn("h-auto max-w-full items-start whitespace-normal py-1 text-left text-xs leading-4 font-medium", className)}>
      <Icon className="mt-1 shrink-0" aria-hidden />
      <span>{status === "menunggu" ? "Belum Diverifikasi" : "Sudah Diverifikasi"} · {labels[status]}</span>
    </Badge>
  );
}

export function WaitingDays({ days, showPrefix = false }: { days: number | null; showPrefix?: boolean }) {
  return <span className="text-sm text-muted-foreground tabular-nums">{days === null ? "—" : days === 0 ? "Hari ini" : `${showPrefix ? "Menunggu " : ""}${days} hari`}</span>;
}

export function FileProgress({ uploaded, total }: { uploaded: number; total: number }) {
  const reduced = useReducedMotion();
  if (!total) return <span className="text-sm text-muted-foreground">Tanpa persyaratan</span>;
  const percent = Math.round(uploaded / total * 100);
  const label = `${uploaded} dari ${total} berkas terunggah · ${percent}%`;
  return <WorkspaceTooltip label={label} trigger={
    <div tabIndex={0} className="control-focus inline-flex max-w-full flex-col items-center gap-1 rounded-sm text-sm tabular-nums">
      <span>{uploaded}/{total}</span>
      <Progress.Root value={Math.min(uploaded, total)} max={total} aria-label="Progres berkas" aria-valuetext={label} className="w-20 max-w-full">
        <Progress.Track className="h-1.5 overflow-hidden rounded-full bg-muted">
          <Progress.Indicator className={cn("h-full rounded-full", uploaded >= total ? "bg-verified-text" : "bg-revision-text")} transition={{ duration: reduced ? 0 : 0.18, ease: "easeOut" }} />
        </Progress.Track>
      </Progress.Root>
    </div>
  } />;
}

function FilterSelect<T extends string>({ id, label, value, options, onChange, className, stacked = false }: {
  id: string; label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; className?: string; stacked?: boolean;
}) {
  const reduced = useReducedMotion();
  return <div className={cn("min-w-0 text-sm", stacked ? "flex flex-col gap-1" : "flex flex-wrap items-center gap-2")}>
    <Label id={`${id}-label`} htmlFor={id}>{label}</Label>
    <Select.Root<T> items={options} value={value} modal={false} onValueChange={(choice) => { if (choice !== null) onChange(choice); }}>
      <Select.Trigger id={id} aria-labelledby={`${id}-label`} className={cn("control-focus inline-flex min-h-11 min-w-16 items-center justify-between gap-2 rounded-md border border-input bg-surface px-2 md:min-h-8", className)}>
        <Select.Value className="truncate" /> <Select.Icon render={<ChevronDown className="size-3.5 shrink-0" aria-hidden />} />
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner alignItemWithTrigger={false} sideOffset={4} collisionPadding={8} className="z-[60]">
          <Select.Popup transition={{ duration: reduced ? 0 : 0.16, ease: "easeOut" }} className="max-h-72 min-w-(--anchor-width) overflow-y-auto rounded-md border bg-popover p-1 text-sm shadow-overlay">
            <Select.List aria-labelledby={`${id}-label`}>
              {options.map((option) => <Select.Item key={option.value} value={option.value} label={option.label}
                className="flex min-h-11 cursor-default items-center gap-2 rounded-sm px-2 outline-none data-highlighted:bg-selection-surface data-selected:font-semibold md:min-h-8">
                <Select.ItemIndicator><CheckCircle2 className="size-3.5 shrink-0" aria-hidden /></Select.ItemIndicator>
                <Select.ItemText>{option.label}</Select.ItemText>
              </Select.Item>)}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  </div>;
}

function MobileFilters({ filters, periods, resettable, onApply }: {
  filters: QueueFilters;
  periods: VerifierList["periods"] | undefined;
  resettable: boolean;
  onApply: (draft: QueueFilters, resetSearch: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(filters);
  const [resetSearch, setResetSearch] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const reduced = useReducedMotion();
  const count = Number(filters.status !== "all") + Number(Boolean(filters.periodId));
  const periodOptions = buildPeriodOptions(periods, draft.periodId);

  useEffect(() => {
    const desktop = matchMedia("(min-width: 48rem)");
    const close = () => { if (desktop.matches) setOpen(false); };
    desktop.addEventListener("change", close);
    return () => desktop.removeEventListener("change", close);
  }, []);

  return <div className="shrink-0 md:hidden">
    <Dialog.Root open={open} onOpenChange={(next) => {
      if (next) { setDraft(filters); setResetSearch(false); }
      setOpen(next);
    }}>
      <Dialog.Trigger render={<Button ref={trigger} variant="outline" className="min-h-11 whitespace-nowrap" />}>
        <SlidersHorizontal aria-hidden /> Filter ({count})
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop transition={{ duration: reduced ? 0 : 0.18, ease: "easeOut" }} className="fixed inset-0 z-40 bg-black/35" />
        <BaseDialog.Popup finalFocus={trigger} hidden={false}
          render={<Slide direction="up" offset={300} transition={{ duration: reduced ? 0 : 0.2, ease: "easeOut" }} />}
          className="fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] space-y-4 overflow-y-auto [scrollbar-gutter:stable] rounded-t-xl border bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] data-closed:pointer-events-none">
          <div className="flex items-center justify-between">
            <Dialog.Title className="text-base font-semibold">Filter Antrean</Dialog.Title>
            <Dialog.Close render={<Button variant="ghost" size="icon" className="min-h-11 min-w-11" aria-label="Tutup filter" />}><X aria-hidden /></Dialog.Close>
          </div>
          <FilterSelect id="verifier-mobile-period" label="Periode" stacked className="w-full" options={periodOptions}
            value={draft.periodId || ALL_PERIODS_VALUE}
            onChange={(choice) => setDraft({ ...draft, periodId: choice === ALL_PERIODS_VALUE ? "" : choice })} />
          <FilterSelect id="verifier-mobile-status" label="Status" stacked className="w-full" options={statusOptions} value={draft.status} onChange={(status) => setDraft({ ...draft, status })} />
          <div className="flex flex-wrap justify-end gap-2">
            {(resettable || draft.status !== "all" || draft.periodId) && <Button variant="ghost" className="min-h-11" onClick={() => { setDraft(defaultFilters); setResetSearch(true); }}>Atur ulang filter</Button>}
            <Button className="min-h-11" onClick={() => {
              onApply(draft, resetSearch);
              setOpen(false);
            }}>Terapkan</Button>
          </div>
        </BaseDialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  </div>;
}

export function VerifierLoadError({ error, queue = false, retry }: { error: VerifierRequestError; queue?: boolean; retry: () => void }) {
  const { user } = useAuth();
  const periodMissing = error.code === "YUDISIUM_PERIOD_NOT_FOUND";
  const message = error.status === 401 ? "Sesi berakhir. Masuk kembali."
    : error.status === 403 ? (queue ? "Anda tidak memiliki akses ke antrean ini." : "Anda tidak memiliki akses ke pengajuan ini.")
      : periodMissing ? "Periode tidak ditemukan."
        : error.status === 404 ? "Pengajuan tidak ditemukan."
          : error.status === 422 ? "Parameter pengajuan tidak valid."
            : queue ? "Gagal memuat antrean." : "Gagal memuat pengajuan.";
  return <div className="space-y-2">
    <DashboardAlert variant="error">{message}</DashboardAlert>
    {error.status === 401 ? <a href="/sign-in" className={buttonVariants({ variant: "outline", className: "min-h-11" })}
      onClick={() => { if (user) rememberVerifierReturn(user.id); }}>Masuk kembali</a>
      : periodMissing ? <Button variant="outline" onClick={() => updateQueueUrl({ periodId: "", page: 1 })}>Kembali ke semua periode</Button>
        : error.status === 0 || error.status >= 500 ? <Button variant="outline" onClick={retry}>Coba lagi</Button> : null}
  </div>;
}

type Row = VerifierList["items"][number];

function StudentIdentity({ student }: { student: Row["student"] }) {
  return <div className="flex min-w-0 items-center gap-2">
    <PersonAvatar name={student.name} url={student.avatarUrl} />
    <div className="min-w-0">
      <p className="font-semibold wrap-anywhere">{student.name}</p>
      {student.nim && <p className="font-mono text-xs text-muted-foreground tabular-nums wrap-anywhere">{student.nim}</p>}
    </div>
  </div>;
}

export function VerifierQueue({ filters, revision, onOpen }: {
  filters: QueueFilters; revision: number; onOpen: (id: string, trigger: HTMLElement) => void;
}) {
  const queue = useVerifierData<VerifierList>(listUrl({ ...filters, pageSize: "20" }), revision, true);
  const data = queue.data;
  const reduced = useReducedMotion();
  const [draft, setDraft] = useState({ source: filters.q, value: filters.q });
  const search = draft.source === filters.q ? draft.value : filters.q;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const searchInput = useRef<HTMLInputElement>(null);
  const resettable = Boolean(filters.q || filters.periodId || filters.status !== "all");
  const rows = data?.items ?? [];
  const pagination = data?.pagination;
  const sort = filters.sort ? { id: filters.sort, desc: filters.direction === "desc" } : undefined;
  const changeSort = (next: TableSort<VerifierQueueSortField> | undefined) =>
    updateQueueUrl({ sort: next?.id ?? "", direction: next?.desc ? "desc" : "asc", page: 1 });
  const rowMotion = useRowMotion(pagination?.page ?? 1);

  useEffect(() => {
    const cancelSearch = () => clearTimeout(timer.current);
    window.addEventListener("popstate", cancelSearch);
    return () => {
      cancelSearch();
      window.removeEventListener("popstate", cancelSearch);
    };
  }, []);
  useEffect(() => {
    if (!queue.pending && pagination && pagination.totalItems > 0 && filters.page > pagination.totalPages) {
      updateQueueUrl({ page: pagination.totalPages }, true);
    }
  }, [filters.page, pagination, queue.pending]);

  function submitSearch(value: string) {
    clearTimeout(timer.current);
    const q = value.trim();
    setDraft({ source: q, value: q });
    updateQueueUrl({ q, page: 1 });
  }

  function rowAction(row: Row, mobile = false) {
    const label = row.verified ? "Lihat detail" : "Periksa";
    return <Button size="sm" variant="outline"
      disabled={queue.pending} className={mobile ? "min-h-[44px] w-full" : "min-h-8 w-24 max-w-full"}
      aria-label={`${label} ${row.student.name}`} data-application-trigger={row.applicationId}
      onClick={(event) => onOpen(row.applicationId, event.currentTarget)}>{label}</Button>;
  }

  return <section className="w-full min-w-0 space-y-3" aria-labelledby="verifier-queue-title">
    <div className="flex flex-wrap items-center gap-2">
      <h2 id="verifier-queue-title" tabIndex={-1} className="control-focus text-base font-semibold">Antrean Unit</h2>
      {data?.scope.studyProgramCode && <Badge variant="outline">Prodi: <span className="font-mono">{data.scope.studyProgramCode}</span></Badge>}
    </div>
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border bg-border text-xs md:hidden" aria-label="Ringkasan antrean">
      {queueStatuses.map((status) => <div key={status} className={cn("flex min-w-0 justify-between gap-1 bg-surface px-2 py-2", status === "all" && "col-span-2")}>
        <dt className="text-muted-foreground">{labels[status]}</dt>
        <dd className="font-semibold tabular-nums">{data?.summary[status === "all" ? "total" : status] ?? "—"}</dd>
      </div>)}
    </dl>
    <Tabs.Root value={filters.status} onValueChange={(status) => {
      if (queueStatuses.some((value) => value === status)) updateQueueUrl({ status: status as QueueStatus, page: 1 });
    }} className="min-w-0 space-y-3">
      <Tabs.List aria-label="Filter status pengajuan" activateOnFocus={false} transition={{ duration: reduced ? 0 : 0.18, ease: "easeOut" }}
        className="relative hidden grid-cols-5 gap-1 rounded-lg bg-muted p-1 md:grid">
        {queueStatuses.map((status) => {
          const count = data?.summary[status === "all" ? "total" : status];
          return <Tabs.Tab value={status} key={status} className="control-focus relative flex min-w-0 cursor-pointer items-center justify-center gap-2 rounded-md px-2 py-2 text-sm font-medium text-muted-foreground hover:text-foreground data-active:text-foreground">
            {filters.status === status && <motion.span aria-hidden layoutId="queue-status" layoutDependency={status} transition={highlightSpring}
              className="absolute inset-0 rounded-md bg-[light-dark(#fff,oklch(0.42_0.01_285.9))] shadow-card" />}
            <span className="relative truncate">{labels[status]}</span>
            <span className="relative shrink-0 font-semibold tabular-nums">
              {count === undefined ? <Skeleton className={cn(shimmer, "h-4 w-5 motion-safe:animate-none")} />
                : reduced ? count : <SlidingNumber number={count} initiallyStable transition={{ duration: 0.2, bounce: 0 }} />}
            </span>
          </Tabs.Tab>;
        })}
      </Tabs.List>

      <div className="flex min-w-0 items-end gap-2 md:flex-wrap">
        <form role="search" className="min-w-0 flex-1 md:max-w-xl" onSubmit={(event) => { event.preventDefault(); submitSearch(search); }}>
          <Label htmlFor="verifier-queue-search" className="sr-only md:not-sr-only">Cari Nama/NIM</Label>
          <div className="relative md:mt-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input ref={searchInput} id="verifier-queue-search" type="search" placeholder="Cari nama atau NIM" value={search} maxLength={100}
              className="min-h-11 bg-control-surface pr-11 pl-8 md:min-h-8 md:pr-9 md:text-sm [&::-webkit-search-cancel-button]:appearance-none"
              onChange={(event) => {
                const value = event.target.value;
                clearTimeout(timer.current);
                setDraft({ source: filters.q, value });
                if (!value.trim()) submitSearch("");
                else timer.current = setTimeout(() => submitSearch(value), 350);
              }} />
            {search.trim() && <Button type="button" variant="ghost" size="icon-xs" aria-label="Hapus pencarian"
              className="absolute inset-y-0 right-0 min-h-0 w-11 min-w-0 p-0 text-muted-foreground md:w-9"
              onClick={() => { submitSearch(""); searchInput.current?.focus(); }}>
              <X aria-hidden />
            </Button>}
          </div>
        </form>
        <MobileFilters filters={filters} periods={data?.periods} resettable={resettable} onApply={(values, resetSearch) => {
          if (resetSearch) {
            clearTimeout(timer.current);
            setDraft({ source: "", value: "" });
          }
          updateQueueUrl({ ...(resetSearch ? { q: "" } : {}), status: values.status, pageSize: "20", periodId: values.periodId, page: 1 });
        }} />
        <div className="hidden flex-wrap items-end gap-2 md:flex">
          <FilterSelect
            id="verifier-desktop-period"
            label="Periode"
            stacked
            className="min-w-48 max-w-72"
            options={buildPeriodOptions(data?.periods, filters.periodId)}
            value={filters.periodId || ALL_PERIODS_VALUE}
            onChange={(choice) => updateQueueUrl({ periodId: choice === ALL_PERIODS_VALUE ? "" : choice, page: 1 })}
          />
          {resettable && <Button size="sm" variant="ghost" className="min-h-8" onClick={() => { clearTimeout(timer.current); setDraft({ source: "", value: "" }); updateQueueUrl(defaultFilters); }}>Reset filter</Button>}
        </div>
      </div>

      <Tabs.Panel value={filters.status} render={<div ref={rowMotion} />} className="min-w-0 space-y-3" aria-busy={queue.pending}>
        {queue.pending && <span className="sr-only" role="status">Memuat antrean…</span>}
        {queue.pending && !data && <div className="grid gap-2" aria-hidden>{[0, 1, 2].map((index) => <Skeleton key={index} className={cn(shimmer, "h-24 motion-safe:animate-none md:h-12")} />)}</div>}
        {queue.error && !queue.pending && <VerifierLoadError error={queue.error} queue retry={queue.retry} />}
        {data && !queue.pending && !rows.length && (pagination?.totalItems ?? 0) === 0 && <Empty className="border border-hairline">
          <EmptyTitle>{data.summary.total ? "Tidak ada pengajuan yang cocok." : filters.periodId ? "Belum ada pengajuan untuk periode ini." : "Belum ada pengajuan."}</EmptyTitle>
          {data.summary.total > 0 && resettable && <Button variant="outline" onClick={() => { clearTimeout(timer.current); setDraft({ source: "", value: "" }); updateQueueUrl(defaultFilters); }}>Atur ulang filter</Button>}
        </Empty>}
        {rows.length > 0 && <>
          <div className="data-table hidden md:block">
            <Table className="table-fixed text-sm">
              <TableHeader>
                <TableRow>
                  {sortColumns.map(({ value, label, className }) => (
                    <SortHead key={value} id={value} sort={sort} onSort={changeSort} resettable className={cn("whitespace-normal", className)}>{label}</SortHead>
                  ))}
                  <TableHead className="w-[18%] text-center text-xs text-muted-foreground">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>{rows.map((row) => <TableRow key={row.applicationId} data-row={row.applicationId} className="border-hairline">
                <TableCell className="whitespace-normal"><StudentIdentity student={row.student} /></TableCell>
                <TableCell className="whitespace-normal wrap-anywhere">{row.period.name}</TableCell>
                <TableCell className="text-center whitespace-normal"><FileProgress uploaded={row.uploadedFilesCount} total={row.requiredFilesCount} /></TableCell>
                <TableCell className="whitespace-normal"><div className="flex flex-col items-start gap-1"><ActionStatusBadge status={row.status} /><RevisionBadge row={row} /></div></TableCell>
                <TableCell className="text-center whitespace-normal"><WaitingDays days={row.waitingDays} /></TableCell>
                <TableCell className="p-1 text-center">{rowAction(row)}</TableCell>
              </TableRow>)}</TableBody>
            </Table>
          </div>
          <div className="md:hidden">
            <SortField id="verifier-queue-sort" options={sortColumns} sort={sort} onSort={changeSort} defaultLabel="Urutan antrean" />
          </div>
          <ul className="grid min-w-0 gap-3 md:hidden" aria-label="Daftar pengajuan">
            {rows.map((row) => <li key={row.applicationId} data-row={row.applicationId} className="min-w-0 space-y-2 rounded-xl border border-hairline bg-surface p-4 text-sm shadow-card">
              <div className="grid grid-cols-2 items-start gap-2">
                <StudentIdentity student={row.student} />
                <div className="flex min-w-0 flex-col items-end gap-1 justify-self-end"><ActionStatusBadge status={row.status} /><RevisionBadge row={row} /></div>
              </div>
              <p className="wrap-anywhere">{row.period.name}</p>
              <dl className="grid grid-cols-2 gap-2 text-xs">
                <div><dt className="text-muted-foreground">Berkas</dt><dd><FileProgress uploaded={row.uploadedFilesCount} total={row.requiredFilesCount} /></dd></div>
                <div><dt className="text-muted-foreground">Lama menunggu</dt><dd><WaitingDays days={row.waitingDays} /></dd></div>
              </dl>
              {rowAction(row, true)}
            </li>)}
          </ul>
        </>}
          {pagination && pagination.totalItems > 0 && rows.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
            <span className="text-muted-foreground">Menampilkan {pagination.totalItems <= 20 ? rows.length : `${(pagination.page - 1) * 20 + 1}–${(pagination.page - 1) * 20 + rows.length}`} dari {pagination.totalItems} pengajuan</span>
            {pagination.totalItems > 20 && pagination.totalPages > 1 && <Pagination aria-label="Halaman antrean unit" transition={{ duration: reduced ? 0 : 0.18, ease: "easeOut" }} className="flex items-center gap-2">
              <Button size="sm" variant="outline" className="min-h-11 md:min-h-8" disabled={queue.pending || pagination.page <= 1} onClick={() => updateQueueUrl({ page: pagination.page - 1 })}>Sebelumnya</Button>
              <span aria-current="page">{pagination.page} / {pagination.totalPages}</span>
              <Button size="sm" variant="outline" className="min-h-11 md:min-h-8" disabled={queue.pending || pagination.page >= pagination.totalPages} onClick={() => updateQueueUrl({ page: pagination.page + 1 })}>Berikutnya</Button>
            </Pagination>}
          </div>}
      </Tabs.Panel>
    </Tabs.Root>
  </section>;
}
