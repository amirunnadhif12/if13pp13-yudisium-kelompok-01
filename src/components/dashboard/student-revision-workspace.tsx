"use client";

import { ArrowRight, CalendarClock, Eye, RotateCw, Send } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ApplicationStatusBadge } from "@/components/admin/application-status";
import { useAuth } from "@/components/auth/auth-provider";
import { Callout, DashboardAlert, VerifierNote } from "@/components/dashboard/dashboard-alert";
import { usePageFileDrag } from "@/components/dashboard/file-drop";
import { BulkUpload, RequirementUploadRow } from "@/components/dashboard/requirement-uploads";
import { revisionUnitId, STUDENT_APPLICATION_PATH } from "@/lib/student-paths";
import { SubmitConfirmDialog } from "@/components/dashboard/submit-confirm-dialog";
import { useDraftUploads } from "@/components/dashboard/use-draft-uploads";
import { useStudentOverview } from "@/components/dashboard/use-student-overview";
import { WorkspaceButton as Button, workspaceButtonClass } from "@/components/dashboard/workspace-controls";
import { Empty, EmptyDescription, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import type { UnitReviewState } from "@/lib/admin-applications";
import { VERIFIER_UNIT_LABELS, type VerifierUnit } from "@/lib/auth-types";
import { formatWib } from "@/lib/format-wib";
import {
  applyResubmission,
  flattenPeriodRequirements,
  type RequirementSlot,
  type StudentApplicationDocument,
  type StudentDraftDocument,
  type StudentRejectedRequirement,
  type StudentRevisionReceipt,
  type StudentSubmittedApplication,
} from "@/lib/student-applications";
import { cn } from "@/lib/utils";

const DocumentPreview = dynamic(() => import("@/components/dashboard/verifier-document-preview"));

const enter = (index: number, reduced: boolean | null) => ({
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.24, delay: Math.min(index, 5) * 0.04, ease: [0.22, 1, 0.36, 1] as const } },
  // Reduced motion would jump to the end position, so it only fades.
  exit: { opacity: 0, x: reduced ? 0 : 24, pointerEvents: "none" as const, transition: { duration: 0.2 } },
});

type RejectedSlot = RequirementSlot & { rejected: StudentRejectedRequirement; previous: StudentApplicationDocument | undefined };
type PreviewTarget = {
  file: Pick<StudentDraftDocument, "id" | "fileName" | "mimeType" | "sizeBytes">;
  url: string;
  trigger: HTMLElement;
};

function rejectedSlots(application: StudentSubmittedApplication): RejectedSlot[] {
  const at = (slot: RequirementSlot) => (item: { unit: VerifierUnit; requirementIndex: number }) =>
    item.unit === slot.unit && item.requirementIndex === slot.index;
  return flattenPeriodRequirements(application.requirementsSnapshot).flatMap((slot) => {
    const rejected = application.rejectedRequirements.find(at(slot));
    return rejected ? [{ ...slot, rejected, previous: application.documents.find(at(slot)) }] : [];
  });
}

/** The unit note is written from the file reasons when the verifier leaves it empty. Those are already on each file. */
function ownNote(review: UnitReviewState, slots: RejectedSlot[]) {
  const generated = slots.map((slot) => `${slot.name}: ${slot.rejected.reason}`).join("; ");
  return review.note && review.note !== generated ? review.note : null;
}

function RejectionReason({ rejected, className }: { rejected: StudentRejectedRequirement; className?: string }) {
  return (
    <Callout variant="error" title={`Ditolak ${formatWib(rejected.reviewedAt)}`} className={cn("tabular-nums", className)}>
      <p className="whitespace-pre-wrap">{rejected.reason}</p>
    </Callout>
  );
}

function Rejection({ slot, onPreview }: { slot: RejectedSlot; onPreview: (target: PreviewTarget) => void }) {
  const { rejected, previous } = slot;
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <RejectionReason rejected={rejected} className="flex-1 basis-60" />
      {previous && (
        <Button small variant="outline" aria-label={`Lihat berkas lama ${slot.name}`}
          onClick={(event) => onPreview({ file: previous, url: `/api/documents/${encodeURIComponent(previous.id)}`, trigger: event.currentTarget })}>
          <Eye aria-hidden />Lihat berkas lama
        </Button>
      )}
    </div>
  );
}

function UnitHeading({ application, review }: { application: StudentSubmittedApplication; review: UnitReviewState }) {
  return (
    <div className="min-w-0 space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <h3 id={`${revisionUnitId(application.id, review.unit)}-judul`} tabIndex={-1} data-revision-heading className="text-[length:var(--workspace-section)] leading-6 font-semibold outline-none">
          {VERIFIER_UNIT_LABELS[review.unit]}
        </h3>
        <ApplicationStatusBadge status={review.status} unit />
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        Diputuskan {formatWib(review.decidedAt)}{review.reviewerName && ` oleh ${review.reviewerName}`}
      </p>
    </div>
  );
}

const cardClass = "scroll-mt-24 space-y-4 rounded-xl border bg-surface p-4 shadow-card sm:p-6";

function ApplicationHeading({ application }: { application: StudentSubmittedApplication }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <h2 className="text-[length:var(--workspace-section)] leading-6 font-semibold wrap-anywhere">{application.periodName}</h2>
      {application.canRevise && application.periodEndsAt && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground tabular-nums">
          <CalendarClock className="size-4 shrink-0" aria-hidden />
          Kirim sebelum {formatWib(application.periodEndsAt)}
        </p>
      )}
    </header>
  );
}

function OpenRevision({ application, onSent, onReload }: {
  application: StudentSubmittedApplication;
  onSent: (receipt: StudentRevisionReceipt, drafts: Readonly<Record<string, StudentDraftDocument>>) => void;
  onReload: () => void;
}) {
  const { refreshUser } = useAuth();
  const reduced = useReducedMotion();
  const dragging = usePageFileDrag();
  const slots = useMemo(() => rejectedSlots(application), [application]);
  const serverDrafts = useMemo(
    () => application.rejectedRequirements.flatMap(({ draft }) => (draft ? [draft] : [])),
    [application.rejectedRequirements]
  );
  const uploads = useDraftUploads({ periodId: application.periodId, serverDrafts, slots, onReload });
  const { tasks, drafts, files } = uploads;
  const [errors, setErrors] = useState<Partial<Record<VerifierUnit, string>>>({});
  const [missingIn, setMissingIn] = useState<VerifierUnit>();
  const [confirming, setConfirming] = useState<{ unit: VerifierUnit; files: number }>();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [preview, setPreview] = useState<PreviewTarget>();

  const units = application.units.filter((review) => review.status === "ditolak");
  const setError = (unit: VerifierUnit, message: string) => setErrors((current) => ({ ...current, [unit]: message }));
  const slotsOf = (unit: VerifierUnit) => slots.filter((slot) => slot.unit === unit);
  const isReady = (slot: RejectedSlot) => Boolean(drafts[slot.key] && !tasks[slot.key]);

  function askToSend(unit: VerifierUnit) {
    const blocked = slotsOf(unit).filter((slot) => !isReady(slot));
    if (blocked.length === 0) {
      setError(unit, "");
      setConfirming({ unit, files: slotsOf(unit).length });
      setConfirmOpen(true);
      return;
    }
    const uploading = blocked.some((slot) => tasks[slot.key] && !tasks[slot.key].failure);
    setMissingIn(unit);
    setError(unit, uploading
      ? "Masih ada berkas yang diunggah. Tunggu sampai semuanya tersimpan, lalu kirim lagi."
      : `Belum bisa dikirim. Berkas yang masih perlu diganti: ${blocked.map((slot) => slot.name).join(", ")}.`);
    document.getElementById(`syarat-${blocked[0].key}`)?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center",
    });
  }

  async function send(unit: VerifierUnit) {
    if (sending) return;
    setSending(true);
    try {
      const response = await fetch("/api/students/me/revisions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId: application.id, unit }),
      });
      const body = await response.json().catch(() => null);
      if (response.ok && body?.data) {
        onSent(body.data as StudentRevisionReceipt, drafts);
        return;
      }
      if (response.status === 401 || response.status === 403) void refreshUser();
      if (response.status === 422) {
        setMissingIn(unit);
        const fields = (body?.error?.fields ?? []) as Array<{ message: string }>;
        setError(unit, fields.map(({ message }) => message).join(" ") || "Data perbaikan berubah. Periksa lagi, lalu kirim ulang.");
      } else {
        setError(unit, body?.error?.message ?? "Perbaikan gagal dikirim. Berkas pengganti tetap tersimpan, jadi cukup kirim lagi.");
      }
      if ([404, 409, 422].includes(response.status)) onReload();
    } catch {
      setError(unit, "Koneksi terputus. Berkas pengganti tetap tersimpan, jadi cukup kirim lagi.");
    } finally {
      setSending(false);
      setConfirmOpen(false);
    }
  }

  return (
    <section className="space-y-4">
      <ApplicationHeading application={application} />

      {(slots.length > 2 || uploads.unplaced.length > 0) && (
        <BulkUpload
          slots={slots}
          unplaced={uploads.unplaced}
          dragging={dragging}
          disabled={sending}
          filledKeys={new Set([...Object.keys(drafts), ...Object.keys(tasks)])}
          onFiles={uploads.addMany}
          onAssign={uploads.assign}
          onDiscard={uploads.discard}
          onUpload={uploads.uploadPlaced}
        />
      )}
      {uploads.throttled ? (
        <DashboardAlert variant="info" title="Unggahan dijeda sebentar">
          Server sedang menerima banyak unggahan. Sisa berkas dilanjutkan otomatis, biarkan halaman ini terbuka.
        </DashboardAlert>
      ) : uploads.retryableCount > 1 && (
        <DashboardAlert variant="error" title={`${uploads.retryableCount} berkas belum terunggah`}>
          <p>Berkas lain tidak terpengaruh, dan yang gagal tidak perlu dipilih ulang.</p>
          <Button small variant="outline" className="mt-2 text-foreground" disabled={sending} onClick={uploads.retryFailed}>
            <RotateCw aria-hidden />Coba lagi semuanya
          </Button>
        </DashboardAlert>
      )}

      <div className="relative space-y-4">
        <AnimatePresence mode="popLayout">
          {units.map((review, index) => {
            const { unit } = review;
            const unitSlots = slotsOf(unit);
            const ready = unitSlots.filter(isReady).length;
            const complete = ready === unitSlots.length;
            const note = ownNote(review, unitSlots);
            const id = revisionUnitId(application.id, unit);
            return (
              <motion.article key={unit} id={id} aria-labelledby={`${id}-judul`} layout="position" layoutDependency={units.length} {...enter(index, reduced)} className={cardClass}>
                <UnitHeading application={application} review={review} />
                {note && <VerifierNote status={review.status}>{note}</VerifierNote>}
                {unitSlots.length > 0 && (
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
                          missing={missingIn === unit}
                          missingText="Berkas penggantinya belum diunggah."
                          disabled={sending}
                          removed={uploads.removed[slot.key]}
                          removeError={uploads.removeErrors[slot.key]}
                          rejection={<Rejection slot={slot} onPreview={setPreview} />}
                          onFiles={(key, picked) => { setError(unit, ""); uploads.addToSlot(key, picked); }}
                          onRetry={uploads.retry}
                          onCancel={uploads.cancel}
                          onRemove={uploads.remove}
                          onUndo={uploads.undoRemove}
                          onPreview={(target, trigger) => setPreview({ file: target, url: `/api/students/me/drafts/${encodeURIComponent(target.id)}`, trigger })}
                        />
                      );
                    })}
                  </ul>
                )}
                {errors[unit] && <DashboardAlert variant="error">{errors[unit]}</DashboardAlert>}
                <footer className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                  <p role="status" className="min-w-0 flex-1 basis-48 text-sm text-muted-foreground tabular-nums">
                    {unitSlots.length === 0 ? "Tidak ada berkas yang perlu diganti. Kirim ulang setelah catatan di atas Anda selesaikan."
                      : complete ? "Semua berkas pengganti sudah siap dikirim."
                        : `${ready} dari ${unitSlots.length} berkas sudah diganti.`}
                  </p>
                  {/* Only a unit that is ready gets the filled button, so the next useful step stands out. */}
                  <Button variant={complete ? "default" : "outline"} disabled={sending} className="max-sm:w-full" onClick={() => askToSend(unit)}>
                    <Send aria-hidden />Kirim ulang ke {VERIFIER_UNIT_LABELS[unit]}
                  </Button>
                </footer>
              </motion.article>
            );
          })}
        </AnimatePresence>
      </div>

      <SubmitConfirmDialog
        open={confirmOpen}
        pending={sending}
        title="Kirim ulang perbaikan?"
        description={confirming ? `${VERIFIER_UNIT_LABELS[confirming.unit]}, ${application.periodName}` : application.periodName}
        closeLabel="Batal kirim ulang"
        onOpenChange={setConfirmOpen}
        onConfirm={() => { if (confirming) void send(confirming.unit); }}
      >
        <p>
          {confirming && confirming.files > 0
            ? <><strong>{confirming.files} berkas pengganti</strong> akan diperiksa lagi oleh unit ini.</>
            : "Unit ini akan memeriksa pengajuan Anda lagi."}
        </p>
        <p className="text-muted-foreground">
          Statusnya kembali menjadi Menunggu, dan berkasnya tidak bisa diganti lagi kecuali ditolak kembali. Unit lain tidak berubah.
        </p>
      </SubmitConfirmDialog>

      {preview && (
        <Suspense fallback={null}>
          <DocumentPreview
            document={{ ...preview.file, previewUrl: preview.url, downloadUrl: `${preview.url}?download=1` }}
            trigger={preview.trigger}
            onClose={() => setPreview(undefined)}
          />
        </Suspense>
      )}
    </section>
  );
}

/** The period is over. The reasons stay readable, but nothing can be sent. */
function ClosedRevision({ application }: { application: StudentSubmittedApplication }) {
  const slots = rejectedSlots(application);
  return (
    <section className="space-y-4">
      <ApplicationHeading application={application} />
      <DashboardAlert variant="warning" title="Periode ini sudah ditutup">
        Berkas tidak bisa diganti lagi lewat halaman ini. Hubungi Admin SIYudisium bila Anda masih perlu memperbaikinya.
      </DashboardAlert>
      {application.units.filter((review) => review.status === "ditolak").map((review) => {
        const unitSlots = slots.filter((slot) => slot.unit === review.unit);
        const note = ownNote(review, unitSlots);
        return (
          <article key={review.unit} className={cardClass}>
            <UnitHeading application={application} review={review} />
            {note && <VerifierNote status={review.status}>{note}</VerifierNote>}
            {unitSlots.length > 0 && (
              <ul className="space-y-4" role="list">
                {unitSlots.map((slot) => (
                  <li key={slot.key} className="space-y-2 text-sm leading-5">
                    <p className="font-medium wrap-anywhere">{slot.name}</p>
                    <RejectionReason rejected={slot.rejected} />
                  </li>
                ))}
              </ul>
            )}
          </article>
        );
      })}
    </section>
  );
}

export function StudentRevisionWorkspace() {
  const { result, reload, retry, update } = useStudentOverview();
  const notify = useToast();
  const root = useRef<HTMLDivElement>(null);
  const loaded = Boolean(result && "data" in result);

  // The rows appear after loading, too late for the browser to follow the link to a unit by itself.
  useEffect(() => {
    if (!loaded || !location.hash) return;
    document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({ block: "start" });
  }, [loaded]);

  if (!result) {
    return (
      <div className="space-y-4" role="status" aria-busy="true">
        <span className="sr-only">Memuat berkas yang perlu diperbaiki…</span>
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if ("error" in result) {
    return (
      <div className="space-y-2">
        <DashboardAlert variant="error" role="alert">{result.error}</DashboardAlert>
        <Button variant="outline" onClick={retry}>Coba lagi</Button>
      </div>
    );
  }

  const rejected = result.data.applications.filter(({ units, completedAt, stoppedAt }) => !completedAt && !stoppedAt && units.some(({ status }) => status === "ditolak"));
  const open = rejected.filter(({ canRevise }) => canRevise);
  const closed = rejected.filter(({ canRevise }) => !canRevise);

  function handleSent(receipt: StudentRevisionReceipt, drafts: Readonly<Record<string, StudentDraftDocument>>) {
    update((overview) => ({
      ...overview,
      applications: overview.applications.map((item) => (item.id === receipt.applicationId ? applyResubmission(item, receipt, drafts) : item)),
    }));
    notify({
      variant: "success",
      title: `Perbaikan untuk ${VERIFIER_UNIT_LABELS[receipt.unit]} terkirim`,
      description: "Statusnya kembali Menunggu sampai unit selesai memeriksa.",
    });
    // The button that had focus leaves with its card, so focus goes to whatever comes next.
    const sentHeading = `${revisionUnitId(receipt.applicationId, receipt.unit)}-judul`;
    setTimeout(() => {
      const next = [...(root.current?.querySelectorAll<HTMLElement>("[data-revision-heading]") ?? [])].find(({ id }) => id !== sentHeading);
      next?.focus({ preventScroll: true });
    }, 250);
  }

  return (
    <div ref={root} className="relative space-y-8">
      <AnimatePresence mode="popLayout">
        {open.map((application) => (
          <motion.div key={application.id} exit={{ opacity: 0, transition: { duration: 0.2 } }}>
            <OpenRevision application={application} onSent={handleSent} onReload={reload} />
          </motion.div>
        ))}
        {rejected.length === 0 && (
          <motion.div key="kosong" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.24 }}>
            <Empty className="rounded-xl py-10 shadow-card">
              <EmptyTitle tabIndex={-1} data-revision-heading className="outline-none">Tidak ada berkas yang perlu diperbaiki</EmptyTitle>
              <EmptyDescription className="max-w-md text-sm">
                Jika ada unit yang menolak berkas Anda, alasan dan tempat menggantinya muncul di sini.
              </EmptyDescription>
              <Link href={STUDENT_APPLICATION_PATH} className={workspaceButtonClass({ variant: "outline", className: "mt-2" })}>
                Lihat status pengajuan<ArrowRight aria-hidden />
              </Link>
            </Empty>
          </motion.div>
        )}
      </AnimatePresence>
      {closed.map((application) => <ClosedRevision key={application.id} application={application} />)}
    </div>
  );
}
