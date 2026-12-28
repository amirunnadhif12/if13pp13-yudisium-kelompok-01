"use client";

import { Dialog } from "@animate-ui/react/primitives/base-ui/dialog";
import {
  CalendarClock,
  ExternalLink,
  FileText,
  RotateCw,
  Send,
  X,
} from "lucide-react";
import { useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ApplicationStatusBadge } from "@/components/admin/application-status";
import { DashboardAlert } from "@/components/dashboard/dashboard-alert";
import { useAuth } from "@/components/auth/auth-provider";
import { documentTypeLabel } from "@/components/dashboard/document-thumbnail";
import { createDraftSender } from "@/components/dashboard/draft-upload-request";
import { usePageFileDrag } from "@/components/dashboard/file-drop";
import { MagneticAction } from "@/components/dashboard/micro-motion";
import {
  BulkUpload,
  placeFiles,
  RequirementUploadRow,
  type UnplacedFile,
} from "@/components/dashboard/requirement-uploads";
import {
  WorkspaceButton as Button,
  WorkspaceCombobox,
} from "@/components/dashboard/workspace-controls";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  VERIFIER_UNITS,
  VERIFIER_UNIT_LABELS,
  type VerifierUnit,
} from "@/lib/auth-types";
import { DraftUploader, isActive } from "@/lib/draft-uploader";
import {
  flattenPeriodRequirements,
  formatDocumentSize,
  STUDENT_DOCUMENT_FORMAT_LABEL,
  type StudentApplicationDocument,
  type StudentApplicationOverview,
  type StudentDraftDocument,
  type StudentOpenPeriod,
  type StudentSubmittedApplication,
} from "@/lib/student-applications";

const UNDO_MS = 8000;

const DocumentPreview = dynamic(
  () => import("@/components/dashboard/verifier-document-preview")
);

const wibDateTime = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});

function formatWib(value: string | null) {
  if (!value) return "-";
  return `${wibDateTime.format(new Date(value))} WIB`;
}

function SubmissionFormCard({
  openPeriods,
  onSubmitted,
  onReload,
}: {
  openPeriods: StudentOpenPeriod[];
  onSubmitted: (application: StudentSubmittedApplication) => void;
  onReload: () => void;
}) {
  const eligiblePeriods = useMemo(
    () => openPeriods.filter((period) => !period.alreadySubmitted),
    [openPeriods]
  );
  const [selectedPeriodId, setSelectedPeriodId] = useState("");
  const activePeriod =
    eligiblePeriods.find((item) => item.id === selectedPeriodId) ??
    eligiblePeriods[0];

  if (openPeriods.length === 0) {
    return (
      <section className="space-y-3 rounded-xl border bg-surface p-4 shadow-card sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[length:var(--workspace-section)] leading-6 font-semibold">
            Formulir Pengajuan Yudisium
          </h2>
          <Badge variant="outline" className="rounded-sm bg-waiting-surface text-waiting-text">
            Penerimaan Ditutup
          </Badge>
        </div>
        <p className="text-sm leading-5 text-muted-foreground">
          Saat ini belum ada periode yudisium yang terbuka. Tombol pengiriman akan aktif secara otomatis saat Admin membuka penerimaan periode baru.
        </p>
        <div>
          <Button disabled>
            <Send aria-hidden />
            Kirim Pengajuan Yudisium
          </Button>
        </div>
      </section>
    );
  }

  if (!activePeriod) return null;

  return (
    <PeriodUploadForm
      key={activePeriod.id}
      periods={eligiblePeriods}
      period={activePeriod}
      onSelectPeriod={(periodId) => {
        setSelectedPeriodId(periodId);
        // Files uploaded during this visit are not in the overview that was loaded earlier.
        onReload();
      }}
      onSubmitted={onSubmitted}
      onReload={onReload}
    />
  );
}

function PeriodUploadForm({
  periods,
  period,
  onSelectPeriod,
  onSubmitted,
  onReload,
}: {
  periods: StudentOpenPeriod[];
  period: StudentOpenPeriod;
  onSelectPeriod: (periodId: string) => void;
  onSubmitted: (application: StudentSubmittedApplication) => void;
  onReload: () => void;
}) {
  const reduced = useReducedMotion();
  const { refreshUser } = useAuth();
  const dragging = usePageFileDrag();
  const [uploader] = useState(
    () =>
      new DraftUploader(
        createDraftSender(period.id, (status) => {
          if (status === 401 || status === 403) void refreshUser();
          if (status === 409) onReload();
        }),
        period.drafts
      )
  );
  const { tasks, drafts: storedDrafts, files, throttled } = useSyncExternalStore(
    uploader.subscribe,
    uploader.getSnapshot,
    uploader.getSnapshot
  );
  const [unplaced, setUnplaced] = useState<UnplacedFile[]>([]);
  const nextFileId = useRef(0);
  const [showMissing, setShowMissing] = useState(false);
  const [removed, setRemoved] = useState<Record<string, StudentDraftDocument>>({});
  const removals = useRef(new Map<string, { draft: StudentDraftDocument; timer: ReturnType<typeof setTimeout> }>());
  const drafts = useMemo(
    () => Object.fromEntries(Object.entries(storedDrafts).filter(([key, draft]) => removed[key]?.id !== draft.id)),
    [storedDrafts, removed]
  );
  const [removeErrors, setRemoveErrors] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{
    draft: StudentDraftDocument;
    trigger: HTMLElement;
  }>();
  const [formError, setFormError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const slots = useMemo(
    () => flattenPeriodRequirements(period.requirements),
    [period.requirements]
  );
  const taskList = Object.values(tasks);
  const activeCount = taskList.filter(isActive).length;
  const failedCount = taskList.length - activeCount;
  const retryableCount = taskList.filter(
    (task) => task.failure && task.failure.reason !== "rejected"
  ).length;
  const storedCount = slots.filter((slot) => drafts[slot.key]).length;

  useEffect(() => uploader.setDrafts(period.drafts), [period.drafts, uploader]);
  useEffect(() => {
    const resume = () => uploader.retryFailed("network");
    window.addEventListener("online", resume);
    return () => {
      window.removeEventListener("online", resume);
      uploader.stop();
    };
  }, [uploader]);

  const unsaved = taskList.length > 0 || unplaced.length > 0;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  function handleManyFiles(picked: File[]) {
    setFormError("");
    setUnplaced((current) => [
      ...current,
      ...placeFiles(
        picked,
        slots,
        (key) =>
          Boolean(drafts[key] || tasks[key]) ||
          current.some((item) => item.slotKey === key),
        () => ++nextFileId.current
      ),
    ]);
  }

  function handleSlotFiles(key: string, picked: File[]) {
    if (picked.length > 1) return handleManyFiles(picked);
    setFormError("");
    setRemoveErrors((current) => ({ ...current, [key]: "" }));
    // The upload replaces the stored file itself, so a waiting delete must not run after it.
    keepDraft(key);
    uploader.add(key, picked[0]);
  }

  function uploadPlaced() {
    for (const item of unplaced) {
      if (!item.slotKey) continue;
      keepDraft(item.slotKey);
      uploader.add(item.slotKey, item.file);
    }
    setUnplaced((current) => current.filter((item) => !item.slotKey));
  }

  /** Deletes on the server. Until then the file is only hidden, so undo needs no new upload. */
  const commitRemoval = useCallback(async (key: string, draft: StudentDraftDocument) => {
    removals.current.delete(key);
    let message = "";
    try {
      const response = await fetch(
        `/api/students/me/drafts/${encodeURIComponent(draft.id)}`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: "{}",
          // Also completes when the page is being closed.
          keepalive: true,
        }
      );
      if (response.ok || response.status === 404) {
        uploader.forgetDraft(key, draft.id);
      } else {
        if (response.status === 401 || response.status === 403) void refreshUser();
        message = "Berkas gagal dihapus. Coba lagi.";
      }
    } catch {
      message = "Berkas gagal dihapus. Periksa koneksi Anda lalu coba lagi.";
    }
    setRemoved((current) => {
      if (current[key]?.id !== draft.id) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
    if (message) setRemoveErrors((current) => ({ ...current, [key]: message }));
  }, [refreshUser, uploader]);

  function handleRemove(key: string) {
    const draft = drafts[key];
    if (!draft) return;
    setRemoveErrors((current) => ({ ...current, [key]: "" }));
    setRemoved((current) => ({ ...current, [key]: draft }));
    removals.current.set(key, {
      draft,
      timer: setTimeout(() => void commitRemoval(key, draft), UNDO_MS),
    });
  }

  function keepDraft(key: string) {
    const removal = removals.current.get(key);
    if (!removal) return;
    clearTimeout(removal.timer);
    removals.current.delete(key);
    setRemoved((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function handleUndo(key: string) {
    keepDraft(key);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[id="syarat-${key}"] [aria-label^="Hapus berkas"]`)?.focus());
  }

  useEffect(() => {
    const pending = removals.current;
    const flush = () => pending.forEach(({ draft, timer }, key) => {
      clearTimeout(timer);
      void commitRemoval(key, draft);
    });
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [commitRemoval]);

  function handleOpenConfirm() {
    setFormError("");
    if (activeCount > 0) {
      setFormError(
        `${activeCount} berkas masih diunggah. Tunggu sampai semuanya tersimpan, lalu kirim lagi.`
      );
      return;
    }
    const problem = slots.find((slot) => tasks[slot.key] || !drafts[slot.key]);
    if (problem) {
      setShowMissing(true);
      const missing = slots.length - storedCount;
      setFormError(
        [
          missing > 0 && `${missing} persyaratan belum memiliki berkas.`,
          failedCount > 0 &&
            `${failedCount} unggahan gagal. Coba lagi atau batalkan unggahan tersebut.`,
        ]
          .filter(Boolean)
          .join(" ")
      );
      document
        .getElementById(`syarat-${problem.key}`)
        ?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
      return;
    }
    if (unplaced.length > 0) {
      setFormError(
        `${unplaced.length} berkas belum dicocokkan dengan persyaratannya. Unggah atau singkirkan dulu.`
      );
      return;
    }
    setConfirmOpen(true);
  }

  async function handleConfirmSubmit() {
    if (submitting) return;
    setSubmitting(true);
    setFormError("");

    try {
      // The files are already stored, so this request is small.
      const body = new FormData();
      body.set("periodId", period.id);
      const response = await fetch("/api/students/me/application", {
        method: "POST",
        body,
      });
      const json = await response.json().catch(() => null);

      if (!response.ok || !json?.data) {
        setConfirmOpen(false);
        if (response.status === 401 || response.status === 403) {
          setFormError(json?.error?.message ?? "Sesi atau izin pengajuan berakhir.");
          void refreshUser();
          return;
        }
        if (response.status === 422) {
          setShowMissing(true);
          setFormError(
            "Daftar berkas berubah sejak halaman ini dibuka. Periksa persyaratan yang belum lengkap, lalu kirim lagi."
          );
        } else {
          setFormError(json?.error?.message ?? "Pengajuan yudisium gagal dikirim.");
        }
        if (response.status === 409 || response.status === 422) onReload();
        return;
      }

      setConfirmOpen(false);
      onSubmitted(json.data as StudentSubmittedApplication);
    } catch {
      setConfirmOpen(false);
      setFormError(
        "Pengajuan gagal dikirim karena koneksi terputus. Berkas Anda tetap tersimpan, jadi cukup kirim lagi."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="space-y-4 rounded-xl border bg-surface p-4 shadow-card sm:p-6">
      <header className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h2 className="text-[length:var(--workspace-section)] leading-6 font-semibold">
            Formulir Pengajuan Yudisium
          </h2>
          <p className="text-sm leading-5 text-muted-foreground">
            Unggah seluruh berkas persyaratan dalam format{" "}
            <strong className="font-medium text-foreground">
              {STUDENT_DOCUMENT_FORMAT_LABEL}
            </strong>
            . Setiap berkas langsung tersimpan sebagai draf, jadi Anda bisa menutup halaman dan melanjutkannya nanti.
          </p>
        </div>

        <Badge
          variant="outline"
          className="w-fit shrink-0 rounded-sm bg-secondary px-3 py-1 text-xs tabular-nums"
        >
          Tersimpan: {storedCount} / {slots.length} berkas
        </Badge>
      </header>

      <div className="grid gap-3 rounded-md border bg-background/60 p-3 sm:grid-cols-2 sm:items-center">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-medium text-muted-foreground">
            Periode Yudisium Terbuka
          </p>
          {periods.length > 1 ? (
            <WorkspaceCombobox
              id="student-period-select"
              label="Pilih periode yudisium"
              options={periods.map((item) => ({
                value: item.id,
                label: `${item.name} (${item.code})`,
              }))}
              value={period.id}
              disabled={submitting || unsaved}
              onChange={(nextId) => {
                if (nextId) onSelectPeriod(nextId);
              }}
            />
          ) : (
            <p className="text-sm font-semibold wrap-anywhere">
              {period.name} ({period.code})
            </p>
          )}
        </div>

        <div className="flex items-start gap-2 text-sm leading-5 text-muted-foreground">
          <CalendarClock className="h-5 w-4 shrink-0" aria-hidden />
          <div>
            <p className="text-xs font-medium text-foreground">Batas Pengajuan</p>
            <p className="tabular-nums">{formatWib(period.endsAt)}</p>
          </div>
        </div>
      </div>

      {slots.length === 0 ? (
        <DashboardAlert variant="info">
          Periode ini belum memiliki item berkas persyaratan tambahan. Anda tetap dapat mengirim pengajuan untuk memulai proses verifikasi enam unit.
        </DashboardAlert>
      ) : (
        <div className="space-y-4">
          {slots.length > 1 && (
            <BulkUpload
              slots={slots}
              unplaced={unplaced}
              dragging={dragging}
              disabled={submitting}
              filledKeys={new Set([...Object.keys(drafts), ...Object.keys(tasks)])}
              onFiles={handleManyFiles}
              onAssign={(id, slotKey) =>
                setUnplaced((current) =>
                  current.map((item) => (item.id === id ? { ...item, slotKey } : item))
                )
              }
              onDiscard={(id) =>
                setUnplaced((current) =>
                  id === null ? [] : current.filter((item) => item.id !== id)
                )
              }
              onUpload={uploadPlaced}
            />
          )}

          <p className="sr-only" role="status">
            {storedCount} dari {slots.length} berkas tersimpan.
            {failedCount > 0 && ` ${failedCount} unggahan gagal.`}
          </p>
          {throttled ? (
            <DashboardAlert variant="info" title="Unggahan dijeda sebentar">
              Server sedang menerima banyak unggahan. Sisa berkas dilanjutkan otomatis, biarkan halaman ini terbuka.
            </DashboardAlert>
          ) : retryableCount > 1 ? (
            <DashboardAlert variant="error" title={`${retryableCount} berkas belum terunggah`}>
              <p>Berkas lain tidak terpengaruh, dan yang gagal tidak perlu dipilih ulang.</p>
              <Button
                small
                variant="outline"
                className="mt-2 text-foreground"
                disabled={submitting}
                onClick={() => uploader.retryFailed()}
              >
                <RotateCw aria-hidden />
                Coba lagi semuanya
              </Button>
            </DashboardAlert>
          ) : null}

          {VERIFIER_UNITS.map((unit) => {
            const unitSlots = slots.filter((slot) => slot.unit === unit);
            if (unitSlots.length === 0) return null;
            return (
              <div key={unit} className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">
                    {VERIFIER_UNIT_LABELS[unit]}
                  </h3>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {unitSlots.filter((slot) => drafts[slot.key]).length} /{" "}
                    {unitSlots.length} berkas tersimpan
                  </span>
                </div>
                <ul className="space-y-2" role="list">
                  {unitSlots.map((slot) => {
                    const draft = drafts[slot.key];
                    return (
                      <RequirementUploadRow
                        key={slot.key}
                        slot={slot}
                        task={tasks[slot.key]}
                        draft={draft}
                        draftFile={draft && files[draft.id]}
                        dragging={dragging}
                        missing={showMissing}
                        disabled={submitting}
                        removed={removed[slot.key]}
                        removeError={removeErrors[slot.key]}
                        onFiles={handleSlotFiles}
                        onRetry={(key) => uploader.retry(key)}
                        onCancel={(key) => uploader.cancel(key)}
                        onRemove={handleRemove}
                        onUndo={handleUndo}
                        onPreview={(target, trigger) =>
                          setPreview({ draft: target, trigger })
                        }
                      />
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      )}

      {preview && (
        <Suspense fallback={null}>
          <DocumentPreview
            document={{
              ...preview.draft,
              previewUrl: `/api/students/me/drafts/${encodeURIComponent(preview.draft.id)}`,
              downloadUrl: `/api/students/me/drafts/${encodeURIComponent(preview.draft.id)}?download=1`,
            }}
            trigger={preview.trigger}
            onClose={() => setPreview(undefined)}
          />
        </Suspense>
      )}

      {formError && (
        <DashboardAlert variant="error" role="alert">
          {formError}
        </DashboardAlert>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
        <p className="text-xs text-muted-foreground">
          Pastikan seluruh berkas sudah terbaca jelas sebelum dikirim.
        </p>
        <MagneticAction>
          <Button disabled={submitting} onClick={handleOpenConfirm}>
            <Send aria-hidden />
            Kirim Pengajuan Yudisium
          </Button>
        </MagneticAction>
      </div>

      <Dialog.Root
        open={confirmOpen}
        onOpenChange={(next) => {
          if (!submitting) setConfirmOpen(next);
        }}
      >
        <Dialog.Portal>
          <Dialog.Backdrop
            transition={{ duration: reduced ? 0 : 0.15 }}
            className="fixed inset-0 z-40 bg-black/35"
          />
          <Dialog.Popup
            transition={{ duration: reduced ? 0 : 0.17, ease: "easeOut" }}
            className="outline-none fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 space-y-4 rounded-lg border bg-popover shadow-overlay p-5 text-foreground filter-none! transform-none!"
          >
            <header className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <Dialog.Title className="text-[length:var(--workspace-section)] leading-6 font-semibold">
                  Konfirmasi Kirim Pengajuan
                </Dialog.Title>
                <Dialog.Description className="mt-1 text-sm text-muted-foreground">
                  {period.name} ({period.code})
                </Dialog.Description>
              </div>
              <Dialog.Close
                render={
                  <Button
                    variant="ghost"
                    small
                    disabled={submitting}
                    aria-label="Batal kirim pengajuan"
                  >
                    <X />
                  </Button>
                }
              />
            </header>

            <div className="space-y-2 rounded-md border bg-surface p-3 text-sm leading-5">
              <p>
                <strong>{slots.length} berkas</strong> sudah tersimpan dan siap diperiksa enam unit Verifikator.
              </p>
              <p className="text-muted-foreground">
                Setelah dikirim, berkas tidak bisa diganti dari halaman ini. Pengajuan hanya bisa dikirim satu kali untuk tiap periode.
              </p>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="outline"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
              >
                Periksa Ulang
              </Button>
              <Button pending={submitting} onClick={handleConfirmSubmit}>
                Ya, Kirim Sekarang
              </Button>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}

function SubmittedApplicationCard({
  application,
}: {
  application: StudentSubmittedApplication;
}) {
  const docsByUnit = useMemo(() => {
    const map = new Map<VerifierUnit, StudentApplicationDocument[]>();
    for (const doc of application.documents) {
      const list = map.get(doc.unit) ?? [];
      list.push(doc);
      map.set(doc.unit, list);
    }
    return map;
  }, [application.documents]);

  return (
    <article className="space-y-4 rounded-xl border bg-surface p-4 shadow-card sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b pb-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[length:var(--workspace-section)] leading-6 font-semibold wrap-anywhere">
              {application.periodName}
            </h2>
            <ApplicationStatusBadge status={application.progress.overallStatus} />
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            Kode {application.periodCode} · Dikirim{" "}
            {formatWib(application.submittedAt)}
          </p>
        </div>

        <span className="text-xs text-muted-foreground tabular-nums">
          Disetujui: {application.progress.approvedCount} · Menunggu:{" "}
          {application.progress.pendingCount} · Ditolak:{" "}
          {application.progress.rejectedCount}
        </span>
      </header>

      {application.completedAt && (
        <DashboardAlert variant="info">
          Seluruh unit telah menyetujui pengajuan Anda pada{" "}
          <strong>{formatWib(application.completedAt)}</strong>.
        </DashboardAlert>
      )}

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" role="list">
        {application.units.map((review) => {
          const unitDocs = docsByUnit.get(review.unit) ?? [];
          const snapshotItems =
            application.requirementsSnapshot[review.unit] ?? [];

          return (
            <li
              key={review.unit}
              className="flex min-w-0 flex-col justify-between gap-3 rounded-md border bg-background/50 p-3"
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="text-sm leading-5 font-semibold wrap-anywhere">
                    {VERIFIER_UNIT_LABELS[review.unit]}
                  </h3>
                  <ApplicationStatusBadge status={review.status} unit />
                </div>

                {review.note && (
                  <div
                    className={`space-y-1 rounded-sm px-2 py-2 text-sm leading-5 wrap-anywhere ${
                      review.status === "ditolak"
                        ? "bg-rejected-surface text-rejected-text"
                        : "bg-secondary text-muted-foreground"
                    }`}
                  >
                    <p className="text-xs font-semibold">Catatan Verifikator</p>
                    <p className="whitespace-pre-wrap">{review.note}</p>
                  </div>
                )}

                {snapshotItems.length > 0 && unitDocs.length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    {snapshotItems.length} item persyaratan tercatat pada periode ini.
                  </p>
                )}

                {unitDocs.length > 0 && (
                  <ul className="space-y-2" role="list">
                    {unitDocs.map((doc) => (
                      <li key={doc.id}>
                        <a
                          href={`/api/documents/${encodeURIComponent(doc.id)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="control-focus flex items-center justify-between gap-2 rounded-sm border bg-surface px-3 py-2 text-xs hover:bg-selection-surface"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <FileText className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                            <span className="min-w-0 truncate font-medium">
                              {doc.requirementName}
                            </span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1 text-muted-foreground tabular-nums">
                            {documentTypeLabel(doc.mimeType)} · {formatDocumentSize(doc.sizeBytes)}
                            <ExternalLink className="size-3" aria-hidden />
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {(review.decidedAt || review.reviewerName) && (
                <p className="border-t pt-2 text-xs text-muted-foreground tabular-nums">
                  {review.decidedAt ? `Keputusan: ${formatWib(review.decidedAt)}` : ""}
                  {review.decidedAt && review.reviewerName ? " · " : ""}
                  {review.reviewerName ?? ""}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </article>
  );
}

export function StudentApplicationWorkspace() {
  const { refreshUser } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [successNotice, setSuccessNotice] = useState("");
  const [result, setResult] = useState<
    { data: StudentApplicationOverview } | { error: string }
  >();

  const loadOverview = useCallback((signal?: AbortSignal) => {
    return fetch("/api/students/me/application", {
      signal,
      cache: "no-store",
    });
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        const response = await loadOverview(abort.signal);
        const body = await response.json().catch(() => null);
        if (abort.signal.aborted) return;

        if (response.status === 401 || response.status === 403) {
          setResult({
            error:
              body?.error?.message ?? "Sesi atau akses ke pengajuan berakhir.",
          });
          void refreshUser();
          return;
        }
        if (!response.ok || !body?.data) {
          setResult({
            error:
              body?.error?.message ?? "Data pengajuan yudisium gagal dimuat.",
          });
          return;
        }
        setResult({ data: body.data as StudentApplicationOverview });
      } catch {
        if (!abort.signal.aborted) {
          setResult({
            error: "Data pengajuan yudisium gagal dimuat. Periksa koneksi Anda.",
          });
        }
      }
    }
    queueMicrotask(() => void load());
    return () => abort.abort();
  }, [attempt, loadOverview, refreshUser]);

  function handleSubmitted(application: StudentSubmittedApplication) {
    setSuccessNotice(
      `Pengajuan untuk ${application.periodName} berhasil dikirim. Enam unit verifikator kini dapat memeriksa berkas Anda.`
    );
    setResult((prev) => {
      if (!prev || !("data" in prev)) {
        setAttempt((value) => value + 1);
        return prev;
      }
      return {
        data: {
          ...prev.data,
          openPeriods: prev.data.openPeriods.map((period) =>
            period.id === application.periodId
              ? { ...period, alreadySubmitted: true }
              : period
          ),
          applications: [
            application,
            ...prev.data.applications.filter(
              (item) => item.id !== application.id
            ),
          ],
        },
      };
    });
  }

  if (!result) {
    return (
      <div className="space-y-4" role="status" aria-busy="true">
        <span className="sr-only">Memuat pengajuan yudisium…</span>
        <Skeleton className="h-44 w-full rounded-lg" />
        <Skeleton className="h-56 w-full rounded-lg" />
      </div>
    );
  }

  if ("error" in result) {
    return (
      <div className="space-y-2">
        <DashboardAlert variant="error" role="alert">
          {result.error}
        </DashboardAlert>
        <Button
          variant="outline"
          onClick={() => {
            setResult(undefined);
            setAttempt((value) => value + 1);
          }}
        >
          Coba lagi
        </Button>
      </div>
    );
  }

  const overview = result.data;

  return (
    <div className="space-y-5">
      {successNotice && (
        <DashboardAlert variant="info" role="status">
          {successNotice}
        </DashboardAlert>
      )}

      <SubmissionFormCard
        openPeriods={overview.openPeriods}
        onSubmitted={handleSubmitted}
        onReload={() => setAttempt((value) => value + 1)}
      />

      {overview.applications.length > 0 && (
        <section className="space-y-3" aria-labelledby="submitted-apps-heading">
          <h2
            id="submitted-apps-heading"
            className="text-[length:var(--workspace-section)] leading-6 font-semibold"
          >
            Riwayat Pengajuan Saya
          </h2>
          <div className="space-y-4">
            {overview.applications.map((application) => (
              <SubmittedApplicationCard
                key={application.id}
                application={application}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

