"use client";

import { localEngine } from "@embedpdf/engine";
import { interactionPlugin } from "@embedpdf/react/interaction";
import { RenderLayer, renderPlugin, usePictureState } from "@embedpdf/react/render";
import { DocumentGate, Viewer } from "@embedpdf/react/runtime";
import { Scrollbar, Stage, stagePlugin, useStage, useStageEvent, useStageState, type StageCapability } from "@embedpdf/react/stage";
import { FileWarning } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Starts a worker on first use, so importing this file costs nothing. All viewers share it. */
let engine = localEngine();
/** Engines that opened a file. One that never did may have failed to download, and it stays broken, so a retry replaces it. */
const working = new WeakSet<typeof engine>();
export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 8;
const plugins = [
  stagePlugin({ zoom: { mode: "automatic" }, minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM }),
  // Pages stay in this browser, so skip compressing them: zooming gets sharp sooner.
  renderPlugin({ format: "bmp" }),
  interactionPlugin({ defaultTool: "pan" }),
];
const PAN_STEP = 64;

export type ViewerFile = { previewUrl: string; mimeType: string; fileName: string };
type LoadedFile = { pdf: Blob; imageUrl?: string };

/** An empty one-page PDF. An image is drawn on it, so images get the same zoom, pan and sync as documents. */
function blankPdf(width: number, height: number) {
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${width.toFixed(2)} ${height.toFixed(2)}]/Resources<<>>>>`,
  ];
  let text = "%PDF-1.4\n";
  const offsets = objects.map((body, index) => {
    const offset = text.length;
    text += `${index + 1} 0 obj${body}endobj\n`;
    return offset;
  });
  const start = text.length;
  text += `xref\n0 4\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size 4/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`;
  return new Blob([text], { type: "application/pdf" });
}

async function loadFile(file: ViewerFile, signal: AbortSignal): Promise<LoadedFile> {
  const response = await fetch(file.previewUrl, { cache: "no-store", signal });
  if (!response.ok) throw new Error("Pratinjau gagal dimuat.");
  const blob = await response.blob();
  if (blob.type !== file.mimeType) throw new Error("Format berkas tidak bisa ditampilkan.");
  if (!file.mimeType.startsWith("image/")) return { pdf: blob };
  const imageUrl = URL.createObjectURL(blob);
  try {
    const image = new window.Image();
    image.src = imageUrl;
    await image.decode();
    // The long side of A4, so 100% means about the same size for a photo as for a document.
    const scale = 842 / Math.max(image.naturalWidth, image.naturalHeight);
    return { pdf: blankPdf(image.naturalWidth * scale, image.naturalHeight * scale), imageUrl };
  } catch {
    URL.revokeObjectURL(imageUrl);
    throw new Error("Gambar tidak bisa ditampilkan.");
  }
}

export type FileCache = { load: (file: ViewerFile) => Promise<LoadedFile>; forget: (file: ViewerFile) => void; clear: () => void };

/** Keeps the files of one open preview, so going back to a file or comparing two never downloads them again. */
export function createFileCache(): FileCache {
  const files = new Map<string, Promise<LoadedFile>>();
  let controller = new AbortController();
  return {
    load(file) {
      let entry = files.get(file.previewUrl);
      if (!entry) {
        if (controller.signal.aborted) controller = new AbortController();
        entry = loadFile(file, controller.signal);
        // A failed download must not be remembered. Whoever awaits the entry still gets the error.
        entry.catch(() => { if (files.get(file.previewUrl) === entry) files.delete(file.previewUrl); });
        files.set(file.previewUrl, entry);
      }
      return entry;
    },
    forget(file) { files.delete(file.previewUrl); },
    clear() {
      controller.abort();
      for (const entry of files.values()) entry.then(({ imageUrl }) => { if (imageUrl) URL.revokeObjectURL(imageUrl); }, () => undefined);
      files.clear();
    },
  };
}

/** Where someone is looking, independent of the size of the page or of the window. */
export type ViewSpot = { pageIndex: number; x: number; y: number; pageWidth: number; mode: string; rotation: 0 | 90 | 180 | 270 };

export function readSpot(stage: StageCapability): ViewSpot | null {
  const pageIndex = stage.getCurrentPageIndex();
  const box = stage.getPageBox(pageIndex);
  if (!box) return null;
  const { width, height } = stage.getViewportSize();
  const zoom = stage.getZoomLevel();
  return {
    pageIndex,
    x: (width / 2 - box.screenX) / (box.width * zoom),
    y: (height / 2 - box.screenY) / (box.height * zoom),
    pageWidth: box.width * zoom,
    mode: stage.getZoomMode(),
    rotation: stage.getViewRotation() as ViewSpot["rotation"],
  };
}

export function applySpot(stage: StageCapability, spot: ViewSpot) {
  if (stage.getViewRotation() !== spot.rotation) stage.setViewRotation(spot.rotation);
  const pageIndex = Math.min(spot.pageIndex, stage.getPageCount() - 1);
  let box = stage.getPageBox(pageIndex);
  if (!box) { stage.goToPage(pageIndex, { behavior: "instant" }); box = stage.getPageBox(pageIndex); }
  if (!box) return;
  if (spot.mode === "custom") {
    const level = spot.pageWidth / box.width;
    if (Math.abs(level - stage.getZoomLevel()) > 0.0005) stage.zoomTo(level);
  } else if (stage.getZoomMode() !== spot.mode) stage.zoomTo({ mode: spot.mode as "automatic" });
  box = stage.getPageBox(pageIndex) ?? box;
  const { width, height } = stage.getViewportSize();
  const zoom = stage.getZoomLevel();
  const dx = width / 2 - (box.screenX + spot.x * box.width * zoom);
  const dy = height / 2 - (box.screenY + spot.y * box.height * zoom);
  if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) stage.panBy(dx, dy);
}

export type StageStatus = { zoom: number; mode: string; page: number; pages: number };

function StageBridge({ initialSpot, onReady, onMove, onStatus }: {
  initialSpot: ViewSpot | null; onReady: (stage: StageCapability | null) => void; onMove: () => void; onStatus: (status: StageStatus) => void;
}) {
  const stage = useStage();
  const zoom = useStageState((state) => state.zoomLevel);
  const mode = useStageState((state) => state.zoomMode);
  const page = useStageState((state) => state.currentPageIndex);
  const pages = useStageState((state) => state.pageCount);
  const rotation = useStageState((state) => state.viewRotation);
  const callbacks = useRef({ initialSpot, onReady, onMove, onStatus });
  useLayoutEffect(() => { callbacks.current = { initialSpot, onReady, onMove, onStatus }; });
  useEffect(() => {
    // The stage knows its size one frame after it mounts.
    const frame = requestAnimationFrame(() => {
      const spot = callbacks.current.initialSpot;
      if (spot) applySpot(stage, spot);
      callbacks.current.onReady(stage);
    });
    return () => { cancelAnimationFrame(frame); callbacks.current.onReady(null); };
  }, [stage]);
  useEffect(() => { callbacks.current.onStatus({ zoom, mode, page, pages }); }, [zoom, mode, page, pages]);
  useStageEvent((capability) => capability.onCameraChanged, () => callbacks.current.onMove());
  useStageEvent((capability) => capability.onMotionEnded, () => callbacks.current.onMove());
  // The camera event comes before the new zoom mode and rotation can be read, so report once more after them.
  useEffect(() => { callbacks.current.onMove(); }, [zoom, mode, rotation]);
  return null;
}

const shimmer = "relative overflow-hidden bg-zinc-200/80 dark:bg-zinc-800/80 motion-safe:after:absolute motion-safe:after:inset-0 motion-safe:after:animate-[shimmer_1.4s_ease-in-out_infinite] motion-safe:after:bg-linear-to-r after:from-transparent after:via-white/75 after:to-transparent dark:after:via-white/15";
function Loading() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 2500);
    return () => clearTimeout(timer);
  }, []);
  return <div role="status" className={cn(shimmer, "absolute inset-0 grid place-items-center p-4 text-center")}>
    <span className={slow ? "relative z-1 text-sm text-foreground" : "sr-only"}>{slow ? "Koneksi sedang lambat. Pratinjau masih dimuat…" : "Memuat pratinjau…"}</span>
  </div>;
}

function Problem({ children, onRetry }: { children: string; onRetry?: () => void }) {
  return <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center">
    <FileWarning className="size-6 text-muted-foreground" aria-hidden /><p>{children}</p>
    {onRetry && <Button variant="outline" size="sm" onClick={onRetry}>Coba lagi</Button>}
  </div>;
}

function Page({ imageUrl, fileName }: { imageUrl?: string; fileName: string }) {
  const picture = usePictureState();
  // eslint-disable-next-line @next/next/no-img-element -- a private blob, already the right size
  if (imageUrl) return <img src={imageUrl} alt={fileName} draggable={false} className="pointer-events-none absolute inset-0 size-full select-none" />;
  return <>
    <RenderLayer />
    {picture.status === "loading" && picture.slow && <div aria-hidden className={cn(shimmer, "absolute inset-0")} />}
  </>;
}

const thumb = "rounded-full bg-zinc-500/50 hover:bg-zinc-500/80";

/** One file, with zoom, pan, pinch and keyboard control. The parent holds the toolbar. */
export function DocumentPane({ file: source, cache, label, initialSpot = null, className, onReady, onMove, onStatus, onLead }: {
  file: ViewerFile; cache: FileCache; label: string; initialSpot?: ViewSpot | null; className?: string;
  onReady: (stage: StageCapability | null) => void; onMove: () => void; onStatus: (status: StageStatus) => void;
  /** The person started to use this pane. */
  onLead: () => void;
}) {
  const { previewUrl, mimeType, fileName } = source;
  const file = useMemo(() => ({ previewUrl, mimeType, fileName }), [previewUrl, mimeType, fileName]);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ loaded: LoadedFile; id: string; engine: typeof engine } | { error: string }>();
  const stage = useRef<StageCapability | null>(null);
  const surface = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    cache.load(file).then(
      (loaded) => { if (active) setResult({ loaded, id: crypto.randomUUID(), engine }); },
      (error: unknown) => { if (active) setResult({ error: error instanceof Error ? error.message : "Pratinjau gagal dimuat." }); },
    );
    return () => { active = false; };
  }, [cache, file, attempt]);

  function onKeyDown(event: KeyboardEvent) {
    const view = stage.current;
    if (!view || event.target !== event.currentTarget || event.ctrlKey || event.metaKey || event.altKey) return;
    const height = view.getViewportSize().height;
    const actions: Record<string, () => void> = {
      "+": () => view.zoomIn(), "=": () => view.zoomIn(), "-": () => view.zoomOut(), "0": () => view.fitAutomatic(),
      ArrowUp: () => view.panBy(0, PAN_STEP), ArrowDown: () => view.panBy(0, -PAN_STEP),
      ArrowLeft: () => view.panBy(PAN_STEP, 0), ArrowRight: () => view.panBy(-PAN_STEP, 0),
      PageUp: () => view.panBy(0, height * 0.9), PageDown: () => view.panBy(0, -height * 0.9),
      Home: () => view.goToFirstPage(), End: () => view.goToLastPage(),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    onLead();
    action();
  }

  function retry() {
    if (result && "engine" in result && result.engine === engine && !working.has(engine)) engine = localEngine();
    cache.forget(file);
    setResult(undefined);
    setAttempt((value) => value + 1);
  }

  let content: ReactNode = <Loading />;
  if (result && "error" in result) content = <Problem onRetry={retry}>{result.error}</Problem>;
  else if (result) {
    const { loaded, id } = result;
    content = <Viewer key={id} engine={result.engine} plugins={plugins}
      initialDocuments={[{ source: async () => ({ kind: "bytes", id, bytes: new Uint8Array(await loaded.pdf.arrayBuffer()) }) }]}>
      <DocumentGate fallback={<Loading />}
        locked={() => <Problem>Berkas ini terkunci kata sandi. Unduh berkasnya untuk membukanya.</Problem>}
        error={() => <Problem onRetry={retry}>Berkas ini belum bisa ditampilkan. Coba lagi, atau unduh berkasnya.</Problem>}>
        <StageBridge initialSpot={initialSpot} onReady={(value) => { if (value) working.add(result.engine); stage.current = value; onReady(value); }} onMove={onMove} onStatus={onStatus} />
        <Stage style={{ height: "100%" }}>{() => <Page imageUrl={loaded.imageUrl} fileName={file.fileName} />}</Stage>
        <Scrollbar axis="y" thumbClassName={thumb} /><Scrollbar axis="x" thumbClassName={thumb} />
      </DocumentGate>
    </Viewer>;
  }

  return <div ref={surface} role="group" aria-label={label} tabIndex={0} onKeyDown={onKeyDown}
    onPointerDownCapture={onLead} onWheelCapture={onLead} onFocus={onLead}
    onDoubleClick={(event) => {
      const view = stage.current;
      if (!view || !surface.current || (event.target as Element).closest("button")) return;
      const rect = surface.current.getBoundingClientRect();
      if (view.getZoomMode() === "custom") view.fitAutomatic();
      else view.zoomTo(Math.min(MAX_ZOOM, view.getZoomLevel() * 2), { around: { x: event.clientX - rect.left, y: event.clientY - rect.top } });
    }}
    className={cn("control-focus relative min-h-0 min-w-0 overflow-hidden bg-zinc-100 dark:bg-zinc-950", className)}>
    {content}
  </div>;
}

/** Downloads the engine before anyone needs it, so the first preview opens as fast as the next ones. */
export function warmUpViewer() {
  engine.warmup();
}
