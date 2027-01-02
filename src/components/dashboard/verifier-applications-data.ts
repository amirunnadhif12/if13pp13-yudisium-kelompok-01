"use client";

import { useEffect, useState } from "react";
import type { z } from "zod";
import { VERIFIER_QUEUE_SORT_FIELDS, type VerifierQueueSortField } from "@/lib/table-sort";
import type { verifierApplicationDetailResponse, verifierApplicationsResponse, verifierDecisionResponse, verifierRequirementReviewResponse } from "@/server/auth/verifier-applications";

export type VerifierList = z.infer<typeof verifierApplicationsResponse>;
export type VerifierDetail = z.infer<typeof verifierApplicationDetailResponse>;
export type VerifierDecision = z.infer<typeof verifierDecisionResponse>;
export type VerifierRequirementReview = z.infer<typeof verifierRequirementReviewResponse>;
export type UnitStatus = VerifierDetail["application"]["unitStatus"];
export type QueueStatus = UnitStatus | "all" | "resubmitted";
export type PageSize = "10" | "20" | "50";
export type QueueFilters = { q: string; status: QueueStatus; periodId: string; page: number; pageSize: PageSize; sort: VerifierQueueSortField | ""; direction: "asc" | "desc" };

export const verifierApplicationsEndpoint = "/api/verifiers/applications";
export const pageSizes = ["10", "20", "50"] as const;
export const queueStatuses = ["all", "menunggu", "resubmitted", "disetujui", "ditolak"] as const;
export const shimmer = "relative overflow-hidden bg-muted motion-safe:after:absolute motion-safe:after:inset-0 motion-safe:after:animate-[shimmer_1.4s_ease-in-out_infinite] motion-safe:after:bg-linear-to-r after:from-transparent after:via-white/65 after:to-transparent dark:after:via-white/15";
const returnKey = "siyudisium.verifier-return";

export function rememberVerifierReturn(userId: string) {
  try {
    sessionStorage.setItem(returnKey, JSON.stringify({ userId, path: location.pathname, query: location.search, expires: Date.now() + 600_000 }));
  } catch {
    // Sign-in still works when tab storage is unavailable.
  }
}

export function restoreVerifierReturn(userId: string) {
  try {
    const value = sessionStorage.getItem(returnKey);
    if (!value) return;
    sessionStorage.removeItem(returnKey);
    const saved = JSON.parse(value);
    if (saved.userId === userId && saved.path === location.pathname && saved.expires > Date.now() &&
      !location.search && typeof saved.query === "string" && saved.query.startsWith("?")) {
      window.history.replaceState(null, "", location.pathname + saved.query);
    }
  } catch {
    // Ignore an unavailable or invalid continuation.
  }
}

export function readQueueFilters(params: Pick<URLSearchParams, "get">): QueueFilters {
  const status = params.get("status");
  const pageSize = params.get("pageSize");
  const page = Number(params.get("page"));
  return {
    q: (params.get("q") ?? "").slice(0, 100).trim(),
    status: queueStatuses.find((value) => value === status) ?? "all",
    periodId: params.get("periodId")?.trim() ?? "",
    page: Number.isInteger(page) && page >= 1 && page <= 10000 ? page : 1,
    pageSize: pageSizes.find((value) => value === pageSize) ?? "20",
    sort: VERIFIER_QUEUE_SORT_FIELDS.find((value) => value === params.get("sort")) ?? "",
    direction: params.get("direction") === "desc" ? "desc" : "asc",
  };
}

export function listUrl(filters: QueueFilters) {
  const params = new URLSearchParams({ status: filters.status, page: String(filters.page), pageSize: filters.pageSize });
  if (filters.q) params.set("q", filters.q);
  if (filters.periodId) params.set("periodId", filters.periodId);
  if (filters.sort) {
    params.set("sort", filters.sort);
    params.set("direction", filters.direction);
  }
  return `${verifierApplicationsEndpoint}?${params}`;
}

export function updateQueueUrl(change: Partial<QueueFilters>, replace = false) {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(change)) {
    if (!value || (key === "status" && value === "all") || (key === "page" && value === 1) || (key === "pageSize" && value === "20") || (key === "direction" && value === "asc")) {
      url.searchParams.delete(key);
    } else {
      url.searchParams.set(key, String(value));
    }
  }
  if (url.href === location.href) return;
  if (replace) window.history.replaceState(null, "", url);
  else window.history.pushState(null, "", url);
}

export class VerifierRequestError extends Error {
  constructor(readonly status: number, readonly code?: string, message?: string, readonly reason?: string) {
    super(message ?? "Permintaan gagal.");
  }
}

export async function reviewVerifierRequirement(
  input: { applicationId: string; requirementIndex: number; status: UnitStatus; reason?: string | null },
  signal: AbortSignal,
): Promise<VerifierRequirementReview> {
  const reason = input.status === "ditolak" ? input.reason?.trim() ?? "" : null;
  if (input.status === "ditolak" && (!reason || reason.length > 500)) {
    throw new VerifierRequestError(422, "VALIDATION_ERROR", "Periksa alasan revisi.", "Alasan revisi harus berisi 1–500 karakter.");
  }
  let response: Response;
  try {
    response = await fetch(`${verifierApplicationsEndpoint}/requirements/review`, {
      method: "PUT", signal, cache: "no-store", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...input, reason }),
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new VerifierRequestError(0, undefined, "Tidak dapat menyimpan penilaian. Coba lagi.");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.data) {
    const fallback: Record<number, string> = { 403: "Anda tidak memiliki akses untuk menilai persyaratan ini.", 404: "Pengajuan atau persyaratan tidak ditemukan.", 409: "Pengajuan sudah berubah. Muat ulang detail.", 422: "Periksa kembali penilaian yang dikirim." };
    throw new VerifierRequestError(response.status, body?.error?.code, fallback[response.status] ?? "Tidak dapat menyimpan penilaian. Coba lagi.", body?.error?.fieldErrors?.reason);
  }
  return body.data as VerifierRequirementReview;
}

export async function requestVerifier<T>(url: string, signal: AbortSignal, input?: object): Promise<T> {
  const response = await fetch(url, {
    signal, cache: "no-store",
    ...(input ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) } : {}),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.data) throw new VerifierRequestError(response.status, body?.error?.code, body?.error?.message, body?.error?.fieldErrors?.reason);
  return body.data as T;
}

export function useVerifierData<T>(url: string | undefined, revision: number, keepPrevious: boolean | "same-url" = false) {
  const [attempt, setAttempt] = useState(0);
  const key = url && `${url}|${revision}|${attempt}`;
  const [result, setResult] = useState<{ key: string; url: string; data?: T; error?: VerifierRequestError }>();
  useEffect(() => {
    if (!url || !key) return;
    const controller = new AbortController();
    void requestVerifier<T>(url, controller.signal).then(
      (data) => { if (!controller.signal.aborted) setResult({ key, url, data }); },
      (error: unknown) => {
        if (!controller.signal.aborted) setResult({ key, url, error: error instanceof VerifierRequestError ? error : new VerifierRequestError(0) });
      },
    );
    return () => controller.abort();
  }, [url, key]);
  const pending = Boolean(key && result?.key !== key);
  return {
    data: key && (result?.key === key || keepPrevious === true || (keepPrevious === "same-url" && result?.url === url)) ? result?.data : undefined,
    pending,
    error: key && (result?.key === key || result?.url === url) ? result?.error : undefined,
    retry: () => setAttempt((value) => value + 1),
  };
}
