"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertCircle, Check, ChevronLeft, ChevronRight, Columns2, Download, Link2, Link2Off, Maximize2, Minimize2, Minus, MoveHorizontal, Plus, RotateCw, X } from "lucide-react";
import type { StageCapability } from "@embedpdf/react/stage";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { applySpot, createFileCache, DocumentPane, MAX_ZOOM, MIN_ZOOM, readSpot, type FileCache, type StageStatus, type ViewSpot } from "./document-viewer";
import { fileVersionLabel } from "@/lib/file-versions";
import { WorkspaceTooltip } from "./workspace-controls";
import { reviewVerifierRequirement, VerifierRequestError, type VerifierRequirementReview, type UnitStatus } from "./verifier-applications-data";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { VerifierDetail } from "./verifier-applications-data";

const versionDateTime = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });

type Item = VerifierDetail["checklist"][number];
type PreviousVersion = Item["previousVersions"][number];
export type PreviewDocument = {
  id: string;
  fileName: string;
  mimeType: NonNullable<Item["document"]>["mimeType"];
  sizeBytes: number;
  previewUrl: string;
  downloadUrl: string;
  version?: number;
  uploadedAt?: string;
};
export type PreviewItem = Omit<Item, "document" | "previousVersions"> & {
  document: PreviewDocument | null;
  previousVersions?: PreviousVersion[];
};
type VersionOption = { key: string; current: boolean; label: string; document: PreviewDocument; reason: string | null; rejectedAt: string | null };
function formatWib(value: string) {
  return `${versionDateTime.format(new Date(value))} WIB`;
}
/** Newest first. Empty when the file was never replaced. */
function buildVersionOptions(item: PreviewItem | undefined): VersionOption[] {
  const previous = item?.previousVersions ?? [];
  if (!item?.document || previous.length === 0) return [];
  return [
    { key: item.document.id, current: true, label: "Berkas baru", document: item.document, reason: previous[0].rejectionReason, rejectedAt: previous[0].rejectedAt },
    ...previous.map((version) => ({
      key: version.id, current: false, label: fileVersionLabel(version.version, previous.length), document: version,
      reason: version.rejectionReason, rejectedAt: version.rejectedAt,
    })),
  ];
}
type ReviewProps = { applicationId: string; item: Pick<Item, "requirementIndex" | "review">; locked: boolean; onReviewed: (result: VerifierRequirementReview) => void; onPending: (pending: boolean) => void; onClose: () => void };
const labels = { menunggu: "Belum Diperiksa", disetujui: "Disetujui", ditolak: "Perlu Revisi" };
const reasons = ["Scan tidak terbaca", "Dokumen belum ditandatangani", "Salah unggah berkas", "Belum lengkap"];
function ItemBadge({ status }: { status: UnitStatus }) {
  return <Badge variant="outline" className={status === "disetujui" ? "border-emerald-600/40 text-emerald-700 dark:text-emerald-400" : status === "ditolak" ? "border-rose-600/40 text-rose-700 dark:text-rose-400" : "text-muted-foreground"}>{labels[status]}</Badge>;
}
function ReviewPanel({ applicationId, item, locked, onReviewed, onPending, onClose }: ReviewProps) {
  const [draft, setDraft] = useState(item.review.reason ?? "");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function save(status: UnitStatus) {
    if (pending) return;
    setPending(true); onPending(true); setError("");
    try {
      const result = await reviewVerifierRequirement({ applicationId, requirementIndex: item.requirementIndex, status, reason: status === "ditolak" ? draft : null }, new AbortController().signal);
      onReviewed(result); onClose();
    } catch (e) { setError(e instanceof VerifierRequestError ? e.reason || e.message : "Penilaian gagal disimpan."); }
    finally { setPending(false); onPending(false); }
  }
  if (locked) return null;
  return <div className="space-y-3">
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">{reasons.map((reason) => <Button key={reason} type="button" variant="outline" size="xs" className="min-h-9" disabled={pending} onClick={() => setDraft((current) => current.split(";").some((part) => part.trim().toLocaleLowerCase("id") === reason.toLocaleLowerCase("id")) ? current : current.trim() ? `${current.trimEnd()}; ${reason}` : reason)}>{reason}</Button>)}</div>
      <label htmlFor="item-review-reason" className="text-xs font-medium">Alasan revisi</label>
      <Textarea id="item-review-reason" value={draft} onChange={(event) => { setDraft(event.target.value); setError(""); }} disabled={pending} aria-invalid={Boolean(error)} aria-describedby="item-review-feedback" className="bg-control-surface " />
      <div id="item-review-feedback" className="flex justify-between gap-2 text-xs"><span role={error ? "alert" : undefined} className="text-destructive">{error || (draft.trim().length > 500 ? "Alasan maksimal 500 karakter." : "")}</span><span className="tabular-nums">{draft.length}/500</span></div>
      <div className="grid grid-cols-2 gap-2"><Button type="button" variant="outline" disabled={pending} onClick={onClose}>Batal</Button><Button type="button" variant="destructive" pending={pending} disabled={pending || !draft.trim() || draft.trim().length > 500} onClick={() => save("ditolak")}>Simpan revisi</Button></div>
    </div>
  </div>;
}
export function VerifierRequirementReviewDialog({ item, applicationId, locked, trigger, onClose, onReviewed }: { item: Item; applicationId: string; locked: boolean; trigger: HTMLElement; onClose: () => void; onReviewed: (result: VerifierRequirementReview) => void }) {
  const [open, setOpen] = useState(true); const [pending, setPending] = useState(false);
  return <Dialog open={open} onOpenChange={(next) => { if (!pending) setOpen(next); }} onOpenChangeComplete={(next) => { if (!next) onClose(); }}><DialogContent showCloseButton={!pending} finalFocus={() => trigger.isConnected ? trigger : false} className="max-h-[calc(100dvh-2rem)] overflow-y-auto [scrollbar-gutter:stable]"><DialogHeader><DialogTitle>Tandai Perlu Revisi</DialogTitle><DialogDescription>{item.requirementIndex + 1}. {item.name}</DialogDescription></DialogHeader><ItemBadge status={item.review.status} /><p className="text-sm text-muted-foreground">{item.document ? item.document.fileName : "Berkas belum diunggah oleh mahasiswa."}</p><ReviewPanel applicationId={applicationId} item={item} locked={locked} onReviewed={onReviewed} onPending={setPending} onClose={() => setOpen(false)} /></DialogContent></Dialog>;
}

/** Lets the verifier judge a requirement without closing the file. */
export type PreviewReview = {
  applicationId: string;
  locked: boolean;
  /** Requirement whose answer is being saved. */
  savingIndex: number | null;
  error: string;
  onApprove: (requirementIndex: number) => void;
  onReviewed: (result: VerifierRequirementReview) => void;
};

const wideScreen = "(min-width: 1024px)";
type Side = "old" | "main";
const emptyStatus: StageStatus = { zoom: 1, mode: "automatic", page: 0, pages: 0 };

function ToolButton({ label, children, ...props }: { label: string; children: ReactNode } & React.ComponentProps<typeof Button>) {
  return <WorkspaceTooltip label={label} trigger={<Button type="button" variant="ghost" size="icon-sm" aria-label={label} {...props}>{children}</Button>} />;
}

export default function VerifierDocumentPreview({ document: initialDocument, trigger, onClose, items, review, cache: sharedCache }: {
  document: PreviewDocument; trigger: HTMLElement; onClose: () => void; items?: PreviewItem[]; review?: PreviewReview;
  /** Files the parent already loaded, and clears itself. */
  cache?: FileCache;
}) {
  const documents = items?.filter((entry) => entry.document) ?? [];
  const [selected, setSelected] = useState(() => Math.max(0, documents.findIndex((entry) => entry.document?.id === initialDocument.id)));
  const item = documents[selected];
  const versions = buildVersionOptions(item);
  const older = versions.slice(1);
  const [wide, setWide] = useState(() => window.matchMedia(wideScreen).matches);
  const [comparing, setComparing] = useState(true);
  const [versionIndex, setVersionIndex] = useState(0);
  const [olderIndex, setOlderIndex] = useState(0);
  const compare = wide && comparing && older.length > 0;
  const active = versions[compare ? 0 : versionIndex] ?? versions[0];
  const document = active?.document ?? item?.document ?? initialDocument;
  const oldVersion = compare ? older[olderIndex] ?? older[0] : undefined;
  const [open, setOpen] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [linked, setLinked] = useState(true);
  const [revising, setRevising] = useState(false);
  const [revisionPending, setRevisionPending] = useState(false);
  const [ownCache] = useState(createFileCache);
  const cache = sharedCache ?? ownCache;
  const stages = useRef<Record<Side, StageCapability | null>>({ old: null, main: null });
  const [lead, setLead] = useState<Side>("main");
  const leadRef = useRef<Side>("main");
  const following = useRef(false);
  const [spot, setSpot] = useState<ViewSpot | null>(null);
  const [status, setStatus] = useState<Record<Side, StageStatus>>({ old: emptyStatus, main: emptyStatus });
  const leadSide: Side = compare ? lead : "main";
  const view = status[leadSide];

  useEffect(() => {
    const query = window.matchMedia(wideScreen);
    const update = () => setWide(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => () => ownCache.clear(), [ownCache]);
  // The files most likely to be opened next, so switching to them is instant.
  const upcoming = [older[0]?.document, documents[selected + 1]?.document].filter((entry) => entry != null);
  const upcomingKey = upcoming.map((entry) => entry.previewUrl).join("\n");
  const upcomingRef = useRef(upcoming);
  useEffect(() => { upcomingRef.current = upcoming; });
  useEffect(() => {
    const timer = setTimeout(() => { for (const entry of upcomingRef.current) cache.load(entry).catch(() => undefined); }, 400);
    return () => clearTimeout(timer);
  }, [cache, upcomingKey]);
  useEffect(() => {
    if (!fullscreen) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setFullscreen(false); } };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [fullscreen]);

  function follow(from: Side) {
    if (!compare || !linked || following.current || from !== leadRef.current) return;
    const source = stages.current[from];
    const target = stages.current[from === "main" ? "old" : "main"];
    const next = source && readSpot(source);
    if (!target || !next) return;
    following.current = true;
    try { applySpot(target, next); } finally { following.current = false; }
  }
  function takeLead(side: Side) { leadRef.current = side; setLead(side); }
  function act(action: (stage: StageCapability) => void) { const stage = stages.current[leadSide]; if (stage) action(stage); }
  /** Keeps the same spot in view while another version is shown. */
  function keepSpot() { const stage = stages.current[leadSide]; setSpot(stage ? readSpot(stage) : null); }
  function move(index: number) { setSpot(null); setVersionIndex(0); setOlderIndex(0); setRevising(false); takeLead("main"); setSelected(index); }
  function toggleCompare() { keepSpot(); takeLead("main"); setVersionIndex(0); setComparing(!compare); }
  function toggleLinked() {
    setLinked(!linked);
    if (linked) return;
    const source = stages.current[leadSide], target = stages.current[leadSide === "main" ? "old" : "main"];
    const next = source && readSpot(source);
    if (target && next) applySpot(target, next);
  }
  function pane(side: Side, file: PreviewDocument, label: string) {
    return <DocumentPane key={file.id} file={file} cache={cache} label={label} initialSpot={spot} className="flex-1"
      onReady={(stage) => { stages.current[side] = stage; if (stage && side !== leadRef.current) follow(leadRef.current); }}
      onMove={() => follow(side)}
      onStatus={(next) => setStatus((current) => ({ ...current, [side]: next }))}
      onLead={() => takeLead(side)} />;
  }

  const reason = active?.reason;
  const canReview = review && item && !review.locked;
  const saving = canReview && review.savingIndex === item.requirementIndex;
  const tabs = compare ? (older.length > 1 ? older : []) : versions;
  return <Dialog open={open} onOpenChange={(next) => { if (revisionPending) return; if (!next) setFullscreen(false); setOpen(next); }} onOpenChangeComplete={(next) => { if (!next) onClose(); }}>
    <DialogContent showCloseButton={false} animatePopup={false} finalFocus={() => trigger.isConnected ? trigger : false}
      className={cn("!flex flex-col gap-0 overflow-hidden p-0", fullscreen
        ? "!inset-0 !h-dvh !w-dvw !max-w-none !translate-x-0 !translate-y-0 !rounded-none"
        : "h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] sm:max-w-5xl xl:max-w-[90rem]")}>
      <DialogHeader className="min-w-0 px-4 pt-3 pb-2">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
            <DialogTitle className="min-w-0 truncate">{item ? `${item.requirementIndex + 1}. ${item.name}` : "Pratinjau Berkas"}</DialogTitle>
            {item && <ItemBadge status={item.review.status} />}
            <span className="min-w-0 truncate text-xs text-muted-foreground">{document.fileName}</span>
          </div>
          <a href={document.downloadUrl} className={buttonVariants({ variant: "outline", size: "sm", className: "shrink-0" })}><Download aria-hidden /> Unduh</a>
          <Button variant="ghost" size="icon-sm" aria-label="Tutup pratinjau" disabled={revisionPending} onClick={() => { setFullscreen(false); setOpen(false); }}><X aria-hidden /></Button>
        </div>
        <DialogDescription className="sr-only">Pratinjau {document.fileName}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 pb-2">
        {versions.length > 0 && <div className="flex min-w-0 flex-wrap items-center gap-2">
          {tabs.length > 0 && <div role="group" aria-label={compare ? "Pilih berkas lama untuk dibandingkan" : "Pilih berkas"} className="flex min-w-0 gap-1 overflow-x-auto rounded-lg bg-muted p-1">
            {tabs.map((option, index) => {
              const pressed = option === (compare ? oldVersion : active);
              return <button key={option.key} type="button" aria-pressed={pressed}
                onClick={() => { if (pressed) return; keepSpot(); if (compare) setOlderIndex(index); else setVersionIndex(index); }}
                className={cn("control-focus min-h-11 shrink-0 rounded-sm px-3 text-xs font-medium whitespace-nowrap transition-colors md:min-h-7", pressed ? "bg-surface text-foreground shadow-card" : "text-muted-foreground hover:text-foreground")}>{option.label}</button>;
            })}
          </div>}
          {wide && <Button type="button" variant="outline" size="sm" aria-pressed={compare} onClick={toggleCompare}><Columns2 aria-hidden /> {compare ? "Tampilkan satu berkas" : "Bandingkan"}</Button>}
        </div>}
        <div role="toolbar" aria-label="Kontrol pratinjau" className="ml-auto flex items-center gap-1 max-sm:w-full max-sm:justify-center">
          <ToolButton label="Perkecil" disabled={view.pages === 0 || view.zoom <= MIN_ZOOM} onClick={() => act((stage) => stage.zoomOut())}><Minus aria-hidden /></ToolButton>
          <WorkspaceTooltip label="Kembalikan ke ukuran awal" trigger={<Button type="button" variant="ghost" size="sm" className="w-16 tabular-nums" aria-label={`Ukuran ${Math.round(view.zoom * 100)}%. Kembalikan ke ukuran awal`} disabled={view.pages === 0} onClick={() => act((stage) => stage.fitAutomatic())}>{Math.round(view.zoom * 100)}%</Button>} />
          <ToolButton label="Perbesar" disabled={view.pages === 0 || view.zoom >= MAX_ZOOM} onClick={() => act((stage) => stage.zoomIn())}><Plus aria-hidden /></ToolButton>
          <ToolButton label="Paskan lebar" disabled={view.pages === 0} onClick={() => act((stage) => stage.fitWidth())}><MoveHorizontal aria-hidden /></ToolButton>
          <ToolButton label="Putar" disabled={view.pages === 0} onClick={() => act((stage) => stage.rotateViewBy(90))}><RotateCw aria-hidden /></ToolButton>
          {compare && <ToolButton label={linked ? "Gerakkan sendiri-sendiri" : "Gerakkan bersama"} aria-pressed={linked} onClick={toggleLinked}>{linked ? <Link2 aria-hidden /> : <Link2Off aria-hidden />}</ToolButton>}
          <ToolButton label={fullscreen ? "Keluar layar penuh" : "Layar penuh"} onClick={() => setFullscreen(!fullscreen)}>{fullscreen ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}</ToolButton>
        </div>
      </div>
      {reason && <p className="max-h-16 overflow-y-auto px-4 pb-3 text-[0.8125rem] leading-5 wrap-anywhere">
        <span className="font-semibold">{active.current ? "Yang diminta diperbaiki: " : "Alasan ditolak: "}</span>{reason}
        {active.rejectedAt && <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums"> · {formatWib(active.rejectedAt)}</span>}
      </p>}
      <div className={cn("relative flex min-h-0 flex-1", compare && "gap-1")}>
        {oldVersion && <figure className="flex min-w-0 flex-1 flex-col"><PaneCaption version={oldVersion} />{pane("old", oldVersion.document, `Pratinjau ${oldVersion.label.toLowerCase()}`)}</figure>}
        <figure className="flex min-w-0 flex-1 flex-col">{active && wide && <PaneCaption version={active} />}{pane("main", document, `Pratinjau ${document.fileName}`)}</figure>
        {view.pages > 1 && <span className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-zinc-900/80 px-3 py-1 text-xs text-white tabular-nums">Halaman {view.page + 1} dari {view.pages}</span>}
      </div>
      {(documents.length > 1 || canReview) && <div className="space-y-2 px-4 py-3">
        {canReview && revising && <ReviewPanel key={item.requirementIndex} applicationId={review.applicationId} item={item} locked={review.locked} onReviewed={review.onReviewed} onPending={setRevisionPending} onClose={() => setRevising(false)} />}
        {canReview && review.error && <p role="alert" className="text-xs text-destructive">{review.error}</p>}
        {!(canReview && revising) && <div className="flex flex-wrap items-center justify-between gap-2">
          {documents.length > 1 && <div className="flex items-center gap-2 max-sm:w-full max-sm:justify-between">
            <Button variant="outline" size="sm" disabled={selected === 0} onClick={() => move(selected - 1)}><ChevronLeft aria-hidden /> Sebelumnya</Button>
            <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums"><span className="max-sm:sr-only">Berkas </span>{selected + 1} dari {documents.length}</span>
            <Button variant="outline" size="sm" disabled={selected === documents.length - 1} onClick={() => move(selected + 1)}>Berikutnya <ChevronRight aria-hidden /></Button>
          </div>}
          {canReview && <div className="ml-auto flex gap-2 max-sm:w-full">
            <Button variant="outline" size="sm" className={cn("max-sm:flex-1", item.review.status === "ditolak" && "border-rejected-text/35 text-rejected-text hover:text-rejected-text")} aria-pressed={item.review.status === "ditolak"} disabled={Boolean(saving)} onClick={() => setRevising(true)}><AlertCircle aria-hidden /> Revisi</Button>
            <Button size="sm" className={cn("max-sm:flex-1", item.review.status === "disetujui" && "bg-emerald-700 text-white hover:bg-emerald-800")} aria-pressed={item.review.status === "disetujui"} pending={Boolean(saving)} disabled={Boolean(saving)} onClick={() => { if (item.review.status !== "disetujui") review.onApprove(item.requirementIndex); }}><Check aria-hidden /> Sesuai</Button>
          </div>}
        </div>}
      </div>}
    </DialogContent>
  </Dialog>;
}

function PaneCaption({ version }: { version: VersionOption }) {
  return <figcaption className="flex flex-wrap items-center gap-x-2 bg-muted px-4 py-2 text-xs">
    <span className="font-semibold">{version.label}</span>
    {version.document.uploadedAt && <span className="text-muted-foreground tabular-nums">Diunggah {formatWib(version.document.uploadedAt)}</span>}
  </figcaption>;
}

export { createFileCache, warmUpViewer } from "./document-viewer";
