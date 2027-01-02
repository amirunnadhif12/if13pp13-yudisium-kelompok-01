"use client";

import { useRef, useState } from "react";
import { DashboardAlert } from "@/components/dashboard/dashboard-alert";
import { Textarea } from "@/components/ui/textarea";
import { STOP_REASON_MAX, type AdminApplicationListItem, type StopApplicationsResult } from "@/lib/admin-applications";
import { ApplicationActionDialog, CHANGED_APPLICATION, postApplicationAction } from "./application-action-dialog";

export type StopTarget = Pick<
  AdminApplicationListItem,
  "id" | "studentName" | "periodName" | "approvedCount" | "totalUnits" | "updatedAt"
>;

/** Students read these in the email and on their own page. */
const reasons = [
  "Atas permintaan mahasiswa",
  "Salah memilih periode",
  "Perbaikan tidak dikirim sampai periode berakhir",
];
const OTHER = "Lainnya";

export function StopApplicationDialog({ targets, returnFocus, onClose, onDone, onRefresh, onAccessLost }: {
  targets: StopTarget[];
  /** Where the focus goes when the dialog closes. `done` tells whether something was stopped. */
  returnFocus: (done: boolean) => HTMLElement | null;
  onClose: () => void;
  onDone: (result: StopApplicationsResult) => void;
  /** Loads the newest data of the targets. Empty when that fails. */
  onRefresh: () => Promise<StopTarget[]>;
  onAccessLost: () => Promise<void>;
}) {
  const [current, setCurrent] = useState(targets);
  const [choice, setChoice] = useState("");
  const [other, setOther] = useState("");
  const [problem, setProblem] = useState("");
  const group = useRef<HTMLFieldSetElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  const single = current.length === 1 ? current[0] : undefined;
  const complete = single && single.approvedCount === single.totalUnits;

  async function stop() {
    const reason = choice === OTHER ? other.trim() : choice;
    if (!reason) {
      setProblem(choice ? "Tulis alasannya dulu." : "Pilih alasannya dulu.");
      // After the form is enabled again.
      requestAnimationFrame(() => requestAnimationFrame(() => (choice ? textarea.current : group.current?.querySelector("input"))?.focus()));
      return "";
    }
    const response = await postApplicationAction<StopApplicationsResult>("stop", {
      applications: current.map(({ id, updatedAt }) => ({ applicationId: id, expectedUpdatedAt: updatedAt })),
      reason,
    });
    if (response.status === "access-lost") return void onAccessLost();
    if (response.status === "failed") return response.message;
    if (single) {
      const skipped = response.data.skipped[0]?.reason;
      if (skipped === "not_found") return "Pengajuan ini sudah tidak ada. Tutup, lalu muat ulang daftar.";
      if (skipped === "changed") {
        const latest = await onRefresh();
        if (latest.length === 0) return "Pengajuan berubah sejak dibuka, tetapi kondisi terbarunya gagal dimuat. Tekan lagi untuk mencoba.";
        setCurrent(latest);
        return CHANGED_APPLICATION;
      }
    }
    done.current = true;
    onDone(response.data);
  }

  return (
    <ApplicationActionDialog
      title={single ? `Hentikan Pengajuan ${single.studentName}?` : `Hentikan ${current.length} Pengajuan?`}
      description={single
        ? `${single.periodName} · ${single.approvedCount} dari ${single.totalUnits} unit sudah menyetujui`
        : "Alasan yang sama dikirim ke semua mahasiswa di bawah ini."}
      cancelLabel="Jangan hentikan"
      submitLabel="Hentikan pengajuan"
      pendingLabel="Menghentikan…"
      returnFocus={() => returnFocus(done.current)}
      onSubmit={stop}
      onClose={onClose}
    >
      {complete && (
        <DashboardAlert variant="warning">
          Semua unit sudah menyetujui pengajuan ini. Jika dihentikan, mahasiswa harus mengulang dari awal di pengajuan baru.
        </DashboardAlert>
      )}
      {!single && (
        <ul tabIndex={0} aria-label="Pengajuan yang akan dihentikan" className="control-focus max-h-40 space-y-2 overflow-y-auto overscroll-contain rounded-md bg-secondary p-3 text-sm leading-5">
          {current.map((target) => (
            <li key={target.id} className="wrap-anywhere">
              <span className="font-medium">{target.studentName}</span>
              <span className="block text-xs leading-4 text-muted-foreground">{target.periodName}</span>
            </li>
          ))}
        </ul>
      )}
      <ul className="list-disc space-y-1 pl-5 text-sm leading-5 wrap-anywhere">
        <li>Hilang dari antrean semua unit</li>
        <li>Berkas dan riwayat tetap tersimpan</li>
        <li>{single ? single.studentName : "Mahasiswa"} bisa membuat pengajuan baru di periode lain</li>
      </ul>
      <fieldset ref={group} className="min-w-0" aria-describedby={problem && !choice ? "stop-reason-error" : undefined}>
        <legend className="mb-1 text-sm leading-5 font-medium">Alasan (wajib, dikirim ke mahasiswa)</legend>
        {[...reasons, OTHER].map((reason) => (
          <label key={reason} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm leading-5 md:min-h-9">
            <input type="radio" name="stop-reason" value={reason} required checked={choice === reason}
              className="control-focus size-4 shrink-0 accent-primary-fill"
              onChange={() => { setChoice(reason); setProblem(""); }} />
            {reason}
          </label>
        ))}
        {choice === OTHER && (
          <div className="mt-1 space-y-1 pl-7">
            <Textarea ref={textarea} aria-label="Tulis alasannya" placeholder="Tulis alasannya" rows={3} required maxLength={STOP_REASON_MAX}
              className="bg-control-surface max-h-40" value={other} aria-invalid={Boolean(problem)}
              aria-describedby={problem ? "stop-reason-count stop-reason-error" : "stop-reason-count"}
              onChange={(event) => { setOther(event.target.value); setProblem(""); }} />
            <p id="stop-reason-count" className="text-right text-xs leading-4 text-muted-foreground tabular-nums">{other.length}/{STOP_REASON_MAX}</p>
          </div>
        )}
        {problem && <p id="stop-reason-error" role="alert" className="text-sm leading-5 text-destructive">{problem}</p>}
      </fieldset>
    </ApplicationActionDialog>
  );
}
