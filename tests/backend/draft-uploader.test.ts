import assert from "node:assert/strict";
import test from "node:test";
import { DraftUploader, estimateSecondsLeft, formatSecondsLeft, suggestSlots, UploadError, type SendDraft } from "../../src/lib/draft-uploader";
import type { StudentDraftDocument } from "../../src/lib/student-applications";

const pdf = (name = "a.pdf") => new File(["%PDF-1.7 isi"], name, { type: "application/pdf" });
const draft = (key: string, id = key): StudentDraftDocument => ({
  id, unit: key.split(":")[0] as StudentDraftDocument["unit"], requirementIndex: Number(key.split(":")[1]), requirementName: "x",
  fileName: "a.pdf", mimeType: "application/pdf", sizeBytes: 12, uploadedAt: "2026-12-28T00:00:00.000Z",
});
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const keys = (count: number) => Array.from({ length: count }, (_, index) => `akademik:${index}`);

/** Records every request and leaves it open until the test answers. */
function harness(drafts: StudentDraftDocument[] = []) {
  const calls: Array<{ key: string; file: File; signal: AbortSignal; progress: (sent: number, total: number) => void; done: (id?: string) => void; fail: (error: Error) => void }> = [];
  const send: SendDraft = (key, file, { signal, onProgress }) => new Promise((resolve, reject) => {
    calls.push({ key, file, signal, progress: onProgress, done: (id) => resolve(draft(key, id)), fail: reject });
  });
  const uploader = new DraftUploader(send, drafts);
  return { calls, uploader, state: uploader.getSnapshot };
}

test("one failed file does not stop the other nine, and retry resends only that file", async () => {
  const { calls, uploader, state } = harness();
  for (const key of keys(10)) uploader.add(key, pdf(key + ".pdf"));
  await settle();
  assert.equal(calls.length, 3);
  calls[0].fail(new UploadError("network", "putus"));
  for (let index = 1; index < 10; index++) { await settle(); calls[index].done(); }
  await settle();
  assert.equal(Object.keys(state().drafts).length, 9);
  assert.equal(state().tasks["akademik:0"].phase, "failed");
  const { file } = state().tasks["akademik:0"];
  uploader.retry("akademik:0");
  await settle();
  assert.equal(calls.length, 11);
  assert.equal(calls[10].file, file);
  calls[10].done();
  await settle();
  assert.equal(Object.keys(state().drafts).length, 10);
  assert.deepEqual(state().tasks, {});
});

test("a rejected file is caught before any request and cannot be retried as is", async () => {
  const { calls, uploader, state } = harness();
  uploader.add("akademik:0", new File(["MZ"], "a.pdf", { type: "application/pdf" }));
  await settle();
  uploader.retryFailed();
  await settle();
  assert.equal(calls.length, 0);
  assert.equal(state().tasks["akademik:0"].failure?.reason, "rejected");
});

test("reconnecting retries disconnected files only", async () => {
  const { calls, uploader } = harness();
  uploader.add("akademik:0", pdf());
  uploader.add("akademik:1", pdf());
  await settle();
  calls[0].fail(new UploadError("network", "putus"));
  calls[1].fail(new UploadError("server", "gagal"));
  await settle();
  uploader.retryFailed("network");
  await settle();
  assert.deepEqual(calls.map((call) => call.key), ["akademik:0", "akademik:1", "akademik:0"]);
});

test("replacing or cancelling ignores the old request and keeps the stored draft", async () => {
  const { calls, uploader, state } = harness([draft("akademik:0", "lama")]);
  uploader.add("akademik:0", pdf());
  await settle();
  uploader.add("akademik:0", pdf("baru.pdf"));
  await settle();
  assert.equal(calls[0].signal.aborted, true);
  calls[0].done("basi");
  await settle();
  assert.equal(state().drafts["akademik:0"].id, "lama");
  uploader.cancel("akademik:0");
  calls[1].done("batal");
  await settle();
  assert.equal(state().drafts["akademik:0"].id, "lama");
  assert.deepEqual(state().tasks, {});
});

test("a throttled queue pauses, then continues by itself", async () => {
  const { calls, uploader, state } = harness();
  uploader.add("akademik:0", pdf());
  await settle();
  calls[0].fail(new UploadError("throttled", "", 1));
  await settle();
  assert.equal(state().throttled, true);
  assert.equal(state().tasks["akademik:0"].phase, "queued");
  await new Promise((resolve) => setTimeout(resolve, 1050));
  assert.equal(calls.length, 2);
  calls[1].progress(5, 10);
  assert.equal(state().tasks["akademik:0"].progress, 0.5);
  calls[1].progress(10, 10);
  assert.equal(state().tasks["akademik:0"].phase, "checking");
  uploader.stop();
});

test("time left needs a second of data and uses the measured speed", () => {
  assert.equal(estimateSecondsLeft([{ at: 0, sent: 0 }, { at: 500, sent: 50 }], 100), null);
  assert.equal(estimateSecondsLeft([{ at: 0, sent: 0 }, { at: 2000, sent: 20 }], 100), 8);
  assert.equal(estimateSecondsLeft([{ at: 0, sent: 20 }, { at: 2000, sent: 20 }], 100), null);
  assert.deepEqual([2, 12, 58, 130].map(formatSecondsLeft), ["beberapa detik lagi", "sekitar 15 detik lagi", "sekitar 1 menit lagi", "sekitar 2 menit lagi"]);
});

test("suggestSlots proposes only clear, unique matches", () => {
  const slots = [
    { key: "perpustakaan:0", name: "Surat Bebas Pustaka" }, { key: "keuangan:0", name: "Surat Bebas Keuangan" },
    { key: "akademik:0", name: "Transkrip Nilai" },
  ];
  assert.deepEqual(suggestSlots(["surat_bebas-pustaka.pdf", "TRANSKRIP nilai final.pdf", "surat bebas.pdf", "IMG_2031.jpg"], slots),
    ["perpustakaan:0", "akademik:0", null, null]);
  assert.deepEqual(suggestSlots(["transkrip.pdf", "transkrip nilai.pdf"], slots), [null, "akademik:0"]);
});
