"use client";

import {
  ArrowRight,
  CalendarClock,
  ExternalLink,
  FileText,
  RotateCw,
  Send,
} from "lucide-react";
import { useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Suspense, useMemo, useState } from "react";
import { ApplicationStatusBadge } from "@/components/admin/application-status";
import { Callout, DashboardAlert, VerifierNote } from "@/components/dashboard/dashboard-alert";
import { useAuth } from "@/components/auth/auth-provider";
import { documentTypeLabel } from "@/components/dashboard/document-thumbnail";
import { usePageFileDrag } from "@/components/dashboard/file-drop";
import { MagneticAction } from "@/components/dashboard/micro-motion";
import {
  BulkUpload,
  RequirementUploadRow,
} from "@/components/dashboard/requirement-uploads";
import { STUDENT_REVISION_PATH, revisionUnitId } from "@/lib/student-paths";
import { formatWib } from "@/lib/format-wib";
import { SubmitConfirmDialog } from "@/components/dashboard/submit-confirm-dialog";
import { useDraftUploads } from "@/components/dashboard/use-draft-uploads";
import { useStudentOverview } from "@/components/dashboard/use-student-overview";
import {
  WorkspaceButton as Button,
  WorkspaceCombobox,
  workspaceButtonClass,
} from "@/components/dashboard/workspace-controls";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  VERIFIER_UNITS,
  VERIFIER_UNIT_LABELS,
  type VerifierUnit,
} from "@/lib/auth-types";
import {
  blocksNewApplication,
  countPendingRevisions,
  flattenPeriodRequirements,
  formatDocumentSize,
  STUDENT_DOCUMENT_FORMAT_LABEL,
  stuckApplications,
  type StudentApplicationDocument,
  type StudentDraftDocument,
  type StudentOpenPeriod,
  type StudentSubmittedApplication,
} from "@/lib/student-applications";

const DocumentPreview = dynamic(
  () => import("@/components/dashboard/verifier-document-preview")
);

const applicationCardId = (applicationId: string) => `pengajuan-${applicationId}`;

/** Shown instead of the form, so no file is uploaded for an application that would be refused. */
function ActiveApplicationCard({ application }: { application: StudentSubmittedApplication }) {
  const approved = application.progress.overallStatus === "lengkap";
  return (
    <section className="space-y-3 rounded-xl border bg-surface p-4 shadow-card sm:p-6">
      <h2 className="text-[length:var(--workspace-section)] leading-6 font-semibold">
        {approved ? "Pengajuan Anda Sudah Disetujui" : "Anda Masih Punya Pengajuan Aktif"}
      </h2>
      <p className="max-w-prose text-sm leading-5 text-muted-foreground wrap-anywhere">
        {approved
          ? `Semua unit sudah menyetujui pengajuan Anda di ${application.periodName}, jadi Anda tidak perlu mengajukan lagi.`
          : `Pengajuan Anda di ${application.periodName} masih berjalan, jadi pengajuan baru belum bisa dibuat. Hubungi Admin SIYudisium bila pengajuan itu tidak ingin dilanjutkan.`}
      </p>
      <a href={`#${applicationCardId(application.id)}`} className={workspaceButtonClass({ variant: "outline", className: "max-md:w-full md:w-fit" })}>
        Lihat pengajuan
      </a>
    </section>
  );
}

function SubmissionFormCard({
  openPeriods,
  applications,
  onSubmitted,
  onReload,
}: {
  openPeriods: StudentOpenPeriod[];
  applications: StudentSubmittedApplication[];
  onSubmitted: (application: StudentSubmittedApplication) => void;
  onReload: () => void;
}) {
  const eligiblePeriods = useMemo(
    () => openPeriods.filter((period) => !period.alreadySubmitted),
    [openPeriods]
  );
  // Beranda links to the period it named. This card only renders in the browser, after loading.
  const [selectedPeriodId, setSelectedPeriodId] = useState(() => new URLSearchParams(location.search).get("periode") ?? "");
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
            Kirim pengajuan yudisium
          </Button>
        </div>
      </section>
    );
  }

  if (!activePeriod) return null;
  const blocking = applications.find(blocksNewApplication);
  if (blocking) return <ActiveApplicationCard application={blocking} />;

  return (
    <PeriodUploadForm
      key={activePeriod.id}
      periods={eligiblePeriods}
      period={activePeriod}
      replaced={stuckApplications(applications)}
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
  replaced,
  onSelectPeriod,
  onSubmitted,
  onReload,
}: {
  periods: StudentOpenPeriod[];
  period: StudentOpenPeriod;
  /** Applications that stop when this one is sent. */
  replaced: StudentSubmittedApplication[];
  onSelectPeriod: (periodId: string) => void;
  onSubmitted: (application: StudentSubmittedApplication) => void;
  onReload: () => void;
}) {
  const reduced = useReducedMotion();
  const { refreshUser } = useAuth();
  const dragging = usePageFileDrag();
  const slots = useMemo(
    () => flattenPeriodRequirements(period.requirements),
    [period.requirements]
  );
  const uploads = useDraftUploads({ periodId: period.id, serverDrafts: period.drafts, slots, onReload });
  const { tasks, drafts, files, throttled, unplaced, unsaved, activeCount, failedCount, retryableCount } = uploads;
  const [showMissing, setShowMissing] = useState(false);
  const [preview, setPreview] = useState<{
    draft: StudentDraftDocument;
    trigger: HTMLElement;
  }>();
  const [formError, setFormError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const storedCount = slots.filter((slot) => drafts[slot.key]).length;
  const replacedPeriods = replaced.map(({ periodName }) => periodName).join(" dan ");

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

      {replacedPeriods && (
        <Callout variant="info" title={`Pengajuan Anda di ${replacedPeriods} akan dihentikan saat pengajuan baru dikirim`}>
          <p>Persetujuan unit di pengajuan itu tidak ikut pindah. Berkas dan riwayatnya tetap bisa dibuka.</p>
        </Callout>
      )}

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
              onFiles={(picked) => { setFormError(""); uploads.addMany(picked); }}
              onAssign={uploads.assign}
              onDiscard={uploads.discard}
              onUpload={uploads.uploadPlaced}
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
                onClick={uploads.retryFailed}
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
                        removed={uploads.removed[slot.key]}
                        removeError={uploads.removeErrors[slot.key]}
                        onFiles={(key, picked) => { setFormError(""); uploads.addToSlot(key, picked); }}
                        onRetry={uploads.retry}
                        onCancel={uploads.cancel}
                        onRemove={uploads.remove}
                        onUndo={uploads.undoRemove}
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
            Kirim pengajuan yudisium
          </Button>
        </MagneticAction>
      </div>

      <SubmitConfirmDialog
        open={confirmOpen}
        pending={submitting}
        title="Konfirmasi Kirim Pengajuan"
        description={`${period.name} (${period.code})`}
        closeLabel="Batal kirim pengajuan"
        onOpenChange={setConfirmOpen}
        onConfirm={() => void handleConfirmSubmit()}
      >
        <p>
          <strong>{slots.length} berkas</strong> sudah tersimpan dan siap diperiksa enam unit Verifikator.
        </p>
        <p className="text-muted-foreground">
          {replacedPeriods && <strong className="mb-2 block font-medium text-foreground">Pengajuan Anda di {replacedPeriods} akan dihentikan dan persetujuan unitnya tidak ikut pindah.</strong>}
          Pengajuan hanya bisa dikirim satu kali untuk tiap periode. Setelah itu, hanya berkas yang ditolak yang bisa diganti, lewat menu Perbaikan Berkas.
        </p>
      </SubmitConfirmDialog>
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
    <article id={applicationCardId(application.id)} className="scroll-mt-24 space-y-4 rounded-xl border bg-surface p-4 shadow-card sm:p-6">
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

      {application.stoppedAt && (
        <Callout variant="info" title={`Dihentikan pada ${formatWib(application.stoppedAt)}`}>
          <p className="whitespace-pre-line">{application.stopReason}</p>
        </Callout>
      )}
      {application.completedAt && !application.stoppedAt && (
        <DashboardAlert variant="success">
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

                {review.note && <VerifierNote status={review.status}>{review.note}</VerifierNote>}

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
                          className="control-focus flex items-center justify-between gap-2 rounded-sm border bg-surface px-3 py-2 text-xs pointer-coarse:min-h-11 hover:bg-selection-surface"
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

              {review.status === "ditolak" && application.canRevise && (
                <Link
                  href={`${STUDENT_REVISION_PATH}#${revisionUnitId(application.id, review.unit)}`}
                  aria-label={`Perbaiki ${VERIFIER_UNIT_LABELS[review.unit]}`}
                  className={workspaceButtonClass({ variant: "outline", small: true, className: "self-start" })}
                >
                  Perbaiki
                  <ArrowRight aria-hidden />
                </Link>
              )}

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
  const { result, reload, retry, update } = useStudentOverview();
  const [successNotice, setSuccessNotice] = useState("");

  function handleSubmitted(application: StudentSubmittedApplication) {
    setSuccessNotice(
      `Pengajuan untuk ${application.periodName} berhasil dikirim. Enam unit verifikator kini dapat memeriksa berkas Anda.`
    );
    const replaces = result && "data" in result && stuckApplications(result.data.applications).length > 0;
    update((overview) => ({
      ...overview,
      openPeriods: overview.openPeriods.map((period) =>
        period.id === application.periodId ? { ...period, alreadySubmitted: true } : period
      ),
      applications: [
        application,
        ...overview.applications.filter((item) => item.id !== application.id),
      ],
    }));
    // The server has just stopped the earlier application. Load when and why.
    if (replaces) reload();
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
          onClick={retry}
        >
          Coba lagi
        </Button>
      </div>
    );
  }

  const overview = result.data;
  const revisions = countPendingRevisions(overview.applications);

  return (
    <div className="space-y-5">
      {revisions > 0 && (
        <DashboardAlert variant="warning" title={`${revisions} perbaikan perlu dikirim`}>
          <p>Ada unit yang menolak berkas Anda. Ganti berkasnya, lalu kirim ulang sebelum periode ditutup.</p>
          <Link href={STUDENT_REVISION_PATH} className={workspaceButtonClass({ className: "mt-3" })}>
            Perbaiki berkas
            <ArrowRight aria-hidden />
          </Link>
        </DashboardAlert>
      )}
      {successNotice && (
        <DashboardAlert variant="success">
          {successNotice}
        </DashboardAlert>
      )}

      <SubmissionFormCard
        openPeriods={overview.openPeriods}
        applications={overview.applications}
        onSubmitted={handleSubmitted}
        onReload={reload}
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

