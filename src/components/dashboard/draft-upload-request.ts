import { UploadError, type SendDraft } from "@/lib/draft-uploader";
import type { StudentDraftDocument } from "@/lib/student-applications";

const STALLED_MS = 20_000;
const RESPONSE_MS = 30_000;
const DISCONNECTED = "Koneksi terputus, jadi berkas ini belum terunggah. Anda tidak perlu memilihnya lagi.";

/** XMLHttpRequest, because fetch does not report upload progress. */
export function createDraftSender(periodId: string, onStatus: (status: number) => void): SendDraft {
  return (slotKey, file, { signal, onProgress }) => new Promise<StudentDraftDocument>((resolve, reject) => {
    const request = new XMLHttpRequest();
    let timer: ReturnType<typeof setTimeout>;
    // A dead connection often gives no error event, so silence counts as a disconnect.
    const watch = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        request.abort();
        reject(new UploadError("network", DISCONNECTED));
      }, ms);
    };
    const stop = () => { clearTimeout(timer); request.abort(); };
    signal.addEventListener("abort", stop, { once: true });
    request.onloadend = () => { clearTimeout(timer); signal.removeEventListener("abort", stop); };

    request.upload.onprogress = (event) => {
      watch(STALLED_MS);
      if (event.lengthComputable) onProgress(event.loaded, event.total);
    };
    request.upload.onload = () => watch(RESPONSE_MS);
    request.onabort = () => reject(new UploadError("network", DISCONNECTED));
    request.onerror = () => {
      // Browsers also report a file that changed on disk as a network error.
      file.slice(0, 1).arrayBuffer().then(
        () => reject(new UploadError("network", DISCONNECTED)),
        () => reject(new UploadError("rejected", "Berkas berubah atau dipindah sejak dipilih. Pilih ulang berkasnya.")),
      );
    };
    request.onload = () => {
      const body = request.response as {
        data?: StudentDraftDocument;
        error?: { message?: string; fields?: Array<{ message: string }> };
      } | null;
      if (request.status === 200 && body?.data) return resolve(body.data);
      onStatus(request.status);
      const message = body?.error?.fields?.[0]?.message ?? body?.error?.message;
      if (request.status === 429) {
        return reject(new UploadError("throttled", "", Number(request.getResponseHeader("Retry-After")) || 5));
      }
      if (request.status === 422) return reject(new UploadError("rejected", message ?? "Berkas ditolak."));
      reject(new UploadError("server", message ?? "Server gagal menyimpan berkas. Coba lagi."));
    };

    const body = new FormData();
    body.set("periodId", periodId);
    body.set("slot", slotKey);
    body.set("file", file, file.name);
    request.open("PUT", "/api/students/me/drafts");
    request.responseType = "json";
    request.send(body);
    watch(STALLED_MS);
  });
}
