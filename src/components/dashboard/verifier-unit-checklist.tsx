"use client";

import { ArrowLeft } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Empty, EmptyTitle } from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { APPLICATION_UNIT_STATUS_LABELS } from "@/lib/admin-applications";
import type { VerifierUnit } from "@/lib/auth-types";
import type { RequirementPage, VerifierChecklist, VerifierRequirements } from "@/lib/yudisium-requirements";
import { RequirementLoadState, RequirementPager, useRequirementData } from "./requirement-controls";

const endpoint = "/api/verifiers/yudisium-requirements";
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

function ChecklistDetail({ unit, applicationId, onBack }: {
  unit: VerifierUnit;
  applicationId: string;
  onBack: () => void;
}) {
  const query = useRequirementData<VerifierChecklist>(`${endpoint}/detail?${new URLSearchParams({ unit, applicationId })}`);
  const [preview, setPreview] = useState<{ document: NonNullable<VerifierChecklist["items"][number]["document"]>; trigger: HTMLElement }>();
  const backButton = useRef<HTMLButtonElement>(null);
  const data = query.data;
  useEffect(() => backButton.current?.focus(), []);

  return (
    <section className="min-w-0 max-w-3xl space-y-4">
      <Button ref={backButton} variant="ghost" className="-ml-2 min-h-11" onClick={onBack}><ArrowLeft aria-hidden /> Kembali ke antrean</Button>
      {query.pending && <div role="status" className="space-y-3">
        <span className="sr-only">Memuat checklist pengajuan</span>
        <Skeleton className="h-20 rounded-lg" /><Skeleton className="h-32 rounded-lg" />
      </div>}
      <RequirementLoadState pending={false} error={query.error} retry={query.retry} />
      {data && <>
        <header className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="min-w-0 text-base font-semibold wrap-anywhere">{data.student}</h2>
            <Badge className={statusStyle[data.status]}>{APPLICATION_UNIT_STATUS_LABELS[data.status]}</Badge>
          </div>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            {data.nim && <span className="font-mono tabular-nums">{data.nim}</span>}
            <span>{data.period}</span>
            {data.decidedAt && <time dateTime={data.decidedAt} className="font-mono tabular-nums">{dateTime.format(new Date(data.decidedAt))} WIB</time>}
          </p>
        </header>
        <Separator />
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-semibold">Checklist persyaratan unit</h3>
          <span className="text-xs text-muted-foreground">
            <span className="font-mono tabular-nums">{data.items.filter((item) => item.document).length}/{data.items.length}</span> berkas
          </span>
        </div>
        {data.items.length === 0 ? <Empty><EmptyTitle>Unit ini tidak memiliki persyaratan</EmptyTitle></Empty> : (
          <ul className="divide-y rounded-lg border bg-surface">
            {data.items.map((item, index) => (
              <li key={index} className="space-y-3 p-3 sm:p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h4 className="min-w-0 text-sm font-semibold wrap-anywhere">{item.name}</h4>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className={statusStyle[data.status]}>{data.statusTindakan === "sudah_diverifikasi" ? "Sudah diverifikasi" : "Belum diverifikasi"}</Badge>
                    {data.statusTindakan === "belum_diverifikasi" && <span className="text-xs text-muted-foreground">
                      <span className="font-mono tabular-nums">{data.waitingDays}</span> hari
                    </span>}
                  </div>
                </div>
                <p className="max-w-[68ch] whitespace-pre-line text-[13px]/5 text-muted-foreground wrap-anywhere">{item.instructions}</p>
                {item.document ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="min-w-0 font-mono text-xs/5 tabular-nums wrap-anywhere">
                      {item.document.fileName} · {number.format(item.document.sizeBytes / 1024)} KB · {mimeLabel[item.document.mimeType]}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" className="min-h-11" aria-label={`Pratinjau ${item.document.fileName}`}
                        onClick={(event) => item.document && setPreview({ document: item.document, trigger: event.currentTarget })}>Pratinjau</Button>
                      <a className={buttonVariants({ variant: "outline", size: "sm", className: "min-h-11" })}
                        aria-label={`Unduh ${item.document.fileName}`}
                        href={`/api/documents/${encodeURIComponent(item.document.id)}?download=1`}>Unduh</a>
                    </div>
                  </div>
                ) : <p className="text-xs text-muted-foreground">Berkas belum diunggah.</p>}
              </li>
            ))}
          </ul>
        )}
      </>}
      {preview && <DocumentPreview document={preview.document} trigger={preview.trigger} onClose={() => setPreview(undefined)} />}
    </section>
  );
}

export function VerifierUnitChecklist({ unit }: { unit: VerifierUnit }) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string>();
  const queue = useRequirementData<RequirementPage<VerifierRequirements>>(`${endpoint}?page=${page}`);
  if (selected) return <ChecklistDetail unit={unit} applicationId={selected} onBack={() => {
    setSelected(undefined);
    requestAnimationFrame(() => document.getElementById(`checklist-${selected}`)?.focus());
  }} />;

  return (
    <section className="min-w-0 max-w-3xl space-y-3">
      <h2 className="text-base font-semibold">Antrean unit</h2>
      <RequirementLoadState {...queue} />
      {queue.data?.rows.length === 0 && <Empty><EmptyTitle>Belum ada pengajuan di halaman ini</EmptyTitle></Empty>}
      {queue.data && queue.data.rows.length > 0 && (
        <ul className="divide-y rounded-lg border bg-surface">
          {queue.data.rows.map((row) => (
            <li className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4" key={row.id}>
              <div className="min-w-0">
                <p className="text-sm font-semibold wrap-anywhere">{row.student}</p>
                <p className="flex flex-wrap gap-x-2 text-xs text-muted-foreground wrap-anywhere">
                  {row.nim && <span className="font-mono tabular-nums">{row.nim}</span>}
                  <span>{row.period}</span>
                </p>
              </div>
              <Button variant="outline" size="sm" className="min-h-11" id={`checklist-${row.id}`} aria-label={`Buka checklist ${row.student}`}
                onClick={() => setSelected(row.id)}>Buka checklist</Button>
            </li>
          ))}
        </ul>
      )}
      {queue.data && <RequirementPager page={page} hasNext={queue.data.hasNext} onChange={setPage} label="Halaman antrean unit" />}
    </section>
  );
}
