"use client";

import { ArrowRight, CalendarClock, CircleCheck, CircleX, FileCheck, FileX, RotateCw, Send, Timer, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { ApplicationStatusBadge } from "@/components/admin/application-status";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import type { UnitReviewState } from "@/lib/admin-applications";
import { VERIFIER_UNITS, VERIFIER_UNIT_LABELS } from "@/lib/auth-types";
import { formatWib } from "@/lib/format-wib";
import {
  countPendingRevisions,
  type StudentApplicationOverview,
  type StudentClosedDrafts,
  type StudentOpenPeriod,
  type StudentSubmittedApplication,
} from "@/lib/student-applications";
import {
  daysLeft,
  deadlineText,
  draftProgress,
  fullDaysBetween,
  recentActivities,
  studentNextStep,
  type StudentHomeActivity,
  type StudentNextStep,
} from "@/lib/student-home";
import { revisionUnitId, STUDENT_APPLICATION_PATH, STUDENT_REVISION_PATH } from "@/lib/student-paths";
import { cn } from "@/lib/utils";
import { Callout, DashboardAlert } from "./dashboard-alert";
import { CountUp, MagneticAction } from "./micro-motion";
import { useStudentOverview } from "./use-student-overview";
import { WorkspaceButton, workspaceButtonClass } from "./workspace-controls";

const card = "rounded-xl border bg-surface shadow-card";
const panel = `min-w-0 overflow-hidden ${card}`;
const row = "flex min-h-11 items-center justify-between gap-3 px-4 py-3 sm:px-6";
const heading = "text-[length:var(--workspace-section)] leading-6 font-semibold";
const formatNumber = (value: number) => value.toLocaleString("id-ID");
const list = new Intl.ListFormat("id-ID", { type: "conjunction" });

const unitNames = (units: readonly Pick<UnitReviewState, "unit" | "status">[]) =>
  list.format(units.filter(({ status }) => status === "ditolak").map(({ unit }) => VERIFIER_UNIT_LABELS[unit]));

interface StepCopy {
  title: string;
  text: string;
  meta?: string;
  /** Outline means the student has nothing to do, so the button does not ask for attention. */
  action?: { label: string; href: string; quiet?: boolean };
}

function stepCopy(step: StudentNextStep, now: number): StepCopy {
  switch (step.kind) {
    case "perbaiki": {
      const { application } = step;
      const count = countPendingRevisions([application]);
      const ready = application.rejectedRequirements.filter(({ draft }) => draft).length;
      return {
        title: `${count} perbaikan perlu dikirim`,
        text: `${unitNames(application.units)} menolak berkas Anda. ${ready > 0 && ready === count
          ? "Semua berkas pengganti sudah tersimpan, tinggal dikirim ulang."
          : "Ganti berkasnya, lalu kirim ulang sebelum periode ditutup."}`,
        meta: `${application.periodName} · ${deadlineText(application.periodEndsAt, now)}`,
        action: { label: "Perbaiki berkas", href: STUDENT_REVISION_PATH },
      };
    }
    case "menunggu":
      return {
        title: "Berkas Anda sedang diperiksa",
        text: "Anda tidak perlu melakukan apa pun sekarang. Kami mengirim email jika ada unit yang menolak, atau setelah semua unit menyetujui.",
        meta: `${step.application.periodName} · ${deadlineText(step.application.periodEndsAt, now)}`,
        action: { label: "Lihat pengajuan", href: STUDENT_APPLICATION_PATH, quiet: true },
      };
    case "selesai":
      return {
        title: "Semua unit sudah menyetujui",
        text: "Pemeriksaan berkas selesai. Ini belum berarti lulus, karena kelulusan ditetapkan dalam sidang yudisium.",
        meta: `${step.application.periodName} · ${deadlineText(step.application.periodEndsAt, now)}`,
        action: { label: "Lihat pengajuan", href: STUDENT_APPLICATION_PATH, quiet: true },
      };
    case "perbaikan-ditutup":
      return {
        title: "Periode ditutup sebelum perbaikan selesai",
        text: `Penolakan dari ${unitNames(step.application.units)} belum diperbaiki, dan berkasnya tidak bisa diganti lagi. Hubungi Admin SIYudisium bila Anda masih perlu memperbaikinya.`,
        meta: step.application.periodName,
        action: { label: "Lihat alasan penolakan", href: STUDENT_REVISION_PATH },
      };
    case "tanpa-periode":
      return step.upcoming
        ? {
          title: "Periode berikutnya sudah dijadwalkan",
          text: `${step.upcoming.name} dibuka pada ${formatWib(step.upcoming.startsAt)}. Tombol untuk mengajukan muncul di sini setelah periode dibuka.`,
        }
        : { title: "Belum ada periode yang dibuka", text: "Tombol untuk mengajukan muncul di sini setelah Admin membuka periode yudisium." };
    default: {
      const { kind, period, stored, total } = step;
      const href = `${STUDENT_APPLICATION_PATH}?periode=${encodeURIComponent(period.id)}`;
      const meta = `${period.name} · ${deadlineText(period.endsAt, now)}`;
      if (kind === "kirim") return {
        title: "Berkas lengkap, tetapi belum dikirim",
        text: `Semua ${total} berkas sudah tersimpan sebagai draf. Unit baru bisa memeriksanya setelah Anda mengirim pengajuan.`,
        meta, action: { label: "Periksa dan kirim", href },
      };
      if (kind === "lanjutkan") return {
        title: "Lanjutkan pengajuan Anda",
        text: `${stored} dari ${total} berkas sudah tersimpan. Unggah ${total - stored} berkas lagi, lalu kirim pengajuan.`,
        meta, action: { label: "Lanjutkan", href },
      };
      return {
        title: "Mulai pengajuan yudisium",
        text: total > 0
          ? `Siapkan ${total} berkas persyaratan. Setiap berkas langsung tersimpan sebagai draf, jadi Anda bisa melanjutkannya nanti.`
          : "Periode ini tidak meminta berkas. Anda bisa langsung mengirim pengajuan.",
        meta, action: { label: "Mulai pengajuan", href },
      };
    }
  }
}

function NextStepCard({ step, now, onReload }: { step: StudentNextStep; now: number; onReload: () => void }) {
  const { title, text, meta, action } = stepCopy(step, now);
  return (
    <section aria-labelledby="langkah-berikutnya" data-step={step.kind}
      className={`flex flex-col gap-4 p-4 sm:p-6 md:flex-row md:items-center md:justify-between md:gap-8 ${card}`}>
      <div className="min-w-0 space-y-1">
        <h2 id="langkah-berikutnya" className="text-lg leading-7 font-semibold text-balance">{title}</h2>
        <p className="max-w-prose text-sm leading-5">{text}</p>
        {meta && (
          <p className="flex items-start gap-2 pt-1 text-sm leading-5 text-muted-foreground">
            <CalendarClock aria-hidden className="h-5 w-4 shrink-0" />
            <span className="min-w-0 wrap-anywhere">{meta}</span>
          </p>
        )}
      </div>
      {!action ? (
        <WorkspaceButton variant="outline" onClick={onReload} className="shrink-0 max-md:w-full">
          <RotateCw aria-hidden />Periksa lagi
        </WorkspaceButton>
      ) : action.quiet ? (
        <Link href={action.href} className={workspaceButtonClass({ variant: "outline", className: "shrink-0 max-md:w-full" })}>
          {action.label}<ArrowRight aria-hidden />
        </Link>
      ) : (
        <MagneticAction className="shrink-0">
          <Link href={action.href} className={workspaceButtonClass({ className: "max-md:w-full" })}>
            {action.label}<ArrowRight aria-hidden />
          </Link>
        </MagneticAction>
      )}
    </section>
  );
}

interface Stat { label: string; Icon: LucideIcon; value: number | string; of?: number; context: string }

function deadlineStat(endsAt: string | null, now: number): Stat {
  const days = daysLeft(endsAt, now);
  return {
    label: "Sisa Hari", Icon: CalendarClock,
    value: days ?? "–",
    context: endsAt ? Date.parse(endsAt) <= now ? "Periode sudah ditutup" : `Sampai ${formatWib(endsAt)}` : "Tanpa batas waktu",
  };
}

function applicationStats(application: StudentSubmittedApplication, now: number): Stat[] {
  const { approvedCount, pendingCount, rejectedCount, totalUnits } = application.progress;
  const { completedAt } = application;
  const reviewDays = completedAt ? fullDaysBetween(application.submittedAt, Date.parse(completedAt)) : 0;
  return [
    {
      label: "Unit Menyetujui", Icon: CircleCheck, value: approvedCount, of: totalUnits,
      context: pendingCount > 0 ? `${pendingCount} unit masih memeriksa` : completedAt ? `Selesai ${formatWib(completedAt)}` : "Semua unit sudah memberi keputusan",
    },
    {
      label: "Unit Menolak", Icon: CircleX, value: rejectedCount,
      context: rejectedCount > 0 ? "Perlu perbaikan" : "Tidak ada yang perlu diperbaiki",
    },
    completedAt
      ? { label: "Lama Pemeriksaan", Icon: Timer, value: reviewDays > 0 ? `${formatNumber(reviewDays)} hari` : "Kurang dari sehari", context: "Dari pengajuan sampai semua setuju" }
      : deadlineStat(application.periodEndsAt, now),
  ];
}

function draftStats(period: StudentOpenPeriod, now: number): Stat[] {
  const { stored, total } = draftProgress(period);
  return [
    { label: "Berkas Tersimpan", Icon: FileCheck, value: stored, of: total, context: "Sebagai draf, belum dikirim" },
    { label: "Berkas Kurang", Icon: FileX, value: total - stored, context: stored === total ? "Semua sudah lengkap" : "Perlu diunggah sebelum dikirim" },
    deadlineStat(period.endsAt, now),
  ];
}

function Stats({ stats }: { stats: Stat[] }) {
  return (
    <dl className="grid grid-cols-2 gap-4 md:grid-cols-3">
      {stats.map(({ label, Icon, value, of, context }) => (
        <div key={label} className={`flex min-w-0 flex-col justify-between gap-2 p-4 last:max-md:col-span-2 sm:p-6 ${card}`}>
          <dt className="flex items-start justify-between gap-2 text-sm font-medium">
            {label}<Icon aria-hidden className="h-5 w-4 shrink-0 text-muted-foreground" />
          </dt>
          <dd className="space-y-1">
            <span className="block text-2xl leading-8 font-bold tracking-tight tabular-nums">
              {typeof value === "number" ? <CountUp value={value} format={formatNumber} /> : value}
              {of !== undefined && <span className="text-base font-medium text-muted-foreground"> dari {of}</span>}
            </span>
            <span className="block text-xs leading-4 text-muted-foreground tabular-nums">{context}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function unitDetail(review: UnitReviewState, submittedAt: string, now: number) {
  if (review.status !== "menunggu") return review.decidedAt ? formatWib(review.decidedAt) : "";
  const days = fullDaysBetween(review.resubmittedAt ?? submittedAt, now);
  const wait = days > 0 ? `menunggu ${days} hari` : "menunggu kurang dari sehari";
  return review.revisionCount > 0 ? `Perbaikan ke-${review.revisionCount}, ${wait}` : wait[0].toUpperCase() + wait.slice(1);
}

function UnitStatuses({ application, now }: { application: StudentSubmittedApplication; now: number }) {
  return (
    <section className={panel} aria-labelledby="status-unit">
      <h2 id="status-unit" className={`px-4 pt-5 pb-3 sm:px-6 ${heading}`}>Status Enam Unit</h2>
      <ul role="list" className="pb-2">
        {application.units.map((review) => (
          <li key={review.unit} className={row}>
            <div className="min-w-0 wrap-anywhere">
              <p className="text-sm leading-5 font-medium">{VERIFIER_UNIT_LABELS[review.unit]}</p>
              <p className="text-xs leading-4 text-muted-foreground tabular-nums">{unitDetail(review, application.submittedAt, now)}</p>
              {review.status === "ditolak" && (
                <Link href={`${STUDENT_REVISION_PATH}#${revisionUnitId(application.id, review.unit)}`}
                  aria-label={`Lihat alasan penolakan ${VERIFIER_UNIT_LABELS[review.unit]}`}
                  className="control-focus inline-flex min-h-6 items-center rounded-sm text-xs font-medium underline underline-offset-4 pointer-coarse:min-h-11">
                  Lihat alasan
                </Link>
              )}
            </div>
            <span className="shrink-0"><ApplicationStatusBadge status={review.status} unit /></span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const activityLook: Record<StudentHomeActivity["type"], { Icon: LucideIcon; tone: string; text: (unit: string) => string }> = {
  approved: { Icon: CircleCheck, tone: "bg-verified-surface text-verified-text", text: (unit) => `${unit} menyetujui berkas Anda` },
  rejected: { Icon: CircleX, tone: "bg-rejected-surface text-rejected-text", text: (unit) => `${unit} menolak berkas Anda` },
  resubmitted: { Icon: RotateCw, tone: "bg-revision-surface text-revision-text", text: (unit) => `Anda mengirim perbaikan ke ${unit}` },
  submitted: { Icon: Send, tone: "bg-secondary text-foreground", text: () => "Anda mengirim pengajuan" },
};

function Activities({ application }: { application: StudentSubmittedApplication }) {
  return (
    <section className={panel} aria-labelledby="aktivitas">
      <h2 id="aktivitas" className={`px-4 pt-5 pb-3 sm:px-6 ${heading}`}>Aktivitas Terakhir</h2>
      <ol role="list" className="pb-2">
        {recentActivities(application).map(({ id, type, unit, createdAt }) => {
          const { Icon, tone, text } = activityLook[type];
          return (
            <li key={id} className={`${row} justify-start`}>
              <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-full", tone)}><Icon className="size-4" /></span>
              <div className="min-w-0 wrap-anywhere">
                <p className="text-sm leading-5 font-medium">{text(unit ? VERIFIER_UNIT_LABELS[unit] : "")}</p>
                <time dateTime={createdAt} className="block text-xs leading-4 text-muted-foreground tabular-nums">{formatWib(createdAt)}</time>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function UnitFiles({ period }: { period: StudentOpenPeriod }) {
  return (
    <section className={panel} aria-labelledby="berkas-unit">
      <h2 id="berkas-unit" className={`px-4 pt-5 pb-3 sm:px-6 ${heading}`}>Berkas per Unit</h2>
      <ul role="list" className="grid pb-2 md:grid-cols-2">
        {VERIFIER_UNITS.map((unit) => {
          const { stored, total } = draftProgress(period, unit);
          const complete = stored === total;
          return (
            <li key={unit} className={row}>
              <div className="min-w-0 wrap-anywhere">
                <p className="text-sm leading-5 font-medium">{VERIFIER_UNIT_LABELS[unit]}</p>
                <p className="text-xs leading-4 text-muted-foreground tabular-nums">{total > 0 ? `${stored} dari ${total} berkas tersimpan` : "Tidak meminta berkas"}</p>
              </div>
              {total > 0 && (
                <Badge variant="outline" className={cn("h-auto shrink-0 rounded-sm px-2 py-1 text-xs leading-4",
                  complete ? "border-verified-text/20 bg-verified-surface text-verified-text" : "bg-waiting-surface text-waiting-text")}>
                  {complete ? "Lengkap" : "Belum lengkap"}
                </Badge>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ClosedDraftNote({ drafts }: { drafts: StudentClosedDrafts[] }) {
  if (drafts.length === 0) return null;
  return (
    <Callout variant="info" title="Ada draf di periode yang tidak dibuka">
      {drafts.map(({ periodId, periodName, fileCount }) => <p key={periodId}>{periodName}: {fileCount} berkas, belum dikirim.</p>)}
      <p>Draf ini bisa dilanjutkan hanya jika periodenya dibuka. Untuk periode lain, berkasnya perlu diunggah lagi.</p>
    </Callout>
  );
}

/** Sections rise in one after the other. The dashboard's MotionConfig drops the movement for reduced motion. */
function Section({ order, children }: { order: number; children: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: order * 0.04, ease: [0.22, 1, 0.36, 1] }} className="min-w-0">
      {children}
    </motion.div>
  );
}

function HomeContent({ overview, onReload }: { overview: StudentApplicationOverview; onReload: () => void }) {
  // Set once per visit, and again when the student comes back to this tab.
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      setNow(Date.now());
      onReload();
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [onReload]);

  const step = studentNextStep(overview);
  return (
    <div className="space-y-4">
      <Section order={0}><NextStepCard step={step} now={now} onReload={onReload} /></Section>
      {"application" in step ? <>
        <Section order={1}><Stats stats={applicationStats(step.application, now)} /></Section>
        <Section order={2}>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <UnitStatuses application={step.application} now={now} />
            <Activities application={step.application} />
          </div>
        </Section>
      </> : <>
        {"period" in step && step.total > 0 && <>
          <Section order={1}><Stats stats={draftStats(step.period, now)} /></Section>
          <Section order={2}><UnitFiles period={step.period} /></Section>
        </>}
        <ClosedDraftNote drafts={overview.closedDrafts} />
      </>}
    </div>
  );
}

export function StudentHome() {
  const { result, reload, retry } = useStudentOverview();

  if (!result) {
    return (
      <div className="space-y-4" role="status" aria-busy="true">
        <span className="sr-only">Memuat ringkasan pengajuan…</span>
        <Skeleton className="h-32 rounded-xl bg-card" />
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          {[0, 1, 2].map((index) => <Skeleton key={index} className="h-32 rounded-xl bg-card last:max-md:col-span-2" />)}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-96 rounded-xl bg-card" />
          <Skeleton className="h-96 rounded-xl bg-card" />
        </div>
      </div>
    );
  }
  if ("error" in result) {
    return (
      <div className="space-y-2">
        <DashboardAlert variant="error" role="alert">{result.error}</DashboardAlert>
        <WorkspaceButton variant="outline" onClick={retry}>Coba lagi</WorkspaceButton>
      </div>
    );
  }
  return <HomeContent overview={result.data} onReload={reload} />;
}
