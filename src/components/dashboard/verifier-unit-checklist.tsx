"use client";

import { Collapsible } from "@animate-ui/react/primitives/base-ui/collapsible";
import { ArrowLeft, ArrowRight, CheckCircle2, Check, CircleStop, AlertCircle, RotateCcw, Eye, FileText, History } from "lucide-react";
import { useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyTitle } from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { VERIFIER_UNIT_LABELS, type VerifierUnit } from "@/lib/auth-types";
import { reuploadLabel } from "@/lib/file-versions";
import { cn } from "@/lib/utils";
import { Callout, DashboardAlert } from "./dashboard-alert";
import { DashboardShell } from "./dashboard-shell";
import {
  listUrl, readQueueFilters, restoreVerifierReturn, shimmer, useVerifierData, verifierApplicationsEndpoint,
  type QueueFilters, type VerifierDecision, type VerifierDetail, type VerifierList, type VerifierRequirementReview, reviewVerifierRequirement, VerifierRequestError, type UnitStatus,
} from "./verifier-applications-data";
import { DecisionDialog, type DecisionChoice } from "./verifier-decision-dialog";
import { ActionStatusBadge, FileProgress, VerifierLoadError, VerifierQueue, WaitingDays } from "./verifier-queue";
import type { FileCache } from "./document-viewer";
import { slideChildren } from "./micro-motion";
import { PageHeader } from "./page-header";
import { PersonAvatar } from "./person-avatar";
import { WorkspaceTooltip } from "./workspace-controls";

// Not next/dynamic: React holds back a lazy component for about 300 ms, which made every first preview feel slow.
const loadPreview = () => import("./verifier-document-preview");
type PreviewModule = Awaited<ReturnType<typeof loadPreview>>;
const RequirementDialog = dynamic(() => loadPreview().then((module) => module.VerifierRequirementReviewDialog), { ssr: false });
const dateTime = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });
const number = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
const mimeLabel = { "application/pdf": "PDF", "image/jpeg": "JPEG", "image/png": "PNG" };
const eventLabels = { approved: "Disetujui", rejected: "Ditolak", resubmitted: "Diajukan ulang", stopped: "Pengajuan dihentikan", reactivated: "Pengajuan diaktifkan lagi" };
type Document = NonNullable<VerifierDetail["checklist"][number]["document"]>;
type DetailQuery = ReturnType<typeof useVerifierData<VerifierDetail>>;

function timeLabel(value: string) {
  return `${dateTime.format(new Date(value))} WIB`;
}

function DecisionHistory({ events }: { events: VerifierDetail["decisionHistory"] }) {
  const [expanded, setExpanded] = useState(false);
  const reduced = useReducedMotion();

  function entries(rows: typeof events, start: number) {
    return <ol start={start} className="divide-y divide-hairline">
      {rows.map((entry) => <li key={entry.id} className="py-3 text-sm">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="font-semibold">{eventLabels[entry.eventType]}</span>
          <span className="wrap-anywhere">{entry.actorName}</span>
          <time dateTime={entry.createdAt} className="text-xs text-muted-foreground tabular-nums">{timeLabel(entry.createdAt)}</time>
        </div>
        {entry.reason && <p className="mt-1 whitespace-pre-line text-muted-foreground wrap-anywhere">{entry.reason}</p>}
      </li>)}
    </ol>;
  }

  return <section aria-labelledby="verifier-decision-history" className="space-y-1 rounded-xl border bg-surface p-4 shadow-card sm:p-6">
    <h3 id="verifier-decision-history" className="text-base font-semibold">Riwayat Keputusan Unit</h3>
    {events.length ? entries(events.slice(0, 5), 1) : <p className="text-sm text-muted-foreground">Belum ada riwayat keputusan.</p>}
    {events.length > 5 && <Collapsible.Root open={expanded} onOpenChange={setExpanded}>
      <Collapsible.Trigger render={<Button variant="outline" size="sm" className="mt-1 min-h-11 md:min-h-8" />}>
        {expanded ? "Tutup riwayat tambahan" : `Lihat ${events.length - 5} riwayat lainnya`}
      </Collapsible.Trigger>
      <Collapsible.Panel transition={{ duration: reduced ? 0 : 0.2, ease: "easeOut" }} className="overflow-hidden">
        {entries(events.slice(5), 6)}
      </Collapsible.Panel>
    </Collapsible.Root>}
  </section>;
}

function ChecklistDetail({ unitLabel, query, filters, denied, onBack, onSaved, onNext, viewed, markViewed, onAccessError }: {
  unitLabel: string;
  query: DetailQuery; filters: QueueFilters; denied?: VerifierRequestError;
  onBack: () => void; onSaved: () => void; onNext: (id: string) => void;
  viewed: ReadonlySet<string>; markViewed: (id: string) => void; onAccessError: (error: VerifierRequestError) => void;
}) {
  const [preview, setPreview] = useState<{ Dialog: PreviewModule["default"]; cache: FileCache; document: Document; trigger: HTMLElement }>();
  const files = useRef<FileCache | null>(null);
  const [mutatingIndex, setMutatingIndex] = useState<number | null>(null);
  const [mutationError, setMutationError] = useState("");
  const mutationRef = useRef(false);
  const [fallback, setFallback] = useState<{ index: number; trigger: HTMLElement }>();
  const [updated, setUpdated] = useState<{ source: VerifierDetail; data: VerifierDetail }>();
  const [decision, setDecision] = useState<{ choice: DecisionChoice; snapshot: VerifierDetail; trigger: HTMLElement }>();
  const [saved, setSaved] = useState<VerifierDecision>();
  const backButton = useRef<HTMLButtonElement>(null);
  const notify = useToast();
  const error = denied ?? query.error;
  const restricted = Boolean(error && [401, 403, 404].includes(error.status));
  const data = restricted ? undefined : query.data && updated?.source === query.data ? updated.data : query.data;
  const application = data?.application;
  const lockReason = data?.capabilities.lockReason ?? null;
  const stop = lockReason === "stopped" ? data?.decisionHistory.find(({ eventType }) => eventType === "stopped") : undefined;
  const uploadedCount = data?.checklist.filter((item) => item.document).length ?? 0;
  const nextUrl = saved && !restricted ? listUrl({ ...filters, status: "menunggu", page: 1, pageSize: "20" }) : undefined;
  const next = useVerifierData<VerifierList>(nextUrl, 0);
  const candidate = next.data?.items.find((item) => item.applicationId !== saved?.applicationId);

  useEffect(() => { backButton.current?.focus(); }, []);
  // The viewer downloads in the background, so the first file opens without waiting for it.
  useEffect(() => {
    if (!uploadedCount) return;
    const timer = setTimeout(() => void loadPreview().then((viewer) => { viewer.warmUpViewer(); }, () => undefined), 300);
    return () => clearTimeout(timer);
  }, [uploadedCount]);
  useEffect(() => () => { files.current?.clear(); files.current = null; }, []);
  function filesOf(viewer: PreviewModule) { return files.current ??= viewer.createFileCache(); }
  /** Starts the download when the pointer or the focus reaches the button, before the click. */
  function prepare(item: VerifierDetail["checklist"][number]) {
    void loadPreview().then((viewer) => {
      for (const entry of [item.document, item.previousVersions[0]]) if (entry) filesOf(viewer).load(entry).catch(() => undefined);
    }, () => undefined);
  }
  function openPreview(file: Document, trigger: HTMLElement) {
    loadPreview().then((viewer) => {
      markViewed(`${application?.applicationId}:${file.id}`);
      setPreview({ Dialog: viewer.default, cache: filesOf(viewer), document: file, trigger });
    }, () => notify({ variant: "error", title: "Pratinjau gagal dibuka. Muat ulang halaman, lalu coba lagi." }));
  }

  function onReviewed(result: VerifierRequirementReview) {
    if (!query.data || result.applicationId !== query.data.application.applicationId) return;
    const source = query.data;
    setUpdated((previous) => {
      const current = previous?.source === source ? previous.data : source;
      return { source, data: { ...current, checklist: current.checklist.map((item) => item.requirementIndex === result.requirementIndex ? { ...item, review: result.review } : item), itemReviewSummary: result.itemReviewSummary, hasUncommittedReviewChanges: result.hasUncommittedReviewChanges, capabilities: result.capabilities } };
    });
  }

  async function updateItem(index: number, status: UnitStatus) {
    if (!application || mutationRef.current) return;
    mutationRef.current = true; setMutatingIndex(index); setMutationError("");
    try { onReviewed(await reviewVerifierRequirement({ applicationId: application.applicationId, requirementIndex: index, status, reason: null }, new AbortController().signal)); }
    catch (failure) { if (failure instanceof VerifierRequestError && [401, 403, 404].includes(failure.status)) onAccessError(failure); else {
      setMutationError(failure instanceof Error ? failure.message : "Penilaian gagal disimpan.");
      // Stopped or finished in the meantime: show the page as it is now.
      if (failure instanceof VerifierRequestError && failure.status === 409) query.retry();
    } }
    finally { mutationRef.current = false; setMutatingIndex(null); }
  }
  function actionButtons() {
    if (!data || !application || lockReason) return null;
    const correction = application.unitStatus !== "menunggu";
    return <div className="flex flex-wrap justify-end gap-2">
      {application.unitStatus !== "ditolak" && <Button variant="outline" className="min-h-11 min-w-0 grow border-rejected-text/35 text-rejected-text hover:text-rejected-text md:min-h-8 md:grow-0"
        disabled={!data.capabilities.canReject || query.pending || Boolean(error)} onClick={(event) => setDecision({ choice: "ditolak", snapshot: data, trigger: event.currentTarget })}>
        {correction ? "Ubah ke Ditolak" : "Tolak"}
      </Button>}
      {application.unitStatus !== "disetujui" && <Button variant={correction ? "outline" : "default"} className="min-h-11 min-w-0 grow md:min-h-8 md:grow-0"
        disabled={!data.capabilities.canApprove || query.pending || Boolean(error)} onClick={(event) => setDecision({ choice: "disetujui", snapshot: data, trigger: event.currentTarget })}>
        {correction ? "Ubah ke Disetujui" : "Setujui"}
      </Button>}
    </div>;
  }

  return <section className={cn("w-full min-w-0 space-y-3", data && !lockReason && "pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0")}>
    <Button ref={backButton} variant="ghost" size="sm" className="-ml-2 min-h-11 md:min-h-8" onClick={onBack}><ArrowLeft aria-hidden /> Kembali ke antrean</Button>
    {!data && <h1 className="text-xl font-semibold">Detail Pengajuan</h1>}
    {query.pending && <span role="status" className="sr-only">Memuat pengajuan…</span>}
    {query.pending && !data && !restricted && <div aria-hidden className="space-y-3">
      <Skeleton className={cn(shimmer, "h-16 motion-safe:animate-none")} /><Skeleton className={cn(shimmer, "h-28 motion-safe:animate-none")} />
    </div>}
    {error && (!query.pending || denied) && <VerifierLoadError error={error} retry={query.retry} />}
    {data && application && <>
      <header id="verifier-detail-status" tabIndex={-1}
        className="control-focus grid min-w-0 gap-2 border-b border-hairline bg-background pb-3 md:sticky md:top-16 md:z-10 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:py-2">
        <div className="min-w-0 space-y-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <PersonAvatar name={data.student.name} url={data.student.avatarUrl} />
            <h1 className="text-2xl leading-8 font-bold tracking-tight wrap-anywhere">{data.student.name}</h1>
            {data.student.nim && <span className="font-mono text-xs text-muted-foreground">{data.student.nim}</span>}
            {data.student.studyProgramCode && <span className="font-mono text-xs text-muted-foreground">{data.student.studyProgramCode}</span>}
            {/* A unit that never decided is not waiting anymore. */}
            {(!stop || application.unitStatus !== "menunggu") && <ActionStatusBadge status={application.unitStatus} />}
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
            <span>{uploadedCount}/{data.checklist.length} berkas</span>
            {!lockReason && application.unitStatus === "menunggu" && <WaitingDays days={application.waitingDays} showPrefix />}
            <span>Diajukan <time dateTime={application.submittedAt}>{timeLabel(application.submittedAt)}</time></span>
            {application.decidedAt && <time dateTime={application.decidedAt}>{timeLabel(application.decidedAt)}</time>}
            {application.decidedByName && <span className="wrap-anywhere">oleh {application.decidedByName}</span>}
            {application.note && <WorkspaceTooltip label={application.note} trigger={<span tabIndex={0} className="control-focus max-w-52 truncate rounded-sm">{application.note}</span>} />}
          </div>
        </div>
        {lockReason === "stopped" ? <Badge variant="secondary"><CircleStop aria-hidden /> Dihentikan</Badge> : lockReason === "completed" ? <div className="flex flex-wrap items-center gap-2">
          <Badge className="bg-verified-surface text-verified-text"><CheckCircle2 aria-hidden /> Selesai · 6/6 unit</Badge>
          {application.completedAt && <time dateTime={application.completedAt} className="text-xs text-muted-foreground tabular-nums">{timeLabel(application.completedAt)}</time>}
        </div> : <div className="hidden md:block">{actionButtons()}</div>}
      </header>
      {!lockReason && <div className="fixed inset-x-0 bottom-0 z-20 border-t border-hairline bg-surface px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:hidden">{actionButtons()}</div>}
      {stop && <DashboardAlert variant="info" title="Pengajuan ini sudah dihentikan">
        <p className="whitespace-pre-line wrap-anywhere">{stop.actorName}: {stop.reason}</p>
      </DashboardAlert>}
      {saved && <div className="flex flex-wrap items-center gap-2">
        {candidate && <Button variant="outline" size="sm" className="min-h-11 md:min-h-8" onClick={() => onNext(candidate.applicationId)}>Periksa berikutnya <ArrowRight aria-hidden /></Button>}
        {next.pending && <span role="status" className="text-xs text-muted-foreground">Memeriksa antrean berikutnya?</span>}
        {next.error && !next.pending && <Button variant="outline" size="sm" onClick={next.retry}>Coba lagi</Button>}
      </div>}
      <section aria-labelledby="verifier-document-list" className="space-y-2 rounded-xl border bg-surface p-4 shadow-card sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="verifier-document-list" className="text-base font-semibold">Daftar Persyaratan Unit</h3>
          {data.checklist.length > 0 && <FileProgress uploaded={uploadedCount} total={data.checklist.length} />}
        </div>
        <p className="text-xs text-muted-foreground tabular-nums">{data.itemReviewSummary.disetujui} sesuai <span aria-hidden className="mx-2 inline-block h-1 w-1 rounded-full bg-current/40 align-middle" /> {data.itemReviewSummary.ditolak} perlu revisi <span aria-hidden className="mx-2 inline-block h-1 w-1 rounded-full bg-current/40 align-middle" /> {data.itemReviewSummary.menunggu} belum diperiksa</p>
        {!lockReason && data.hasUncommittedReviewChanges && <DashboardAlert variant="warning" title="Perubahan belum diterapkan ke keputusan unit">{!data.capabilities.canApprove && !data.capabilities.canReject ? application.unitStatus === "disetujui" ? "Tandai minimal satu persyaratan Perlu Revisi untuk mengubah keputusan ke Ditolak." : application.unitStatus === "ditolak" ? "Tandai semua persyaratan Sesuai untuk mengubah keputusan ke Disetujui." : "Periksa persyaratan sebelum mengambil keputusan unit." : "Pilih Tolak atau Setujui untuk menyimpan."}</DashboardAlert>}
        {!lockReason && (data.capabilities.approveBlockReason || data.capabilities.rejectBlockReason) && <p className="text-xs text-muted-foreground">Periksa tiap persyaratan sebelum mengambil keputusan unit.</p>}
        {mutationError && <DashboardAlert variant="error">{mutationError}</DashboardAlert>}
        <Separator />
        {!data.checklist.length ? <Empty><EmptyTitle>Unit ini tidak memiliki persyaratan.</EmptyTitle></Empty> :
          <ul className="-mb-3 divide-y divide-hairline">
            {data.checklist.map((item, index) => {
              const file = item.document;
              return <li key={file?.id ?? index} className="space-y-2 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="min-w-0 text-sm font-semibold wrap-anywhere">{item.requirementIndex + 1}. {item.name}</h4>
                  <Badge variant="outline" className={item.review.status === "disetujui" ? "border-transparent bg-verified-surface text-verified-text" : item.review.status === "ditolak" ? "border-transparent bg-rejected-surface text-rejected-text" : "text-muted-foreground"}>{item.review.status === "disetujui" ? "Disetujui" : item.review.status === "ditolak" ? "Perlu Revisi" : "Belum Diperiksa"}</Badge>
                  {file && viewed.has(`${application.applicationId}:${file.id}`) && <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Eye className="size-3.5" aria-hidden /> Dilihat</span>}
                </div>
                <p className="max-w-[68ch] whitespace-pre-line text-sm/5 text-muted-foreground wrap-anywhere">{item.instructions}</p>
                {item.review.status === "ditolak" && item.review.reason && <Callout variant="error" title="Alasan Revisi"><p className="whitespace-pre-wrap">{item.review.reason}</p></Callout>}
                {file ? <div className="flex flex-wrap items-center gap-2">
                  <p className="min-w-0 text-xs/5 tabular-nums wrap-anywhere">{file.fileName} <span aria-hidden className="mx-2 inline-block h-1 w-1 rounded-full bg-current/40 align-middle" /> {mimeLabel[file.mimeType]} <span aria-hidden className="mx-2 inline-block h-1 w-1 rounded-full bg-current/40 align-middle" /> {number.format(file.sizeBytes / 1024)} KB</p>
                  {item.previousVersions.length > 0 && <Badge variant="outline" className="gap-1 border-transparent bg-secondary text-xs text-foreground tabular-nums"><History className="size-3" aria-hidden /> {reuploadLabel(item.previousVersions.length)}</Badge>}
                </div> : <p className="flex items-center gap-2 text-xs text-muted-foreground"><FileText className="size-4" aria-hidden /> Belum diunggah</p>}
                {file && item.previousVersions.length > 0 && item.previousVersions[0].rejectionReason && item.review.status !== "ditolak" && (
                  <Callout variant="info" title="Yang diminta diperbaiki">
                    <p className="whitespace-pre-wrap text-xs leading-5">{item.previousVersions[0].rejectionReason}</p>
                  </Callout>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {file && <Button variant="outline" size="sm" className="min-h-11 md:min-h-8" aria-label={`Pratinjau ${file.fileName}`} onPointerEnter={() => prepare(item)} onFocus={() => prepare(item)} onClick={(event) => openPreview(file, event.currentTarget)}><Eye aria-hidden /> Pratinjau</Button>}
                  {file && !lockReason && <span aria-hidden className="hidden h-5 w-px bg-border sm:block" />}
                  {!lockReason && <div className="flex min-w-0 flex-wrap gap-2">
                    <Button variant="outline" size="sm" className={cn("min-h-11 rounded-md text-sm font-medium md:min-h-8", item.review.status === "disetujui" ? "border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800 hover:text-white dark:border-emerald-600 dark:bg-emerald-700 dark:text-white dark:hover:bg-emerald-600" : "border-border bg-control-surface text-foreground hover:bg-muted")} aria-pressed={item.review.status === "disetujui"} disabled={mutatingIndex === item.requirementIndex} pending={mutatingIndex === item.requirementIndex} onClick={() => { if (item.review.status !== "disetujui") void updateItem(item.requirementIndex, "disetujui"); }}><Check aria-hidden strokeWidth={2.25} className={item.review.status === "disetujui" ? "text-white" : undefined} /> Sesuai</Button>
                    <Button variant="outline" size="sm" className={cn("min-h-11 rounded-md text-sm font-medium md:min-h-8", item.review.status === "ditolak" ? "border-rose-700 bg-rose-700 text-white hover:bg-rose-800 hover:text-white dark:border-rose-600 dark:bg-rose-700 dark:text-white dark:hover:bg-rose-600" : "border-border bg-control-surface text-foreground hover:bg-muted")} aria-pressed={item.review.status === "ditolak"} disabled={mutatingIndex === item.requirementIndex} onClick={(event) => setFallback({ index: item.requirementIndex, trigger: event.currentTarget })}><AlertCircle aria-hidden className={item.review.status === "ditolak" ? "text-white" : undefined} /> Revisi</Button>
                    {item.review.status !== "menunggu" && <Button variant="ghost" size="icon-sm" className="min-h-11 w-auto min-w-11 gap-0 md:min-h-8 md:min-w-8" aria-label="Batalkan penilaian, kembalikan ke belum diperiksa" disabled={mutatingIndex === item.requirementIndex} onClick={() => updateItem(item.requirementIndex, "menunggu")}><RotateCcw aria-hidden /><span className="grid grid-cols-[0fr] motion-safe:transition-[grid-template-columns] motion-safe:duration-200 group-focus-visible/button:grid-cols-[1fr] pointer-fine:group-hover/button:grid-cols-[1fr]"><span className="overflow-hidden whitespace-nowrap"><span className="px-2">Batalkan penilaian</span></span></span></Button>}
                  </div>}
                </div>
              </li>;
            })}
          </ul>}
      </section>
      <DecisionHistory events={data.decisionHistory} />
    </>}
    {preview && !restricted && data && <preview.Dialog document={preview.document} cache={preview.cache} trigger={preview.trigger} items={data.checklist.filter((item) => item.document !== null)}
      review={{ applicationId: data.application.applicationId, locked: lockReason !== null, savingIndex: mutatingIndex, error: mutationError, onApprove: (index) => void updateItem(index, "disetujui"), onReviewed }}
      onClose={() => setPreview(undefined)} />}
    {fallback && !restricted && data && data.checklist.find((item) => item.requirementIndex === fallback.index) && <RequirementDialog item={data.checklist.find((item) => item.requirementIndex === fallback.index)!} applicationId={data.application.applicationId} locked={lockReason !== null} trigger={fallback.trigger} onReviewed={onReviewed} onClose={() => setFallback(undefined)} />}
    {decision && !restricted && <DecisionDialog {...decision} unitLabel={unitLabel} data={data}
      refreshing={query.pending} refreshFailed={Boolean(error)} onRefresh={query.retry}
      onClose={() => setDecision(undefined)} onAccessError={onAccessError}
      onSaved={(result) => {
        setSaved(result);
        notify({ variant: "success", title: result.overallCompleted ? "Pengajuan selesai." : result.decision === "disetujui" ? "Pengajuan disetujui." : "Pengajuan ditolak." });
        onSaved();
      }} />}
  </section>;
}

export function VerifierUnitChecklist({ unit }: { unit: VerifierUnit }) {
  const router = useRouter();
  const { user } = useAuth();
  const params = useSearchParams();
  const selected = params.get("applicationId");
  const filters = readQueueFilters(params);
  const [revision, setRevision] = useState(0);
  const [viewed, setViewed] = useState<ReadonlySet<string>>(new Set());
  const [denial, setDenial] = useState<{ id: string; error: VerifierRequestError }>();
  const denied = denial?.id === selected ? denial?.error : undefined;
  const query = useVerifierData<VerifierDetail>(
    selected && !denied ? `${verifierApplicationsEndpoint}/detail?${new URLSearchParams({ applicationId: selected })}` : undefined,
    revision, "same-url",
  );
  const trigger = useRef<HTMLElement>(null);
  const queueScroll = useRef(0);
  const fromQueue = useRef(false);

  const main = useRef<HTMLElement>(null);
  const shown = useRef(selected);
  useLayoutEffect(() => {
    if (shown.current === selected) return;
    shown.current = selected;
    slideChildren(main.current?.querySelector(selected ? ":scope > section" : ":scope > div") ?? null, selected ? 1 : -1);
  }, [selected]);

  useEffect(() => { if (user?.id) restoreVerifierReturn(user.id); }, [user?.id]);

  useEffect(() => {
    if (selected || !fromQueue.current) return;
    fromQueue.current = false;
    const frame = requestAnimationFrame(() => {
      const action = trigger.current;
      const target = action?.isConnected && !action.matches(":disabled") ? action : document.getElementById("verifier-queue-title");
      window.scrollTo({ top: queueScroll.current, behavior: "instant" });
      target?.focus({ preventScroll: target === action });
    });
    return () => cancelAnimationFrame(frame);
  }, [selected]);

  function backToQueue() {
    if (fromQueue.current) {
      window.history.back();
    } else {
      const url = new URL(location.href);
      url.searchParams.delete("applicationId");
      fromQueue.current = true;
      window.history.replaceState(null, "", url);
    }
  }

  const unitLabel = VERIFIER_UNIT_LABELS[unit];
  return <DashboardShell path={user?.nextPath ?? "/dashboard"} title={unitLabel} role="Verifikator"
    detailLabel={selected ? (denied ? undefined : query.data?.student.name) ?? "Detail pengajuan" : undefined}>
    <main ref={main} className="min-w-0 space-y-6">
    <div hidden={Boolean(selected)}>
      <div className="mb-6"><PageHeader title={unitLabel} description="Periksa berkas mahasiswa dan tetapkan keputusan unit." /></div>
      <VerifierQueue key={unit} filters={filters} revision={revision} onOpen={(id, element) => {
        trigger.current = element;
        queueScroll.current = window.scrollY;
        fromQueue.current = true;
        setDenial(undefined);
        const url = new URL(location.href);
        url.searchParams.set("applicationId", id);
        window.history.pushState(null, "", url);
        window.scrollTo({ top: 0, behavior: "instant" });
      }} />
    </div>
    {selected && <ChecklistDetail key={selected} unitLabel={unitLabel} query={query} denied={denied} filters={filters}
      onBack={backToQueue} viewed={viewed}
      markViewed={(id) => setViewed((previous) => previous.has(id) ? previous : new Set(previous).add(id))}
      onAccessError={(error) => setDenial({ id: selected, error })}
      onSaved={() => setRevision((value) => value + 1)}
      onNext={(id) => {
        const url = new URL(location.href);
        url.searchParams.set("applicationId", id);
        router.replace(url.pathname + url.search, { scroll: false });
        window.scrollTo({ top: 0, behavior: "instant" });
      }} />}
    </main>
  </DashboardShell>;
}
