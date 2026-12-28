"use client";

import { useEffect, useState } from "react";
import { DashboardAlert } from "@/components/dashboard/dashboard-alert";
import { WorkspaceButton } from "./workspace-controls";
import { Skeleton } from "@/components/ui/skeleton";

export function StudentYudisiumAvailability() {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"open" | "closed" | "error">();

  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        if (abort.signal.aborted) return;
        const response = await fetch("/api/students/yudisium-availability", { signal: abort.signal, cache: "no-store" });
        if (!response.ok) throw new Error();
        const { data } = await response.json();
        if (typeof data?.isOpen !== "boolean") throw new Error();
        if (!abort.signal.aborted) setStatus(data.isOpen ? "open" : "closed");
      } catch {
        if (!abort.signal.aborted) setStatus("error");
      }
    }
    queueMicrotask(() => void load());
    return () => abort.abort();
  }, [attempt]);

  if (status === undefined) return <div role="status"><span className="sr-only">Memeriksa periode yudisium…</span><Skeleton className="h-10 w-full max-w-sm" /></div>;
  if (status === "error") return (
    <div className="space-y-2">
      <DashboardAlert variant="error" role="alert">Status penerimaan gagal dimuat.</DashboardAlert>
      <WorkspaceButton variant="outline" onClick={() => { setStatus(undefined); setAttempt((value) => value + 1); }}>Coba lagi</WorkspaceButton>
    </div>
  );

  return <DashboardAlert variant="info" role="status">
    {status === "open"
      ? "Penerimaan pengajuan baru dan revisi sedang dibuka."
      : "Penerimaan ditutup. Pengajuan baru dan revisi tidak dapat dikirim."}
  </DashboardAlert>;
}
