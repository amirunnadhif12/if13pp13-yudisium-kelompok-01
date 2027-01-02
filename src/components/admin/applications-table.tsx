"use client";

import { Root as Pagination } from "@animate-ui/react/primitives/pagination";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { ChevronLeft, ChevronRight, CircleOff, Eye, RotateCcw, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Clock } from "@/components/animate-ui/icons/clock";
import { SlidersHorizontal } from "@/components/animate-ui/icons/sliders-horizontal";
import { DashboardAlert } from "@/components/dashboard/dashboard-alert";
import { useAuth } from "@/components/auth/auth-provider";
import {
  OverflowText,
  WorkspaceButton,
  WorkspaceCombobox,
  WorkspaceField,
  WorkspaceTooltip,
} from "@/components/dashboard/workspace-controls";
import { useRowMotion } from "@/components/dashboard/micro-motion";
import { SortField, SortHead } from "@/components/dashboard/table-sort";
import { PageHeader } from "@/components/dashboard/page-header";
import { Command, CommandInput, CommandList } from "@/components/ui/command";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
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
  ADMIN_APPLICATION_STATUS_FILTERS,
  ADMIN_APPLICATION_STATUS_FILTER_DESCRIPTIONS,
  ADMIN_APPLICATION_STATUS_FILTER_LABELS,
  APPLICATION_OVERALL_STATUSES,
  type AdminApplicationListItem,
  type AdminApplicationPage,
  type StopApplicationsResult,
} from "@/lib/admin-applications";
import { ADMIN_SEARCH_DEBOUNCE_MS } from "@/lib/admin-users";
import {
  STUDY_PROGRAM_NAMES,
  mapStudyProgramCodes,
} from "@/lib/study-programs";
import { type AdminApplicationSortField, type TableSort } from "@/lib/table-sort";
import { ApplicationDetailDialog, fetchApplicationDetail } from "./application-detail-dialog";
import { ApplicationStatusBadge, ApplicationStatusIcon } from "./application-status";
import { AdminCard, AdminCardField, AdminCardSkeletons, AdminResults, adminCardFields } from "./admin-results";
import { StopApplicationDialog, type StopTarget } from "./stop-application-dialog";
import { UnitVerification, UnitVerificationLegend } from "./unit-verification";

const sortOptions: { value: AdminApplicationSortField; label: string }[] = [
  { value: "studentName", label: "Mahasiswa" },
  { value: "studyProgramCode", label: "Program Studi" },
  { value: "periodName", label: "Periode" },
  { value: "progress", label: "Verifikasi Unit" },
  { value: "overallStatus", label: "Status" },
  { value: "submittedAt", label: "Diajukan" },
];
const emptyRows: AdminApplicationListItem[] = [];
const touchQuery = "(pointer: coarse)";

function subscribeToTouch(listener: () => void) {
  const media = window.matchMedia(touchQuery);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

function getTouch() {
  return window.matchMedia(touchQuery).matches;
}

const studyProgramOptions = [
  { value: "", label: "Semua prodi" },
  ...Object.entries(STUDY_PROGRAM_NAMES).map(([code, name]) => ({
    value: code,
    label: `${name} (${code})`,
  })),
];

const statusOptions = [
  { value: "", label: "Semua status" },
  ...ADMIN_APPLICATION_STATUS_FILTERS.map((value) => ({
    value,
    label: ADMIN_APPLICATION_STATUS_FILTER_LABELS[value],
    description: ADMIN_APPLICATION_STATUS_FILTER_DESCRIPTIONS[value],
  })),
];

const submittedDateFormat = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  day: "numeric",
  month: "short",
  year: "numeric",
});

function filterStatusIcon(value: string, animate = false) {
  if (value === "macet") return <CircleOff size={15} className="shrink-0 text-rejected-text" aria-hidden />;
  const status = APPLICATION_OVERALL_STATUSES.find((status) => status === value);
  return status
    ? <ApplicationStatusIcon status={status} size={15} animate={animate} />
    : <SlidersHorizontal size={15} animate={animate} aria-hidden />;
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

function applicationProgram(code: string) {
  return code === "-" ? "—" : `${mapStudyProgramCodes([code])[0]?.name ?? code} (${code})`;
}

function SubmittedAt({ value }: { value: string }) {
  return <time className="tabular-nums" dateTime={value}>{submittedDateFormat.format(new Date(value))}</time>;
}

function ApplicationIdentity({ application, mobile = false }: { application: AdminApplicationListItem; mobile?: boolean }) {
  return (
    <div className="min-w-0 wrap-anywhere">
      <div className={`${mobile ? "text-sm leading-5" : "text-sm leading-4"} font-semibold`}>{application.studentName}</div>
      <div className="mt-1 font-mono text-xs leading-4 text-muted-foreground tabular-nums">{application.nim}</div>
    </div>
  );
}

function InspectButton({ application, onInspect, mobile = false }: {
  application: AdminApplicationListItem;
  onInspect: (target: DetailTarget) => void;
  mobile?: boolean;
}) {
  return (
    <WorkspaceButton
      small={!mobile}
      variant="outline"
      className={mobile ? "min-h-11 w-full text-sm [&_svg]:size-4" : undefined}
      aria-label={`Lihat detail ${application.studentName}`}
      onClick={(event) => onInspect({ application, trigger: event.currentTarget })}
    >
      <Eye aria-hidden />
      {mobile ? "Lihat Detail" : "Detail"}
    </WorkspaceButton>
  );
}

function SelectBox({ application, checked, onCheck }: {
  application: AdminApplicationListItem;
  checked: boolean;
  onCheck: (id: string) => void;
}) {
  return (
    <label className="-m-2 inline-grid size-8 shrink-0 cursor-pointer place-items-center pointer-coarse:-m-3.5 pointer-coarse:size-11">
      <input type="checkbox" aria-label={`Pilih ${application.studentName}`} checked={checked} onChange={() => onCheck(application.id)}
        className="control-focus size-4 cursor-pointer accent-primary-fill" />
    </label>
  );
}

const ApplicationCard = memo(function ApplicationCard({ application, onInspect, touch, checked, onCheck }: {
  application: AdminApplicationListItem;
  onInspect: (target: DetailTarget) => void;
  touch: boolean;
  checked: boolean;
  /** Left out when the list has nothing to select. */
  onCheck?: (id: string) => void;
}) {
  return (
    <AdminCard data-row={application.id}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-2">
          <ApplicationIdentity application={application} mobile />
          <ApplicationStatusBadge status={application.overallStatus} />
        </div>
        {onCheck && <SelectBox application={application} checked={checked} onCheck={onCheck} />}
      </div>
      <dl className={adminCardFields}>
        <AdminCardField label="Program Studi">{applicationProgram(application.studyProgramCode)}</AdminCardField>
        <AdminCardField label="Periode">{application.periodName}</AdminCardField>
        <AdminCardField label="Verifikasi Unit"><UnitVerification progress={application} studentName={application.studentName} touch={touch} /></AdminCardField>
        <AdminCardField label="Tgl. pengajuan"><SubmittedAt value={application.submittedAt} /></AdminCardField>
      </dl>
      <InspectButton application={application} onInspect={onInspect} mobile />
    </AdminCard>
  );
});

function applicationColumns(
  onInspect: (target: DetailTarget) => void,
  touch: boolean,
): ColumnDef<AdminApplicationListItem>[] {
  return [
    {
      accessorKey: "studentName",
      header: "Mahasiswa",
      size: 240,
      cell: ({ row }) => <ApplicationIdentity application={row.original} />,
    },
    {
      accessorKey: "studyProgramCode",
      header: "Program Studi",
      size: 170,
      cell: ({ row }) => <OverflowText>{applicationProgram(row.original.studyProgramCode)}</OverflowText>,
    },
    {
      accessorKey: "periodName",
      header: "Periode",
      size: 165,
      cell: ({ row }) => <OverflowText>{row.original.periodName}</OverflowText>,
    },
    {
      id: "progress",
      header: "Verifikasi Unit",
      size: 190,
      cell: ({ row }) => <UnitVerification progress={row.original} studentName={row.original.studentName} touch={touch} />,
    },
    {
      accessorKey: "overallStatus",
      header: "Status",
      size: 164,
      cell: ({ row }) => <ApplicationStatusBadge status={row.original.overallStatus} />,
    },
    {
      accessorKey: "submittedAt",
      header: "Diajukan",
      size: 120,
      cell: ({ row }) => <span className="text-xs whitespace-nowrap text-muted-foreground"><SubmittedAt value={row.original.submittedAt} /></span>,
    },
    {
      id: "actions",
      header: "Detail",
      size: 92,
      cell: ({ row }) => <InspectButton application={row.original} onInspect={onInspect} />,
    },
  ];
}

export function ApplicationsTable() {
  const { user, status } = useAuth();
  const searchParams = useSearchParams();
  const initialStatus = ADMIN_APPLICATION_STATUS_FILTERS.find((status) => status === searchParams.get("status")) ?? "";
  const initialPeriod = applicationQueryId(searchParams.get("periodId"));
  const linkedApplication = applicationQueryId(searchParams.get("applicationId"));
  return status === "authenticated" && user?.role === "admin" ? (
    <AdminApplicationsTable key={JSON.stringify([user.id, initialStatus, initialPeriod])}
      initialStatus={initialStatus} initialPeriod={initialPeriod} linkedApplication={linkedApplication} />
  ) : null;
}

function applicationQueryId(value: string | null) {
  const id = value?.trim() ?? "";
  return id.length <= 128 && !id.includes("\0") ? id : "";
}

function AdminApplicationsTable({ initialStatus, initialPeriod, linkedApplication }: {
  initialStatus: string;
  initialPeriod: string;
  linkedApplication: string;
}) {
  "use no memo";
  const router = useRouter();
  const searchParams = useSearchParams();
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState<HTMLInputElement | null>(null);
  const [appliedSearch, setAppliedSearch] = useState("");
  const [periodId, setPeriodId] = useState(initialPeriod);
  const [studyProgramCode, setStudyProgramCode] = useState("");
  const [overallStatus, setOverallStatus] = useState(initialStatus);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<TableSort<AdminApplicationSortField>>({ id: "submittedAt", desc: true });
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    data?: AdminApplicationPage;
    /** The filter `data` was loaded with. Old rows stay on screen while loading and after an error. */
    status?: string;
    error?: string;
  }>();
  const [selected, setSelected] = useState<DetailTarget>();
  // Belongs to one filter, order and page. Any other query starts without a selection.
  const [selection, setSelection] = useState<{ query: string; ids: string[] }>({ query: "", ids: [] });
  const [stopping, setStopping] = useState<StopTarget[]>();
  const stopButton = useRef<HTMLButtonElement>(null);
  const section = useRef<HTMLElement>(null);
  const notify = useToast();
  const detailId = linkedApplication || selected?.application.id;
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

  const params = new URLSearchParams({ page: String(page), sort: sort.id, direction: sort.desc ? "desc" : "asc" });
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
      if (abort.signal.aborted) return;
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
            status: result?.status,
            error: body?.error?.message ?? "Daftar pengajuan gagal dimuat.",
          });
          return;
        }
        setResult({ key, data: body.data as AdminApplicationPage, status: overallStatus });
      } catch {
        if (!abort.signal.aborted) {
          setResult({
            key,
            data: result?.data,
            status: result?.status,
            error: "Daftar pengajuan gagal dimuat. Periksa koneksi Anda.",
          });
        }
      }
    }
    queueMicrotask(() => void load());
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
    [data?.periods],
  );

  const touch = useSyncExternalStore(subscribeToTouch, getTouch, () => false);
  const columns = useMemo(() => applicationColumns(setSelected, touch), [touch]);
  const rows = data?.applications ?? emptyRows;
  const rowMotion = useRowMotion(data?.page ?? 1);
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
    // Rows keep their identity when the order changes, so they can travel to their new place.
    getRowId: (row) => row.id,
  });

  const stuckView = overallStatus === "macet" && result?.status === "macet";
  const selectedIds = new Set(stuckView && selection.query === query ? selection.ids : []);
  const selectedRows = rows.filter(({ id }) => selectedIds.has(id));
  const select = (ids: string[]) => setSelection({ query, ids });
  const reload = () => setRevision((value) => value + 1);

  const toggle = useCallback((id: string) => setSelection((current) => {
    const ids = current.query === query ? current.ids : [];
    return { query, ids: ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id] };
  }), [query]);

  /** Applications that changed stay selected, so the Admin can check them and try again. */
  function finishStopping({ stopped, skipped }: StopApplicationsResult) {
    const changed = skipped.filter(({ reason }) => reason !== "already_stopped").map(({ applicationId }) => applicationId);
    const count = stopped.length + skipped.length - changed.length;
    notify({
      variant: count === 0 ? "warning" : "success",
      title: count === 0 ? "Tidak ada pengajuan yang dihentikan." : `${count} pengajuan dihentikan.`,
      description: changed.length > 0 ? `${changed.length} dilewati karena datanya berubah.` : undefined,
    });
    select(changed);
    reload();
  }

  const hasFilters = Boolean(
    search.trim() || periodId || studyProgramCode || overallStatus,
  );

  function changeSort(next: TableSort<AdminApplicationSortField> | undefined) {
    if (!next) return;
    setSort(next);
    setPage(1);
  }

  function resetFilters() {
    setSearch("");
    setAppliedSearch("");
    setPeriodId("");
    setStudyProgramCode("");
    setOverallStatus("");
    setPage(1);
  }

  const emptyMessage = hasFilters
    ? "Tidak ada pengajuan yang cocok dengan pencarian atau filter."
    : "Belum ada pengajuan yudisium yang tercatat.";

  return (
    <section ref={section} tabIndex={-1} className="space-y-6 outline-none">
      <PageHeader title="Pengajuan" description="Pantau status verifikasi setiap pengajuan di enam unit." />

      {/* Search & Filters */}
      <div className="workspace-filters grid grid-cols-2 items-start gap-3 [--workspace-control:2.5rem] lg:grid-cols-[minmax(14rem,1.4fr)_minmax(10rem,1fr)_minmax(10rem,1fr)_minmax(9rem,0.9fr)] xl:grid-cols-[minmax(14rem,1.2fr)_minmax(10rem,1fr)_minmax(10rem,1fr)_minmax(14rem,1fr)] pointer-coarse:[--workspace-control:2.75rem]">
        <div className="col-span-2 min-w-0 lg:col-span-1">
          <WorkspaceField
            label="Cari nama atau NIM"
            htmlFor={searchInput?.id ?? "app-search-input"}
          >
            <div className="relative">
              <Command
                label="Cari nama atau NIM"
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

        <div className="filter-pair min-w-0">
          <WorkspaceField label="Periode" htmlFor="app-filter-period">
            <WorkspaceCombobox
              id="app-filter-period"
              mobileFilter
              label="Semua periode"
              options={periodOptions}
              icon={(animate) => <Clock size={15} animate={animate} aria-hidden />}
              value={periodId}
              onChange={(value) => {
                setPeriodId(value);
                setPage(1);
              }}
            />
          </WorkspaceField>
        </div>

        <div className="filter-pair min-w-0">
          <WorkspaceField label="Program Studi" htmlFor="app-filter-prodi">
            <WorkspaceCombobox
              id="app-filter-prodi"
              mobileFilter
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

        <div className="col-span-2 min-w-0 lg:col-span-1">
          <WorkspaceField label="Status pengajuan" htmlFor="app-filter-status">
            <WorkspaceCombobox
              id="app-filter-status"
              mobileFilter
              label="Semua status"
              options={statusOptions}
              icon={(animate) => filterStatusIcon(overallStatus, animate)}
              optionIcon={filterStatusIcon}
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
        <UnitVerificationLegend />
        {hasFilters && (
          <WorkspaceButton small variant="ghost" onClick={resetFilters}>
            <RotateCcw aria-hidden />
            <span>Atur ulang filter</span>
          </WorkspaceButton>
        )}
      </div>

      {error && (
        <div className="space-y-2">
          <DashboardAlert variant="error" role="alert">
            {error}
          </DashboardAlert>
          <WorkspaceButton
            variant="outline"
            onClick={() => setRevision((value) => value + 1)}
          >
            Coba lagi
          </WorkspaceButton>
        </div>
      )}

      {stuckView && rows.length > 0 && (
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm leading-5 md:min-h-9">
            <input type="checkbox" className="control-focus size-4 shrink-0 cursor-pointer accent-primary-fill"
              ref={(input) => { if (input) input.indeterminate = selectedRows.length > 0 && selectedRows.length < rows.length; }}
              checked={selectedRows.length === rows.length}
              onChange={() => select(selectedRows.length === rows.length ? [] : rows.map(({ id }) => id))} />
            Pilih semua di halaman ini
          </label>
          <div className="flex flex-wrap items-center gap-3 max-sm:w-full">
            <span role="status" className="text-sm leading-5 text-muted-foreground tabular-nums">
              {selectedRows.length > 0 ? `${selectedRows.length} dipilih` : ""}
            </span>
            <WorkspaceButton ref={stopButton} className="max-sm:min-h-11 max-sm:flex-1" disabled={selectedRows.length === 0 || pending}
              onClick={() => setStopping(selectedRows)}>Hentikan pengajuan</WorkspaceButton>
          </div>
        </div>
      )}

      {/* Table */}
      <div ref={rowMotion}><AdminResults pending={pending} renderTable={() => (
      <div className="data-table">
        <Table scrollLabel="Daftar pengajuan yudisium" className="text-sm">
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {stuckView && <TableHead scope="col" className="h-9 w-11 py-0 pr-0 pl-4"><span className="sr-only">Pilih</span></TableHead>}
                {headerGroup.headers.map((header) => {
                  const className = "h-9 px-3 py-0 text-xs whitespace-nowrap text-muted-foreground";
                  const option = sortOptions.find(({ value }) => value === header.column.id);
                  return option
                    ? <SortHead key={header.id} id={option.value} sort={sort} onSort={changeSort} className={className}>{option.label}</SortHead>
                    : <TableHead key={header.id} scope="col" className={className}>{flexRender(header.column.columnDef.header, header.getContext())}</TableHead>;
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {pending && rows.length === 0 ? (
              Array.from({ length: 5 }).map((_, index) => (
                <TableRow key={index}>
                  {stuckView && <TableCell />}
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
                  colSpan={columns.length + Number(stuckView)}
                  className="py-10 text-center text-sm text-muted-foreground"
                >
                  {emptyMessage}
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id} data-row={row.id} data-state={selectedIds.has(row.id) ? "selected" : undefined}>
                  {stuckView && (
                    <TableCell className="w-11 pr-0 pl-4">
                      <SelectBox application={row.original} checked={selectedIds.has(row.id)} onCheck={toggle} />
                    </TableCell>
                  )}
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext(),
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      )} renderCards={() => (
        pending && rows.length === 0 ? <AdminCardSkeletons /> : rows.length === 0 ? (
          <p className="rounded-lg border bg-surface p-5 text-center text-sm text-muted-foreground">{emptyMessage}</p>
        ) : (
          <div className="space-y-3">
            <SortField id="admin-application-sort" options={sortOptions} sort={sort} onSort={changeSort} />
            <ul aria-label="Daftar pengajuan yudisium" className="admin-card-list space-y-3 [--admin-card-estimate:14rem]" role="list">
              {rows.map((application) => (
                <ApplicationCard key={application.id} application={application} onInspect={setSelected} touch={touch}
                  checked={selectedIds.has(application.id)} onCheck={stuckView ? toggle : undefined} />
              ))}
            </ul>
          </div>
        )
      )} /></div>

      {/* Pagination */}
      {data && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="text-xs text-muted-foreground tabular-nums">
            Menampilkan {rows.length} dari {data.total} pengajuan
          </p>
          {data.total > ADMIN_APPLICATIONS_PAGE_SIZE && (
            <Pagination
              aria-label="Navigasi halaman pengajuan"
              className="flex flex-wrap items-center gap-1 max-md:[--workspace-small-control:2.5rem]"
            >
              <WorkspaceButton
                small
                variant="outline"
                disabled={data.page <= 1 || pending}
                onClick={() => setPage(Math.max(1, data.page - 1))}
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
                onClick={() => setPage(Math.min(data.totalPages, data.page + 1))}
                aria-label="Halaman berikutnya"
              >
                <ChevronRight aria-hidden />
              </WorkspaceButton>
            </Pagination>
          )}
        </div>
      )}

      {detailId && (
        <ApplicationDetailDialog
          key={detailId}
          applicationId={detailId}
          application={selected?.application.id === detailId ? selected.application : undefined}
          returnFocus={selected?.trigger ?? null}
          fallbackFocus={searchInput}
          onClose={() => {
            setSelected(undefined);
            if (linkedApplication) {
              const params = new URLSearchParams(searchParams.toString());
              params.delete("applicationId");
              const query = params.toString();
              router.replace(query ? `/dashboard/admin/applications?${query}` : "/dashboard/admin/applications", { scroll: false });
            }
          }}
          onChanged={reload}
          onAccessLost={refreshUser}
        />
      )}

      {stopping && (
        <StopApplicationDialog
          targets={stopping}
          returnFocus={(done) => done ? section.current : stopButton.current}
          onClose={() => setStopping(undefined)}
          onDone={finishStopping}
          onRefresh={async () => {
            reload();
            const latest = await Promise.all(stopping.map(({ id }) => fetchApplicationDetail(id)));
            return latest.flatMap((result) => "data" in result ? [result.data] : []);
          }}
          onAccessLost={refreshUser}
        />
      )}
    </section>
  );
}
