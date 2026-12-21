"use client";

import { CheckCircle2, Clock, ListChecks, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { VerifierUnit } from "@/lib/auth-types";
import type { RequirementPage, VerifierChecklist, VerifierRequirements } from "@/lib/yudisium-requirements";
import { RequirementLoadState, RequirementPager, useRequirementData } from "./requirement-controls";
import { WorkspaceCombobox, WorkspaceField, WorkspaceTooltip } from "./workspace-controls";

export const verifierRequirementsEndpoint = "/api/verifiers/yudisium-requirements";

export function verifierChecklistUrl(unit: VerifierUnit, applicationId: string) {
  return `${verifierRequirementsEndpoint}/detail?${new URLSearchParams({ unit, applicationId })}`;
}

type Status = VerifierChecklist["statusTindakan"];
const pendingStatus = "belum_diverifikasi";
const verifiedStatus = "sudah_diverifikasi";
const statusOptions = [
  { value: "", label: "Semua status" },
  { value: pendingStatus, label: "Menunggu" },
  { value: verifiedStatus, label: "Sudah diverifikasi" },
];
const metrics = [
  { label: "Total antrean", icon: ListChecks, tone: "bg-muted text-muted-foreground" },
  { label: "Menunggu verifikasi", icon: Clock, tone: "bg-revision-surface text-revision-text" },
  { label: "Sudah diverifikasi", icon: CheckCircle2, tone: "bg-verified-surface text-verified-text" },
];
const rowLayout = "grid min-w-0 grid-cols-2 items-start gap-x-3 gap-y-2 px-3 py-3 @4xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] @4xl:items-center @4xl:px-4 @4xl:py-2";

export function ActionStatusBadge({ status, label, compact = false }: { status: Status; label?: string; compact?: boolean }) {
  const verified = status === verifiedStatus;
  return (
    <Badge className={`h-auto min-h-5 max-w-full whitespace-normal ${compact ? "text-xs font-medium" : "text-sm"} ${verified ? "bg-verified-surface text-verified-text" : "bg-revision-surface text-revision-text"}`}>
      {verified ? <CheckCircle2 aria-hidden /> : <Clock aria-hidden />}
      {label ?? (verified ? "Sudah diverifikasi" : "Belum diverifikasi")}
    </Badge>
  );
}

export function WaitingDays({ days, compact = false }: { days: number; compact?: boolean }) {
  if (compact) return <span className="font-sans text-[13px] text-muted-foreground tabular-nums">{days === 0 ? "Hari ini" : `Menunggu ${days} hari`}</span>;
  if (days === 0) return <span className="text-sm text-muted-foreground">Hari ini</span>;
  return <span className="text-sm text-muted-foreground">Menunggu <span className="font-mono tabular-nums">{days} hari</span></span>;
}

function useQueueDetails(unit: VerifierUnit, rows?: VerifierRequirements[]) {
  const [result, setResult] = useState<{
    unit: VerifierUnit;
    rows: VerifierRequirements[];
    details: Map<string, VerifierChecklist | null>;
  }>();

  useEffect(() => {
    if (!rows?.length) return;
    const controller = new AbortController();
    const { signal } = controller;

    // The list endpoint returns identity only. Bound the extra work to this page.
    queueMicrotask(async () => {
      const details = new Map<string, VerifierChecklist | null>();
      for (let offset = 0; offset < rows.length && !signal.aborted; offset += 4) {
        await Promise.all(rows.slice(offset, offset + 4).map(async ({ id }) => {
          try {
            const response = await fetch(verifierChecklistUrl(unit, id), { signal, cache: "no-store" });
            details.set(id, response.ok ? (await response.json()).data ?? null : null);
          } catch {
            details.set(id, null);
          }
        }));
        if (!signal.aborted) setResult({ unit, rows, details: new Map(details) });
      }
    });
    return () => controller.abort();
  }, [unit, rows]);

  return result && result.rows === rows && result.unit === unit ? result.details : undefined;
}

export function VerifierQueue({ unit, onOpen }: { unit: VerifierUnit; onOpen: (id: string, trigger: HTMLElement) => void }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [period, setPeriod] = useState("");
  const [status, setStatus] = useState("");
  const queue = useRequirementData<RequirementPage<VerifierRequirements>>(`${verifierRequirementsEndpoint}?page=${page}`);
  const details = useQueueDetails(unit, queue.data?.rows);
  const rows = queue.data?.rows ?? [];
  const scopeIsPage = page > 1 || Boolean(queue.data?.hasNext);
  const metadataPending = (details?.size ?? 0) < rows.length;
  const snapshots = Array.from(details?.values() ?? []);
  const metadataFailed = snapshots.includes(null);
  const canCountStatuses = queue.data && !metadataPending && !metadataFailed;
  const counts = [
    queue.data ? rows.length : null,
    canCountStatuses ? snapshots.filter((entry) => entry?.statusTindakan === pendingStatus).length : null,
    canCountStatuses ? snapshots.filter((entry) => entry?.statusTindakan === verifiedStatus).length : null,
  ];
  const periodOptions = [
    { value: "", label: "Semua periode" },
    ...Array.from(new Set([...rows.map((row) => row.period), ...(period ? [period] : [])]))
      .map((value) => ({ value, label: value })),
  ];
  const term = search.trim().toLocaleLowerCase("id-ID");
  const hasFilters = Boolean(search || period || status);
  const visibleRows = rows.filter((row) =>
    (!term || row.student.toLocaleLowerCase("id-ID").includes(term) || row.nim?.includes(term)) &&
    (!period || row.period === period) &&
    (!status || details?.get(row.id)?.statusTindakan === status),
  );
  const resetFilters = () => { setSearch(""); setPeriod(""); setStatus(""); };

  return (
    <section className="@container w-full min-w-0 space-y-4" aria-labelledby="verifier-queue-title">
      <h2 id="verifier-queue-title" tabIndex={-1} className="control-focus w-fit rounded-sm text-base font-semibold">Antrean unit</h2>
      <dl aria-label={scopeIsPage ? "Ringkasan halaman ini" : "Ringkasan antrean"} className="grid gap-2 sm:grid-cols-3">
        {metrics.map(({ label, icon: Icon, tone }, index) => (
          <div key={label} className="flex min-w-0 items-center gap-3 rounded-lg border bg-surface px-3 py-2.5 sm:px-4">
            <Icon aria-hidden className={`size-8 shrink-0 rounded-md p-2 ${tone}`} />
            <div className="flex min-w-0 flex-1 items-center justify-between gap-2 sm:block">
              <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
              <dd className="font-mono text-lg/6 font-semibold tabular-nums">
                {counts[index] ?? ((queue.pending || metadataPending) ? <Skeleton className="h-5 w-8" /> : <span aria-label="Belum tersedia">•</span>)}
              </dd>
            </div>
          </div>
        ))}
      </dl>
      {scopeIsPage && <p className="text-xs text-muted-foreground">Ringkasan, pencarian, dan filter berlaku untuk halaman ini.</p>}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <WorkspaceField label="Cari" htmlFor="verifier-queue-search">
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input id="verifier-queue-search" type="search" placeholder="Nama atau NIM" value={search}
              onChange={(event) => setSearch(event.target.value)} className="min-h-11 pl-8 md:min-h-(--workspace-control) md:py-1 md:text-[13px]/[1.125rem]" />
          </div>
        </WorkspaceField>
        <WorkspaceField label="Periode" htmlFor="verifier-queue-period">
          <WorkspaceCombobox id="verifier-queue-period" label="Periode" options={periodOptions} value={period} onChange={setPeriod} compact />
        </WorkspaceField>
        <WorkspaceField label="Status" htmlFor="verifier-queue-status">
          <WorkspaceCombobox id="verifier-queue-status" label="Status" options={statusOptions} value={status} onChange={setStatus} compact />
        </WorkspaceField>
      </div>
      <RequirementLoadState pending={queue.pending} error={queue.error} retry={queue.retry} />
      {metadataFailed && <RequirementLoadState pending={false} error="Sebagian status atau progres berkas gagal dimuat." retry={queue.retry} />}
      {queue.data && (
        <>
          {!visibleRows.length && (status && metadataPending ? (
            <div role="status"><span className="sr-only">Memuat status pengajuan</span><Skeleton className="h-20 w-full" /></div>
          ) : (
            <Empty>
              <EmptyTitle>{status && metadataFailed ? "Hasil filter belum lengkap" : hasFilters ? "Tidak ada pengajuan yang cocok" : "Belum ada pengajuan"}</EmptyTitle>
              <EmptyDescription>{hasFilters ? "Sesuaikan kata kunci atau filter." : "Pengajuan untuk unit ini akan muncul di sini."}</EmptyDescription>
              {hasFilters && <Button variant="outline" className="min-h-11" onClick={resetFilters}>Reset filter</Button>}
            </Empty>
          ))}
          {visibleRows.length > 0 && (
            <div className="rounded-lg border bg-surface">
              <div aria-hidden="true" className={`${rowLayout} hidden rounded-t-lg border-b bg-muted text-xs font-medium text-muted-foreground @4xl:grid`}>
                <span className="text-left">Mahasiswa</span><span className="text-left">Periode</span><span className="text-center">Progres berkas</span><span className="text-center">Status</span><span className="text-center">Lama menunggu</span><span className="w-[132px] text-center">Checklist</span>
              </div>
              <ul className="divide-y" aria-label="Daftar pengajuan">
                {visibleRows.map((row) => {
                  const detail = details?.get(row.id);
                  const displayStatus = detail?.statusTindakan;
                  const verified = displayStatus === verifiedStatus;
                  const total = detail?.items.length ?? 0;
                  const uploaded = detail?.items.filter((item) => item.document).length ?? 0;
                  const percent = total > 0 ? Math.round(uploaded / total * 100) : 0;
                  return (
                    <li className={rowLayout} key={row.id}>
                      <div className="col-span-2 min-w-0 @4xl:col-span-1">
                        <p className="text-[13px] font-semibold wrap-anywhere">{row.student}</p>
                        {row.nim && <p className="font-mono text-xs text-muted-foreground tabular-nums wrap-anywhere">{row.nim}</p>}
                      </div>
                      <div className="min-w-0 text-[13px] wrap-anywhere"><RowLabel>Periode</RowLabel>{row.period}</div>
                      <div className="min-w-0 @4xl:text-center"><RowLabel>Progres berkas</RowLabel>
                        {detail?.items.length === 0 ? <span className="font-sans text-[13px] text-muted-foreground tabular-nums">Tanpa persyaratan</span>
                          : detail ? (
                            <WorkspaceTooltip label={`${uploaded} dari ${total} berkas terunggah (${percent}%)`} trigger={
                              <span tabIndex={0} className="inline-flex max-w-full flex-col items-center gap-1 font-sans text-[13px] tabular-nums">
                                <span>{uploaded}/{total}</span>
                                <span aria-hidden="true" className="h-1.5 w-20 max-w-full overflow-hidden rounded-full bg-muted">
                                  <span className={`block h-full rounded-full ${uploaded === total ? "bg-verified-text" : "bg-revision-text"}`} style={{ width: `${percent}%` }} />
                                </span>
                              </span>
                            } />
                          )
                          : <MetadataPlaceholder failed={detail === null} />}
                      </div>
                      <div className="col-span-2 flex flex-wrap items-center gap-1.5 @4xl:col-span-1 @4xl:justify-center"><RowLabel>Status</RowLabel>
                        {displayStatus ? <ActionStatusBadge compact status={displayStatus} label={verified ? undefined : "Menunggu"} /> : <MetadataPlaceholder failed={detail === null} />}
                      </div>
                      <div className="min-w-0 self-center @4xl:text-center">
                        {displayStatus === pendingStatus && detail ? <WaitingDays compact days={detail.waitingDays} /> : detail ? <span className="font-sans text-[13px] text-muted-foreground tabular-nums">Selesai</span> : <MetadataPlaceholder failed={detail === null} />}
                      </div>
                      <Button variant={displayStatus === pendingStatus ? "default" : "outline"} size="sm"
                        className="min-h-11 w-[132px] max-w-full justify-self-end text-xs font-medium @4xl:justify-self-center"
                        aria-label={`${displayStatus === pendingStatus ? "Periksa" : "Lihat checklist"} ${row.student}`}
                        onClick={(event) => onOpen(row.id, event.currentTarget)}>
                        {displayStatus === pendingStatus ? "Periksa" : "Lihat checklist"}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <RequirementPager page={page} hasNext={queue.data.hasNext} onChange={setPage} label="Halaman antrean unit" />
        </>
      )}
    </section>
  );
}

function RowLabel({ children }: { children: string }) {
  return <span className="block text-xs text-muted-foreground @4xl:sr-only">{children}</span>;
}

function MetadataPlaceholder({ failed }: { failed: boolean }) {
  return failed ? <span className="text-xs text-muted-foreground">Tidak tersedia</span>
    : <span className="inline-block align-middle"><span className="sr-only">Memuat</span><Skeleton className="block h-3.5 w-12" /></span>;
}
