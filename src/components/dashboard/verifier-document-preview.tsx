"use client";

import { useEffect, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { VerifierChecklist } from "@/lib/yudisium-requirements";

export default function VerifierDocumentPreview({ document, trigger, onClose }: {
  document: NonNullable<VerifierChecklist["items"][number]["document"]>;
  trigger: HTMLElement;
  onClose: () => void;
}) {
  const [open, setOpen] = useState(true);
  const [result, setResult] = useState<{ url: string } | { error: string }>();
  const endpoint = `/api/documents/${encodeURIComponent(document.id)}`;
  const mimeType = document.mimeType;

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      try {
        const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
        if (!response.ok) {
          const error = response.status === 403 ? "Anda tidak memiliki akses ke berkas ini."
            : response.status === 404 ? "Berkas tidak ditemukan." : "Pratinjau gagal dimuat.";
          if (!controller.signal.aborted) setResult({ error });
          return;
        }
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        if (blob.type !== mimeType) {
          setResult({ error: "Format berkas tidak bisa ditampilkan." });
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setResult({ url: objectUrl });
      } catch {
        if (!controller.signal.aborted) setResult({ error: "Pratinjau gagal dimuat." });
      }
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [endpoint, mimeType]);

  return (
    <Dialog open={open} onOpenChange={setOpen} onOpenChangeComplete={(isOpen) => { if (!isOpen) onClose(); }}>
      <DialogContent
        showCloseButton={false}
        finalFocus={() => trigger.isConnected ? trigger : false}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto motion-reduce:animate-none sm:max-w-3xl"
      >
        <DialogHeader className="min-w-0">
          <DialogTitle>Pratinjau berkas</DialogTitle>
          <DialogDescription className="font-mono tabular-nums wrap-anywhere">{document.fileName}</DialogDescription>
        </DialogHeader>
        {!result && <div role="status">
          <span className="sr-only">Memuat berkas</span>
          <Skeleton className="h-[min(55dvh,34rem)] w-full" />
        </div>}
        {result && ("error" in result ? (
          <p role="alert" className="text-sm text-destructive">{result.error}</p>
        ) : (
          <iframe title={`Pratinjau ${document.fileName}`} src={result.url} className="h-[min(55dvh,34rem)] w-full rounded-md border bg-surface" />
        ))}
        <div className="flex flex-wrap justify-end gap-2">
          <DialogClose render={<Button variant="outline" className="min-h-11" />}>Tutup</DialogClose>
          <a className={buttonVariants({ size: "sm", className: "min-h-11" })} href={`${endpoint}?download=1`}>Unduh</a>
        </div>
      </DialogContent>
    </Dialog>
  );
}
