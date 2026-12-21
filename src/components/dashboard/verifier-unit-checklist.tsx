"use client";

import { Progress } from "@animate-ui/react/primitives/base-ui/progress";
import { ArrowLeft, Download, Eye, FileText } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { PortalShell } from "./portal-shell";
import { VERIFIER_UNIT_LABELS } from "@/lib/auth-types";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyTitle } from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { APPLICATION_UNIT_STATUS_LABELS } from "@/lib/admin-applications";
import type { VerifierUnit } from "@/lib/auth-types";
import { cn } from "@/lib/utils";
import type { VerifierChecklist } from "@/lib/yudisium-requirements";
import { RequirementLoadState, useRequirementData } from "./requirement-controls";
import { ActionStatusBadge, VerifierQueue, WaitingDays, verifierChecklistUrl } from "./verifier-queue";

const DocumentPreview = dynamic(() => import("./verifier-document-preview"), {
  ssr: false,
  loading: () => <span role="status" className="text-xs text-muted-foreground">Membuka pratinjau…</span>,
});
const dateTime = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });
const number = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
const mimeLabel = { "application/pdf": "PDF", "image/jpeg": "JPEG", "image/png": "PNG" };
const statusStyle = {
  menunggu: "bg-waiting-surface text-waiting-text",
  disetujui: "bg-verified-surface text-verified-text",
  ditolak: "bg-rejected-surface text-rejected-text",
};

function ChecklistDetail({ query, onBack }: {
  query: ReturnType<typeof useRequirementData<VerifierChecklist>>;
  onBack: () => void;
}) {
  const [preview, setPreview] = useState<{ document: NonNullable<VerifierChecklist["items"][number]["document"]>; trigger: HTMLElement }>();
  const backButton = useRef<HTMLButtonElement>(null);
  const reduced = useReducedMotion();
  const data = query.data;
  const uploadedCount = data?.items.filter((item) => item.document).length ?? 0;
  useEffect(() => backButton.current?.focus(), []);

  return (
    <section className="w-full min-w-0 space-y-4">
      <Button ref={backButton} variant="ghost" className="-ml-2 min-h-11" onClick={onBack}><ArrowLeft aria-hidden /> Kembali ke antrean</Button>
      {query.pending && <div role="status" className="space-y-3">
        <span className="sr-only">Memuat checklist pengajuan</span>
        <Skeleton className="h-20 rounded-lg" /><Skeleton className="h-32 rounded-lg" />
      </div>}
      <RequirementLoadState pending={false} error={query.error} retry={query.retry} />
      {data && <motion.div className="space-y-4"
        initial={reduced ? false : { opacity: 0.85, y: 3 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduced ? 0 : 0.15, ease: "easeOut" }}>
        <header className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="min-w-0 text-base font-semibold wrap-anywhere">{data.student}</h2>
            <ActionStatusBadge status={data.statusTindakan} label={data.statusTindakan === "belum_diverifikasi" ? "Menunggu" : undefined} />
            {data.statusTindakan === "sudah_diverifikasi" && <Badge className={statusStyle[data.status]}>{APPLICATION_UNIT_STATUS_LABELS[data.status]}</Badge>}
          </div>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            {data.nim && <span className="font-mono tabular-nums">{data.nim}</span>}
            <span>{data.period}</span>
            {data.decidedAt && <time dateTime={data.decidedAt} className="font-mono tabular-nums">{dateTime.format(new Date(data.decidedAt))} WIB</time>}
            {data.statusTindakan === "belum_diverifikasi" && <WaitingDays days={data.waitingDays} />}
          </p>
        </header>
        <Separator />
        <div className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-base font-semibold">Checklist persyaratan unit</h3>
            <span className="text-xs text-muted-foreground">
              <span className="font-mono tabular-nums">{uploadedCount}/{data.items.length}</span> berkas
            </span>
          </div>
          {data.items.length > 0 && (
            <Progress.Root value={uploadedCount} max={data.items.length} aria-label="Progres unggahan berkas"
              aria-valuetext={`${uploadedCount} dari ${data.items.length} berkas diunggah`}>
              <Progress.Track className="relative h-1.5 overflow-hidden rounded-full bg-muted">
                <Progress.Indicator className={cn("h-full rounded-full", uploadedCount === data.items.length || data.statusTindakan === "sudah_diverifikasi" ? "bg-verified-text" : "bg-revision-text")} transition={{ duration: reduced ? 0 : 0.15, ease: "easeOut" }} />
              </Progress.Track>
            </Progress.Root>
          )}
        </div>
        {data.items.length === 0 ? <Empty><EmptyTitle>Unit ini tidak memiliki persyaratan</EmptyTitle></Empty> : (
          <ul className="divide-y rounded-lg border bg-surface">
            {data.items.map((item, index) => (
              <li key={index} className="space-y-3 p-3 sm:p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="min-w-0 text-sm font-semibold wrap-anywhere">{item.name}</h4>
                  <Badge className={item.document ? "bg-verified-surface text-verified-text" : "bg-muted text-muted-foreground"}>
                    {item.document ? "Terunggah" : "Belum diunggah"}
                  </Badge>
                </div>
                <p className="max-w-[68ch] whitespace-pre-line text-[13px]/5 text-muted-foreground wrap-anywhere">{item.instructions}</p>
                {item.document ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="min-w-0 font-mono text-xs/5 tabular-nums wrap-anywhere">
                      {item.document.fileName} · {number.format(item.document.sizeBytes / 1024)} KB · {mimeLabel[item.document.mimeType]}
                    </p>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Button variant="outline" size="sm" className="min-h-11" aria-label={`Pratinjau ${item.document.fileName}`}
                        onPointerEnter={() => {
                          if (!item.document?.mimeType.startsWith("image/")) return;
                          const href = `/api/documents/${encodeURIComponent(item.document.id)}`;
                          if (Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[rel="preload"][as="image"]')).some((link) => link.getAttribute("href") === href)) return;
                          const preload = document.createElement("link");
                          preload.rel = "preload";
                          preload.as = "image";
                          preload.href = href;
                          preload.fetchPriority = "low";
                          preload.addEventListener("error", () => preload.remove(), { once: true });
                          document.head.append(preload);
                        }}
                        onClick={(event) => item.document && setPreview({ document: item.document, trigger: event.currentTarget })}>
                        <Eye aria-hidden /> Pratinjau
                      </Button>
                      <a className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-h-11")}
                        aria-label={`Unduh ${item.document.fileName}`}
                        href={`/api/documents/${encodeURIComponent(item.document.id)}?download=1`}>
                        <Download aria-hidden /> Unduh
                      </a>
                    </div>
                  </div>
                ) : (
                  <Empty className="flex-row justify-start gap-2 border-dashed bg-muted/40 px-3 py-2.5 text-left">
                    <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <EmptyDescription className="text-foreground">Berkas belum diunggah.</EmptyDescription>
                  </Empty>
                )}
              </li>
            ))}
          </ul>
        )}
        {data.items.length > 0 && <p className="text-xs text-muted-foreground">Persetujuan atau permintaan revisi diberikan pada tahap verifikasi berikutnya.</p>}
      </motion.div>}
      {preview && <DocumentPreview document={preview.document} trigger={preview.trigger} onClose={() => setPreview(undefined)} />}
    </section>
  );
}

export function VerifierUnitChecklist({ unit }: { unit: VerifierUnit }) {
  const selected = useSearchParams().get("applicationId");
  const query = useRequirementData<VerifierChecklist>(selected ? verifierChecklistUrl(unit, selected) : undefined);
  const trigger = useRef<HTMLElement>(null);
  const queueScroll = useRef(0);

  function changeSelection(id: string | null) {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("applicationId", id);
    else url.searchParams.delete("applicationId");
    window.history.pushState(null, "", url);
  }

  function backToQueue() {
    changeSelection(null);
    requestAnimationFrame(() => {
      const target = trigger.current?.isConnected ? trigger.current : document.getElementById("verifier-queue-title");
      window.scrollTo({ top: queueScroll.current, behavior: "instant" });
      target?.focus({ preventScroll: trigger.current === target });
    });
  }

  return (
    <PortalShell portalTitle={VERIFIER_UNIT_LABELS[unit]} roleBadge="Verifikator" showIdentity={false}
      detailLabel={selected ? query.data?.student ?? "Detail pengajuan" : undefined}>
      <div hidden={Boolean(selected)}>
        <VerifierQueue key={unit} unit={unit} onOpen={(id, element) => {
          trigger.current = element;
          queueScroll.current = window.scrollY;
          changeSelection(id);
        }} />
      </div>
      {selected && <ChecklistDetail key={selected} query={query} onBack={backToQueue} />}
    </PortalShell>
  );
}
