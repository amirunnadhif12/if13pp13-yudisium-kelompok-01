"use client";

import { Dialog } from "@animate-ui/react/primitives/base-ui/dialog";
import { Menu } from "@base-ui/react/menu";
import { ClipboardList, EllipsisVertical, Info, Plus, Undo2, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Calendar } from "@/components/animate-ui/icons/calendar";
import { Lock } from "@/components/animate-ui/icons/lock";
import { DashboardAlert } from "@/components/dashboard/dashboard-alert";
import { RequirementLoadState, RequirementPager, useRequirementData } from "@/components/dashboard/requirement-controls";
import { ROW_MOVE_MS } from "@/components/dashboard/micro-motion";
import { SortField, SortHead } from "@/components/dashboard/table-sort";
import { PageHeader } from "@/components/dashboard/page-header";
import { WorkspaceButton, WorkspaceCombobox, WorkspaceField } from "@/components/dashboard/workspace-controls";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyDescription, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { VERIFIER_UNITS, VERIFIER_UNIT_LABELS, isValidVerifierUnit, type VerifierUnit } from "@/lib/auth-types";
import {
  REQUIREMENT_INSTRUCTIONS_MAX, REQUIREMENT_NAME_MAX, REQUIREMENTS_PER_UNIT,
  type AdminRequirements, type Requirement,
} from "@/lib/yudisium-requirements";
import type { YudisiumPeriodPage } from "@/lib/yudisium-periods";
import type { TableSort } from "@/lib/table-sort";
import { AdminCard, AdminResults } from "./admin-results";

const unitOptions = VERIFIER_UNITS.map((value) => ({ value, label: VERIFIER_UNIT_LABELS[value] }));
const pageSize = 20;
const headClass = "h-9 px-3 text-xs text-muted-foreground";
const menuItemClass = "flex min-h-11 cursor-pointer items-center rounded-sm px-3 text-sm outline-none data-highlighted:bg-secondary md:min-h-(--workspace-control)";
const editorFieldClass = "control-focus rounded-md border-input bg-[light-dark(#fff,var(--control-surface))] px-3 py-2 text-sm leading-5 dark:bg-[light-dark(#fff,var(--control-surface))]";

type SortKey = keyof Requirement;
type RequirementRow = { item: Requirement; index: number; key: string };
const sortOptions: { value: SortKey; label: string }[] = [
  { value: "name", label: "Persyaratan" },
  { value: "instructions", label: "Petunjuk untuk Mahasiswa" },
];

type Action = { kind: "add" } | { kind: "edit" | "remove"; index: number };

function RequirementMenu({ name, onAction }: { name: string; onAction: (kind: "edit" | "remove", trigger: HTMLButtonElement) => void }) {
  const trigger = useRef<HTMLButtonElement>(null);
  return <Menu.Root modal={false}>
    <Menu.Trigger ref={trigger} render={<WorkspaceButton small variant="ghost" className="size-11 shrink-0 md:size-8 [&_svg]:size-4"
      aria-label={`Tindakan untuk ${name}`} />}><EllipsisVertical aria-hidden /></Menu.Trigger>
    <Menu.Portal>
      <Menu.Positioner align="end" sideOffset={4} className="z-40">
        <Menu.Popup className="min-w-40 rounded-md border bg-popover p-1 shadow-overlay text-foreground motion-safe:transition-opacity data-starting-style:opacity-0 data-ending-style:opacity-0">
          <Menu.Item className={menuItemClass} onClick={() => { if (trigger.current) onAction("edit", trigger.current); }}>Ubah</Menu.Item>
          <Menu.Item className={`${menuItemClass} text-destructive`} onClick={() => { if (trigger.current) onAction("remove", trigger.current); }}>Hapus</Menu.Item>
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  </Menu.Root>;
}

/**
 * Sorting only changes the view, so every row keeps its index in the saved list.
 * Names may repeat, so a repeat gets a number. The key stays with the row when others come and go.
 */
function requirementRows(list: Requirement[], sort: TableSort<SortKey> | undefined): RequirementRow[] {
  const seen = new Map<string, number>();
  const rows = list.map((item, index) => {
    const count = seen.get(item.name) ?? 0;
    seen.set(item.name, count + 1);
    return { item, index, key: `${item.name}:${count}` };
  });
  if (!sort) return rows;
  const direction = sort.desc ? -1 : 1;
  return rows.sort((left, right) => direction * left.item[sort.id].localeCompare(right.item[sort.id], "id", { numeric: true }) || left.index - right.index);
}

const rowMotion = {
  layout: "position",
  initial: { opacity: 0, x: -12 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -12, transition: { duration: 0.15 } },
  transition: { duration: ROW_MOVE_MS / 1000, ease: [0.22, 1, 0.36, 1] },
} as const;

function RequirementResults({ rows, editable, action, listKey, sort, onSort }: {
  listKey: string;
  rows: RequirementRow[]; editable: boolean;
  sort: TableSort<SortKey> | undefined;
  onSort: (sort: TableSort<SortKey> | undefined) => void;
  action: (action: Action, trigger: HTMLButtonElement) => void;
}) {
  const menu = (item: Requirement, index: number): ReactNode => editable
    ? <RequirementMenu name={item.name} onAction={(kind, trigger) => action({ kind, index }, trigger)} />
    : null;

  return <AdminResults pending={false}
    renderTable={() => <div className="data-table">
      <Table aria-label="Daftar persyaratan" className="table-fixed text-sm">
        <TableHeader>
          <TableRow>
            {sortOptions.map(({ value, label }) => (
              <SortHead key={value} id={value} sort={sort} onSort={onSort} resettable
                className={`${headClass} whitespace-normal ${value === "name" ? "w-[34%]" : ""}`}>{label}</SortHead>
            ))}
            {editable && <TableHead scope="col" className="w-14 px-1 text-xs"><span className="sr-only">Tindakan</span></TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          <AnimatePresence key={listKey} initial={false}>{rows.map(({ item, index, key }) => <motion.tr key={key} {...rowMotion} data-slot="table-row" className="border-b">
            <th scope="row" className="px-3 py-3 text-left align-top text-sm font-medium wrap-anywhere">{item.name}</th>
            <TableCell className="px-3 py-3 align-top wrap-anywhere whitespace-pre-line text-muted-foreground">{item.instructions}</TableCell>
            {editable && <TableCell className="p-1 text-center align-top">{menu(item, index)}</TableCell>}
          </motion.tr>)}</AnimatePresence>
        </TableBody>
      </Table>
    </div>}
    renderCards={() => <div className="space-y-3">
      <SortField id="requirement-sort" options={sortOptions} sort={sort} onSort={onSort} defaultLabel="Urutan tersimpan" />
      <ul aria-label="Daftar persyaratan" className="space-y-3">
      <AnimatePresence key={listKey} initial={false}>{rows.map(({ item, index, key }) => <AdminCard key={key} {...rowMotion}>
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 text-sm font-medium wrap-anywhere">{item.name}</h3>
          {menu(item, index)}
        </div>
        <dl>
          <dt className="text-xs text-muted-foreground">Petunjuk untuk Mahasiswa</dt>
          <dd className="mt-1 text-sm wrap-anywhere whitespace-pre-line">{item.instructions}</dd>
        </dl>
      </AdminCard>)}</AnimatePresence>
      </ul>
    </div>}
  />;
}

export function YudisiumRequirements() {
  const [page, setPage] = useState(1);
  const [listPage, setListPage] = useState(1);
  const [periodId, setPeriodId] = useState("");
  const [unit, setUnit] = useState<VerifierUnit>("perpustakaan");
  const [sort, setSort] = useState<TableSort<SortKey>>();
  const [editor, setEditor] = useState<Action>();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Requirement>({ name: "", instructions: "" });
  const [saving, setSaving] = useState(false);
  const [stale, setStale] = useState(false);
  const [editorError, setEditorError] = useState("");
  const [validated, setValidated] = useState(false);
  const [saved, setSaved] = useState(false);
  const [removed, setRemoved] = useState<{ name: string; previous: Requirement[] }>();
  const [undoing, setUndoing] = useState(false);
  const [undoError, setUndoError] = useState("");
  // Editing or changing the list on screen swaps it at once. Only added and removed rows move.
  const [edits, setEdits] = useState(0);
  const request = useRef(false);
  const returnFocus = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const reduced = useReducedMotion();
  const periods = useRequirementData<YudisiumPeriodPage>(`/api/admin/yudisium-periods?page=${page}`);
  const url = periodId ? `/api/admin/yudisium-requirements?periodId=${encodeURIComponent(periodId)}` : undefined;
  const current = useRequirementData<AdminRequirements>(url);
  const list = current.data?.requirements[unit] ?? [];
  const title = VERIFIER_UNIT_LABELS[unit];
  const periodName = periods.data?.periods.find((period) => period.id === periodId)?.name;
  const editable = Boolean(current.data && !current.data.locked);
  const canAdd = editable && list.length < REQUIREMENTS_PER_UNIT;
  const offset = (listPage - 1) * pageSize;
  const visible = requirementRows(list, sort).slice(offset, offset + pageSize);
  const removing = editor?.kind === "remove";
  const nameError = validated && !draft.name.trim();
  const instructionsError = validated && !draft.instructions.trim();

  function start(action: Action, trigger: HTMLButtonElement) {
    if (!editable || (action.kind === "add" && !canAdd)) return;
    returnFocus.current = trigger;
    const item = "index" in action ? list[action.index] : undefined;
    setDraft(item ?? { name: "", instructions: "" });
    setSaved(false);
    setRemoved(undefined);
    setUndoError("");
    setStale(false);
    setEditorError("");
    setValidated(false);
    setEditor(action);
    setOpen(true);
  }

  function selectPeriod(id: string) {
    setPeriodId(id);
    setListPage(1);
    setSaved(false);
    setRemoved(undefined);
    setUndoError("");
  }

  function putRequirements(requirements: Requirement[], expectedUpdatedAt: AdminRequirements["updatedAt"]) {
    return fetch("/api/admin/yudisium-requirements", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ periodId, unit, expectedUpdatedAt, requirements }),
    });
  }

  async function undoRemove() {
    if (request.current || !removed || !current.data || current.data.locked) return;
    request.current = true;
    setUndoing(true);
    setUndoError("");
    try {
      const response = await putRequirements(removed.previous, current.data.updatedAt);
      const body = await response.json();
      if (response.ok) {
        current.replace(body.data);
        setRemoved(undefined);
        heading.current?.focus();
      } else if (response.status === 409 || response.status === 404) {
        setRemoved(undefined);
        setUndoError("Daftar sudah berubah, jadi penghapusan tidak bisa diurungkan. Tambahkan lagi secara manual.");
        current.retry();
      } else {
        setUndoError(body.error?.message ?? "Penghapusan gagal diurungkan. Coba lagi.");
      }
    } catch {
      setUndoError("Penghapusan gagal diurungkan. Coba lagi.");
    } finally {
      request.current = false;
      setUndoing(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current || stale || !editor || !current.data || current.data.locked) return;
    const item = { name: draft.name.trim(), instructions: draft.instructions.trim() };
    if (!removing && (!item.name || !item.instructions)) {
      setValidated(true);
      event.currentTarget.querySelector<HTMLElement>(item.name ? "#requirement-instructions" : "#requirement-name")?.focus();
      return;
    }
    const requirements = editor.kind === "add" ? [...list, item] : removing
      ? list.filter((_, index) => index !== editor.index)
      : list.map((previous, index) => index === editor.index ? item : previous);

    request.current = true;
    setSaving(true);
    setEditorError("");
    try {
      const response = await putRequirements(requirements, current.data.updatedAt);
      const body = await response.json();
      if (!response.ok) {
        if (response.status === 409 || response.status === 404) {
          setStale(true);
          setEditorError("Daftar atau periode berubah. Tutup dialog untuk melihat daftar terbaru.");
          current.retry();
        } else {
          setEditorError(body.error?.message ?? "Persyaratan gagal disimpan.");
        }
        return;
      }
      current.replace(body.data);
      setListPage((value) => Math.min(value, Math.max(1, Math.ceil(requirements.length / pageSize))));
      if (removing) setRemoved({ name: draft.name, previous: list });
      else setSaved(true);
      if (editor.kind === "edit") setEdits((value) => value + 1);
      setOpen(false);
    } catch {
      setEditorError("Persyaratan gagal disimpan. Coba lagi.");
    } finally {
      request.current = false;
      setSaving(false);
    }
  }

  function addButton() {
    return <WorkspaceButton className="min-h-11 md:min-h-(--workspace-control) [&_svg]:size-4"
      onClick={(event) => start({ kind: "add" }, event.currentTarget)}><Plus aria-hidden />Tambah persyaratan</WorkspaceButton>;
  }

  return <section className="w-full min-w-0 space-y-4">
    <PageHeader title="Persyaratan Yudisium" description="Tentukan berkas yang diperiksa setiap unit pada tiap periode." />
    <RequirementLoadState {...periods} />
    {periods.data && <div className="space-y-3">
      {!periods.data.periods.length && <p className="text-muted-foreground">Belum ada periode pada halaman ini.</p>}
      {periods.data.periods.length > 0 && <div className="grid w-full min-w-0 gap-3 sm:grid-cols-2">
        <WorkspaceField label="Periode" htmlFor="requirement-period">
          <WorkspaceCombobox id="requirement-period" label="Pilih periode" value={periodId} compact
            icon={(animate) => <Calendar size={16} animate={animate} aria-hidden />}
            options={periods.data.periods.map((period) => ({ value: period.id, label: period.name, detail: period.code }))}
            onChange={selectPeriod} />
        </WorkspaceField>
        <WorkspaceField label="Unit Verifikator" htmlFor="requirement-unit">
          <WorkspaceCombobox id="requirement-unit" label="Unit Verifikator" value={unit} options={unitOptions} compact icon="unit"
            onChange={(value) => { if (isValidVerifierUnit(value)) { setUnit(value); setListPage(1); setSaved(false); setRemoved(undefined); setUndoError(""); } }} />
        </WorkspaceField>
      </div>}
      <RequirementPager page={page} hasNext={periods.data.hasNext} label="Halaman pilihan periode"
        onChange={(value) => { setPage(value); selectPeriod(""); }} />
    </div>}
    <RequirementLoadState {...current} />
    {current.data && <section aria-labelledby="unit-requirements-title" className="space-y-3 pt-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 ref={heading} tabIndex={-1} id="unit-requirements-title" className="text-base font-semibold">Persyaratan {title}</h2>
        {current.data.locked && <Badge variant="secondary" className="h-6 shrink-0 gap-2 rounded-sm text-xs">
          <Lock aria-hidden className="size-4" />Terkunci
        </Badge>}
        {canAdd && list.length > 0 && addButton()}
      </div>
      {current.data.locked && <Alert role="status" className="bg-muted/40">
        <Info aria-hidden className="mt-1 text-muted-foreground" />
        <AlertDescription>Persyaratan periode ini tidak dapat diubah.</AlertDescription>
      </Alert>}
      {saved && <DashboardAlert variant="success">Daftar persyaratan disimpan.</DashboardAlert>}
      {removed && <DashboardAlert variant="success">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <span className="min-w-0 wrap-anywhere">“{removed.name}” dihapus.</span>
          <WorkspaceButton small variant="outline" pending={undoing} onClick={() => void undoRemove()}>{!undoing && <Undo2 aria-hidden />}Urungkan</WorkspaceButton>
        </div>
      </DashboardAlert>}
      {undoError && <DashboardAlert variant="error">{undoError}</DashboardAlert>}
      {list.length > 0 ? <RequirementResults listKey={`${periodId}:${unit}:${listPage}:${edits}`} rows={visible} editable={editable} action={start}
        sort={sort} onSort={(next) => { setSort(next); setListPage(1); }} /> : <Empty>
        <ClipboardList aria-hidden className="size-5 text-muted-foreground" />
        <EmptyTitle>Belum ada persyaratan</EmptyTitle>
        <EmptyDescription>{editable ? "Tambahkan persyaratan untuk unit ini." : "Unit ini belum memiliki persyaratan pada periode terpilih."}</EmptyDescription>
        {canAdd && addButton()}
      </Empty>}
      <p className="text-xs text-muted-foreground" aria-live="polite">Showing {visible.length} of {list.length} requirements</p>
      <RequirementPager page={listPage} hasNext={offset + pageSize < list.length} label="Halaman persyaratan" onChange={setListPage} />
    </section>}
    {!periodId && periods.data?.periods.length ? <Empty>
      <ClipboardList aria-hidden className="size-5 text-muted-foreground" />
      <EmptyTitle>Pilih periode</EmptyTitle>
      <EmptyDescription>Daftar persyaratan setiap unit akan tampil di sini.</EmptyDescription>
    </Empty> : null}

    {editor && <Dialog.Root open={open} onOpenChange={(visible) => { if (!request.current) setOpen(visible); }}
      onOpenChangeComplete={(visible) => { if (!visible) setEditor(undefined); }}>
      <Dialog.Portal>
        <Dialog.Backdrop transition={{ duration: reduced ? 0 : 0.16 }} className="fixed inset-0 z-40 bg-black/35" />
        <Dialog.Popup initialFocus={removing ? cancel : undefined}
          finalFocus={() => returnFocus.current?.isConnected ? returnFocus.current : heading.current}
          transition={{ duration: reduced ? 0 : 0.16 }}
          className="outline-none fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto [scrollbar-gutter:stable] rounded-lg border bg-popover shadow-overlay p-4 text-foreground filter-none! transform-none!">
          <form noValidate onSubmit={save} className="space-y-4">
            <div className={removing ? "space-y-1" : "relative grid gap-1 pe-11"}>
              <Dialog.Title className="text-base font-semibold">{removing ? "Hapus persyaratan" : editor.kind === "add" ? "Tambah persyaratan" : "Ubah persyaratan"}</Dialog.Title>
              <Dialog.Description className="text-sm wrap-anywhere text-muted-foreground">
                {removing ? `Hapus “${draft.name}” dari daftar ${title}?` : [title, periodName].filter(Boolean).join(" · ")}
              </Dialog.Description>
              {!removing && <div className="absolute end-0 -top-1.5">
                <Dialog.Close render={<WorkspaceButton small variant="ghost" type="button" disabled={saving}
                  className="size-11 md:size-8 [&_svg]:size-4" aria-label="Tutup dialog" />}><X aria-hidden /></Dialog.Close>
              </div>}
            </div>
            {!removing && <div className="space-y-3">
              <WorkspaceField label="Nama persyaratan" htmlFor="requirement-name">
                <Input id="requirement-name" value={draft.name} maxLength={REQUIREMENT_NAME_MAX} required disabled={saving}
                  aria-invalid={nameError || undefined} aria-describedby={nameError ? "requirement-name-error" : undefined}
                  onChange={(event) => setDraft({ ...draft, name: event.currentTarget.value })} className={`${editorFieldClass} h-10 min-h-10`} />
                {nameError && <p id="requirement-name-error" role="alert" className="text-xs text-destructive">Masukkan nama persyaratan.</p>}
              </WorkspaceField>
              <WorkspaceField label="Petunjuk untuk Mahasiswa" htmlFor="requirement-instructions">
                <Textarea id="requirement-instructions" value={draft.instructions} maxLength={REQUIREMENT_INSTRUCTIONS_MAX} required disabled={saving}
                  aria-invalid={instructionsError || undefined} aria-describedby={instructionsError ? "requirement-instructions-error" : undefined}
                  onChange={(event) => setDraft({ ...draft, instructions: event.currentTarget.value })} rows={2}
                  style={{ outlineColor: "var(--control-focus)" }}
                  className={`${editorFieldClass} min-h-20 focus-visible:border-input focus-visible:outline-2 focus-visible:outline-solid focus-visible:[box-shadow:none]! aria-invalid:focus-visible:border-destructive aria-invalid:[box-shadow:none]! dark:aria-invalid:border-destructive`} />
                {instructionsError && <p id="requirement-instructions-error" role="alert" className="text-xs text-destructive">Masukkan petunjuk untuk Mahasiswa.</p>}
              </WorkspaceField>
            </div>}
            {editorError && <DashboardAlert variant="error" className={removing ? undefined : "text-xs"}>{editorError}</DashboardAlert>}
            <div className="flex justify-end gap-2 [&_button]:min-h-11 md:[&_button]:min-h-(--workspace-control)">
              <WorkspaceButton ref={cancel} variant="outline" disabled={saving} onClick={() => setOpen(false)}>Batal</WorkspaceButton>
              <WorkspaceButton type="submit" variant={removing ? "destructive" : "default"} pending={saving}
                disabled={stale || !editable}>
                {removing ? "Hapus persyaratan" : "Simpan persyaratan"}
              </WorkspaceButton>
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>}
  </section>;
}
