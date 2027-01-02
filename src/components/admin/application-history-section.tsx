"use client";

import { CirclePlay, CircleStop, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { CircleCheck } from "@/components/animate-ui/icons/circle-check";
import { CircleX } from "@/components/animate-ui/icons/circle-x";
import { Callout, type CalloutVariant, DashboardAlert } from "@/components/dashboard/dashboard-alert";
import {
  WorkspaceButton as Button,
  WorkspaceCombobox,
} from "@/components/dashboard/workspace-controls";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  APPLICATION_VERIFICATION_EVENT_LABELS,
  WHOLE_APPLICATION_LABEL,
  type AdminApplicationHistoryResponse,
  type AdminApplicationVerificationEvent,
  type ApplicationVerificationActorRole,
  type ApplicationVerificationEventType,
} from "@/lib/admin-applications";
import {
  VERIFIER_UNITS,
  VERIFIER_UNIT_LABELS,
  type VerifierUnit,
} from "@/lib/auth-types";

const historyDateTime = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});

const unitFilterOptions = [
  { value: "", label: "Semua unit" },
  ...VERIFIER_UNITS.map((unit) => ({
    value: unit,
    label: VERIFIER_UNIT_LABELS[unit],
  })),
];

const eventStyles: Record<
  ApplicationVerificationEventType,
  { badge: string; dot: string; note: CalloutVariant; noteTitle: string }
> = {
  approved: {
    badge: "bg-verified-surface text-verified-text border-verified-text/20",
    dot: "bg-unit-approved",
    note: "success",
    noteTitle: "Catatan Verifikator",
  },
  rejected: {
    badge: "bg-rejected-surface text-rejected-text border-rejected-text/20",
    dot: "bg-unit-rejected",
    note: "error",
    noteTitle: "Alasan Penolakan",
  },
  resubmitted: {
    badge: "bg-revision-surface text-revision-text border-revision-text/20",
    dot: "bg-unit-pending",
    note: "info",
    noteTitle: "Catatan Pengajuan Ulang",
  },
  stopped: {
    badge: "bg-secondary text-secondary-foreground",
    dot: "bg-muted-foreground",
    note: "info",
    noteTitle: "Alasan Penghentian",
  },
  reactivated: {
    badge: "bg-secondary text-secondary-foreground",
    dot: "bg-muted-foreground",
    note: "info",
    noteTitle: "Catatan",
  },
};

const actorRoleLabels: Record<ApplicationVerificationActorRole, string> = {
  verifikator: "Verifikator",
  mahasiswa: "Mahasiswa",
  admin: "Admin",
};

function EventBadge({ eventType }: { eventType: ApplicationVerificationEventType }) {
  const { badge } = eventStyles[eventType];
  return (
    <Badge
      variant="outline"
      className={`h-auto gap-2 rounded-sm px-2 py-1 text-xs leading-4 ${badge}`}
    >
      {eventType === "approved" && (
        <CircleCheck size={13} className="shrink-0" aria-hidden />
      )}
      {eventType === "rejected" && (
        <CircleX size={13} className="shrink-0" aria-hidden />
      )}
      {eventType === "resubmitted" && (
        <RotateCcw className="size-3 shrink-0" aria-hidden />
      )}
      {eventType === "stopped" && <CircleStop className="size-3 shrink-0" aria-hidden />}
      {eventType === "reactivated" && <CirclePlay className="size-3 shrink-0" aria-hidden />}
      {APPLICATION_VERIFICATION_EVENT_LABELS[eventType]}
    </Badge>
  );
}

function VerificationHistoryItem({
  event,
}: {
  event: AdminApplicationVerificationEvent;
}) {
  const { dot, note, noteTitle } = eventStyles[event.eventType];

  return (
    <li className="relative pl-4">
      <span
        aria-hidden="true"
        className={`absolute top-4 -left-[6px] size-2.5 rounded-full ring-2 ring-popover ${dot}`}
      />
      <article className="min-w-0 space-y-2 rounded-lg border bg-surface p-3">
        <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h4 className="min-w-0 text-sm leading-5 font-semibold wrap-anywhere">
              {event.unit ? VERIFIER_UNIT_LABELS[event.unit] : WHOLE_APPLICATION_LABEL}
            </h4>
            <EventBadge eventType={event.eventType} />
          </div>
          <time
            dateTime={event.createdAt}
            className="font-mono text-xs leading-5 text-muted-foreground tabular-nums"
          >
            {historyDateTime.format(new Date(event.createdAt))} WIB
          </time>
        </header>

        <p className="text-sm leading-5 text-muted-foreground wrap-anywhere">
          <span>{actorRoleLabels[event.actorRole]}: </span>
          <span className="font-medium text-foreground">{event.actorName}</span>
          {event.actorEmail && <span> ({event.actorEmail})</span>}
        </p>

        {event.reason && (
          <Callout variant={note} title={noteTitle}>
            <p className="whitespace-pre-wrap">{event.reason}</p>
          </Callout>
        )}
      </article>
    </li>
  );
}

export function ApplicationHistorySection({
  applicationId,
  open,
  onAccessLost,
}: {
  applicationId: string;
  open: boolean;
  onAccessLost: () => Promise<void>;
}) {
  const [unit, setUnit] = useState<VerifierUnit | "">("");
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<
    { data: AdminApplicationHistoryResponse } | { error: string }
  >();

  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    const query = new URLSearchParams({ applicationId });
    if (unit) {
      query.set("unit", unit);
    }

    async function load() {
      if (abort.signal.aborted) return;
      try {
        const response = await fetch(`/api/admin/applications/history?${query}`, {
          signal: abort.signal,
          cache: "no-store",
        });
        const body = await response.json().catch(() => null);
        if (abort.signal.aborted) return;

        if (response.status === 401 || response.status === 403) {
          setResult({ error: "Akses ke riwayat keputusan berakhir." });
          void onAccessLost();
          return;
        }
        if (!response.ok || !body?.data) {
          setResult({
            error:
              body?.error?.message ?? "Riwayat keputusan verifikator gagal dimuat.",
          });
          return;
        }
        setResult({ data: body.data as AdminApplicationHistoryResponse });
      } catch {
        if (!abort.signal.aborted) {
          setResult({
            error:
              "Riwayat keputusan verifikator gagal dimuat. Periksa koneksi Anda.",
          });
        }
      }
    }

    queueMicrotask(() => void load());
    return () => abort.abort();
  }, [applicationId, attempt, onAccessLost, open, unit]);

  const data = result && "data" in result ? result.data : undefined;
  const error = result && "error" in result ? result.error : undefined;

  return (
    <section
      className="space-y-3 border-t pt-4"
      aria-labelledby="verification-history-heading"
      aria-busy={!result}
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h3
            id="verification-history-heading"
            className="text-sm font-semibold"
          >
            Riwayat Pengajuan
          </h3>
          <p className="text-xs text-muted-foreground tabular-nums">
            {data
              ? `${data.events.length} peristiwa tercatat secara kronologis`
              : "Urutan kronologis dari peristiwa paling awal"}
          </p>
        </div>

        <div className="w-full sm:w-52">
          <WorkspaceCombobox
            id="verification-history-unit-filter"
            label="Filter unit"
            icon="unit"
            options={unitFilterOptions}
            value={unit}
            onChange={(next) => {
              setUnit(next as VerifierUnit | "");
              setResult(undefined);
            }}
          />
        </div>
      </div>

      {!result && (
        <div className="space-y-3 border-l-2 border-border pl-4 ml-2">
          <span className="sr-only" role="status">
            Memuat riwayat keputusan verifikator…
          </span>
          {[0, 1].map((item) => (
            <div key={item} className="space-y-2 rounded-lg border bg-surface p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-5 w-16" />
                </div>
                <Skeleton className="h-3.5 w-28" />
              </div>
              <Skeleton className="h-3.5 w-2/3" />
            </div>
          ))}
        </div>
      )}

      {error && (
        <div className="space-y-2">
          <DashboardAlert variant="error" role="alert">
            {error}
          </DashboardAlert>
          <Button
            variant="outline"
            onClick={() => {
              setResult(undefined);
              setAttempt((value) => value + 1);
            }}
          >
            Coba lagi
          </Button>
        </div>
      )}

      {data &&
        (data.events.length === 0 ? (
          <p className="rounded-md border bg-surface px-3 py-4 text-sm leading-5 text-muted-foreground">
            {unit
              ? `Belum ada riwayat keputusan untuk unit ${VERIFIER_UNIT_LABELS[unit]}.`
              : "Belum ada riwayat keputusan verifikator yang tercatat untuk pengajuan ini."}
          </p>
        ) : (
          <ol
            aria-labelledby="verification-history-heading"
            className="relative ml-2 space-y-3 border-l-2 border-border"
          >
            {data.events.map((event) => (
              <VerificationHistoryItem key={event.id} event={event} />
            ))}
          </ol>
        ))}
    </section>
  );
}
