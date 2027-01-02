"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DashboardAlert } from "@/components/dashboard/dashboard-alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { requestVerifier, verifierApplicationsEndpoint, VerifierRequestError, type VerifierDecision, type VerifierDetail } from "./verifier-applications-data";

export type DecisionChoice = "disetujui" | "ditolak";
const reasons = ["Scan tidak terbaca", "Dokumen belum ditandatangani", "Salah unggah berkas", "Belum lengkap"];

export function DecisionDialog({ unitLabel, choice, snapshot, data, refreshing, refreshFailed, trigger, onClose, onRefresh, onSaved, onAccessError }: {
  unitLabel: string;
  choice: DecisionChoice; snapshot: VerifierDetail; data?: VerifierDetail;
  refreshing: boolean; refreshFailed: boolean; trigger: HTMLElement;
  onClose: () => void; onRefresh: () => void; onSaved: (decision: VerifierDecision) => void;
  onAccessError: (error: VerifierRequestError) => void;
}) {
  const [open, setOpen] = useState(true);
  const [isSubmitting, setSubmitting] = useState(false);
  const [reason, setReason] = useState(() => choice === "ditolak"
    ? snapshot.checklist.filter((item) => item.review.status === "ditolak")
      .map((item) => `${item.name}: ${item.review.reason ?? ""}`).join("\n")
    : "");
  const [serverReason, setServerReason] = useState("");
  const [showValidation, setShowValidation] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [needsReview, setNeedsReview] = useState(false);
  const request = useRef<AbortController | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const reject = choice === "ditolak";
  const effective = data ?? snapshot;
  const correction = effective.application.unitStatus !== "menunggu";
  const short = effective.checklist.filter((item) => item.document).length;
  const missing = short < effective.checklist.length;
  const trimmed = reason.trim();
  const allowed = Boolean(data && (reject ? data.capabilities.canReject : data.capabilities.canApprove));
  const validation = reject && !trimmed ? "Alasan penolakan wajib diisi." : trimmed.length > 500 ? "Ringkas alasan atau catatan hingga 500 karakter." : "";
  const fieldError = serverReason || (showValidation || (reject && !trimmed) ? validation : "");
  const label = correction ? (reject ? "Ubah ke Ditolak" : "Ubah ke Disetujui") : (reject ? "Tolak" : "Setujui");
  const requirements = [...new Set(effective.checklist.map(({ name }) => name.trim().replace(/\s+/g, " ")).filter(Boolean))];

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (serverReason && !isSubmitting) textarea.current?.focus();
  }, [serverReason, isSubmitting]);

  function edit(value: string) {
    setReason(value);
    setServerReason("");
  }

  function toggleRequirement(prefix: string, checked: boolean) {
    const lines = reason.split("\n");
    const hasPrefix = (line: string) => line.trimStart().startsWith(prefix);
    if (checked) {
      if (!lines.some(hasPrefix)) edit(`${trimmed ? reason.trimEnd() + "\n" : ""}${prefix} `);
    } else {
      edit(lines.flatMap((line) => {
        if (!hasPrefix(line)) return [line];
        const text = line.trimStart().slice(prefix.length).trimStart();
        return text ? [text] : [];
      }).join("\n"));
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current || !allowed || refreshing || refreshFailed || !open) return;
    setShowValidation(true);
    if (validation || serverReason) { textarea.current?.focus(); return; }
    const controller = new AbortController();
    request.current = controller;
    setSubmitting(true);
    setFeedback("");
    try {
      const result = await requestVerifier<VerifierDecision>(`${verifierApplicationsEndpoint}/decision`, controller.signal,
        { applicationId: snapshot.application.applicationId, decision: choice, reason: trimmed || null });
      if (controller.signal.aborted) return;
      setOpen(false);
      onSaved(result);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof VerifierRequestError && [401, 403, 404].includes(error.status)) {
        setOpen(false);
        onAccessError(error);
      } else if (error instanceof VerifierRequestError && error.status === 422) {
        if (error.reason) {
          setServerReason(error.reason);
        } else setFeedback(error.message);
      } else {
        const conflict = error instanceof VerifierRequestError && error.status === 409;
        setFeedback(conflict ? "Pengajuan sudah berubah. Periksa status terbaru." : "Hasil penyimpanan belum dapat dipastikan. Periksa status terbaru.");
        setNeedsReview(true);
        onRefresh();
      }
    } finally {
      if (!controller.signal.aborted) { request.current = null; setSubmitting(false); }
    }
  }

  return <Dialog open={open} onOpenChange={(next) => { if (next || !request.current) setOpen(next); }}
    onOpenChangeComplete={(next) => { if (!next) onClose(); }}>
    <DialogContent showCloseButton={false} animatePopup={false}
      initialFocus={() => reject ? textarea.current : missing ? cancel.current : confirm.current}
      finalFocus={() => trigger.isConnected && !trigger.matches(":disabled") ? trigger : document.getElementById("verifier-detail-status")}
      overlayClassName="bg-black/35 duration-150 ease-out supports-backdrop-filter:backdrop-blur-none motion-reduce:animate-none"
      className="max-h-[calc(100dvh-2rem)] overflow-y-auto [scrollbar-gutter:stable] bg-surface data-open:animate-none data-closed:animate-none sm:max-w-lg">
      <DialogHeader className="pr-12">
        <DialogTitle className="text-base wrap-anywhere">{label} · {snapshot.student.name}</DialogTitle>
        {!reject && <p className="flex flex-wrap gap-x-2 text-xs text-muted-foreground tabular-nums">
          {effective.student.nim && <><span className="font-mono">{effective.student.nim}</span><span aria-hidden>·</span></>}
          {effective.student.studyProgramCode && <><span className="font-mono">{effective.student.studyProgramCode}</span><span aria-hidden>·</span></>}
          <span>{short}/{effective.checklist.length} berkas</span>
        </p>}
        <DialogDescription>Keputusan dicatat untuk {unitLabel}.</DialogDescription>
      </DialogHeader>
      <Button type="button" variant="ghost" size="icon-sm" className="absolute top-2 right-2 min-h-11 min-w-11" disabled={isSubmitting}
        aria-label="Tutup konfirmasi" onClick={() => { if (!request.current) setOpen(false); }}><X aria-hidden /></Button>
      <form className="space-y-3" onSubmit={submit} noValidate>
        {correction && <DashboardAlert variant="info">Saat ini: {effective.application.unitStatus === "ditolak" ? "Ditolak" : "Disetujui"}{effective.application.decidedByName && ` oleh ${effective.application.decidedByName}`}</DashboardAlert>}
        {!reject && missing && <DashboardAlert variant="warning" role="alert">Baru {short} dari {effective.checklist.length} berkas terunggah.</DashboardAlert>}
        {feedback && <DashboardAlert variant="error">{feedback}</DashboardAlert>}
        {needsReview && refreshFailed && <Button type="button" variant="outline" onClick={onRefresh}>Coba lagi</Button>}
        {needsReview && !refreshing && data && !allowed && <p className="text-sm text-muted-foreground">
          {data.capabilities.lockReason === "stopped" ? "Pengajuan ini sudah dihentikan, jadi keputusan tidak bisa disimpan." : data.capabilities.lockReason === "completed" ? "Pengajuan sudah selesai." : "Keputusan ini sudah tercatat."}
        </p>}
        <div className="space-y-2">
          <Label htmlFor="verifier-decision-reason">{reject ? "Alasan penolakan (wajib)" : "Catatan (opsional)"}</Label>
          {reject && <div className="grid grid-cols-2 gap-2 pb-1 sm:flex sm:flex-wrap" aria-label="Alasan cepat">
            {reasons.map((item) => <Button type="button" key={item} size="xs" variant="outline" className="min-h-11 md:min-h-8"
              disabled={isSubmitting || reason.split(";").some((part) => part.trim() === item)}
              onClick={() => {
                const existing = reason.trimEnd();
                edit(existing.trim() ? `${existing}${existing.endsWith(";") ? " " : "; "}${item}` : item);
                textarea.current?.focus();
              }}>{item}</Button>)}
          </div>}
          {reject && requirements.length > 0 && <details className="rounded-md border border-hairline px-3 py-2">
            <summary className="control-focus cursor-pointer rounded-sm text-sm font-medium">Pilih persyaratan terkait</summary>
            <div className="mt-2 space-y-1 border-t border-hairline pt-2">
              {requirements.map((name) => {
                const prefix = `${name}:`;
                return <label key={name} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm md:min-h-8">
                  <input type="checkbox" className="size-4 shrink-0 accent-primary" disabled={isSubmitting}
                    checked={reason.split("\n").some((line) => line.trimStart().startsWith(prefix))}
                    onChange={(event) => toggleRequirement(prefix, event.target.checked)} />
                  <span className="wrap-anywhere">{name}</span>
                </label>;
              })}
            </div>
          </details>}
          <Textarea ref={textarea} id="verifier-decision-reason" rows={4} value={reason} required={reject} disabled={isSubmitting}
            className="border-hairline bg-control-surface focus-visible:border-control-focus focus-visible:ring-control-focus/35 "
            aria-invalid={Boolean(fieldError)} aria-describedby={fieldError ? "verifier-reason-count verifier-reason-error" : "verifier-reason-count"}
            onChange={(event) => edit(event.target.value)} />
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <div>
              {fieldError && <p id="verifier-reason-error" role="alert" className="text-destructive">{fieldError}</p>}
              {reason.length > 500 && !fieldError && <p className="text-revision-text">
                {trimmed.length <= 500 ? "Spasi di awal dan akhir tidak ikut dikirim." : "Teks melebihi 500 karakter."}
              </p>}
            </div>
            <span id="verifier-reason-count" className={cn("ml-auto shrink-0 tabular-nums", reason.length > 500 ? "text-revision-text" : "text-muted-foreground")}>{reason.length}/500</span>
          </div>
        </div>
        <DialogFooter className="flex-row flex-wrap justify-end">
          <Button ref={cancel} type="button" variant="outline" className="min-h-11" disabled={isSubmitting} onClick={() => { if (!request.current) setOpen(false); }}>Batal</Button>
          <Button ref={confirm} type="submit" variant={correction || reject ? "outline" : "default"}
            className={cn("min-h-11", reject && "border-rejected-text/40 text-rejected-text hover:text-rejected-text")}
            pending={isSubmitting} disabled={!allowed || refreshing || refreshFailed || !open}>{isSubmitting ? "Menyimpan…" : label}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
