"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { normalizeDeclaredMimeType } from "@/lib/student-applications";

export interface DraggedFiles {
  /** 0 when the browser does not say (Safari). */
  count: number;
  /** Every file has a type the server refuses. Names and sizes stay hidden until the drop. */
  unsupported: boolean;
}

// dragover repeats for as long as a drag lasts. Pressing Escape can end it with no other event, so silence ends it too.
const SILENCE_MS = 1000;

const hasFiles = (transfer: DataTransfer | null) => Boolean(transfer?.types.includes("Files"));

function describe(transfer: DataTransfer): DraggedFiles {
  const types = Array.from(transfer.items).filter((item) => item.kind === "file").map((item) => item.type);
  return { count: types.length, unsupported: types.length > 0 && types.every((type) => type !== "" && !normalizeDeclaredMimeType(type)) };
}

/** True while files are dragged over the page. Also stops a missed drop from opening the file and leaving the form. */
export function usePageFileDrag() {
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const over = (event: globalThis.DragEvent) => {
      if (!hasFiles(event.dataTransfer)) return;
      setDragging(true);
      clearTimeout(timer);
      timer = setTimeout(() => setDragging(false), SILENCE_MS);
      if (event.defaultPrevented) return;
      event.preventDefault();
      event.dataTransfer!.dropEffect = "none";
    };
    const leave = (event: globalThis.DragEvent) => { if (!event.relatedTarget) setDragging(false); };
    const drop = (event: globalThis.DragEvent) => {
      if (hasFiles(event.dataTransfer)) event.preventDefault();
      setDragging(false);
    };
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, []);
  return dragging;
}

export function useFileDrop(onFiles: (files: File[]) => void, disabled: boolean) {
  const [hover, setHover] = useState<DraggedFiles | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const accept = (event: DragEvent) => {
    if (disabled || !hasFiles(event.dataTransfer)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setHover(null), SILENCE_MS);
    const next = describe(event.dataTransfer);
    setHover((current) => current?.count === next.count && current.unsupported === next.unsupported ? current : next);
  };
  return {
    hover: disabled ? null : hover,
    dropProps: {
      onDragEnter: accept,
      onDragOver: accept,
      onDragLeave: (event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHover(null);
      },
      onDrop: (event: DragEvent) => {
        setHover(null);
        if (disabled || !hasFiles(event.dataTransfer)) return;
        event.preventDefault();
        const files = Array.from(event.dataTransfer.files);
        if (files.length > 0) onFiles(files);
      },
    },
  };
}
