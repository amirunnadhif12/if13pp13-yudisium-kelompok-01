"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { useAdminNavBadge } from "@/components/dashboard/workspace-shell";
import { countPendingRevisions, type StudentApplicationOverview } from "@/lib/student-applications";

/** Loads the student's periods and applications, and keeps the count in the Perbaikan menu in step. */
export function useStudentOverview() {
  const { refreshUser } = useAuth();
  const { setAttentionCount } = useAdminNavBadge();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<
    { data: StudentApplicationOverview } | { error: string }
  >();

  useEffect(() => {
    const abort = new AbortController();
    // A failed reload keeps what is on screen, so uploads in progress are not lost.
    const fail = (error: string) =>
      setResult((current) => (current && "data" in current ? current : { error }));
    async function load() {
      try {
        const response = await fetch("/api/students/me/application", {
          signal: abort.signal,
          cache: "no-store",
        });
        const body = await response.json().catch(() => null);
        if (abort.signal.aborted) return;
        if (response.status === 401 || response.status === 403) {
          setResult({ error: body?.error?.message ?? "Sesi atau akses ke pengajuan berakhir." });
          void refreshUser();
          return;
        }
        if (!response.ok || !body?.data) {
          fail(body?.error?.message ?? "Data pengajuan yudisium gagal dimuat.");
          return;
        }
        setResult({ data: body.data as StudentApplicationOverview });
      } catch {
        if (!abort.signal.aborted) fail("Data pengajuan yudisium gagal dimuat. Periksa koneksi Anda.");
      }
    }
    queueMicrotask(() => void load());
    return () => abort.abort();
  }, [attempt, refreshUser]);

  const revisions = result && "data" in result ? countPendingRevisions(result.data.applications) : null;
  useEffect(() => {
    if (revisions !== null) setAttentionCount(revisions);
  }, [revisions, setAttentionCount]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  const retry = useCallback(() => {
    setResult(undefined);
    setAttempt((value) => value + 1);
  }, []);
  const update = useCallback((change: (overview: StudentApplicationOverview) => StudentApplicationOverview) => {
    setResult((current) => (current && "data" in current ? { data: change(current.data) } : current));
  }, []);

  return { result, reload, retry, update };
}
