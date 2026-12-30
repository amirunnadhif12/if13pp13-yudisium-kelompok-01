"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { createDraftSender } from "@/components/dashboard/draft-upload-request";
import { placeFiles, type UnplacedFile } from "@/components/dashboard/requirement-uploads";
import { UNDO_MS, type PendingRemoval } from "@/components/dashboard/undo-removal";
import { DraftUploader, isActive } from "@/lib/draft-uploader";
import type { RequirementSlot, StudentDraftDocument } from "@/lib/student-applications";

/** Uploads, retries, removals with undo, and file matching for one period. Used by the form and by the repair page. */
export function useDraftUploads({ periodId, serverDrafts, slots, onReload }: {
  periodId: string;
  serverDrafts: StudentDraftDocument[];
  slots: RequirementSlot[];
  onReload: () => void;
}) {
  const { refreshUser } = useAuth();
  const [uploader] = useState(
    () =>
      new DraftUploader(
        createDraftSender(periodId, (status) => {
          if (status === 401 || status === 403) void refreshUser();
          if (status === 409) onReload();
        }),
        serverDrafts
      )
  );
  const { tasks, drafts: storedDrafts, files, throttled } = useSyncExternalStore(
    uploader.subscribe,
    uploader.getSnapshot,
    uploader.getSnapshot
  );
  const [unplaced, setUnplaced] = useState<UnplacedFile[]>([]);
  const nextFileId = useRef(0);
  const [removed, setRemoved] = useState<Record<string, PendingRemoval>>({});
  const removals = useRef(new Map<string, { draft: StudentDraftDocument; timer: ReturnType<typeof setTimeout> }>());
  const drafts = useMemo(
    () => Object.fromEntries(Object.entries(storedDrafts).filter(([key, draft]) => removed[key]?.draft.id !== draft.id)),
    [storedDrafts, removed]
  );
  const [removeErrors, setRemoveErrors] = useState<Record<string, string>>({});

  const taskList = Object.values(tasks);
  const activeCount = taskList.filter(isActive).length;
  const unsaved = taskList.length > 0 || unplaced.length > 0;

  useEffect(() => uploader.setDrafts(serverDrafts), [serverDrafts, uploader]);
  useEffect(() => {
    const resume = () => uploader.retryFailed("network");
    window.addEventListener("online", resume);
    return () => {
      window.removeEventListener("online", resume);
      uploader.stop();
    };
  }, [uploader]);

  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  function addMany(picked: File[]) {
    setUnplaced((current) => [
      ...current,
      ...placeFiles(
        picked,
        slots,
        (key) =>
          Boolean(drafts[key] || tasks[key]) ||
          current.some((item) => item.slotKey === key),
        () => ++nextFileId.current
      ),
    ]);
  }

  function addToSlot(key: string, picked: File[]) {
    if (picked.length > 1) return addMany(picked);
    setRemoveErrors((current) => ({ ...current, [key]: "" }));
    // The upload replaces the stored file itself, so a waiting delete must not run after it.
    keepDraft(key);
    uploader.add(key, picked[0]);
  }

  function uploadPlaced() {
    for (const item of unplaced) {
      if (!item.slotKey) continue;
      keepDraft(item.slotKey);
      uploader.add(item.slotKey, item.file);
    }
    setUnplaced((current) => current.filter((item) => !item.slotKey));
  }

  /** Deletes on the server. Until then the file is only hidden, so undo needs no new upload. */
  const commitRemoval = useCallback(async (key: string, draft: StudentDraftDocument) => {
    removals.current.delete(key);
    let message = "";
    try {
      const response = await fetch(
        `/api/students/me/drafts/${encodeURIComponent(draft.id)}`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: "{}",
          // Also completes when the page is being closed.
          keepalive: true,
        }
      );
      if (response.ok || response.status === 404) {
        uploader.forgetDraft(key, draft.id);
      } else {
        if (response.status === 401 || response.status === 403) void refreshUser();
        message = "Berkas gagal dihapus. Coba lagi.";
      }
    } catch {
      message = "Berkas gagal dihapus. Periksa koneksi Anda lalu coba lagi.";
    }
    setRemoved((current) => {
      if (current[key]?.draft.id !== draft.id) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
    if (message) setRemoveErrors((current) => ({ ...current, [key]: message }));
  }, [refreshUser, uploader]);

  function remove(key: string) {
    const draft = drafts[key];
    if (!draft) return;
    setRemoveErrors((current) => ({ ...current, [key]: "" }));
    setRemoved((current) => ({ ...current, [key]: { draft, until: Date.now() + UNDO_MS } }));
    removals.current.set(key, {
      draft,
      timer: setTimeout(() => void commitRemoval(key, draft), UNDO_MS),
    });
  }

  function keepDraft(key: string) {
    const removal = removals.current.get(key);
    if (!removal) return;
    clearTimeout(removal.timer);
    removals.current.delete(key);
    setRemoved((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function undoRemove(key: string) {
    keepDraft(key);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[id="syarat-${key}"] [aria-label^="Hapus berkas"]`)?.focus());
  }

  useEffect(() => {
    const pending = removals.current;
    const flush = () => pending.forEach(({ draft, timer }, key) => {
      clearTimeout(timer);
      void commitRemoval(key, draft);
    });
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [commitRemoval]);

  return {
    tasks, drafts, files, throttled, unplaced, removed, removeErrors, unsaved, activeCount,
    failedCount: taskList.length - activeCount,
    retryableCount: taskList.filter((task) => task.failure && task.failure.reason !== "rejected").length,
    addMany, addToSlot, uploadPlaced, remove, undoRemove,
    assign: (id: number, slotKey: string) =>
      setUnplaced((current) => current.map((item) => (item.id === id ? { ...item, slotKey } : item))),
    discard: (id: number | null) =>
      setUnplaced((current) => (id === null ? [] : current.filter((item) => item.id !== id))),
    retry: (key: string) => uploader.retry(key),
    cancel: (key: string) => uploader.cancel(key),
    retryFailed: () => uploader.retryFailed(),
  };
}
