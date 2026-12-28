"use client";

import { FileText, ImageIcon } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import type { StudentDocumentMimeType } from "@/lib/student-applications";

const WIDTH = 112;

export const documentTypeLabel = (mimeType: string) =>
  mimeType === "application/pdf" ? "PDF" : mimeType === "image/png" ? "PNG" : "JPG";

// One at a time: every PDF starts its own worker, and ten at once would slow a phone down.
let queue: Promise<unknown> = Promise.resolve();

async function renderFirstPage(file: File): Promise<string> {
  // The legacy build also runs in older mobile browsers.
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
  try {
    const page = await (await task.promise).getPage(1);
    const viewport = page.getViewport({ scale: WIDTH / page.getViewport({ scale: 1 }).width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const canvasContext = canvas.getContext("2d");
    if (!canvasContext) throw new Error("canvas unavailable");
    await page.render({ canvasContext, viewport, background: "white" }).promise;
    return canvas.toDataURL("image/jpeg", 0.8);
  } finally {
    await task.destroy();
  }
}

/**
 * First page of a PDF, or the image itself. Without a local file (after a reload) a PDF shows its type only,
 * because drawing it would download the whole file again.
 */
export function DocumentThumbnail({ file, remoteUrl, mimeType, onLocked }: {
  file?: File;
  remoteUrl?: string;
  mimeType: StudentDocumentMimeType | null;
  /** The PDF needs a password, so Verifikator could not open it either. */
  onLocked?: () => void;
}) {
  const [local, setLocal] = useState<{ file: File; url: string }>();
  const [failedUrl, setFailedUrl] = useState<string>();
  const isPdf = mimeType === "application/pdf";

  useEffect(() => {
    if (!file || !mimeType) return;
    let active = true;
    let objectUrl: string | undefined;
    const show = (url: string) => { if (active) setLocal({ file, url }); };
    if (isPdf) {
      queue = queue.then(() => active ? renderFirstPage(file).then(show) : undefined).catch((error: unknown) => {
        if (active && error instanceof Error && error.name === "PasswordException") onLocked?.();
      });
    } else {
      objectUrl = URL.createObjectURL(file);
      queueMicrotask(() => show(objectUrl!));
    }
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [file, isPdf, mimeType, onLocked]);

  const src = file ? (local?.file === file ? local.url : undefined) : isPdf ? undefined : remoteUrl;
  const Icon = isPdf ? FileText : ImageIcon;
  return (
    <span className="relative grid h-16 w-12 shrink-0 place-items-center overflow-hidden rounded-sm border bg-secondary text-muted-foreground" aria-hidden>
      {src && src !== failedUrl ? (
        <Image src={src} alt="" fill unoptimized sizes="48px" className="bg-white object-cover object-top" onError={() => setFailedUrl(src)} />
      ) : (
        <span className="grid justify-items-center gap-1 text-[0.625rem] leading-none font-semibold">
          <Icon className="size-5" />
          {mimeType ? documentTypeLabel(mimeType) : "?"}
        </span>
      )}
    </span>
  );
}
