"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, FileWarning, Minus, Plus, X, Maximize2, Minimize2, ChevronLeft, ChevronRight, History } from "lucide-react";
import Image from "next/image";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { Callout } from "./dashboard-alert";
import { reviewVerifierRequirement, VerifierRequestError, type VerifierRequirementReview, type UnitStatus } from "./verifier-applications-data";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { VerifierDetail } from "./verifier-applications-data";

const previewShimmer = "relative w-full overflow-hidden rounded-md bg-zinc-200/80 dark:bg-zinc-800/80 motion-safe:after:absolute motion-safe:after:inset-0 motion-safe:after:animate-[shimmer_1.4s_ease-in-out_infinite] motion-safe:after:bg-linear-to-r after:from-transparent after:via-white/75 after:to-transparent dark:after:via-white/15";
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
type VersionOption =
  | { key: string; kind: "current"; version: number; document: PreviewDocument; previousRejection: PreviousVersion }
  | { key: string; kind: "previous"; version: number; document: PreviewDocument; rejectionReason: string | null; rejectedAt: string | null; supersededAt: string };
function formatWib(value: string) {
  return `${versionDateTime.format(new Date(value))} WIB`;
}
function buildVersionOptions(item: PreviewItem | undefined): VersionOption[] {
  const previous = item?.previousVersions ?? [];
  if (!item?.document || previous.length === 0) return [];
  const currentVersion = item.document.version ?? previous[0].version + 1;
  return [
    { key: `current-${item.document.id}`, kind: "current", version: currentVersion, document: item.document, previousRejection: previous[0] },
    ...previous.map((version) => ({
      key: `prev-${version.id}`,
      kind: "previous" as const,
      version: version.version,
      document: version,
      rejectionReason: version.rejectionReason,
      rejectedAt: version.rejectedAt,
      supersededAt: version.supersededAt,
    })),
  ];
}
type ReviewProps = { applicationId: string; item: Item; locked: boolean; onReviewed: (result: VerifierRequirementReview) => void; onPending: (pending: boolean) => void; onClose: () => void };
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
  return <div className="space-y-3 border-t pt-3">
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

export default function VerifierDocumentPreview({ document: initialDocument, trigger, onClose, items }: {
  document: PreviewDocument; trigger: HTMLElement; onClose: () => void; items?: PreviewItem[];
}) {
  const documents = items?.filter((entry) => entry.document) ?? [];
  const [selected, setSelected] = useState(() => Math.max(0, documents.findIndex((entry) => entry.document?.id === initialDocument.id)));
  const [selectedVersion, setSelectedVersion] = useState(0);
  const item = documents[selected];
  const versionOptions = buildVersionOptions(item);
  const activeVersion = versionOptions[selectedVersion] ?? versionOptions[0];
  const document = activeVersion?.document ?? item?.document ?? initialDocument;
  const [open, setOpen] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; originX: number; originY: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ url: string } | { error: string }>();
  const [imageLoaded, setImageLoaded] = useState(false);
  const endpoint = document.previewUrl;
  const mimeType = document.mimeType;
  const imageRef = useCallback((element: HTMLImageElement | null) => { if (element?.complete && element.naturalWidth > 0) setImageLoaded(true); }, [setImageLoaded]);
  function fit() { setZoom(1); setPan({ x: 0, y: 0 }); }
  function changeZoom(value: number) { const next = Math.max(0.5, Math.min(4, value)); setZoom(next); if (next <= 1) setPan({ x: 0, y: 0 }); }
  function resetMedia() { setResult(undefined); setImageLoaded(false); fit(); }
  function move(index: number) { resetMedia(); setSelectedVersion(0); setSelected(index); }
  function selectVersion(index: number) { if (index === selectedVersion) return; resetMedia(); setSelectedVersion(index); }
  useEffect(() => {
    const element = stage.current;
    if (!element || !mimeType.startsWith("image/")) return;
    const wheel = (event: WheelEvent) => { if (event.ctrlKey || event.metaKey) { event.preventDefault(); setZoom((value) => { const next = Math.max(0.5, Math.min(4, value + (event.deltaY < 0 ? 0.25 : -0.25))); if (next <= 1) setPan({ x: 0, y: 0 }); return next; }); } };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [mimeType]);
  useEffect(() => {
    if (!fullscreen) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setFullscreen(false); } };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [fullscreen]);
  useEffect(() => {
    if (mimeType.startsWith("image/")) return;
    const controller = new AbortController(); let objectUrl: string | undefined;
    void fetch(endpoint, { cache: "no-store", signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error("Pratinjau gagal dimuat.");
      const blob = await response.blob(); if (blob.type !== mimeType) throw new Error("Format berkas tidak bisa ditampilkan.");
      if (!controller.signal.aborted) { objectUrl = URL.createObjectURL(blob); setResult({ url: objectUrl }); }
    }).catch((error: unknown) => { if (!controller.signal.aborted) setResult({ error: error instanceof Error ? error.message : "Pratinjau gagal dimuat." }); });
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [endpoint, mimeType, attempt]);
  return <Dialog open={open} onOpenChange={(next) => { if (!next) { setFullscreen(false); fit(); } setOpen(next); }} onOpenChangeComplete={(next) => { if (!next) onClose(); }}>
    <DialogContent showCloseButton={false} animatePopup={false} finalFocus={() => trigger.isConnected ? trigger : false} className={fullscreen ? "!fixed !inset-0 !top-0 !left-0 !right-0 !bottom-0 !m-0 !flex !h-dvh !w-dvw !max-h-none !max-w-none sm:!max-w-none !translate-x-0 !translate-y-0 !flex-col !gap-0 !rounded-none !border-0 !p-0" : "!flex h-[88dvh] max-h-[90dvh] w-[calc(100vw-2rem)] sm:max-w-5xl xl:max-w-6xl flex-col gap-0 p-0"}>
      <DialogHeader className="min-w-0 border-b p-3"><div className="flex min-w-0 items-center gap-2"><div className="flex min-w-0 flex-1 flex-wrap items-center gap-2"><DialogTitle className="min-w-0 truncate">{item ? `${item.requirementIndex + 1}. ${item.name}` : "Pratinjau berkas"}</DialogTitle>{item && <ItemBadge status={item.review.status} />}<span className="min-w-0 truncate text-xs text-muted-foreground">{document.fileName}</span></div><a href={document.downloadUrl} className={buttonVariants({ variant: "outline", size: "sm", className: "shrink-0" })}><Download aria-hidden /> Unduh</a><Button variant="ghost" size="icon-sm" aria-label="Tutup pratinjau" onClick={() => { fit(); setFullscreen(false); setOpen(false); }}><X aria-hidden /></Button></div><DialogDescription className="sr-only">Pratinjau {document.fileName}</DialogDescription></DialogHeader>
      {activeVersion && versionOptions.length > 1 && <div className="space-y-2 border-b bg-surface px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground"><History className="size-3.5" aria-hidden /> Versi berkas</span>
          <div role="tablist" aria-label="Pilih versi berkas" className="flex min-w-0 flex-1 gap-2 overflow-x-auto pb-1 sm:pb-0">
            {versionOptions.map((option, index) => {
              const active = option.key === activeVersion.key;
              return <button
                key={option.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectVersion(index)}
                className={cn(
                  "control-focus inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md border px-3 text-xs font-medium whitespace-nowrap transition-colors md:min-h-8",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-control-surface text-foreground hover:bg-secondary",
                )}
              >
                <span className="tabular-nums">v{option.version}</span>
                <span className={active ? "text-primary-foreground/85" : "text-muted-foreground"}>{option.kind === "current" ? "Terbaru" : "Lama"}</span>
              </button>;
            })}
          </div>
          {activeVersion.document.uploadedAt && <time dateTime={activeVersion.document.uploadedAt} className="hidden text-xs text-muted-foreground tabular-nums sm:inline">Diunggah {formatWib(activeVersion.document.uploadedAt)}</time>}
        </div>
        {activeVersion.kind === "current" && activeVersion.previousRejection.rejectionReason && (
          <Callout variant="warning" title={`Alasan penolakan sebelumnya (v${activeVersion.previousRejection.version})${activeVersion.previousRejection.rejectedAt ? ` · ${formatWib(activeVersion.previousRejection.rejectedAt)}` : ""}`}>
            <p className="whitespace-pre-wrap text-xs leading-5">{activeVersion.previousRejection.rejectionReason}</p>
          </Callout>
        )}
        {activeVersion.kind === "previous" && (
          <Callout variant="error" title={`Ditolak saat v${activeVersion.version}${activeVersion.rejectedAt ? ` · ${formatWib(activeVersion.rejectedAt)}` : ""}`}>
            <p className="whitespace-pre-wrap text-xs leading-5">{activeVersion.rejectionReason ?? "Versi ini sudah digantikan oleh berkas baru."}</p>
          </Callout>
        )}
      </div>}
      <div ref={stage} className="relative min-h-0 min-w-0 w-full flex-1 overflow-hidden border bg-zinc-100 dark:bg-zinc-950" onDoubleClick={() => { if (mimeType.startsWith("image/")) { if (zoom === 2) fit(); else changeZoom(2); } }} onPointerDown={(event) => { if (zoom > 1 && mimeType.startsWith("image/")) { event.currentTarget.setPointerCapture(event.pointerId); drag.current = { x: event.clientX, y: event.clientY, originX: pan.x, originY: pan.y }; setDragging(true); } }} onPointerMove={(event) => { if (drag.current) setPan({ x: drag.current.originX + event.clientX - drag.current.x, y: drag.current.originY + event.clientY - drag.current.y }); }} onPointerUp={() => { drag.current = null; setDragging(false); }} onPointerCancel={() => { drag.current = null; setDragging(false); }} style={{ cursor: zoom > 1 && mimeType.startsWith("image/") ? dragging ? "grabbing" : "grab" : undefined, touchAction: zoom > 1 ? "none" : undefined }}>
        {result && "error" in result ? <div role="alert" className="flex items-center gap-3 p-4"><FileWarning aria-hidden /><span>{result.error}</span><Button variant="outline" onClick={() => { setResult(undefined); setImageLoaded(false); setAttempt(attempt + 1); }}>Coba lagi</Button></div> : mimeType.startsWith("image/") ? <>{!imageLoaded && <div role="status" className="absolute inset-0"><span className="sr-only">Memuat pratinjau...</span><div aria-hidden="true" className={`${previewShimmer} h-full`} /></div>}<Image key={endpoint + attempt} ref={imageRef} unoptimized fill loading="eager" sizes="100vw" alt={document.fileName} src={endpoint} className="object-contain p-3" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }} onLoad={() => setImageLoaded(true)} onError={() => setResult({ error: "Gambar tidak bisa ditampilkan." })} /></> : result && "url" in result ? <iframe title={`Pratinjau ${document.fileName}`} src={result.url} className="block h-full w-full border-0" /> : <div role="status" className={`${previewShimmer} h-full`}><span className="sr-only">Memuat pratinjau...</span></div>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 p-3">{documents.length > 1 && <div className="flex w-full items-center justify-center gap-2 sm:w-auto"><Button variant="outline" size="sm" disabled={selected === 0} onClick={() => move(selected - 1)}><ChevronLeft aria-hidden /> Sebelumnya</Button><span className="text-xs tabular-nums">{selected + 1} / {documents.length}</span><Button variant="outline" size="sm" disabled={selected === documents.length - 1} onClick={() => move(selected + 1)}>Berikutnya <ChevronRight aria-hidden /></Button></div>}<div className="ml-auto flex items-center gap-1">{mimeType.startsWith("image/") && <><Button variant="outline" size="sm" aria-label="Perkecil" disabled={zoom <= 0.5} onClick={() => changeZoom(zoom - 0.25)}><Minus aria-hidden /></Button><Button variant="ghost" size="sm" onClick={fit}>{Math.round(zoom * 100)}%</Button><Button variant="outline" size="sm" aria-label="Perbesar" disabled={zoom >= 4} onClick={() => changeZoom(zoom + 0.25)}><Plus aria-hidden /></Button><Button variant="ghost" size="sm" onClick={fit}>Fit</Button></>}<Button variant="outline" size="sm" onClick={() => setFullscreen(!fullscreen)}>{fullscreen ? <><Minimize2 aria-hidden /> Keluar layar penuh</> : <><Maximize2 aria-hidden /> Layar penuh</>}</Button></div></div>
    </DialogContent>
  </Dialog>;
}
