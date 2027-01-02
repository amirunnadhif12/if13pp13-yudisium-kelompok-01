"use client";

import { Dialog } from "@animate-ui/react/primitives/base-ui/dialog";
import { X } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Callout, DashboardAlert, VerifierNote } from "@/components/dashboard/dashboard-alert";
import { PersonAvatar } from "@/components/dashboard/person-avatar";
import { WorkspaceButton as Button } from "@/components/dashboard/workspace-controls";
import { Skeleton } from "@/components/ui/skeleton";
import type { AdminApplicationDetail, AdminApplicationListItem, UnitReviewState } from "@/lib/admin-applications";
import { VERIFIER_UNIT_LABELS } from "@/lib/auth-types";
import { mapStudyProgramCodes } from "@/lib/study-programs";
import { ApplicationHistorySection } from "./application-history-section";
import { ApplicationStatusBadge } from "./application-status";
import { AdminCard } from "./admin-results";
import { ReactivateApplicationDialog } from "./reactivate-application-dialog";
import { StopApplicationDialog } from "./stop-application-dialog";

const detailDateTime = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});

function ReviewDate({ value }: { value: string }) {
  return <time dateTime={value} className="font-mono tabular-nums">{detailDateTime.format(new Date(value))} WIB</time>;
}

function UnitReviewCard({ review }: { review: UnitReviewState }) {
  return (
    <AdminCard>
      <header className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
        <h4 className="min-w-0 text-sm leading-5 font-semibold wrap-anywhere">{VERIFIER_UNIT_LABELS[review.unit]}</h4>
        <ApplicationStatusBadge status={review.status} unit />
      </header>
      {review.status === "menunggu" && <p className="text-sm leading-5 text-muted-foreground">Menunggu pemeriksaan.</p>}
      {review.note && <VerifierNote status={review.status}>{review.note}</VerifierNote>}
      {(review.decidedAt || review.reviewerName) && (
        <div className="text-sm leading-5 wrap-anywhere text-muted-foreground">
          {review.decidedAt && <p>Keputusan: <ReviewDate value={review.decidedAt} /></p>}
          {review.reviewerName && <p>{review.reviewerName}</p>}
        </div>
      )}
      {review.resubmittedAt && review.revisionCount > 0 && (
        <div className="text-sm leading-5 text-muted-foreground">
          <p>Revisi ke-{review.revisionCount} dikirim</p>
          <ReviewDate value={review.resubmittedAt} />
        </div>
      )}
    </AdminCard>
  );
}

type DetailResult = { data: AdminApplicationDetail } | { error: string; hideSnapshot?: boolean; accessLost?: boolean };

export async function fetchApplicationDetail(applicationId: string, signal?: AbortSignal): Promise<DetailResult> {
  try {
    const response = await fetch(`/api/admin/applications/detail?${new URLSearchParams({ applicationId })}`, { signal, cache: "no-store" });
    const body = await response.json().catch(() => null);
    if (response.status === 401 || response.status === 403) {
      return { error: "Akses ke detail pengajuan berakhir.", hideSnapshot: true, accessLost: true };
    }
    if (!response.ok || !body?.data) {
      return { error: body?.error?.message ?? "Detail pengajuan gagal dimuat.", hideSnapshot: response.status === 404 };
    }
    return { data: body.data as AdminApplicationDetail };
  } catch {
    return { error: "Detail pengajuan gagal dimuat. Periksa koneksi Anda." };
  }
}

function StopNotice({ stop, otherActive, onReactivate }: {
  stop: NonNullable<AdminApplicationDetail["stop"]>;
  otherActive: AdminApplicationDetail["otherActive"];
  onReactivate: (trigger: HTMLElement) => void;
}) {
  return (
    <Callout variant="info" title="Pengajuan Dihentikan">
      <p>
        {stop.actorRole === "mahasiswa" ? "Berhenti otomatis saat mahasiswa mengirim pengajuan baru" : `Oleh ${stop.actorName}`}
        {" · "}<time dateTime={stop.at} className="tabular-nums">{detailDateTime.format(new Date(stop.at))} WIB</time>
      </p>
      <p className="mt-1 whitespace-pre-wrap">Alasan: {stop.reason}</p>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button variant="outline" className="max-sm:min-h-11" disabled={Boolean(otherActive)}
          aria-describedby={otherActive ? "reactivate-blocked" : undefined} onClick={(event) => onReactivate(event.currentTarget)}>Aktifkan lagi</Button>
        {otherActive && <p id="reactivate-blocked" className="min-w-0 text-muted-foreground">Mahasiswa sudah punya pengajuan aktif di {otherActive.periodName}.</p>}
      </div>
    </Callout>
  );
}

export function ApplicationDetailDialog({
  applicationId,
  application,
  returnFocus,
  fallbackFocus,
  onChanged,
  onClose,
  onAccessLost,
}: {
  applicationId: string;
  application?: AdminApplicationListItem;
  returnFocus: HTMLButtonElement | null;
  fallbackFocus: HTMLElement | null;
  /** The application was stopped or made active again. */
  onChanged: () => void;
  onClose: () => void;
  onAccessLost: () => Promise<void>;
}) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<DetailResult>();
  const [action, setAction] = useState<{ kind: "stop" | "reactivate"; trigger: HTMLElement }>();
  const [historyRevision, setHistoryRevision] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    queueMicrotask(async () => {
      if (abort.signal.aborted) return;
      const loaded = await fetchApplicationDetail(applicationId, abort.signal);
      if (abort.signal.aborted) return;
      setResult(loaded);
      if ("error" in loaded && loaded.accessLost) void onAccessLost();
    });
    return () => abort.abort();
  }, [applicationId, attempt, onAccessLost, open]);

  /** Keeps the old data on screen when this fails. */
  async function refresh() {
    const latest = await fetchApplicationDetail(applicationId);
    if (!("data" in latest)) return [];
    setResult(latest);
    onChanged();
    return [latest.data];
  }

  /** The button that opened the dialog is gone, so the top of the detail takes the focus: the new state is shown there. */
  function finishAction(message: string) {
    setAnnouncement(message);
    onChanged();
    setHistoryRevision((value) => value + 1);
    body.current?.scrollTo({ top: 0 });
  }

  const actionFocus = (done: boolean) => done || !(action?.trigger.isConnected) ? body.current : action.trigger;

  const detail = result && "data" in result ? result.data : undefined;
  const error = result && "error" in result ? result : undefined;
  const summary = detail ?? application;
  const studyProgramName =
    summary && summary.studyProgramCode !== "-"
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
          finalFocus={() => returnFocus?.isConnected ? returnFocus : fallbackFocus}
          transition={{ duration: reduced ? 0 : 0.17, ease: "easeOut" }}
          className="outline-none fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-lg border bg-popover shadow-overlay text-foreground filter-none! transform-none! sm:max-h-[calc(100dvh-2rem)]"
        >
          <header className="flex shrink-0 items-start justify-between gap-2 border-b px-3 py-3 sm:px-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Dialog.Title className="text-(length:--workspace-section) leading-6 font-semibold">
                  Detail Pengajuan Yudisium
                </Dialog.Title>
                {!error?.hideSnapshot && summary && (
                  <ApplicationStatusBadge status={summary.overallStatus} />
                )}
              </div>
              <Dialog.Description className="mt-1 wrap-anywhere text-sm text-muted-foreground">
                {error?.hideSnapshot
                  ? "Informasi pengajuan tidak tersedia."
                  : summary ? `${summary.studentName} · NIM ${summary.nim}` : "Detail dan riwayat pengajuan."}
              </Dialog.Description>
            </div>
            <Dialog.Close
              render={
                <Button variant="ghost" className="size-10 shrink-0 sm:size-8" aria-label="Tutup detail pengajuan">
                  <X />
                </Button>
              }
            />
          </header>

          {/* A toast would lie under this dialog. The change itself is visible here. */}
          <p role="status" className="sr-only">{announcement}</p>
          <div ref={body} tabIndex={-1} className="min-h-0 space-y-4 overflow-y-auto outline-none [scrollbar-gutter:stable] overscroll-contain p-3 sm:p-5">
          {error?.hideSnapshot ? (
            <DashboardAlert variant="error" role="alert">
              {error.error}
            </DashboardAlert>
          ) : summary ? (
            <>
              {detail?.stop && (
                <StopNotice stop={detail.stop} otherActive={detail.otherActive}
                  onReactivate={(trigger) => setAction({ kind: "reactivate", trigger })} />
              )}
              <dl className="grid grid-cols-2 gap-3 rounded-md border bg-surface p-3 text-(length:--workspace-text) wrap-anywhere">
                <div>
                  <dt className="text-xs text-muted-foreground">Mahasiswa</dt>
                  <dd className="font-medium wrap-anywhere">
                    <span className="flex min-w-0 items-center gap-2">
                      <PersonAvatar name={summary.studentName} url={detail?.studentAvatarUrl ?? null} />
                      <span className="min-w-0">{summary.studentName}</span>
                    </span>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">NIM</dt>
                  <dd className="font-mono tabular-nums">{summary.nim}</dd>
                </div>
                {detail && (
                  <div className="max-[479px]:col-span-2">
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
                  <div className="col-span-2">
                    <dt className="text-xs text-muted-foreground">
                      Tanggal Verifikasi Selesai
                    </dt>
                    <dd className="font-medium text-verified-text tabular-nums">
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
                    Status per Unit
                  </h3>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    Disetujui: {summary.approvedCount} · Menunggu:{" "}
                    {summary.pendingCount} · Ditolak: {summary.rejectedCount}
                  </span>
                </div>

                {!result && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <span className="sr-only" role="status">
                      Memuat status per unit…
                    </span>
                    {Object.keys(summary.unitStatuses).map((unit) => (
                      <div
                        key={unit}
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
                    <DashboardAlert variant="error" role="alert">
                      {error.error}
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
                )}

                {detail && (
                  <ul className="grid gap-3 sm:grid-cols-2" role="list">
                    {detail.units.map((review) => <UnitReviewCard key={review.unit} review={review} />)}
                  </ul>
                )}
              </section>

            </>
          ) : error ? (
            <div className="space-y-2">
              <DashboardAlert variant="error" role="alert">{error.error}</DashboardAlert>
              <Button variant="outline" onClick={() => {
                setResult(undefined);
                setAttempt((value) => value + 1);
              }}>Coba lagi</Button>
            </div>
          ) : (
            <div role="status">
              <span className="sr-only">Memuat detail pengajuan…</span>
              <Skeleton className="h-32 rounded-md" />
            </div>
          )}
          {!error?.hideSnapshot && (
            <ApplicationHistorySection
              key={historyRevision}
              applicationId={applicationId}
              open={open}
              onAccessLost={onAccessLost}
            />
          )}
          {detail && !detail.stoppedAt && (
            <div className="border-t pt-4">
              <Button variant="outline" className="max-sm:min-h-11 max-sm:w-full"
                onClick={(event) => setAction({ kind: "stop", trigger: event.currentTarget })}>Hentikan pengajuan</Button>
            </div>
          )}
          </div>
          {detail && action?.kind === "stop" && (
            <StopApplicationDialog targets={[detail]} returnFocus={actionFocus} onRefresh={refresh} onAccessLost={onAccessLost}
              onClose={() => setAction(undefined)}
              onDone={() => {
                setAttempt((value) => value + 1);
                finishAction(`Pengajuan ${detail.studentName} dihentikan`);
              }} />
          )}
          {detail && action?.kind === "reactivate" && (
            <ReactivateApplicationDialog application={detail} returnFocus={actionFocus} onRefresh={refresh} onAccessLost={onAccessLost}
              onClose={() => setAction(undefined)}
              onDone={(latest) => {
                setResult({ data: latest });
                finishAction(`Pengajuan ${latest.studentName} aktif lagi`);
              }} />
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
