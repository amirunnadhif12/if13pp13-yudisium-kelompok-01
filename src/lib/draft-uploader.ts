import {
  detectDocumentMimeFromBytes,
  normalizeDeclaredMimeType,
  requirementFieldKey,
  validateDocumentFileMeta,
  type RequirementSlot,
  type StudentDraftDocument,
} from "./student-applications";

const MAX_PARALLEL = 3;
const SPEED_WINDOW_MS = 5000;

/** `network` and `server` can be retried with the same file. `rejected` needs a different file. */
type FailureReason = "network" | "server" | "rejected";

export class UploadError extends Error {
  constructor(readonly reason: FailureReason | "throttled", message: string, readonly retryAfter = 0) {
    super(message);
  }
}

export interface UploadTask {
  file: File;
  phase: "queued" | "uploading" | "checking" | "failed";
  /** Share of the bytes already sent, 0 to 1. */
  progress: number;
  secondsLeft: number | null;
  failure: { reason: FailureReason; message: string } | null;
}

export interface UploadSnapshot {
  tasks: Readonly<Record<string, UploadTask>>;
  drafts: Readonly<Record<string, StudentDraftDocument>>;
  /** Files from this visit, by draft id, so previews need no download. */
  files: Readonly<Record<string, File>>;
  /** The server asked us to slow down. The queue continues by itself. */
  throttled: boolean;
}

export type SendDraft = (
  slotKey: string,
  file: File,
  options: { signal: AbortSignal; onProgress: (sent: number, total: number) => void }
) => Promise<StudentDraftDocument>;

export function isActive(task: UploadTask | undefined) {
  return Boolean(task && task.phase !== "failed");
}

function without<T>(record: Readonly<Record<string, T>>, key: string) {
  const copy = { ...record };
  delete copy[key];
  return copy;
}

const bySlot = (drafts: readonly StudentDraftDocument[]) =>
  Object.fromEntries(drafts.map((draft) => [requirementFieldKey(draft.unit, draft.requirementIndex), draft]));

/** Runs the server's checks first, so a wrong file fails at once instead of after the upload. */
async function inspectFile(file: File): Promise<string | null> {
  const metaError = validateDocumentFileMeta(file);
  if (metaError) return metaError;
  let head: Uint8Array;
  try {
    head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  } catch {
    return "Berkas tidak bisa dibaca. Mungkin sudah dipindah atau diubah. Pilih ulang berkasnya.";
  }
  const actual = detectDocumentMimeFromBytes(head);
  if (!actual) return "Isi file tidak valid atau bukan berkas PDF, JPG, atau PNG.";
  if (file.type.trim() && normalizeDeclaredMimeType(file.type) !== actual) {
    return "Isi file tidak sesuai dengan tipe berkas yang dipilih.";
  }
  return null;
}

/** Uploads one file per requirement. Each has its own progress, failure and retry. */
export class DraftUploader {
  private snapshot: UploadSnapshot;
  private listeners = new Set<() => void>();
  private running = new Map<string, AbortController>();
  private pause: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly send: SendDraft, drafts: readonly StudentDraftDocument[]) {
    this.snapshot = { tasks: {}, drafts: bySlot(drafts), files: {}, throttled: false };
  }

  getSnapshot = () => this.snapshot;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private update(patch: Partial<UploadSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  private setTask(key: string, patch: Partial<UploadTask>) {
    const task = this.snapshot.tasks[key];
    if (task) this.update({ tasks: { ...this.snapshot.tasks, [key]: { ...task, ...patch } } });
  }

  /** A saved draft stays in place until its replacement has been stored. */
  add(key: string, file: File) {
    this.abort(key);
    this.update({
      tasks: { ...this.snapshot.tasks, [key]: { file, phase: "queued", progress: 0, secondsLeft: null, failure: null } },
    });
    this.pump();
  }

  retry(key: string) {
    const task = this.snapshot.tasks[key];
    if (task?.phase === "failed" && task.failure?.reason !== "rejected") this.add(key, task.file);
  }

  retryFailed(reason?: FailureReason) {
    for (const [key, task] of Object.entries(this.snapshot.tasks)) {
      if (!reason || task.failure?.reason === reason) this.retry(key);
    }
  }

  cancel(key: string) {
    this.abort(key);
    this.update({ tasks: without(this.snapshot.tasks, key) });
    this.pump();
  }

  setDrafts(drafts: readonly StudentDraftDocument[]) {
    this.update({ drafts: bySlot(drafts) });
  }

  forgetDraft(key: string, draftId: string) {
    if (this.snapshot.drafts[key]?.id === draftId) this.update({ drafts: without(this.snapshot.drafts, key) });
  }

  stop() {
    clearTimeout(this.pause);
    this.running.forEach((controller) => controller.abort());
    this.running.clear();
    this.update({ tasks: {}, throttled: false });
  }

  private abort(key: string) {
    this.running.get(key)?.abort();
    this.running.delete(key);
  }

  private pump() {
    if (this.snapshot.throttled) return;
    for (const [key, task] of Object.entries(this.snapshot.tasks)) {
      if (this.running.size >= MAX_PARALLEL) return;
      if (task.phase === "queued" && !this.running.has(key)) void this.run(key, task.file);
    }
  }

  private async run(key: string, file: File) {
    const controller = new AbortController();
    this.running.set(key, controller);
    // Cancelling or replacing a file removes its controller, and late results are then ignored.
    const current = () => this.running.get(key) === controller;
    const samples: Array<{ at: number; sent: number }> = [];
    try {
      const problem = await inspectFile(file);
      if (problem) throw new UploadError("rejected", problem);
      if (!current()) return;
      this.setTask(key, { phase: "uploading" });
      const draft = await this.send(key, file, {
        signal: controller.signal,
        onProgress: (sent, total) => {
          if (!current()) return;
          const now = Date.now();
          samples.push({ at: now, sent });
          while (samples.length > 2 && now - samples[0].at > SPEED_WINDOW_MS) samples.shift();
          this.setTask(key, {
            phase: sent >= total ? "checking" : "uploading",
            progress: total > 0 ? Math.min(1, sent / total) : 0,
            secondsLeft: estimateSecondsLeft(samples, total),
          });
        },
      });
      if (!current()) return;
      this.running.delete(key);
      this.update({
        tasks: without(this.snapshot.tasks, key),
        drafts: { ...this.snapshot.drafts, [key]: draft },
        files: { ...this.snapshot.files, [draft.id]: file },
      });
    } catch (error) {
      if (!current()) return;
      this.running.delete(key);
      const reset = { progress: 0, secondsLeft: null };
      if (error instanceof UploadError && error.reason === "throttled") {
        this.setTask(key, { ...reset, phase: "queued" });
        this.waitThenContinue(error.retryAfter);
      } else {
        const known = error instanceof UploadError && error.reason !== "throttled";
        this.setTask(key, {
          ...reset, phase: "failed",
          failure: {
            reason: known ? error.reason as FailureReason : "server",
            message: known ? error.message : "Berkas gagal diunggah. Coba lagi.",
          },
        });
      }
    }
    this.pump();
  }

  private waitThenContinue(seconds: number) {
    clearTimeout(this.pause);
    this.update({ throttled: true });
    this.pause = setTimeout(() => {
      this.update({ throttled: false });
      this.pump();
    }, Math.max(1, seconds) * 1000);
  }
}

/** Uses recent speed only. Returns null until a full second of data exists, because the first bytes just fill a buffer. */
export function estimateSecondsLeft(samples: ReadonlyArray<{ at: number; sent: number }>, total: number): number | null {
  const first = samples[0];
  const last = samples.at(-1);
  if (!first || !last || last.at - first.at < 1000 || last.sent <= first.sent) return null;
  const perSecond = ((last.sent - first.sent) / (last.at - first.at)) * 1000;
  return Math.max(0, (total - last.sent) / perSecond);
}

export function formatSecondsLeft(seconds: number): string {
  if (seconds < 5) return "beberapa detik lagi";
  if (seconds < 55) return `sekitar ${Math.ceil(seconds / 5) * 5} detik lagi`;
  return `sekitar ${Math.max(1, Math.round(seconds / 60))} menit lagi`;
}

const words = (text: string) => text.toLocaleLowerCase("id").split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1);

/**
 * Suggests a requirement for each file from the words in its name. The student still confirms.
 * A file with no clear winner gets no suggestion, and no requirement is suggested twice.
 */
export function suggestSlots(
  fileNames: readonly string[],
  slots: ReadonlyArray<Pick<RequirementSlot, "key" | "name">>
): Array<string | null> {
  const pairs = fileNames.flatMap((fileName, file) => {
    const nameWords = words(fileName.replace(/\.[^.]+$/, ""));
    const scored = slots.map((slot) => {
      const slotWords = words(slot.name);
      const hits = slotWords.filter((word) => nameWords.includes(word)).length;
      return { file, key: slot.key, score: slotWords.length ? hits / slotWords.length : 0 };
    }).filter(({ score }) => score >= 0.5).sort((a, b) => b.score - a.score);
    return scored.length && scored[0].score !== scored[1]?.score ? [scored[0]] : [];
  }).sort((a, b) => b.score - a.score);
  const result: Array<string | null> = fileNames.map(() => null);
  const taken = new Set<string>();
  for (const { file, key } of pairs) {
    if (taken.has(key)) continue;
    taken.add(key);
    result[file] = key;
  }
  return result;
}
