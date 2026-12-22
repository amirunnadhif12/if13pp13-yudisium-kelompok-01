"use client";

import { useCallback, useEffect, useState } from "react";
import { FileWarning } from "lucide-react";
import Image from "next/image";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { VerifierDetail } from "./verifier-applications-data";

const previewShimmer = "relative w-full overflow-hidden rounded-md bg-zinc-200/80 dark:bg-zinc-800/80 motion-safe:after:absolute motion-safe:after:inset-0 motion-safe:after:animate-[shimmer_1.4s_ease-in-out_infinite] motion-safe:after:bg-linear-to-r after:from-transparent after:via-white/75 after:to-transparent dark:after:via-white/15";

export default function VerifierDocumentPreview({ document, trigger, onClose }: {
  document: NonNullable<VerifierDetail["checklist"][number]["document"]>;
  trigger: HTMLElement;
  onClose: () => void;
}) {
  const [open, setOpen] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ url: string } | { error: string }>();
  const [imageLoaded, setImageLoaded] = useState(false);
  const endpoint = document.previewUrl;
  const mimeType = document.mimeType;
  const imageRef = useCallback((element: HTMLImageElement | null) => {
    if (element?.complete && element.naturalWidth > 0) setImageLoaded(true);
  }, []);

  useEffect(() => {
    if (mimeType.startsWith("image/")) return;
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
  }, [endpoint, mimeType, attempt]);

  return (
    <Dialog open={open} onOpenChange={setOpen} onOpenChangeComplete={(isOpen) => { if (!isOpen) onClose(); }}>
      <DialogContent
        animatePopup={false}
        finalFocus={() => trigger.isConnected ? trigger : false}
        overlayClassName="bg-black/35 duration-150 ease-out supports-backdrop-filter:backdrop-blur-none motion-reduce:animate-none"
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto data-open:animate-none data-closed:animate-none sm:max-w-3xl"
      >
        <DialogHeader className="min-w-0 pr-8">
          <DialogTitle>Pratinjau berkas</DialogTitle>
          <DialogDescription className="wrap-anywhere">{document.fileName}</DialogDescription>
        </DialogHeader>
        {!mimeType.startsWith("image/") && !result && <div role="status">
          <span className="sr-only">Memuat pratinjau...</span>
          <div aria-hidden="true" className={`${previewShimmer} h-[min(55dvh,34rem)]`} />
        </div>}
        {result && "error" in result ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md border p-4 text-sm">
            <FileWarning aria-hidden className="size-4 text-destructive" />
            <p>{result.error}</p>
            <Button variant="outline" className="min-h-11" onClick={() => { setResult(undefined); setImageLoaded(false); setAttempt(attempt + 1); }}>Coba lagi</Button>
          </div>
        ) : mimeType.startsWith("image/") ? (
          <div className="relative h-[min(55dvh,34rem)] rounded-md bg-muted/40">
            {!imageLoaded && (
              <div role="status" className="absolute inset-0">
                <span className="sr-only">Memuat pratinjau...</span>
                <div aria-hidden="true" className={`${previewShimmer} h-full`} />
              </div>
            )}
            <Image key={attempt} ref={imageRef} unoptimized fill loading="eager" sizes="(max-width: 768px) 100vw, 720px" alt={document.fileName} src={endpoint} className="object-contain p-3"
              onLoad={() => setImageLoaded(true)}
              onError={() => setResult({ error: "Gambar tidak bisa ditampilkan." })} />
          </div>
        ) : result && "url" in result ? (
          <iframe title={`Pratinjau ${document.fileName}`} src={result.url} className="h-[min(55dvh,34rem)] w-full rounded-md border bg-surface" />
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <DialogClose render={<Button variant="outline" className="min-h-11" />}>Tutup</DialogClose>
          <a className={buttonVariants({ size: "sm", className: "min-h-11" })} href={document.downloadUrl}>Unduh berkas</a>
        </div>
      </DialogContent>
    </Dialog>
  );
}
