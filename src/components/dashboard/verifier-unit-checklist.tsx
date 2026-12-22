"use client";

import { Collapsible } from "@animate-ui/react/primitives/base-ui/collapsible";
import { ArrowLeft, ArrowRight, CheckCircle2, Download, Eye, FileText } from "lucide-react";
import { useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyTitle } from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { VERIFIER_UNIT_LABELS, type VerifierUnit } from "@/lib/auth-types";
import { cn } from "@/lib/utils";
import { WorkspaceShell } from "./workspace-shell";
import {
  listUrl, readQueueFilters, restoreVerifierReturn, shimmer, useVerifierData, verifierApplicationsEndpoint,
  type QueueFilters, type VerifierDecision, type VerifierDetail, type VerifierList, type VerifierRequestError,
} from "./verifier-applications-data";
import { DecisionDialog, type DecisionChoice } from "./verifier-decision-dialog";
import { ActionStatusBadge, FileProgress, VerifierLoadError, VerifierQueue, WaitingDays } from "./verifier-queue";
import { WorkspaceTooltip } from "./workspace-controls";

const DocumentPreview = dynamic(() => import("./verifier-document-preview"), {
  ssr: false,
  loading: () => <span role="status" className="sr-only">Membuka pratinjau…</span>,
});
const dateTime = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });
const number = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
const mimeLabel = { "application/pdf": "PDF", "image/jpeg": "JPEG", "image/png": "PNG" };
const eventLabels = { approved: "Disetujui", rejected: "Ditolak", resubmitted: "Diajukan ulang" };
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
      {rows.map((entry) => <li key={entry.id} className="py-2.5 text-[13px]">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="font-semibold">{eventLabels[entry.eventType]}</span>
          <span className="wrap-anywhere">{entry.actorName}</span>
          <time dateTime={entry.createdAt} className="text-xs text-muted-foreground tabular-nums">{timeLabel(entry.createdAt)}</time>
        </div>
        {entry.reason && <p className="mt-1 whitespace-pre-line text-muted-foreground wrap-anywhere">{entry.reason}</p>}
      </li>)}
    </ol>;
  }

  return <section aria-labelledby="verifier-decision-history" className="space-y-1 border-t border-hairline pt-3">
    <h3 id="verifier-decision-history" className="text-base font-semibold">Riwayat Keputusan Unit</h3>
    {events.length ? entries(events.slice(0, 5), 1) : <p className="text-[13px] text-muted-foreground">Belum ada riwayat keputusan.</p>}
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
  const [preview, setPreview] = useState<{ document: Document; trigger: HTMLElement }>();
  const [decision, setDecision] = useState<{ choice: DecisionChoice; snapshot: VerifierDetail; trigger: HTMLElement }>();
  const [saved, setSaved] = useState<VerifierDecision>();
  const backButton = useRef<HTMLButtonElement>(null);
  const notify = useToast();
  const error = denied ?? query.error;
  const restricted = Boolean(error && [401, 403, 404].includes(error.status));
  const data = restricted ? undefined : query.data;
  const application = data?.application;
  const uploadedCount = data?.checklist.filter((item) => item.document).length ?? 0;
  const nextUrl = saved && !restricted ? listUrl({ ...filters, status: "menunggu", page: 1, pageSize: "20" }) : undefined;
  const next = useVerifierData<VerifierList>(nextUrl, 0);
  const candidate = next.data?.items.find((item) => item.applicationId !== saved?.applicationId);

  useEffect(() => { backButton.current?.focus(); }, []);

  function actionButtons() {
    if (!data || !application || data.capabilities.lockReason === "completed") return null;
    const correction = application.unitStatus !== "menunggu";
    return <div className="flex flex-wrap justify-end gap-2">
      {data.capabilities.canReject && <Button variant="outline" className="min-h-11 min-w-0 grow border-rejected-text/35 text-rejected-text hover:text-rejected-text md:min-h-8 md:grow-0"
        disabled={query.pending || Boolean(error)} onClick={(event) => setDecision({ choice: "ditolak", snapshot: data, trigger: event.currentTarget })}>
        {correction ? "Ubah ke Ditolak" : "Tolak"}
      </Button>}
      {data.capabilities.canApprove && <Button variant={correction ? "outline" : "default"} className="min-h-11 min-w-0 grow md:min-h-8 md:grow-0"
        disabled={query.pending || Boolean(error)} onClick={(event) => setDecision({ choice: "disetujui", snapshot: data, trigger: event.currentTarget })}>
        {correction ? "Ubah ke Disetujui" : "Setujui"}
      </Button>}
    </div>;
  }

  return <section className={cn("w-full min-w-0 space-y-3", data && data.capabilities.lockReason !== "completed" && "pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0")}>
    <Button ref={backButton} variant="ghost" size="sm" className="-ml-2 min-h-11 md:min-h-8" onClick={onBack}><ArrowLeft aria-hidden /> Kembali ke antrean</Button>
    {!data && <h1 className="text-xl font-semibold">Detail pengajuan</h1>}
    {query.pending && <span role="status" className="sr-only">Memuat pengajuan…</span>}
    {query.pending && !data && !restricted && <div aria-hidden className="space-y-3">
      <Skeleton className={cn(shimmer, "h-16 motion-safe:animate-none")} /><Skeleton className={cn(shimmer, "h-28 motion-safe:animate-none")} />
    </div>}
    {error && (!query.pending || denied) && <VerifierLoadError error={error} retry={query.retry} />}
    {data && application && <>
      <header id="verifier-detail-status" tabIndex={-1}
        className="control-focus grid min-w-0 gap-2 border-b border-hairline bg-surface pb-3 md:sticky md:top-14 md:z-10 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:py-2">
        <div className="min-w-0 space-y-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <h1 className="text-xl leading-7 font-semibold tracking-tight wrap-anywhere">{data.student.name}</h1>
            {data.student.nim && <span className="font-mono text-xs text-muted-foreground">{data.student.nim}</span>}
            {data.student.studyProgramCode && <span className="font-mono text-xs text-muted-foreground">{data.student.studyProgramCode}</span>}
            <ActionStatusBadge status={application.unitStatus} />
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
            <span>{uploadedCount}/{data.checklist.length} berkas</span>
            {application.unitStatus === "menunggu" && <WaitingDays days={application.waitingDays} showPrefix />}
            <span>Diajukan <time dateTime={application.submittedAt}>{timeLabel(application.submittedAt)}</time></span>
            {application.decidedAt && <time dateTime={application.decidedAt}>{timeLabel(application.decidedAt)}</time>}
            {application.decidedByName && <span className="wrap-anywhere">oleh {application.decidedByName}</span>}
            {application.note && <WorkspaceTooltip label={application.note} trigger={<span tabIndex={0} className="control-focus max-w-52 truncate rounded-sm">{application.note}</span>} />}
          </div>
        </div>
        {data.capabilities.lockReason === "completed" ? <div className="flex flex-wrap items-center gap-2">
          <Badge className="bg-verified-surface text-verified-text"><CheckCircle2 aria-hidden /> Selesai · 6/6 unit</Badge>
          {application.completedAt && <time dateTime={application.completedAt} className="text-xs text-muted-foreground tabular-nums">{timeLabel(application.completedAt)}</time>}
        </div> : <div className="hidden md:block">{actionButtons()}</div>}
      </header>
      {data.capabilities.lockReason !== "completed" && <div className="fixed inset-x-0 bottom-0 z-20 border-t border-hairline bg-surface px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:hidden">{actionButtons()}</div>}
      {saved && <Alert role="region" aria-label="Hasil keputusan" className="bg-verified-surface text-verified-text">
        <CheckCircle2 aria-hidden />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>{saved.overallCompleted ? "Pengajuan selesai." : saved.decision === "disetujui" ? "Pengajuan disetujui." : "Pengajuan ditolak."}</span>
          {candidate && <Button variant="outline" size="sm" className="min-h-11 md:min-h-8" onClick={() => onNext(candidate.applicationId)}>Periksa berikutnya <ArrowRight aria-hidden /></Button>}
          {next.pending && <span className="text-xs">Memeriksa antrean berikutnya…</span>}
          {next.error && !next.pending && <Button variant="outline" size="sm" onClick={next.retry}>Coba lagi</Button>}
        </div>
      </Alert>}
      <section aria-labelledby="verifier-document-list" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="verifier-document-list" className="text-base font-semibold">Checklist persyaratan unit</h3>
          {data.checklist.length > 0 && <FileProgress uploaded={uploadedCount} total={data.checklist.length} />}
        </div>
        <Separator />
        {!data.checklist.length ? <Empty><EmptyTitle>Unit ini tidak memiliki persyaratan.</EmptyTitle></Empty> :
          <ul className="divide-y divide-hairline">
            {data.checklist.map((item, index) => {
              const file = item.document;
              return <li key={file?.id ?? index} className="space-y-2 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="min-w-0 text-sm font-semibold wrap-anywhere">{item.name}</h4>
                  <Badge variant="outline" className={file ? "text-verified-text" : "text-muted-foreground"}>{file ? "Terunggah" : "Belum diunggah"}</Badge>
                  {file && viewed.has(`${application.applicationId}:${file.id}`) && <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Eye className="size-3.5" aria-hidden /> Dilihat</span>}
                </div>
                <p className="max-w-[68ch] whitespace-pre-line text-[13px]/5 text-muted-foreground wrap-anywhere">{item.instructions}</p>
                {file ? <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="min-w-0 text-xs/5 tabular-nums wrap-anywhere">{file.fileName} · {mimeLabel[file.mimeType]} · {number.format(file.sizeBytes / 1024)} KB</p>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" className="min-h-11 md:min-h-8" aria-label={`Pratinjau ${file.fileName}`}
                      onClick={(event) => {
                        markViewed(`${application.applicationId}:${file.id}`);
                        setPreview({ document: file, trigger: event.currentTarget });
                      }}><Eye aria-hidden /> Pratinjau</Button>
                    <a className={buttonVariants({ variant: "outline", size: "sm", className: "min-h-11 md:min-h-8" })}
                      aria-label={`Unduh ${file.fileName}`} href={file.downloadUrl}><Download aria-hidden /> Unduh</a>
                  </div>
                </div> : <Empty className="flex-row justify-start gap-2 border-dashed px-3 py-2 text-left">
                  <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden /><EmptyDescription>Berkas belum diunggah.</EmptyDescription>
                </Empty>}
              </li>;
            })}
          </ul>}
      </section>
      <DecisionHistory events={data.decisionHistory} />
    </>}
    {preview && !restricted && <DocumentPreview document={preview.document} trigger={preview.trigger} onClose={() => setPreview(undefined)} />}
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
  return <WorkspaceShell path={user?.nextPath ?? "/dashboard"} title={unitLabel} role="Verifikator"
    detailLabel={selected ? (denied ? undefined : query.data?.student.name) ?? "Detail pengajuan" : undefined}>
    <main className="min-w-0 space-y-5 p-(--workspace-padding)">
    <div hidden={Boolean(selected)}>
      <h1 className="mb-5 text-[length:var(--workspace-title)] leading-7 font-semibold tracking-tight">{unitLabel}</h1>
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
  </WorkspaceShell>;
}
