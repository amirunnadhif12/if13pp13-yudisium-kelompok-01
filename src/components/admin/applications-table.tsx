"use client";

import { Root as Pagination } from "@animate-ui/react/primitives/pagination";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  RotateCcw,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { AuthAlert } from "@/components/auth/auth-alert";
import { useAuth } from "@/components/auth/auth-provider";
import {
  OverflowText,
  WorkspaceButton,
  WorkspaceCombobox,
  WorkspaceField,
  WorkspaceTooltip,
} from "@/components/dashboard/workspace-controls";
import { Badge } from "@/components/ui/badge";
import { Command, CommandInput, CommandList } from "@/components/ui/command";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ADMIN_APPLICATIONS_PAGE_SIZE,
  ADMIN_APPLICATION_SEARCH_MAX_LENGTH,
  APPLICATION_OVERALL_STATUSES,
  APPLICATION_OVERALL_STATUS_LABELS,
  APPLICATION_UNIT_STATUS_LABELS,
  type AdminApplicationListItem,
  type AdminApplicationPage,
  type ApplicationOverallStatus,
  type ApplicationUnitStatus,
} from "@/lib/admin-applications";
import { ADMIN_SEARCH_DEBOUNCE_MS } from "@/lib/admin-users";
import { VERIFIER_UNITS, VERIFIER_UNIT_LABELS } from "@/lib/auth-types";
import {
  STUDY_PROGRAM_NAMES,
  mapStudyProgramCodes,
} from "@/lib/study-programs";
import { ApplicationDetailDialog } from "./application-detail-dialog";

const emptyRows: AdminApplicationListItem[] = [];

const studyProgramOptions = [
  { value: "", label: "Semua prodi" },
  ...Object.entries(STUDY_PROGRAM_NAMES).map(([code, name]) => ({
    value: code,
    label: `${name} (${code})`,
  })),
];

const statusOptions = [
  { value: "", label: "Semua status" },
  ...APPLICATION_OVERALL_STATUSES.map((value) => ({
    value,
    label: APPLICATION_OVERALL_STATUS_LABELS[value],
  })),
];

const submittedDateFormat = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  day: "numeric",
  month: "short",
  year: "numeric",
});

function overallBadgeClass(status: ApplicationOverallStatus) {
  if (status === "lengkap") {
    return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300";
  }
  if (status === "ditolak") {
    return "border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300";
  }
  return "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300";
}

function unitDotClass(status: ApplicationUnitStatus) {
  if (status === "disetujui") return "bg-emerald-500";
  if (status === "ditolak") return "bg-red-500";
  return "bg-amber-400";
}

function pageLinks(page: number, totalPages: number) {
  const numbers = new Set([1, totalPages]);
  for (
    let position = Math.max(1, page - 1);
    position <= Math.min(totalPages, page + 1);
    position++
  ) {
    numbers.add(position);
  }
  return [...numbers].sort((left, right) => left - right);
}

type DetailTarget = {
  application: AdminApplicationListItem;
  trigger: HTMLButtonElement | null;
};

function applicationColumns(
  onInspect: (target: DetailTarget) => void
): ColumnDef<AdminApplicationListItem>[] {
  return [
    {
      accessorKey: "studentName",
      header: "Mahasiswa",
      size: 240,
      cell: ({ row }) => (
        <div className="min-w-0 wrap-anywhere">
          <div className="text-[13px] leading-4 font-semibold">
            {row.original.studentName}
          </div>
          <div className="mt-0.5 font-mono text-xs leading-4 text-muted-foreground tabular-nums">
            {row.original.nim}
          </div>
        </div>
      ),
    },
    {
      accessorKey: "studyProgramCode",
      header: "Program Studi",
      size: 170,
      cell: ({ row }) => {
        const code = row.original.studyProgramCode;
        const label =
          code !== "-"
            ? `${mapStudyProgramCodes([code])[0]?.name ?? code} (${code})`
            : "-";
        return <OverflowText>{label}</OverflowText>;
      },
    },
    {
      accessorKey: "periodName",
      header: "Periode",
      size: 165,
      cell: ({ row }) => <OverflowText>{row.original.periodName}</OverflowText>,
    },
    {
      id: "progress",
      header: "Progres 6 Unit",
      size: 190,
      cell: ({ row }) => {
        const app = row.original;
        return (
          <div className="space-y-1.5">
            <div className="text-xs font-medium tabular-nums">
              {app.approvedCount}/{app.totalUnits} Disetujui
              {app.rejectedCount > 0 ? (
                <span className="ml-1.5 text-red-600 dark:text-red-400">
                  ({app.rejectedCount} ditolak)
                </span>
              ) : null}
            </div>
            <div
              className="flex items-center gap-1.5"
              aria-label={`Rincian status enam unit untuk ${app.studentName}`}
            >
              {VERIFIER_UNITS.map((unit) => {
                const status = app.unitStatuses[unit];
                const label = `${VERIFIER_UNIT_LABELS[unit]}: ${APPLICATION_UNIT_STATUS_LABELS[status]}`;
                return (
                  <WorkspaceTooltip
                    key={unit}
                    label={label}
                    trigger={
                      <span
                        tabIndex={0}
                        aria-label={label}
                        className={`control-focus inline-block size-2.5 rounded-full ${unitDotClass(status)}`}
                      />
                    }
                  />
                );
              })}
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: "overallStatus",
      header: "Status",
      size: 120,
      cell: ({ row }) => (
        <Badge
          variant="outline"
          className={`h-auto rounded-sm px-2 py-0.5 text-xs leading-4 ${overallBadgeClass(row.original.overallStatus)}`}
        >
          {APPLICATION_OVERALL_STATUS_LABELS[row.original.overallStatus]}
        </Badge>
      ),
    },
    {
      accessorKey: "submittedAt",
      header: "Diajukan",
      size: 120,
      cell: ({ row }) => (
        <time
          className="text-xs tabular-nums whitespace-nowrap text-muted-foreground"
          dateTime={row.original.submittedAt}
        >
          {submittedDateFormat.format(new Date(row.original.submittedAt))}
        </time>
      ),
    },
    {
      id: "actions",
      header: "Detail",
      size: 92,
      cell: ({ row }) => (
        <WorkspaceButton
          small
          variant="outline"
          onClick={(event) =>
            onInspect({
              application: row.original,
              trigger: event.currentTarget,
            })
          }
        >
          <Eye aria-hidden />
          <span>Detail</span>
        </WorkspaceButton>
      ),
    },
  ];
}

export function ApplicationsTable() {
  const { user, status } = useAuth();
  return status === "authenticated" && user?.role === "admin" ? (
    <AdminApplicationsTable key={user.id} />
  ) : null;
}

function AdminApplicationsTable() {
  "use no memo";
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState<HTMLInputElement | null>(null);
  const [appliedSearch, setAppliedSearch] = useState("");
  const [periodId, setPeriodId] = useState("");
  const [studyProgramCode, setStudyProgramCode] = useState("");
  const [overallStatus, setOverallStatus] = useState("");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    data?: AdminApplicationPage;
    error?: string;
  }>();
  const [selected, setSelected] = useState<DetailTarget>();
  const { refreshUser } = useAuth();

  useEffect(() => {
    const trimmed = search.trim();
    const timer = window.setTimeout(() => {
      setAppliedSearch((prev) => {
        if (prev !== trimmed) setPage(1);
        return trimmed;
      });
    }, ADMIN_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search]);

  const params = new URLSearchParams({ page: String(page) });
  if (appliedSearch) params.set("q", appliedSearch);
  if (periodId) params.set("periodId", periodId);
  if (studyProgramCode) params.set("studyProgramCode", studyProgramCode);
  if (overallStatus) params.set("status", overallStatus);
  const query = params.toString();
  const key = `${query}:${revision}`;
  const pending = result?.key !== key;
  const data = result?.data;
  const error = pending ? undefined : result?.error;

  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/admin/applications?${query}`, {
          signal: abort.signal,
          cache: "no-store",
        });
        const body = await response.json().catch(() => null);
        if (abort.signal.aborted) return;

        if (response.status === 401 || response.status === 403) {
          setResult({
            key,
            error: "Akses halaman pemantauan pengajuan berakhir.",
          });
          void refreshUser();
          return;
        }
        if (!response.ok || !body?.data) {
          setResult({
            key,
            data: result?.data,
            error:
              body?.error?.message ?? "Daftar pengajuan gagal dimuat.",
          });
          return;
        }
        setResult({ key, data: body.data as AdminApplicationPage });
      } catch {
        if (!abort.signal.aborted) {
          setResult({
            key,
            data: result?.data,
            error: "Daftar pengajuan gagal dimuat. Periksa koneksi Anda.",
          });
        }
      }
    }
    void load();
    return () => abort.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, query, refreshUser]);

  const periodOptions = useMemo(
    () => [
      { value: "", label: "Semua periode" },
      ...(data?.periods ?? []).map((period) => ({
        value: period.id,
        label: period.isActive ? `${period.name} (Aktif)` : period.name,
      })),
    ],
    [data?.periods]
  );

  const columns = useMemo(() => applicationColumns(setSelected), []);
  const rows = data?.applications ?? emptyRows;
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  const hasFilters = Boolean(
    search.trim() || periodId || studyProgramCode || overallStatus
  );

  function resetFilters() {
    setSearch("");
    setAppliedSearch("");
    setPeriodId("");
    setStudyProgramCode("");
    setOverallStatus("");
    setPage(1);
  }

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[length:var(--workspace-title)] leading-7 font-semibold tracking-tight">
            Pemantauan Pengajuan Yudisium
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Pantau perkembangan verifikasi 6 unit lintas Program Studi dan
            identifikasi unit yang masih menunggu pemeriksaan.
          </p>
        </div>
        {data && (
          <div className="text-xs font-medium text-muted-foreground tabular-nums">
            Total {data.total} pengajuan
          </div>
        )}
      </header>

      {/* Search & Filters */}
      <div className="grid grid-cols-1 items-start gap-x-2.5 gap-y-3 [--workspace-control:2.5rem] sm:grid-cols-2 lg:grid-cols-[minmax(14rem,1.4fr)_minmax(10rem,1fr)_minmax(10rem,1fr)_minmax(9rem,0.9fr)] pointer-coarse:[--workspace-control:2.75rem]">
        <div className="min-w-0">
          <WorkspaceField
            label="Cari Nama atau NIM"
            htmlFor={searchInput?.id ?? "app-search-input"}
          >
            <div className="relative">
              <Command
                label="Cari Nama atau NIM"
                shouldFilter={false}
                className="h-auto w-full min-w-0 overflow-visible rounded-md! bg-transparent p-0"
              >
                <CommandInput
                  ref={setSearchInput}
                  id="app-search-input"
                  role="searchbox"
                  aria-expanded={undefined}
                  aria-controls={undefined}
                  value={search}
                  maxLength={ADMIN_APPLICATION_SEARCH_MAX_LENGTH}
                  onValueChange={setSearch}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" || event.nativeEvent.isComposing)
                      return;
                    event.preventDefault();
                    setAppliedSearch(search.trim());
                    setPage(1);
                  }}
                  placeholder="Cari nama atau NIM"
                  className="pr-9 text-base md:text-(length:--workspace-text)"
                />
                <CommandList className="hidden" />
              </Command>
              {search && (
                <span className="absolute inset-y-0 right-0 flex items-center">
                  <WorkspaceTooltip
                    label="Hapus pencarian"
                    trigger={
                      <WorkspaceButton
                        type="button"
                        variant="ghost"
                        aria-label="Hapus pencarian"
                        onClick={() => {
                          setSearch("");
                          setAppliedSearch("");
                          setPage(1);
                          searchInput?.focus();
                        }}
                      >
                        <X />
                      </WorkspaceButton>
                    }
                  />
                </span>
              )}
            </div>
          </WorkspaceField>
        </div>

        <div className="min-w-0">
          <WorkspaceField label="Periode" htmlFor="app-filter-period">
            <WorkspaceCombobox
              id="app-filter-period"
              label="Semua periode"
              options={periodOptions}
              value={periodId}
              onChange={(value) => {
                setPeriodId(value);
                setPage(1);
              }}
            />
          </WorkspaceField>
        </div>

        <div className="min-w-0">
          <WorkspaceField label="Program Studi" htmlFor="app-filter-prodi">
            <WorkspaceCombobox
              id="app-filter-prodi"
              label="Semua prodi"
              options={studyProgramOptions}
              value={studyProgramCode}
              onChange={(value) => {
                setStudyProgramCode(value);
                setPage(1);
              }}
              icon="unit"
            />
          </WorkspaceField>
        </div>

        <div className="min-w-0">
          <WorkspaceField label="Status Pengajuan" htmlFor="app-filter-status">
            <WorkspaceCombobox
              id="app-filter-status"
              label="Semua status"
              options={statusOptions}
              value={overallStatus}
              onChange={(value) => {
                setOverallStatus(value);
                setPage(1);
              }}
            />
          </WorkspaceField>
        </div>
      </div>

      {/* Legend & Reset */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Legenda 6 Unit:</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-emerald-500" aria-hidden />
            Disetujui
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-amber-400" aria-hidden />
            Menunggu
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-red-500" aria-hidden />
            Ditolak
          </span>
        </div>
        {hasFilters && (
          <WorkspaceButton small variant="ghost" onClick={resetFilters}>
            <RotateCcw aria-hidden />
            <span>Reset filter</span>
          </WorkspaceButton>
        )}
      </div>

      {error && (
        <div className="space-y-2">
          <AuthAlert variant="error" role="alert">
            {error}
          </AuthAlert>
          <WorkspaceButton
            variant="outline"
            onClick={() => setRevision((value) => value + 1)}
          >
            Coba lagi
          </WorkspaceButton>
        </div>
      )}

      {/* Table */}
      <div aria-busy={pending} className="min-w-0 rounded-lg border">
        <Table scrollLabel="Daftar pengajuan yudisium" className="text-xs">
          <TableHeader className="bg-secondary">
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    scope="col"
                    className="h-9 px-3 py-0 text-xs whitespace-nowrap text-muted-foreground"
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(
                          header.column.columnDef.header,
                          header.getContext()
                        )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {pending && rows.length === 0 ? (
              Array.from({ length: 5 }).map((_, index) => (
                <TableRow key={index}>
                  {columns.map((column, cellIndex) => (
                    <TableCell key={cellIndex}>
                      <Skeleton className="h-4 w-full max-w-36" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="py-10 text-center text-sm text-muted-foreground"
                >
                  {hasFilters
                    ? "Tidak ada pengajuan yang cocok dengan pencarian atau filter."
                    : "Belum ada pengajuan yudisium yang tercatat."}
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext()
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      {data && data.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground tabular-nums">
            Halaman {data.page} dari {data.totalPages} ({ADMIN_APPLICATIONS_PAGE_SIZE} per halaman)
          </p>
          <Pagination aria-label="Navigasi halaman pengajuan" className="flex items-center gap-1">
            <WorkspaceButton
              small
              variant="outline"
              disabled={data.page <= 1 || pending}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
              aria-label="Halaman sebelumnya"
            >
              <ChevronLeft aria-hidden />
            </WorkspaceButton>
            {pageLinks(data.page, data.totalPages).map((targetPage) => (
              <WorkspaceButton
                key={targetPage}
                small
                variant={targetPage === data.page ? "default" : "outline"}
                disabled={pending}
                aria-current={targetPage === data.page ? "page" : undefined}
                onClick={() => setPage(targetPage)}
              >
                {targetPage}
              </WorkspaceButton>
            ))}
            <WorkspaceButton
              small
              variant="outline"
              disabled={data.page >= data.totalPages || pending}
              onClick={() =>
                setPage((value) => Math.min(data.totalPages, value + 1))
              }
              aria-label="Halaman berikutnya"
            >
              <ChevronRight aria-hidden />
            </WorkspaceButton>
          </Pagination>
        </div>
      )}

      {selected && (
        <ApplicationDetailDialog
          application={selected.application}
          returnFocus={selected.trigger}
          onClose={() => setSelected(undefined)}
          onAccessLost={refreshUser}
        />
      )}
    </section>
  );
}
