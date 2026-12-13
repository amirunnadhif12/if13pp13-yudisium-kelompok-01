"use client";

import { Root as Pagination } from "@animate-ui/react/primitives/pagination";
import { Menu } from "@base-ui/react/menu";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef, type SortingState } from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, EllipsisVertical, Mail, X } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { AuthAlert } from "@/components/auth/auth-alert";
import { useAuth } from "@/components/auth/auth-provider";
import { GoogleMark } from "@/components/auth/google-mark";
import { OverflowText, WorkspaceButton, WorkspaceCombobox, WorkspaceField, WorkspaceTooltip } from "@/components/dashboard/workspace-controls";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Command, CommandInput, CommandList } from "@/components/ui/command";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { ADMIN_SEARCH_DEBOUNCE_MS, ADMIN_SEARCH_MAX_LENGTH, ADMIN_SEARCH_MIN_LENGTH, ADMIN_USERS_PAGE_SIZE, ADMIN_USER_ROLE_LABELS, normalizeAdminSearch, type AdminAccountAction, type AdminUser, type AdminUserListItem, type AdminUserPage } from "@/lib/admin-users";
import { VERIFIER_UNIT_LABELS, VERIFIER_UNITS } from "@/lib/auth-types";
import { AccountDetailDialog, type DetailCache } from "./account-detail-dialog";
import { AccountConfirmation } from "./account-confirmation";
import { AssignmentDialog } from "./assignment-dialog";
import { CreateAccountDialog } from "./create-account-dialog";
import { AdminCard, AdminCardField, AdminCardSkeletons, AdminResults, adminCardFields } from "./admin-results";

const roleOptions = [{ value: "", label: "Semua peran" }, ...Object.entries(ADMIN_USER_ROLE_LABELS).map(([value, label]) => ({ value, label }))];
const unitOptions = [{ value: "", label: "Semua unit" }, ...VERIFIER_UNITS.map((value) => ({ value, label: VERIFIER_UNIT_LABELS[value] }))];
const sortOptions = [
  { value: "name", label: "Nama pengguna" },
  { value: "role", label: "Peran" },
  { value: "unit", label: "Unit" },
  { value: "lastSignInAt", label: "Terakhir masuk" },
  { value: "createdAt", label: "Tanggal pembuatan" },
];
const emptyRows: AdminUserListItem[] = [];
const accountDate = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
});

type AccountAction = { kind: "detail" | "assignment" | AdminAccountAction; user: AdminUserListItem; trigger: HTMLButtonElement | null };
const actionSuccess = { freeze: "Akses akun dinonaktifkan.", unfreeze: "Akun diaktifkan kembali.", delete: "Akun dihapus." };

function AccountMenu({ user, onAction, mobile = false }: { user: AdminUserListItem; onAction: (action: AccountAction) => void; mobile?: boolean }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const statusAction = user.frozen ? "unfreeze" : "freeze";
  const itemClass = "cursor-pointer rounded-md px-2.5 py-2 text-(length:--workspace-text) outline-none data-highlighted:bg-secondary";
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger ref={trigger} render={<WorkspaceButton small variant="ghost" className={mobile ? "size-11 shrink-0 [&_svg]:size-4" : undefined} aria-label={`Menu akun ${user.name}`} />}>
        <EllipsisVertical aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={5} className="z-40">
          <Menu.Popup className="min-w-44 rounded-md border bg-popover p-1 text-foreground motion-safe:transition-[opacity,translate] motion-safe:duration-150 motion-safe:ease-out motion-safe:data-starting-style:-translate-y-0.5 motion-safe:data-ending-style:-translate-y-0.5 data-starting-style:opacity-0 data-ending-style:opacity-0">
            <Menu.Item className={itemClass} onClick={() => onAction({ kind: "detail", user, trigger: trigger.current })}>Lihat detail akun</Menu.Item>
            <Menu.Item className={itemClass} onClick={() => onAction({ kind: "assignment", user, trigger: trigger.current })}>Ubah penugasan</Menu.Item>
            <Menu.Separator className="my-1 border-t" />
            <Menu.Item className={itemClass} onClick={() => onAction({ kind: statusAction, user, trigger: trigger.current })}>{user.frozen ? "Aktifkan kembali" : "Nonaktifkan akses"}</Menu.Item>
            <Menu.Item className={`${itemClass} text-destructive`} onClick={() => onAction({ kind: "delete", user, trigger: trigger.current })}>Hapus akun</Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function AccountDate({ value, mobile = false }: { value: string | null; mobile?: boolean }) {
  return value
    ? <time className={mobile ? "tabular-nums" : "tabular-nums whitespace-nowrap"} dateTime={value} title="Waktu Indonesia Barat">{accountDate.format(new Date(value))}</time>
    : mobile ? <span className="text-muted-foreground">Belum pernah</span> : <span lang="en" className="text-muted-foreground">Never</span>;
}

function AccountIdentity({ user, mobile = false }: { user: AdminUserListItem; mobile?: boolean }) {
  return (
    <div className={`flex min-h-8 min-w-0 gap-2 ${mobile ? "items-start" : "items-center"}`}>
      <Avatar className={`${mobile ? "size-8" : "size-7"} shrink-0 after:hidden`} aria-hidden>
        <AvatarFallback className="bg-secondary text-[11px] font-medium text-foreground">
          {user.name.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]).join("").toUpperCase()}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 wrap-anywhere">
        <div className={`${mobile ? "text-sm leading-5" : "text-[13px] leading-4"} font-semibold`}>{user.name}</div>
        <div className="text-xs leading-4 text-muted-foreground">{user.email}</div>
      </div>
    </div>
  );
}

function LinkedAccounts({ user, mobile = false }: { user: AdminUserListItem; mobile?: boolean }) {
  if (user.linkedProviders.length === 0) {
    return <span title="Belum ada metode masuk"><span aria-hidden>—</span><span className="sr-only">Belum ada metode masuk</span></span>;
  }

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {user.linkedProviders.map((provider) => {
        const label = provider === "google" ? "Google" : "Email dan kata sandi";
        return (
          <span key={provider} title={label} className="inline-flex items-center gap-1">
            {provider === "google" ? <GoogleMark className="size-4" /> : <Mail className="size-4 text-muted-foreground" aria-hidden />}
            {mobile ? (provider === "google" ? "Google" : "Email") : <span className="sr-only">{label}</span>}
          </span>
        );
      })}
    </div>
  );
}

function accountUnit(user: AdminUserListItem, empty: string) {
  const { verifierUnit, verifierStudyProgramCode } = user;
  if (!verifierUnit) return empty;
  return VERIFIER_UNIT_LABELS[verifierUnit] + (verifierStudyProgramCode ? ` (${verifierStudyProgramCode})` : "");
}

const AccountCard = memo(function AccountCard({ user, onAction }: {
  user: AdminUserListItem;
  onAction: (action: AccountAction) => void;
}) {
  return (
    <AdminCard>
      <div className="flex items-start justify-between gap-2">
        <AccountIdentity user={user} mobile />
        <AccountMenu user={user} onAction={onAction} mobile />
      </div>
      <dl className={adminCardFields}>
        <AdminCardField label="Peran">{ADMIN_USER_ROLE_LABELS[user.role]}</AdminCardField>
        <AdminCardField label="Unit">{accountUnit(user, "—")}</AdminCardField>
        <AdminCardField label="Metode masuk"><LinkedAccounts user={user} mobile /></AdminCardField>
        <AdminCardField label="Terakhir masuk"><AccountDate value={user.lastSignInAt} mobile /></AdminCardField>
      </dl>
    </AdminCard>
  );
});

function accountColumns(onAction: (action: AccountAction) => void): ColumnDef<AdminUserListItem>[] {
  return [
    {
      accessorKey: "name", header: "Nama pengguna", size: 250, minSize: 186,
      cell: ({ row }) => <AccountIdentity user={row.original} />,
    },
    {
      accessorKey: "linkedProviders", header: "Linked Accounts", size: 114, minSize: 105, enableSorting: false,
      cell: ({ row }) => <LinkedAccounts user={row.original} />,
    },
    {
      accessorKey: "role", header: "Role", size: 114, minSize: 96,
      cell: ({ row }) => <Badge variant="outline" className="h-auto rounded-sm px-1.5 py-0.5 text-xs leading-4">{ADMIN_USER_ROLE_LABELS[row.original.role]}</Badge>,
    },
    {
      id: "unit", accessorKey: "verifierUnit", header: "Unit", size: 116, minSize: 90,
      cell: ({ row }) => <OverflowText>{accountUnit(row.original, "Tidak ada")}</OverflowText>,
    },
    {
      accessorKey: "lastSignInAt", header: "Last Sign In", size: 139, minSize: 136,
      cell: ({ row }) => <AccountDate value={row.original.lastSignInAt} />,
    },
    {
      accessorKey: "createdAt", header: "Created At", size: 139, minSize: 136,
      cell: ({ row }) => <AccountDate value={row.original.createdAt} />,
    },
    {
      id: "actions", header: "Menu akun", size: 52, enableSorting: false, enableResizing: false,
      cell: ({ row }) => <AccountMenu user={row.original} onAction={onAction} />,
    },
  ];
}

function pageLinks(page: number, totalPages: number) {
  const numbers = new Set([1, totalPages]);
  for (let position = Math.max(1, page - 1); position <= Math.min(totalPages, page + 1); position++) numbers.add(position);
  return [...numbers].sort((left, right) => left - right);
}

export function UsersTable() {
  const { user, status } = useAuth();
  return status === "authenticated" && user?.role === "admin" ? <AdminUsersTable key={user.id} actorId={user.id} /> : null;
}

function AdminUsersTable({ actorId }: { actorId: string }) {
  "use no memo";
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState<HTMLInputElement | null>(null);
  const [appliedSearch, setAppliedSearch] = useState("");
  const [role, setRole] = useState("");
  const [unit, setUnit] = useState("");
  const [page, setPage] = useState(1);
  const [sorting, setSorting] = useState<SortingState>([{ id: "name", desc: false }]);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: AdminUserPage; error?: string }>();
  const [action, setAction] = useState<AccountAction>();
  const { refreshUser } = useAuth();
  const cache = useRef(new Map<string, { data: AdminUserPage; savedAt: number }>());
  const detailCache = useRef<DetailCache>(new Map());
  const notify = useToast();
  const columns = useMemo(() => accountColumns(setAction), []);
  const currentSort = sorting[0];
  const params = new URLSearchParams({ page: String(page), sort: currentSort?.id ?? "name", direction: currentSort?.desc ? "desc" : "asc" });
  if (appliedSearch) params.set("q", appliedSearch);
  if (role) params.set("role", role);
  if (unit) params.set("unit", unit);
  const query = params.toString();
  const key = query + ":" + revision;
  const pending = result?.key !== key;
  const data = result?.data;
  const error = pending ? undefined : result?.error;

  const normalized = normalizeAdminSearch(search);
  function applySearch(value: string) {
    if (value === appliedSearch) return;
    setPage(1);
    setAppliedSearch(value);
  }

  function updateSearch(value: string) {
    setSearch(value);
    if (!normalizeAdminSearch(value)) applySearch("");
  }

  useEffect(() => {
    if (normalized.length < ADMIN_SEARCH_MIN_LENGTH || normalized === appliedSearch) return;
    const timer = window.setTimeout(() => { setPage(1); setAppliedSearch(normalized); }, ADMIN_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [normalized, appliedSearch]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const entries = cache.current;
    async function load() {
      if (signal.aborted) return;
      const now = Date.now();
      for (const [entryKey, entry] of entries) {
        if (now - entry.savedAt >= 300_000) entries.delete(entryKey);
      }
      const cached = entries.get(key);
      if (cached && now - cached.savedAt < 30_000) {
        setResult({ key, data: cached.data });
        return;
      }
      try {
        const request = () => fetch(`/api/admin/users?${query}`, { signal, cache: "no-store" });
        let response = await request().catch((failure: unknown) => {
          if (signal.aborted || !(failure instanceof TypeError)) throw failure;
          return null;
        });
        if (!signal.aborted && (!response || [502, 503, 504].includes(response.status))) {
          await response?.body?.cancel();
          response = await request();
        }
        if (!response || signal.aborted) return;
        if (response.status === 401 || response.status === 403) {
          entries.clear();
          setResult({ key, error: "Akses daftar akun berakhir. Masuk kembali." });
          void refreshUser();
          return;
        }
        if (!response.ok) {
          throw new Error("Pencarian gagal. Coba lagi.");
        }
        const { data } = await response.json() as { data: AdminUserPage };
        if (signal.aborted) return;
        entries.delete(key);
        entries.set(key, { data, savedAt: Date.now() });
        if (entries.size > 50) {
          const oldest = entries.keys().next().value;
          if (oldest !== undefined) entries.delete(oldest);
        }
        setResult({ key, data });
      } catch {
        if (!signal.aborted) setResult((current) => ({ key, data: current?.data, error: "Pencarian gagal. Coba lagi." }));
      }
    }
    queueMicrotask(() => void load());
    return () => controller.abort();
  }, [query, key, refreshUser]);

  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Table owns its mutable instance. This component opts out of React Compiler memoization.
  const table = useReactTable({
    columns,
    data: data?.users ?? emptyRows,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.id,
    manualSorting: true,
    manualFiltering: true,
    manualPagination: true,
    rowCount: data?.total,
    enableMultiSort: false,
    enableSortingRemoval: false,
    columnResizeMode: "onChange",
    defaultColumn: { maxSize: 480, sortDescFirst: false },
    state: { sorting, pagination: { pageIndex: (data?.page ?? page) - 1, pageSize: ADMIN_USERS_PAGE_SIZE } },
    onSortingChange: (update) => { setPage(1); setSorting(update); },
  });

  const activePages = data ? pageLinks(data.page, data.totalPages) : [];
  const emptyMessage = "Tidak ada akun yang cocok.";

  function invalidate() {
    cache.current.clear();
    detailCache.current.clear();
    setRevision((value) => value + 1);
  }

  function refreshAfterAction(message: string, account: AdminUser) {
    setAction(undefined);
    setResult(undefined);
    invalidate();
    notify({ variant: "success", title: message });
    if (account.id === actorId) void refreshUser();
  }

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="text-(length:--workspace-title) leading-7 font-semibold tracking-tight">Manajemen Pengguna</h1>
          <span role="status" className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
            {pending && data && <><Spinner aria-hidden /><span className="sr-only sm:not-sr-only">Memperbarui hasil…</span></>}
          </span>
        </div>
        <CreateAccountDialog onCreated={() => {
          invalidate();
          notify({ variant: "success", title: "Akun ditambahkan." });
        }} />
      </div>
      <div className="workspace-filters grid max-w-180 grid-cols-2 items-start gap-3 [--workspace-control:2.5rem] lg:grid-cols-[minmax(14rem,20rem)_minmax(8rem,11.25rem)_minmax(8rem,12.5rem)] pointer-coarse:[--workspace-control:2.75rem]">
        <div className="col-span-2 min-w-0 lg:col-span-1">
          <WorkspaceField htmlFor={searchInput?.id ?? "admin-user-search"} label="Cari pengguna">
            <div className="relative">
              <Command label="Cari pengguna" shouldFilter={false} className="h-auto w-full min-w-0 overflow-visible rounded-md! bg-transparent p-0">
                <CommandInput ref={setSearchInput} role="searchbox" aria-expanded={undefined} aria-controls={undefined}
                  aria-describedby="admin-search-hint" placeholder="Cari nama, email, atau NIM" value={search} maxLength={ADMIN_SEARCH_MAX_LENGTH}
                  className="pr-9 text-base md:text-(length:--workspace-text)"
                  onValueChange={updateSearch} onKeyDown={(event) => {
                    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                    event.preventDefault();
                    applySearch(normalized);
                  }} />
                <CommandList className="hidden" />
              </Command>
              <span id="admin-search-hint" className="sr-only">Pencarian otomatis mulai dari tiga karakter. Untuk pencarian lebih pendek, tekan Enter.</span>
              {search && <span className="absolute inset-y-0 right-0 flex items-center">
                <WorkspaceTooltip label="Hapus pencarian" trigger={
                  <WorkspaceButton type="button" variant="ghost" aria-label="Hapus pencarian"
                    onClick={() => { updateSearch(""); searchInput?.focus(); }}><X /></WorkspaceButton>
                } />
              </span>}
            </div>
          </WorkspaceField>
        </div>
        <div className="filter-pair min-w-0">
          <WorkspaceField htmlFor="admin-user-role" label="Peran">
            <WorkspaceCombobox id="admin-user-role" label="Semua peran" options={roleOptions} value={role} icon="role" mobileFilter
              onChange={(value) => { setPage(1); setRole(value); if (value !== "verifikator") setUnit(""); }} />
          </WorkspaceField>
        </div>
        <div className="filter-pair min-w-0">
          <WorkspaceField htmlFor="admin-user-unit" label="Unit">
            <WorkspaceCombobox id="admin-user-unit" label="Semua unit" options={unitOptions} value={unit} icon="unit" mobileFilter
              onChange={(value) => { setPage(1); setUnit(value); if (value) setRole("verifikator"); }} />
          </WorkspaceField>
        </div>
      </div>
      {error && (
        <div className="space-y-2">
          <AuthAlert variant="error" role="alert">{error}</AuthAlert>
          <WorkspaceButton variant="outline" onClick={invalidate}>Coba lagi</WorkspaceButton>
        </div>
      )}
      {(!error || data) && (
        <AdminResults pending={pending} renderTable={() => (
        <div className="min-w-0 rounded-lg border">
          <Table scrollLabel="Daftar akun" className="table-fixed text-xs" style={{ minWidth: table.getTotalSize() }}>
            <colgroup>{table.getVisibleLeafColumns().map((column) => <col key={column.id} style={{ width: column.getSize() }} />)}</colgroup>
            <TableHeader className="bg-secondary">
              {table.getHeaderGroups().map((group) => <TableRow key={group.id}>
                {group.headers.map((header) => {
                  const sorted = header.column.getIsSorted();
                  const SortIcon = sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ArrowUpDown;
                  const label = String(header.column.columnDef.header);
                  const min = header.column.columnDef.minSize ?? 90;
                  const max = header.column.columnDef.maxSize ?? 480;
                  return (
                    <TableHead key={header.id} scope="col" aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}
                      className={`h-9 py-0 pr-2 pl-2 text-xs text-muted-foreground ${header.id === "actions" ? "sticky right-0 z-10 bg-secondary" : "relative"}`}>
                      {header.column.getCanSort() ? (
                        <WorkspaceButton variant="ghost" small onClick={header.column.getToggleSortingHandler()} aria-label={`Urutkan ${label.toLowerCase()}`}
                          className="max-w-full justify-start gap-1 px-1 text-xs text-muted-foreground">
                          {label}<SortIcon aria-hidden />
                        </WorkspaceButton>
                      ) : <span className={header.id === "actions" ? "sr-only" : "px-1"}>{label}</span>}
                      {header.column.getCanResize() && (
                        <div role="separator" tabIndex={0} aria-orientation="vertical" aria-label={`Ubah lebar kolom ${label.toLowerCase()}`}
                          aria-valuenow={Math.round(header.getSize())} aria-valuemin={min} aria-valuemax={max}
                          onMouseDown={header.getResizeHandler()} onTouchStart={header.getResizeHandler()}
                          onKeyDown={(event) => {
                            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                            event.preventDefault();
                            const width = Math.min(max, Math.max(min, header.getSize() + (event.key === "ArrowLeft" ? -12 : 12)));
                            table.setColumnSizing((sizing) => ({ ...sizing, [header.column.id]: width }));
                          }}
                          className="control-focus absolute inset-y-0 right-0 w-2 cursor-col-resize touch-none bg-border/0 hover:bg-border focus-visible:bg-border" />
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>)}
            </TableHeader>
            <TableBody>
              {!data && Array.from({ length: 4 }, (_, index) => (
                <TableRow key={index}>{columns.map((_, cell) => <TableCell key={cell} className="h-11"><Skeleton className="h-3 w-4/5" /></TableCell>)}</TableRow>
              ))}
              {data?.users.length === 0 && <TableRow><TableCell colSpan={columns.length} className="p-5 text-center text-muted-foreground">{emptyMessage}</TableCell></TableRow>}
              {table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => <TableCell key={cell.id} className={cell.column.id === "actions" ? "sticky right-0 z-10 bg-surface px-2 text-right" : "px-3 py-1.5 whitespace-normal"}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>)}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        )} renderCards={() => (
          <div className="space-y-3">
            <div className="workspace-filters max-w-xs [--workspace-control:2.75rem]">
              <WorkspaceField label="Urutkan" htmlFor="admin-user-sort" action={
                <WorkspaceTooltip label={currentSort?.desc ? "Urutan menurun" : "Urutan menaik"} trigger={
                  <WorkspaceButton variant="outline" className="size-11 shrink-0" aria-label="Urutan menurun"
                    aria-pressed={currentSort?.desc ?? false}
                    onClick={() => table.setSorting([{ id: currentSort?.id ?? "name", desc: !currentSort?.desc }])}>
                    {currentSort?.desc ? <ArrowDown aria-hidden /> : <ArrowUp aria-hidden />}
                  </WorkspaceButton>
                } />
              }>
                <WorkspaceCombobox
                  id="admin-user-sort"
                  mobileFilter
                  label="Urutkan pengguna"
                  value={currentSort?.id ?? "name"}
                  options={sortOptions}
                  onChange={(id) => {
                    if (id && id !== currentSort?.id) table.setSorting([{ id, desc: false }]);
                  }}
                />
              </WorkspaceField>
            </div>
            {!data ? <AdminCardSkeletons /> : data.users.length === 0 ? (
              <p className="rounded-lg border p-5 text-center text-sm text-muted-foreground">{emptyMessage}</p>
            ) : (
              <ul aria-label="Daftar akun" className="admin-card-list space-y-3 [--admin-card-estimate:10rem]" role="list">
                {data.users.map((user) => (
                  <AccountCard key={user.id} user={user} onAction={setAction} />
                ))}
              </ul>
            )}
          </div>
        )} />
      )}
      {pending && !data && <p role="status" className="sr-only">Memuat daftar akun…</p>}
      {data && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" lang="en" className="text-xs text-muted-foreground">Showing {data.users.length} of {data.total} users</p>
          {data.total > ADMIN_USERS_PAGE_SIZE && <Pagination aria-label="Halaman daftar akun" className="flex flex-wrap items-center gap-1 max-md:[--workspace-small-control:2.5rem]">
            <WorkspaceButton small variant="ghost" aria-label="Halaman sebelumnya" disabled={pending || data.page === 1} onClick={() => setPage(data.page - 1)}><ChevronLeft /></WorkspaceButton>
            {activePages.map((number, index) => <span key={number} className="flex items-center gap-1">
              {index > 0 && number > activePages[index - 1] + 1 && <span className="text-xs text-muted-foreground" aria-hidden>…</span>}
              <WorkspaceButton small variant="ghost" data-slot="pagination-link" aria-current={number === data.page ? "page" : undefined}
                aria-label={`Halaman ${number}`} disabled={pending}
                className="min-w-(--workspace-small-control) text-xs aria-[current=page]:bg-selection-surface aria-[current=page]:text-primary"
                onClick={() => setPage(number)}>{number}</WorkspaceButton>
            </span>)}
            <WorkspaceButton small variant="ghost" aria-label="Halaman berikutnya" disabled={pending || data.page === data.totalPages} onClick={() => setPage(data.page + 1)}><ChevronRight /></WorkspaceButton>
          </Pagination>}
        </div>
      )}
      {action?.kind === "detail" && <AccountDetailDialog key={action.user.id} user={action.user} cache={detailCache}
        returnFocus={action.trigger} onClose={() => setAction(undefined)} onAccessLost={refreshUser} />}
      {action?.kind === "assignment" && <AssignmentDialog user={action.user} returnFocus={action.trigger} onClose={() => setAction(undefined)}
        onReload={() => { setAction(undefined); invalidate(); }}
        onSaved={() => refreshAfterAction("Penugasan tersimpan.", action.user)} />}
      {action && action.kind !== "detail" && action.kind !== "assignment" && (
        <AccountConfirmation user={action.user} action={action.kind} isSelf={action.user.id === actorId}
          returnFocus={action.trigger} onClose={() => setAction(undefined)}
          onReload={() => { setAction(undefined); invalidate(); }}
          onCompleted={() => {
            if (action.kind === "delete") searchInput?.focus();
            refreshAfterAction(actionSuccess[action.kind as AdminAccountAction], action.user);
          }} />
      )}
    </>
  );
}
