"use client";

import { Dialog } from "@animate-ui/react/primitives/base-ui/dialog";
import {
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileText,
  Send,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useReducedMotion } from "motion/react";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { ApplicationStatusBadge } from "@/components/admin/application-status";
import { AuthAlert } from "@/components/auth/auth-alert";
import { useAuth } from "@/components/auth/auth-provider";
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
import {
  flattenPeriodRequirements,
  formatDocumentSize,
  STUDENT_DOCUMENT_ACCEPT,
  STUDENT_DOCUMENT_FORMAT_LABEL,
  validateDocumentFileMeta,
  type RequirementSlot,
  type StudentApplicationDocument,
  type StudentApplicationOverview,
  type StudentOpenPeriod,
  type StudentSubmittedApplication,
} from "@/lib/student-applications";

const wibDateTime = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});

function formatWib(value: string | null) {
  if (!value) return "-";
  return `${wibDateTime.format(new Date(value))} WIB`;
}

function RequirementUploadRow({
  slot,
  file,
  error,
  disabled,
  onSelectFile,
  onClearFile,
}: {
  slot: RequirementSlot;
  file: File | undefined;
  error: string | undefined;
  disabled: boolean;
  onSelectFile: (key: string, nextFile: File | null) => void;
  onClearFile: (key: string) => void;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <li className="space-y-2 rounded-md border bg-surface p-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <label
            htmlFor={inputId}
            className="block text-sm leading-5 font-medium wrap-anywhere"
          >
            {slot.name}
          </label>
          <p className="text-[13px] leading-5 whitespace-pre-line text-muted-foreground wrap-anywhere">
            {slot.instructions}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            accept={STUDENT_DOCUMENT_ACCEPT}
            disabled={disabled}
            className="sr-only"
            aria-invalid={Boolean(error)}
            onChange={(event) => {
              const picked = event.target.files?.[0] ?? null;
              onSelectFile(slot.key, picked);
            }}
          />
          <Button
            variant={file ? "outline" : "secondary"}
            small
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
          >
            <Upload aria-hidden />
            {file ? "Ganti berkas" : "Pilih berkas"}
          </Button>
          {file && (
            <Button
              variant="ghost"
              small
              disabled={disabled}
              aria-label={`Hapus berkas ${slot.name}`}
              onClick={() => {
                if (inputRef.current) inputRef.current.value = "";
                onClearFile(slot.key);
              }}
            >
              <Trash2 aria-hidden />
            </Button>
          )}
        </div>
      </div>

      {file && !error && (
        <div className="flex flex-wrap items-center gap-2 rounded-sm bg-verified-surface px-2.5 py-1.5 text-xs text-verified-text">
          <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 font-medium wrap-anywhere">{file.name}</span>
          <span className="tabular-nums">({formatDocumentSize(file.size)})</span>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-sm bg-rejected-surface px-2.5 py-1.5 text-xs text-rejected-text wrap-anywhere">
          {error}
        </p>
      )}
    </li>
  );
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
  const reduced = useReducedMotion();
  const { refreshUser } = useAuth();
  const eligiblePeriods = useMemo(
    () => openPeriods.filter((period) => !period.alreadySubmitted),
    [openPeriods]
  );

  const [selectedPeriodId, setSelectedPeriodId] = useState<string>(
    eligiblePeriods[0]?.id ?? ""
  );
  const [filesByKey, setFilesByKey] = useState<Record<string, File>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const activePeriod =
    eligiblePeriods.find((item) => item.id === selectedPeriodId) ??
    eligiblePeriods[0] ??
    null;

  const slots = useMemo(
    () =>
      activePeriod ? flattenPeriodRequirements(activePeriod.requirements) : [],
    [activePeriod]
  );

  const slotsByUnit = useMemo(() => {
    const grouped = new Map<VerifierUnit, RequirementSlot[]>();
    for (const slot of slots) {
      const list = grouped.get(slot.unit) ?? [];
      list.push(slot);
      grouped.set(slot.unit, list);
    }
    return grouped;
  }, [slots]);

  const validFileCount = useMemo(
    () =>
      slots.filter(
        (slot) => Boolean(filesByKey[slot.key]) && !fieldErrors[slot.key]
      ).length,
    [fieldErrors, filesByKey, slots]
  );

  const periodOptions = useMemo(
    () =>
      eligiblePeriods.map((period) => ({
        value: period.id,
        label: `${period.name} (${period.code})`,
      })),
    [eligiblePeriods]
  );

  function handleSelectFile(key: string, nextFile: File | null) {
    setFormError("");
    if (!nextFile) return;

    const validationError = validateDocumentFileMeta({
      name: nextFile.name,
      type: nextFile.type,
      size: nextFile.size,
    });

    setFilesByKey((prev) => ({ ...prev, [key]: nextFile }));
    setFieldErrors((prev) => {
      const copy = { ...prev };
      if (validationError) copy[key] = validationError;
      else delete copy[key];
      return copy;
    });
  }

  function handleClearFile(key: string) {
    setFormError("");
    setFilesByKey((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
    setFieldErrors((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  }

  function handleOpenConfirm() {
    if (!activePeriod) return;
    setFormError("");

    const nextErrors: Record<string, string> = {};
    for (const slot of slots) {
      const picked = filesByKey[slot.key];
      if (!picked) {
        nextErrors[slot.key] = `Berkas "${slot.name}" wajib diunggah.`;
        continue;
      }
      const metaError = validateDocumentFileMeta({
        name: picked.name,
        type: picked.type,
        size: picked.size,
      });
      if (metaError) nextErrors[slot.key] = metaError;
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormError(
        "Lengkapi dan perbaiki seluruh berkas persyaratan yang masih kurang atau tidak valid."
      );
      return;
    }

    setConfirmOpen(true);
  }

  async function handleConfirmSubmit() {
    if (!activePeriod || submitting) return;
    setSubmitting(true);
    setFormError("");

    try {
      const body = new FormData();
      body.set("periodId", activePeriod.id);
      for (const slot of slots) {
        const picked = filesByKey[slot.key];
        if (picked) {
          body.set(`file:${slot.key}`, picked, picked.name);
        }
      }

      const response = await fetch("/api/students/me/application", {
        method: "POST",
        body,
      });
      const json = await response.json().catch(() => null);

      if (response.status === 401 || response.status === 403) {
        setConfirmOpen(false);
        setFormError(
          json?.error?.message ?? "Sesi atau izin pengajuan berakhir."
        );
        void refreshUser();
        return;
      }

      if (!response.ok || !json?.data) {
        setConfirmOpen(false);
        const serverFields = json?.error?.fields as
          | Array<{ field: string; message: string }>
          | undefined;
        if (Array.isArray(serverFields) && serverFields.length > 0) {
          const mapped: Record<string, string> = {};
          for (const item of serverFields) {
            if (item.field) mapped[item.field] = item.message;
          }
          setFieldErrors((prev) => ({ ...prev, ...mapped }));
        }
        setFormError(
          json?.error?.message ?? "Pengajuan yudisium gagal dikirim."
        );
        if (response.status === 409) {
          onReload();
        }
        return;
      }

      setConfirmOpen(false);
      onSubmitted(json.data as StudentSubmittedApplication);
    } catch {
      setConfirmOpen(false);
      setFormError("Pengajuan gagal dikirim. Periksa koneksi Anda lalu coba lagi.");
    } finally {
      setSubmitting(false);
    }
  }

  if (openPeriods.length === 0) {
    return (
      <section className="space-y-3 rounded-lg border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[length:var(--workspace-section)] leading-6 font-semibold">
            Formulir Pengajuan Yudisium
          </h2>
          <Badge variant="outline" className="rounded-sm bg-waiting-surface text-waiting-text">
            Penerimaan Ditutup
          </Badge>
        </div>
        <p className="text-[13px] leading-5 text-muted-foreground">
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

  if (eligiblePeriods.length === 0 || !activePeriod) {
    return null;
  }

  return (
    <section className="space-y-4 rounded-lg border bg-surface p-4">
      <header className="flex flex-col gap-3 border-b pb-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h2 className="text-[length:var(--workspace-section)] leading-6 font-semibold">
            Formulir Pengajuan Yudisium
          </h2>
          <p className="text-[13px] leading-5 text-muted-foreground">
            Unggah seluruh berkas persyaratan dalam format{" "}
            <strong className="font-medium text-foreground">
              {STUDENT_DOCUMENT_FORMAT_LABEL}
            </strong>
            .
          </p>
        </div>

        <Badge
          variant="outline"
          className="w-fit shrink-0 rounded-sm bg-secondary px-2.5 py-1 text-xs tabular-nums"
        >
          Kelengkapan: {validFileCount} / {slots.length} berkas
        </Badge>
      </header>

      <div className="grid gap-3 rounded-md border bg-background/60 p-3 sm:grid-cols-2 sm:items-center">
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-medium text-muted-foreground">
            Periode Yudisium Terbuka
          </p>
          {eligiblePeriods.length > 1 ? (
            <WorkspaceCombobox
              id="student-period-select"
              label="Pilih periode yudisium"
              options={periodOptions}
              value={activePeriod.id}
              disabled={submitting}
              onChange={(nextId) => {
                if (!nextId) return;
                setSelectedPeriodId(nextId);
                setFilesByKey({});
                setFieldErrors({});
                setFormError("");
              }}
            />
          ) : (
            <p className="text-sm font-semibold wrap-anywhere">
              {activePeriod.name} ({activePeriod.code})
            </p>
          )}
        </div>

        <div className="flex items-start gap-2 text-[13px] leading-5 text-muted-foreground">
          <CalendarClock className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p className="text-xs font-medium text-foreground">Batas Pengajuan</p>
            <p className="tabular-nums">{formatWib(activePeriod.endsAt)}</p>
          </div>
        </div>
      </div>

      {formError && (
        <AuthAlert variant="error" role="alert">
          {formError}
        </AuthAlert>
      )}

      {slots.length === 0 ? (
        <AuthAlert variant="info">
          Periode ini belum memiliki item berkas persyaratan tambahan. Anda tetap dapat mengirim pengajuan untuk memulai proses verifikasi enam unit.
        </AuthAlert>
      ) : (
        <div className="space-y-4">
          {VERIFIER_UNITS.filter((unit) => slotsByUnit.has(unit)).map((unit) => {
            const unitSlots = slotsByUnit.get(unit) ?? [];
            const uploadedForUnit = unitSlots.filter(
              (slot) => Boolean(filesByKey[slot.key]) && !fieldErrors[slot.key]
            ).length;

            return (
              <div key={unit} className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">
                    {VERIFIER_UNIT_LABELS[unit]}
                  </h3>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {uploadedForUnit} / {unitSlots.length} berkas siap
                  </span>
                </div>
                <ul className="space-y-2" role="list">
                  {unitSlots.map((slot) => (
                    <RequirementUploadRow
                      key={slot.key}
                      slot={slot}
                      file={filesByKey[slot.key]}
                      error={fieldErrors[slot.key]}
                      disabled={submitting}
                      onSelectFile={handleSelectFile}
                      onClearFile={handleClearFile}
                    />
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
        <p className="text-xs text-muted-foreground">
          Pastikan seluruh berkas sudah terbaca jelas sebelum dikirim.
        </p>
        <Button disabled={submitting} onClick={handleOpenConfirm}>
          <Send aria-hidden />
          Kirim Pengajuan Yudisium
        </Button>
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
            className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 space-y-4 rounded-lg border bg-popover p-5 text-foreground filter-none! transform-none!"
          >
            <header className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <Dialog.Title className="text-[length:var(--workspace-section)] leading-6 font-semibold">
                  Konfirmasi Kirim Pengajuan
                </Dialog.Title>
                <Dialog.Description className="mt-1 text-sm text-muted-foreground">
                  {activePeriod.name} ({activePeriod.code})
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

            <div className="space-y-2 rounded-md border bg-surface p-3 text-[13px] leading-5">
              <p>
                Anda akan mengirim <strong>{slots.length} berkas persyaratan</strong> untuk diperiksa oleh keenam unit Verifikator.
              </p>
              <p className="text-muted-foreground">
                Pengajuan hanya dapat dikirim satu kali untuk periode yang sama.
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
    <article className="space-y-4 rounded-lg border bg-surface p-4">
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
        <AuthAlert variant="info">
          Seluruh unit telah menyetujui pengajuan Anda pada{" "}
          <strong>{formatWib(application.completedAt)}</strong>.
        </AuthAlert>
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
                    className={`space-y-0.5 rounded-sm px-2 py-1.5 text-[13px] leading-5 wrap-anywhere ${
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
                  <ul className="space-y-1.5" role="list">
                    {unitDocs.map((doc) => (
                      <li key={doc.id}>
                        <a
                          href={`/api/documents/${encodeURIComponent(doc.id)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="control-focus flex items-center justify-between gap-2 rounded-sm border bg-surface px-2.5 py-1.5 text-xs hover:bg-selection-surface"
                        >
                          <span className="flex min-w-0 items-center gap-1.5">
                            <FileText className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                            <span className="min-w-0 truncate font-medium">
                              {doc.requirementName}
                            </span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1 text-muted-foreground tabular-nums">
                            {formatDocumentSize(doc.sizeBytes)}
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
        <AuthAlert variant="error" role="alert">
          {result.error}
        </AuthAlert>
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
        <AuthAlert variant="info" role="status">
          {successNotice}
        </AuthAlert>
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

