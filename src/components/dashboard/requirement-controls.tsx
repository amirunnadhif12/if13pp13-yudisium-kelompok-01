"use client";

import { useEffect, useState } from "react";
import type { Requirement } from "@/lib/yudisium-requirements";
import { DashboardAlert } from "@/components/dashboard/dashboard-alert";
import { Skeleton } from "@/components/ui/skeleton";
import { WorkspaceButton } from "./workspace-controls";

export function useRequirementData<T>(url?: string) {
  const [attempt, setAttempt] = useState(0);
  const key = url ? `${url}:${attempt}` : undefined;
  const [result, setResult] = useState<{ key: string; data?: T; error?: string }>();
  useEffect(() => {
    if (!url || !key) return;
    const controller = new AbortController();
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      try {
        const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
        const body = await response.json();
        if (!controller.signal.aborted) {
          setResult(response.ok ? { key, data: body.data } : { key, error: body.error?.message ?? "Data gagal dimuat." });
        }
      } catch {
        if (!controller.signal.aborted) setResult({ key, error: "Data gagal dimuat." });
      }
    });
    return () => controller.abort();
  }, [key, url]);
  return {
    data: result?.key === key ? result?.data : undefined,
    error: result?.key === key ? result?.error : undefined,
    pending: Boolean(key && key !== result?.key),
    retry: () => setAttempt((current) => current + 1),
    replace: (data: T) => { if (key) setResult({ key, data }); },
  };
}

export function RequirementLoadState({ pending, error, retry }: { pending: boolean; error?: string; retry: () => void }) {
  if (pending) return <div role="status"><span className="sr-only">Memuat data</span><Skeleton className="h-16 w-full" /></div>;
  if (!error) return null;
  return <div className="space-y-2">
    <DashboardAlert variant="error">{error}</DashboardAlert>
    <WorkspaceButton variant="outline" onClick={retry}>Coba lagi</WorkspaceButton>
  </div>;
}

export function RequirementPager({ page, hasNext, onChange, label }: {
  page: number; hasNext: boolean; onChange: (page: number) => void; label: string;
}) {
  if (page === 1 && !hasNext) return null;
  return <nav aria-label={label} className="flex flex-wrap items-center gap-2">
    <WorkspaceButton className="min-h-11 md:min-h-(--workspace-control)" variant="outline" disabled={page === 1} onClick={() => onChange(page - 1)}>Sebelumnya</WorkspaceButton>
    <span className="text-xs text-muted-foreground">Halaman {page}</span>
    <WorkspaceButton className="min-h-11 md:min-h-(--workspace-control)" variant="outline" disabled={!hasNext} onClick={() => onChange(page + 1)}>Berikutnya</WorkspaceButton>
  </nav>;
}

export function RequirementList({ items }: { items: Requirement[] }) {
  if (!items.length) return <p className="text-sm text-muted-foreground">Belum ada persyaratan yang tercatat.</p>;
  return <ul className="divide-y overflow-hidden rounded-md border bg-surface">
    {items.map((item, index) => <li key={index} className="space-y-1 px-3 py-3 wrap-anywhere">
      <p className="font-medium">{item.name}</p>
      <p className="whitespace-pre-line text-muted-foreground">{item.instructions}</p>
    </li>)}
  </ul>;
}
