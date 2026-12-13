"use client";

import { Dialog } from "@animate-ui/react/primitives/base-ui/dialog";
import { CheckCircle2, Clock3, ShieldCheck, X, XCircle } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { AuthAlert } from "@/components/auth/auth-alert";
import { WorkspaceButton as Button } from "@/components/dashboard/workspace-controls";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  APPLICATION_OVERALL_STATUS_LABELS,
  APPLICATION_UNIT_STATUS_LABELS,
  type AdminApplicationDetail,
  type AdminApplicationListItem,
  type ApplicationOverallStatus,
  type ApplicationUnitStatus,
} from "@/lib/admin-applications";
import { VERIFIER_UNIT_LABELS } from "@/lib/auth-types";
import { mapStudyProgramCodes } from "@/lib/study-programs";

const detailDateTime = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});

function unitBadgeClass(status: ApplicationUnitStatus) {
  if (status === "disetujui") {
    return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300";
  }
  if (status === "ditolak") {
    return "border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300";
  }
  return "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300";
}

function overallBadgeClass(status: ApplicationOverallStatus) {
  if (status === "lengkap") {
    return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300";
  }
  if (status === "ditolak") {
    return "border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300";
  }
  return "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300";
}

function UnitStatusIcon({ status }: { status: ApplicationUnitStatus }) {
  if (status === "disetujui") {
    return <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />;
  }
  if (status === "ditolak") {
    return <XCircle className="size-3.5 shrink-0" aria-hidden />;
  }
  return <Clock3 className="size-3.5 shrink-0" aria-hidden />;
}

export function ApplicationDetailDialog({
  application,
  returnFocus,
  onClose,
  onAccessLost,
}: {
  application: AdminApplicationListItem;
  returnFocus: HTMLButtonElement | null;
  onClose: () => void;
  onAccessLost: () => Promise<void>;
}) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<
    { data: AdminApplicationDetail } | { error: string; hideSnapshot?: boolean }
  >();

  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    const query = new URLSearchParams({ applicationId: application.id });

    async function load() {
      try {
        const response = await fetch(`/api/admin/applications/detail?${query}`, {
          signal: abort.signal,
          cache: "no-store",
        });
        const body = await response.json().catch(() => null);
        if (abort.signal.aborted) return;

        if (response.status === 401 || response.status === 403) {
          setResult({
            error: "Akses ke detail pengajuan berakhir.",
            hideSnapshot: true,
          });
          void onAccessLost();
          return;
        }
        if (!response.ok || !body?.data) {
          setResult({
            error: body?.error?.message ?? "Detail pengajuan gagal dimuat.",
            hideSnapshot: response.status === 404,
          });
          return;
        }
        setResult({ data: body.data as AdminApplicationDetail });
      } catch {
        if (!abort.signal.aborted) {
          setResult({
            error: "Detail pengajuan gagal dimuat. Periksa koneksi Anda.",
          });
        }
      }
    }

    queueMicrotask(() => void load());
    return () => abort.abort();
  }, [application.id, attempt, onAccessLost, open]);

  const detail = result && "data" in result ? result.data : undefined;
  const error = result && "error" in result ? result : undefined;
  const summary = detail ?? application;
  const studyProgramName =
    summary.studyProgramCode !== "-"
      ? mapStudyProgramCodes([summary.studyProgramCode])[0]?.name ??
        summary.studyProgramCode
      : "-";

  return (
    <Dialog.Root
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(visible) => {
        if (!visible) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop
          transition={{ duration: reduced ? 0 : 0.15 }}
          className="fixed inset-0 z-40 bg-black/35"
        />
        <Dialog.Popup
          finalFocus={() => returnFocus}
          transition={{ duration: reduced ? 0 : 0.17, ease: "easeOut" }}
          className="fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-lg border bg-popover p-5 text-foreground filter-none! transform-none!"
        >
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Dialog.Title className="text-(length:--workspace-section) leading-6 font-semibold">
                  Detail Pengajuan Yudisium
                </Dialog.Title>
                {!error?.hideSnapshot && (
                  <Badge
                    variant="outline"
                    className={`rounded-sm text-xs ${overallBadgeClass(summary.overallStatus)}`}
                  >
                    {APPLICATION_OVERALL_STATUS_LABELS[summary.overallStatus]} ·{" "}
                    {summary.approvedCount}/{summary.totalUnits} Disetujui
                  </Badge>
                )}
              </div>
              <Dialog.Description className="mt-1 wrap-anywhere text-sm text-muted-foreground">
                {error?.hideSnapshot
                  ? "Informasi pengajuan tidak tersedia."
                  : `${summary.studentName} · NIM ${summary.nim}`}
              </Dialog.Description>
            </div>
            <Dialog.Close
              render={
                <Button variant="ghost" aria-label="Tutup detail pengajuan">
                  <X />
                </Button>
              }
            />
          </header>

          {error?.hideSnapshot ? (
            <AuthAlert variant="error" role="alert">
              {error.error}
            </AuthAlert>
          ) : (
            <>
              <dl className="grid grid-cols-1 gap-x-4 gap-y-3 rounded-md border bg-surface p-3.5 text-(length:--workspace-text) sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted-foreground">Mahasiswa</dt>
                  <dd className="font-medium wrap-anywhere">
                    {summary.studentName}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">NIM</dt>
                  <dd className="font-mono tabular-nums">{summary.nim}</dd>
                </div>
                {detail && (
                  <div>
                    <dt className="text-xs text-muted-foreground">Email</dt>
                    <dd className="wrap-anywhere">{detail.studentEmail}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-xs text-muted-foreground">
                    Program Studi
                  </dt>
                  <dd>
                    {studyProgramName} ({summary.studyProgramCode})
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">
                    Periode Yudisium
                  </dt>
                  <dd>{summary.periodName}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">
                    Tanggal Pengajuan
                  </dt>
                  <dd className="tabular-nums">
                    {detailDateTime.format(new Date(summary.submittedAt))} WIB
                  </dd>
                </div>
                {summary.completedAt && (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-muted-foreground">
                      Dinyatakan Lengkap (6/6 Disetujui)
                    </dt>
                    <dd className="font-medium text-emerald-700 tabular-nums dark:text-emerald-300">
                      {detailDateTime.format(new Date(summary.completedAt))} WIB
                    </dd>
                  </div>
                )}
              </dl>

              <section
                className="space-y-3 border-t pt-4"
                aria-labelledby="unit-verification-heading"
                aria-busy={!result}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3
                    id="unit-verification-heading"
                    className="text-sm font-semibold"
                  >
                    Status Verifikasi 6 Unit
                  </h3>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    Disetujui: {summary.approvedCount} · Menunggu:{" "}
                    {summary.pendingCount} · Ditolak: {summary.rejectedCount}
                  </span>
                </div>

                {!result && (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <span className="sr-only" role="status">
                      Memuat status 6 unit…
                    </span>
                    {[0, 1, 2, 3, 4, 5].map((item) => (
                      <div
                        key={item}
                        className="space-y-2 rounded-md border p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Skeleton className="h-4 w-24" />
                          <Skeleton className="h-5 w-16" />
                        </div>
                        <Skeleton className="h-3.5 w-3/4" />
                      </div>
                    ))}
                  </div>
                )}

                {error && (
                  <div className="space-y-2">
                    <AuthAlert variant="error" role="alert">
                      {error.error}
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
                )}

                {detail && (
                  <ul className="grid gap-2.5 sm:grid-cols-2">
                    {detail.units.map((review) => (
                      <li
                        key={review.unit}
                        className="flex flex-col justify-between gap-2 rounded-md border bg-surface p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-semibold">
                            {VERIFIER_UNIT_LABELS[review.unit]}
                          </span>
                          <Badge
                            variant="outline"
                            className={`inline-flex items-center gap-1 rounded-sm text-xs ${unitBadgeClass(review.status)}`}
                          >
                            <UnitStatusIcon status={review.status} />
                            {APPLICATION_UNIT_STATUS_LABELS[review.status]}
                          </Badge>
                        </div>

                        {review.note && (
                          <p
                            className={`rounded-sm px-2 py-1.5 text-xs leading-relaxed wrap-anywhere ${
                              review.status === "ditolak"
                                ? "bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-200"
                                : "bg-secondary text-muted-foreground"
                            }`}
                          >
                            Catatan: {review.note}
                          </p>
                        )}

                        <div className="space-y-0.5 text-xs text-muted-foreground">
                          {review.decidedAt ? (
                            <p>
                              Keputusan:{" "}
                              <span className="tabular-nums">
                                {detailDateTime.format(
                                  new Date(review.decidedAt)
                                )}{" "}
                                WIB
                              </span>
                              {review.reviewerName
                                ? ` · ${review.reviewerName}`
                                : ""}
                            </p>
                          ) : (
                            <p>Menunggu pemeriksaan unit terkait.</p>
                          )}

                          {review.resubmittedAt && review.revisionCount > 0 && (
                            <p className="text-amber-700 dark:text-amber-300">
                              Dikirim ulang (revisi ke-{review.revisionCount}):{" "}
                              <span className="tabular-nums">
                                {detailDateTime.format(
                                  new Date(review.resubmittedAt)
                                )}{" "}
                                WIB
                              </span>
                            </p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {detail && (
                <footer className="flex items-start gap-2 rounded-md border bg-secondary/40 px-3 py-2.5 text-xs text-muted-foreground">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                  <p>
                    Akses pemantauan ringkasan lintas unit aktif untuk peran
                    Admin. Hak membaca isi berkas dan pengambilan keputusan
                    mengikuti matriks RBAC server.
                  </p>
                </footer>
              )}
            </>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
