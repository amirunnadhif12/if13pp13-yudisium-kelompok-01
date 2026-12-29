"use client";

import { CircleAlert, CircleCheck, Eye, Files, RotateCw, Trash2, Upload, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useId, useRef, useState, type ReactNode } from "react";
import { documentTypeLabel, DocumentThumbnail } from "@/components/dashboard/document-thumbnail";
import { useFileDrop, type DraggedFiles } from "@/components/dashboard/file-drop";
import { UndoRemoval, type PendingRemoval } from "@/components/dashboard/undo-removal";
import { WorkspaceButton as Button, WorkspaceCombobox } from "@/components/dashboard/workspace-controls";
import { VERIFIER_UNIT_LABELS } from "@/lib/auth-types";
import { formatSecondsLeft, suggestSlots, type UploadTask } from "@/lib/draft-uploader";
import {
  formatDocumentSize,
  STUDENT_DOCUMENT_ACCEPT,
  STUDENT_DOCUMENT_FORMAT_LABEL,
  type RequirementSlot,
  type StudentDocumentMimeType,
  type StudentDraftDocument,
} from "@/lib/student-applications";
import { cn } from "@/lib/utils";

const wibTime = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });

function guessMime(file: File): StudentDocumentMimeType | null {
  const name = file.name.toLowerCase();
  if (file.type === "application/pdf" || name.endsWith(".pdf")) return "application/pdf";
  if (file.type === "image/png" || name.endsWith(".png")) return "image/png";
  return file.type === "image/jpeg" || /\.jpe?g$/.test(name) ? "image/jpeg" : null;
}

const dropSurface = (dragging: boolean, hover: DraggedFiles | null) => cn(
  "transition-[border-color,box-shadow,background-color] duration-150 motion-reduce:transition-none",
  // The surface itself must stay the event target, because its content changes during the drag.
  dragging && "*:pointer-events-none",
  dragging && !hover && "border-dashed border-primary/60",
  hover && (hover.unsupported
    ? "border-rejected-text bg-rejected-surface/40 ring-4 ring-rejected-text/15"
    : "border-primary bg-primary/5 ring-4 ring-primary/20"),
);

const UNSUPPORTED = `Format ini tidak diterima. Gunakan ${STUDENT_DOCUMENT_FORMAT_LABEL}.`;

function Progress({ task, label }: { task: UploadTask; label: string }) {
  // 100% is reserved for a stored file, so the bar never claims more than the server has confirmed.
  const percent = Math.min(99, Math.floor(task.progress * 100));
  const checking = task.phase === "checking";
  return (
    <div className="space-y-1">
      <div role="progressbar" aria-label={`Unggahan ${label}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
        className="h-1.5 overflow-hidden rounded-full bg-secondary">
        <div className={cn("h-full origin-left rounded-full bg-primary transition-transform duration-200 motion-reduce:transition-none", checking && "motion-safe:animate-pulse")}
          style={{ transform: `scaleX(${percent / 100})` }} />
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        {task.phase === "queued" ? "Menunggu giliran"
          : checking ? "Terkirim. Server sedang memeriksa dan menyimpan berkas."
            : <>{percent}%{task.secondsLeft !== null && ` · ${formatSecondsLeft(task.secondsLeft)}`}</>}
      </p>
    </div>
  );
}

/** A deleted file leaves to the left and comes back from there. Both can turn around halfway. */
const swap = {
  initial: { opacity: 0, x: -12 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -12, pointerEvents: "none" },
  transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
} as const;

export function RequirementUploadRow({ slot, task, draft, draftFile, dragging, missing, disabled, removed, removeError, rejection, missingText = "Berkas ini belum diunggah.", onFiles, onRetry, onCancel, onRemove, onUndo, onPreview }: {
  slot: RequirementSlot;
  task: UploadTask | undefined;
  draft: StudentDraftDocument | undefined;
  draftFile: File | undefined;
  dragging: boolean;
  missing: boolean;
  disabled: boolean;
  /** Leaves in a few seconds. Until then it can be brought back. */
  removed: PendingRemoval | undefined;
  removeError: string | undefined;
  /** Why the previous file was rejected. Shown above the upload so both are read together. */
  rejection?: ReactNode;
  missingText?: string;
  onFiles: (key: string, files: File[]) => void;
  onRetry: (key: string) => void;
  onCancel: (key: string) => void;
  onRemove: (key: string) => void;
  onUndo: (key: string) => void;
  onPreview: (draft: StudentDraftDocument, trigger: HTMLElement) => void;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [lockedFile, setLockedFile] = useState<File>();
  const { hover, dropProps } = useFileDrop((files) => onFiles(slot.key, files), disabled);
  const failure = task?.failure;
  const working = Boolean(task && !failure);
  const shownFile = task?.file ?? draftFile;
  const markLocked = useCallback(() => setLockedFile(shownFile), [shownFile]);
  const mimeType = task ? guessMime(task.file) : draft?.mimeType ?? null;
  const pick = () => inputRef.current?.click();

  return (
    <li id={`syarat-${slot.key}`} {...dropProps} className={cn("relative scroll-mt-24 space-y-3 rounded-md border bg-surface p-3", dropSurface(dragging && !disabled, hover))}>
      <div className="min-w-0 space-y-1">
        <label htmlFor={inputId} className="block text-sm leading-5 font-medium wrap-anywhere">{slot.name}</label>
        <p className="text-sm leading-5 whitespace-pre-line text-muted-foreground wrap-anywhere">{slot.instructions}</p>
      </div>
      {rejection}
      <input ref={inputRef} id={inputId} type="file" accept={STUDENT_DOCUMENT_ACCEPT} disabled={disabled} tabIndex={-1} className="sr-only"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length > 0) onFiles(slot.key, files);
        }} />

      {hover ? (
        <p className={cn("flex min-h-16 items-center gap-2 text-sm font-medium", hover.unsupported ? "text-rejected-text" : "text-foreground")}>
          {hover.unsupported ? <CircleAlert className="size-4 shrink-0" aria-hidden /> : <Upload className="size-4 shrink-0" aria-hidden />}
          {hover.unsupported ? UNSUPPORTED
            : hover.count > 1 ? `Lepas untuk mencocokkan ${hover.count} berkas dengan persyaratannya`
              : draft || task ? "Lepas untuk mengganti berkas ini" : "Lepas untuk mengunggah ke persyaratan ini"}
        </p>
      ) : <AnimatePresence initial={false} mode="popLayout">{task || draft ? (
        <motion.div key="file" {...swap} className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <DocumentThumbnail file={shownFile} remoteUrl={draft && `/api/students/me/drafts/${encodeURIComponent(draft.id)}`} mimeType={mimeType} onLocked={markLocked} />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-sm leading-5 font-medium wrap-anywhere">{task?.file.name ?? draft?.fileName}</p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {mimeType ? documentTypeLabel(mimeType) : "Format tidak dikenal"} · {formatDocumentSize(task?.file.size ?? draft?.sizeBytes ?? 0)}
              </p>
              {failure ? (
                <p role="alert" className="flex items-start gap-2 text-sm leading-5 wrap-anywhere">
                  <CircleAlert className="h-5 w-4 shrink-0 text-rejected-text" aria-hidden />
                  <span>{failure.message}{draft && ` Berkas sebelumnya (${draft.fileName}) masih tersimpan.`}</span>
                </p>
              ) : task ? <Progress task={task} label={slot.name} /> : draft && (
                <p className="flex items-center gap-2 text-xs text-verified-text tabular-nums">
                  <CircleCheck className="size-3.5 shrink-0" aria-hidden />
                  Tersimpan {wibTime.format(new Date(draft.uploadedAt))} WIB
                </p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {failure && failure.reason !== "rejected" && <Button small disabled={disabled} onClick={() => onRetry(slot.key)}><RotateCw aria-hidden />Coba lagi</Button>}
            {failure && <Button small variant={failure.reason === "rejected" ? "default" : "outline"} disabled={disabled} onClick={pick}><Upload aria-hidden />Pilih berkas lain</Button>}
            {task && task.phase !== "checking" && (
              <Button small variant="ghost" disabled={disabled} aria-label={`Batalkan unggahan ${slot.name}`} onClick={() => onCancel(slot.key)}><X aria-hidden />Batal</Button>
            )}
            {!task && draft && <>
              <Button small variant="outline" aria-label={`Lihat berkas ${slot.name}`} onClick={(event) => onPreview(draft, event.currentTarget)}><Eye aria-hidden />Lihat</Button>
              <Button small variant="outline" disabled={disabled} aria-label={`Ganti berkas ${slot.name}`} onClick={pick}><Upload aria-hidden />Ganti</Button>
              <Button small variant="ghost" disabled={disabled} aria-label={`Hapus berkas ${slot.name}`} onClick={() => onRemove(slot.key)}><Trash2 aria-hidden /></Button>
            </>}
          </div>
        </motion.div>
      ) : (
        <motion.div key="empty" {...swap} className={cn("flex min-h-16 flex-wrap items-center gap-x-3 gap-y-2 rounded-sm border border-dashed border-[color:var(--drop-border)] px-3 py-2", dragging && "border-transparent", missing && "border-rejected-text")}>
          <Button small variant="secondary" disabled={disabled} aria-label={`Pilih berkas ${slot.name}`} onClick={pick}><Upload aria-hidden />Pilih berkas</Button>
          <span className={cn("text-sm text-muted-foreground", !dragging && "pointer-coarse:hidden")}>
            {dragging ? "Seret ke sini untuk mengunggah" : "atau seret berkas ke sini"}
          </span>
          {removed && <UndoRemoval key={removed.until} removal={removed} disabled={disabled} onUndo={() => onUndo(slot.key)} />}
          {missing && <span className="flex w-full items-center gap-2 text-sm text-rejected-text"><CircleAlert className="size-4 shrink-0" aria-hidden />{missingText}</span>}
        </motion.div>
      )}</AnimatePresence>}

      {lockedFile && lockedFile === shownFile && !working && !failure && (
        <p role="status" className="flex items-start gap-2 text-sm leading-5">
          <CircleAlert className="h-5 w-4 shrink-0 text-revision-text" aria-hidden />
          PDF ini memakai kata sandi, jadi Verifikator tidak bisa membukanya. Ganti dengan versi tanpa kata sandi.
        </p>
      )}
      {removeError && <p role="alert" className="text-sm text-rejected-text">{removeError}</p>}
    </li>
  );
}

export interface UnplacedFile { id: number; file: File; slotKey: string }

export function placeFiles(files: File[], slots: RequirementSlot[], filled: (key: string) => boolean, nextId: () => number): UnplacedFile[] {
  // Empty requirements only: a suggestion must never replace a file that is already stored.
  const suggestions = suggestSlots(files.map((file) => file.name), slots.filter((slot) => !filled(slot.key)));
  return files.map((file, index) => ({ id: nextId(), file, slotKey: suggestions[index] ?? "" }));
}

/** Entry point for several files. Nothing uploads until the student has checked which file belongs where. */
export function BulkUpload({ slots, unplaced, dragging, disabled, filledKeys, onFiles, onAssign, onDiscard, onUpload }: {
  slots: RequirementSlot[];
  unplaced: UnplacedFile[];
  dragging: boolean;
  disabled: boolean;
  filledKeys: ReadonlySet<string>;
  onFiles: (files: File[]) => void;
  onAssign: (id: number, slotKey: string) => void;
  onDiscard: (id: number | null) => void;
  onUpload: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { hover, dropProps } = useFileDrop(onFiles, disabled);
  const chosen = unplaced.map((item) => item.slotKey).filter(Boolean);
  const duplicate = (key: string) => key !== "" && chosen.filter((item) => item === key).length > 1;
  const ready = chosen.length > 0 && !chosen.some(duplicate);
  const empty = slots.filter((slot) => !filledKeys.has(slot.key)).length;
  // Stands out only while it saves work: several requirements are empty and no picked files are waiting below.
  const inviting = empty > 1 && unplaced.length === 0;
  const options = slots.map((slot) => ({
    value: slot.key, label: slot.name,
    detail: `${VERIFIER_UNIT_LABELS[slot.unit]}${filledKeys.has(slot.key) ? " · sudah ada berkas" : ""}`,
  }));

  return (
    <div className="space-y-3">
      <div {...dropProps} data-inviting={inviting || undefined}
        className={cn("flex flex-col gap-4 rounded-lg border border-dashed p-4 sm:flex-row sm:items-center",
          inviting ? "border-callout-info/70 bg-callout-info/10" : "border-[color:var(--drop-border)]", dropSurface(dragging && !disabled, hover))}>
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span aria-hidden className={cn("grid size-10 shrink-0 place-items-center rounded-md", inviting ? "bg-callout-info text-surface" : "bg-secondary text-muted-foreground")}>
            <Files className="size-5" />
          </span>
          <div className="min-w-0 space-y-1">
            <p className={cn("font-semibold", hover?.unsupported && "text-rejected-text")} aria-live="polite">
              {hover?.unsupported ? UNSUPPORTED
                : hover ? hover.count > 0 ? `Lepas ${hover.count} berkas di sini` : "Lepas berkas di sini"
                  : dragging ? "Seret ke sini untuk beberapa berkas, atau langsung ke persyaratannya"
                    : "Unggah Beberapa Berkas Sekaligus"}
            </p>
            <p className="text-sm text-pretty text-muted-foreground">
              Pilih <span className="pointer-coarse:hidden">atau seret </span>semuanya<span className="pointer-coarse:hidden"> ke sini</span>.{" "}
              {inviting ? `Kami cocokkan dengan ${empty} persyaratan yang kosong, lalu Anda periksa sebelum diunggah.`
                : "Anda bisa memeriksa pasangannya sebelum diunggah."}
            </p>
          </div>
        </div>
        <input ref={inputRef} type="file" multiple accept={STUDENT_DOCUMENT_ACCEPT} disabled={disabled} tabIndex={-1} aria-label="Pilih beberapa berkas" className="sr-only"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            if (files.length > 0) onFiles(files);
          }} />
        <Button variant={inviting ? "default" : "outline"} disabled={disabled} className={cn("shrink-0", hover && "invisible")}
          onClick={() => inputRef.current?.click()}><Upload aria-hidden />Pilih beberapa berkas</Button>
      </div>

      {unplaced.length > 0 && (
        <section aria-labelledby="unplaced-heading" className="space-y-3 rounded-lg border bg-surface p-3">
          <div>
            <h3 id="unplaced-heading" tabIndex={-1} className="text-sm font-semibold outline-none">Cocokkan {unplaced.length} berkas dengan persyaratannya</h3>
            <p className="text-sm text-muted-foreground">Pilihan awal ditebak dari nama berkas. Periksa dulu sebelum mengunggah.</p>
          </div>
          <ul className="divide-y" role="list">
            {unplaced.map((item) => (
              <li key={item.id} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center">
                <div className="flex min-w-0 items-center gap-3">
                  <DocumentThumbnail file={item.file} mimeType={guessMime(item.file)} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium wrap-anywhere">{item.file.name}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">{formatDocumentSize(item.file.size)}</p>
                  </div>
                </div>
                <div className="min-w-0 space-y-1">
                  <WorkspaceCombobox id={`tempat-${item.id}`} label={`Pilih persyaratan untuk ${item.file.name}`} options={options} value={item.slotKey}
                    disabled={disabled} onChange={(key) => onAssign(item.id, key)} />
                  {duplicate(item.slotKey) ? <p role="alert" className="text-xs text-rejected-text">Persyaratan ini dipilih untuk lebih dari satu berkas.</p>
                    : filledKeys.has(item.slotKey) && <p className="text-xs text-muted-foreground">Berkas yang sudah ada akan diganti.</p>}
                </div>
                <Button small variant="ghost" className="justify-self-start" aria-label={`Singkirkan ${item.file.name}`} onClick={() => onDiscard(item.id)}><X aria-hidden /></Button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => onDiscard(null)}>Batalkan semua</Button>
            <Button disabled={disabled || !ready} onClick={onUpload}><Upload aria-hidden />Unggah {chosen.length > 0 && `${chosen.length} `}berkas</Button>
          </div>
        </section>
      )}
    </div>
  );
}
