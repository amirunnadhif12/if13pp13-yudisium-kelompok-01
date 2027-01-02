"use client";

import { useRef } from "react";
import type { AdminApplicationDetail } from "@/lib/admin-applications";
import { ApplicationActionDialog, CHANGED_APPLICATION, postApplicationAction } from "./application-action-dialog";

export function ReactivateApplicationDialog({ application, returnFocus, onClose, onDone, onRefresh, onAccessLost }: {
  /** Must be the newest data, because it also carries the time the server compares with. */
  application: Pick<AdminApplicationDetail, "id" | "studentName" | "periodName" | "updatedAt">;
  returnFocus: (done: boolean) => HTMLElement | null;
  onClose: () => void;
  onDone: (detail: AdminApplicationDetail) => void;
  onRefresh: () => Promise<unknown>;
  onAccessLost: () => Promise<void>;
}) {
  const done = useRef(false);

  async function reactivate() {
    const response = await postApplicationAction<AdminApplicationDetail>("reactivate", {
      applicationId: application.id,
      expectedUpdatedAt: application.updatedAt,
    });
    if (response.status === "access-lost") return void onAccessLost();
    if (response.status === "failed") {
      if (!response.code) return response.message;
      await onRefresh();
      return response.code === "APPLICATION_CHANGED" ? CHANGED_APPLICATION : response.message;
    }
    done.current = true;
    onDone(response.data);
  }

  return (
    <ApplicationActionDialog
      title={`Aktifkan Lagi Pengajuan ${application.studentName}?`}
      description={`${application.periodName}. Pengajuan kembali diperiksa dengan semua keputusan unit yang sudah ada, dan mahasiswa diberi tahu lewat email.`}
      cancelLabel="Batal"
      submitLabel="Aktifkan lagi"
      pendingLabel="Mengaktifkan…"
      returnFocus={() => returnFocus(done.current)}
      onSubmit={reactivate}
      onClose={onClose}
    />
  );
}
