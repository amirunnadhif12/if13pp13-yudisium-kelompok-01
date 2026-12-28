"use client";

import { Dialog } from "@animate-ui/react/primitives/base-ui/dialog";
import { X } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { DashboardAlert } from "@/components/dashboard/dashboard-alert";
import { WorkspaceButton, WorkspaceField } from "@/components/dashboard/workspace-controls";
import { Input } from "@/components/ui/input";
import {
  isYudisiumPeriodScheduleOrdered, normalizePeriodTime, periodStatusAction, YUDISIUM_PERIOD_CODE_MAX,
  YUDISIUM_PERIOD_NAME_MAX, YUDISIUM_PERIOD_ORDER_ERROR, type YudisiumPeriod,
} from "@/lib/yudisium-periods";
import { wibDateTime, YudisiumPeriodDateTime, type PeriodDateTime } from "./yudisium-period-date-time";

export type PeriodAction = { trigger: HTMLButtonElement } & (
  { kind: "create"; period?: never } | { kind: "schedule" | "status"; period: YudisiumPeriod }
);

type ScheduleField = "startsAt" | "endsAt";
type ScheduleError = { field: ScheduleField; target: "date" | "time"; message: string };
type ScheduleDraft = Record<ScheduleField, PeriodDateTime>;

function dateTimeDraft(value?: string | null): PeriodDateTime {
  const [date, time = ""] = wibDateTime(value).split("T");
  return { date, time };
}

function preserveTimestamp(value: string, previous?: string | null) {
  return previous && wibDateTime(previous) === value.slice(0, 16) ? previous : value;
}

function readSchedule(draft: ScheduleDraft) {
  const { startsAt, endsAt } = draft;
  const minimumTime = startsAt.date && startsAt.date === endsAt.date ? normalizePeriodTime(startsAt.time) : null;
  if (endsAt.date && (endsAt.date < startsAt.date || minimumTime === "23:59")) {
    return { issue: { field: "endsAt", target: "date", message: YUDISIUM_PERIOD_ORDER_ERROR } satisfies ScheduleError, live: true };
  }

  const schedule = { startsAt: "", endsAt: "" };
  for (const field of ["startsAt", "endsAt"] as const) {
    const { date, time: typedTime } = draft[field];
    const time = normalizePeriodTime(typedTime);
    const label = field === "startsAt" ? "mulai" : "batas";
    if (!date) return { issue: { field, target: "date", message: `Pilih tanggal ${label} pendaftaran.` } satisfies ScheduleError };
    if (!time) return { issue: { field, target: "time", message: `Masukkan jam ${label} dalam format 24 jam, misalnya 07:00.` } satisfies ScheduleError, timeFormat: Boolean(typedTime.trim()) };
    schedule[field] = `${date}T${time}:00+07:00`;
  }
  if (!isYudisiumPeriodScheduleOrdered(Date.parse(schedule.startsAt), Date.parse(schedule.endsAt))) {
    return { issue: { field: "endsAt", target: "time", message: YUDISIUM_PERIOD_ORDER_ERROR } satisfies ScheduleError, live: true };
  }
  return { schedule };
}

export function YudisiumPeriodDialog({ action, onClose, onSaved, onReload }: {
  action: PeriodAction;
  onClose: () => void;
  onSaved: (period: YudisiumPeriod) => void;
  onReload: () => void;
}) {
  const { kind, period, trigger } = action;
  const [open, setOpen] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [scheduleError, setScheduleError] = useState<ScheduleError>();
  const [draft, setDraft] = useState<ScheduleDraft>(() => ({ startsAt: dateTimeDraft(period?.startsAt), endsAt: dateTimeDraft(period?.endsAt) }));
  const [stale, setStale] = useState(false);
  const request = useRef(false);
  const result = useRef<YudisiumPeriod>(null);
  const reload = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const reduced = useReducedMotion();
  const transition = { duration: reduced ? 0 : 0.16 };
  const statusChange = kind === "status";
  const validation = statusChange ? undefined : readSchedule(draft);
  const liveError = scheduleError ?? (validation?.live ? validation.issue : undefined);
  const timeFormatError = validation?.timeFormat ? validation.issue : undefined;
  const verb = statusChange ? periodStatusAction(action.period) : kind === "schedule" ? "Simpan jadwal" : "Buat periode";

  useEffect(() => {
    if (scheduleError && !pending) {
      form.current?.querySelector<HTMLElement>(`#period-${scheduleError.field}-${scheduleError.target}`)?.focus();
    }
  }, [scheduleError, pending]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current || stale || result.current) return;
    const fields = new FormData(event.currentTarget);
    const { schedule, issue } = validation ?? {};
    if (issue) {
      setScheduleError(issue);
      return;
    }
    const changes = schedule && {
      startsAt: preserveTimestamp(schedule.startsAt, period?.startsAt),
      endsAt: preserveTimestamp(schedule.endsAt, period?.endsAt),
    };
    const input = period ? {
      periodId: period.id, expectedUpdatedAt: period.updatedAt, confirmed: true,
      ...(statusChange ? { isActive: !period.isActive } : changes),
    } : { code: String(fields.get("code") ?? "").trim(), name: String(fields.get("name") ?? "").trim(), ...changes };
    request.current = true;
    setPending(true);
    setError("");
    setScheduleError(undefined);
    try {
      const response = await fetch("/api/admin/yudisium-periods", {
        method: period ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const body = await response.json();
      if (!response.ok) {
        const fieldError = body.error?.fields?.find((item: { field: string }) => item.field === "endsAt" || item.field === "startsAt");
        if (fieldError && !statusChange) {
          setScheduleError({ field: fieldError.field, target: "time", message: fieldError.message });
        } else {
          setError(body.error?.message ?? "Perubahan gagal disimpan.");
        }
        setStale(Boolean(period && (response.status === 404 || response.status === 409)));
        return;
      }
      result.current = body.data;
      setOpen(false);
    } catch {
      setError("Perubahan gagal disimpan. Coba lagi.");
    } finally {
      request.current = false;
      setPending(false);
    }
  }

  function updateDraft(field: ScheduleField, part: keyof PeriodDateTime, value: string) {
    setDraft((current) => current[field][part] === value ? current : { ...current, [field]: { ...current[field], [part]: value } });
    setScheduleError(undefined);
  }

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!request.current) setOpen(next); }}
      onOpenChangeComplete={(visible) => {
        if (visible) return;
        if (result.current) onSaved(result.current);
        else if (reload.current) onReload();
        else onClose();
      }}>
      <Dialog.Portal>
        <Dialog.Backdrop transition={transition} className="fixed inset-0 z-40 bg-black/35" />
        <Dialog.Popup initialFocus={statusChange ? cancel : undefined} finalFocus={() => trigger.isConnected ? trigger : undefined}
          transition={transition} className="outline-none fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[31rem] -translate-x-1/2 -translate-y-1/2 overflow-y-auto [scrollbar-gutter:stable] rounded-lg border bg-popover shadow-overlay p-4 text-foreground filter-none! transform-none! sm:p-6">
          <form ref={form} onSubmit={save} className="grid gap-4">
            <div className="relative min-w-0 space-y-1 pe-11">
              <Dialog.Title className="text-lg leading-6 font-semibold">{kind === "schedule" ? "Ubah jadwal" : `${verb}${statusChange ? "?" : ""}`}</Dialog.Title>
              <Dialog.Description className="text-sm wrap-anywhere text-muted-foreground">
                {period?.name ?? "Pendaftaran baru dibuka setelah diaktifkan."}
              </Dialog.Description>
              <div className="absolute end-0 -top-1.5">
                <Dialog.Close render={<WorkspaceButton small variant="ghost" type="button" disabled={pending}
                  className="size-11 sm:size-8" aria-label="Tutup dialog" />}><X aria-hidden /></Dialog.Close>
              </div>
            </div>
            {kind === "status" && <p className="text-sm text-muted-foreground">{action.period.isActive
              ? "Mahasiswa tidak dapat mengirim pengajuan baru atau revisi. Pengajuan yang sudah masuk tetap dapat dipantau."
              : "Mahasiswa bisa mengirim pengajuan baru dan revisi selama jadwal berlaku. Jika batas pendaftaran sudah lewat, perbarui jadwal terlebih dahulu."}</p>}
            {!period && <>
              <WorkspaceField label="Kode periode" htmlFor="period-code">
                <Input id="period-code" name="code" required maxLength={YUDISIUM_PERIOD_CODE_MAX} pattern="[A-Za-z0-9](?:[A-Za-z0-9]|/|-)*"
                  className="min-h-11 bg-control-surface uppercase sm:min-h-(--workspace-control)" />
              </WorkspaceField>
              <WorkspaceField label="Nama periode" htmlFor="period-name">
                <Input id="period-name" name="name" required maxLength={YUDISIUM_PERIOD_NAME_MAX}
                  className="min-h-11 bg-control-surface sm:min-h-(--workspace-control)" />
              </WorkspaceField>
            </>}
            {!statusChange && (
              <div className="grid gap-4">
                <YudisiumPeriodDateTime field="startsAt" label="Mulai pendaftaran" value={draft.startsAt} disabled={pending}
                  error={liveError?.field === "startsAt" ? liveError : undefined}
                  timeFormatError={timeFormatError?.field === "startsAt" ? timeFormatError.message : undefined}
                  onChange={(part, value) => updateDraft("startsAt", part, value)} />
                <YudisiumPeriodDateTime field="endsAt" label="Batas pendaftaran" value={draft.endsAt} disabled={pending}
                  minDate={draft.startsAt.date} minExclusiveTime={draft.startsAt.date === draft.endsAt.date ? normalizePeriodTime(draft.startsAt.time) : null}
                  error={liveError?.field === "endsAt" ? liveError : undefined}
                  timeFormatError={timeFormatError?.field === "endsAt" ? timeFormatError.message : undefined}
                  onChange={(part, value) => updateDraft("endsAt", part, value)} />
                <p className="text-xs text-muted-foreground">Waktu menggunakan WIB (UTC+7).{kind === "schedule" && !period.isActive && " Jadwal berlaku setelah pendaftaran diaktifkan."}</p>
              </div>
            )}
            {error && <DashboardAlert variant="error" role="alert">{error}</DashboardAlert>}
            <div className="flex flex-wrap justify-end gap-2 max-sm:[&_button]:min-h-11">
              <WorkspaceButton ref={cancel} variant="outline" disabled={pending} onClick={() => setOpen(false)}>Batal</WorkspaceButton>
              {stale ? (
                <WorkspaceButton onClick={() => { reload.current = true; setOpen(false); }}>Muat ulang daftar</WorkspaceButton>
              ) : (
                <WorkspaceButton type="submit" variant={statusChange && period?.isActive ? "destructive" : "default"} pending={pending} disabled={Boolean(validation?.issue)}>{verb}</WorkspaceButton>
              )}
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
