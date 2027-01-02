"use client";

import { ArrowRight, CalendarClock, RotateCw } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { APPLICATION_UNIT_STATUS_LABELS, type UnitReviewState } from "@/lib/admin-applications";
import { VERIFIER_UNITS } from "@/lib/auth-types";
import { formatWib, formatWibDate } from "@/lib/format-wib";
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
  fileChecklist,
  fullDaysBetween,
  recentActivities,
  studentNextStep,
  studentRejections,
  studentStages,
  urgentDeadline,
  type StudentNextStep,
} from "@/lib/student-home";
import { STUDENT_APPLICATION_PATH, STUDENT_REVISION_PATH } from "@/lib/student-paths";
import { cn } from "@/lib/utils";
import { ActivityTimeline } from "./student-activity-timeline";
import { Callout, DashboardAlert } from "./dashboard-alert";
import { MagneticAction } from "./micro-motion";
import { DeadlineCountdown } from "./student-deadline-countdown";
import { FileChecklist } from "./student-file-checklist";
import { RejectionReasons } from "./student-rejection-reasons";
import { StageTracker } from "./student-stage-tracker";
import { UnitProgress, type UnitProgressItem } from "./student-unit-progress";
import { useStudentOverview } from "./use-student-overview";
import { WorkspaceButton, workspaceButtonClass } from "./workspace-controls";

const card = "rounded-xl border bg-surface shadow-card";

/** Titles use capitals for each main word. Sentences and buttons only start with one. */
interface StepCopy {
  title: string;
  text: string;
  /** Outline means the student has nothing to do, so the button does not ask for attention. */
  action?: { label: string; href: string; quiet?: boolean };
}

function stepCopy(step: StudentNextStep): StepCopy {
  switch (step.kind) {
    case "perbaiki": {
      const { application } = step;
      const count = countPendingRevisions([application]);
      const ready = application.rejectedRequirements.filter(({ draft }) => draft).length;
      return {
        title: `Kirim ${count} Perbaikan`,
        text: ready > 0 && ready === count
          ? "Semua berkas pengganti sudah tersimpan. Tinggal dikirim ulang."
          : "Ganti berkas yang ditolak, lalu kirim ulang sebelum periode ditutup.",
        action: { label: "Perbaiki berkas", href: STUDENT_REVISION_PATH },
      };
    }
    case "menunggu":
      return {
        title: "Berkas Sedang Diperiksa",
        text: "Anda tidak perlu melakukan apa pun. Hasilnya kami kirim lewat email.",
        action: { label: "Lihat pengajuan", href: STUDENT_APPLICATION_PATH, quiet: true },
      };
    case "selesai":
      return {
        title: "Semua Unit Sudah Menyetujui",
        text: "Pemeriksaan berkas selesai. Kelulusan ditetapkan dalam sidang yudisium.",
        action: { label: "Lihat pengajuan", href: STUDENT_APPLICATION_PATH, quiet: true },
      };
    case "perbaikan-ditutup":
      return {
        title: "Periode Ditutup sebelum Perbaikan Selesai",
        text: "Berkas tidak bisa diganti lagi. Hubungi Admin SIYudisium bila Anda masih perlu memperbaikinya.",
        action: { label: "Lihat berkas ditolak", href: STUDENT_REVISION_PATH },
      };
    case "dihentikan":
      return {
        title: "Pengajuan Dihentikan",
        text: step.upcoming
          ? `${step.upcoming.name} dibuka pada ${formatWib(step.upcoming.startsAt)}. Tombol untuk mengajukan akan muncul di sini.`
          : "Tombol untuk mengajukan akan muncul di sini saat periode berikutnya dibuka.",
        action: { label: "Lihat pengajuan", href: STUDENT_APPLICATION_PATH, quiet: true },
      };
    case "tanpa-periode":
      return step.upcoming
        ? { title: step.upcoming.name, text: `Dibuka pada ${formatWib(step.upcoming.startsAt)}. Tombol untuk mengajukan akan muncul di sini.` }
        : { title: "Belum Ada Periode yang Dibuka", text: "Tombol untuk mengajukan akan muncul di sini setelah Admin membuka periode yudisium." };
    default: {
      const { kind, period, stored, total } = step;
      const href = applicationHref(period.id);
      if (kind === "kirim") return {
        title: "Berkas Lengkap, tetapi Belum Dikirim",
        text: "Unit baru bisa memeriksa setelah Anda mengirim pengajuan.",
        action: { label: "Periksa dan kirim", href },
      };
      if (kind === "lanjutkan") return {
        title: "Lanjutkan Pengajuan",
        text: `Unggah ${total - stored} berkas lagi, lalu kirim pengajuan.`,
        action: { label: "Lanjutkan", href },
      };
      return {
        title: "Mulai Pengajuan Yudisium",
        text: total > 0
          ? `Siapkan ${total} berkas. Setiap berkas langsung tersimpan, jadi bisa dilanjutkan nanti.`
          : "Periode ini tidak meminta berkas. Anda bisa langsung mengirim pengajuan.",
        action: { label: "Mulai pengajuan", href },
      };
    }
  }
}

const applicationHref = (periodId: string) => `${STUDENT_APPLICATION_PATH}?periode=${encodeURIComponent(periodId)}`;

/** Period and closing time. The exact date replaces the days when the countdown is on, so the two never disagree. */
function periodLine(step: StudentNextStep, now: number, urgent: boolean): string | null {
  if ("upcoming" in step) {
    if (!step.upcoming) return null;
    const days = daysLeft(step.upcoming.startsAt, now) ?? 0;
    return days <= 0 ? "Dibuka hari ini" : days === 1 ? "Dibuka besok" : `Dibuka ${days} hari lagi`;
  }
  const [name, endsAt] = "period" in step ? [step.period.name, step.period.endsAt] : [step.application.periodName, step.application.periodEndsAt];
  return `${name} · ${urgent ? `Ditutup ${formatWib(endsAt)}` : deadlineText(endsAt, now)}`;
}

function stageDetails(step: StudentNextStep): string[] {
  if ("upcoming" in step) return [];
  if ("period" in step) return [`${step.stored} dari ${step.total} berkas`, "", "", ""];
  const { submittedAt, completedAt, progress, documents } = step.application;
  return [documents.length > 0 ? `${documents.length} berkas` : "", formatWibDate(submittedAt), `${progress.approvedCount} dari ${progress.totalUnits} unit`, completedAt ? formatWibDate(completedAt) : ""];
}

/** The opening day of the next period, like a page from a desk calendar. */
function CalendarTile({ date }: { date: string }) {
  const [day, month, year] = formatWibDate(date).split(" ");
  return (
    <motion.div aria-hidden initial={{ opacity: 0, rotateX: -60 }} animate={{ opacity: 1, rotateX: 0 }}
      transition={{ type: "spring", visualDuration: 0.4, bounce: 0.3, delay: 0.1 }} style={{ transformPerspective: 400, transformOrigin: "top" }}
      className="w-20 shrink-0 overflow-hidden rounded-md border text-center">
      <p className="bg-primary py-1 text-xs leading-4 font-medium text-primary-foreground">{month} {year}</p>
      <p className="py-2 text-3xl leading-9 font-bold tabular-nums">{day}</p>
    </motion.div>
  );
}

/** What happened, or will happen, to an earlier application. */
function PreviousNote({ step }: { step: StudentNextStep }) {
  if (step.kind === "dihentikan") {
    return <Callout variant="info" title="Alasan dari Admin"><p className="whitespace-pre-line">{step.application.stopReason}</p></Callout>;
  }
  const previous = "previous" in step ? step.previous : null;
  if (!previous) return null;
  return previous.stoppedAt
    ? <Callout variant="info" title={`Pengajuan Anda di ${previous.periodName} dihentikan`}><p className="whitespace-pre-line">{previous.stopReason}</p></Callout>
    : <Callout variant="info" title={`Pengajuan Anda di ${previous.periodName} akan dihentikan saat pengajuan baru dikirim`}>
        <p>Berkasnya tidak bisa diperbaiki lagi karena periodenya tidak dibuka.</p>
      </Callout>;
}

function NextStepCard({ step, now, onReload }: { step: StudentNextStep; now: number; onReload: () => void }) {
  const { title, text, action } = stepCopy(step);
  const endsAt = urgentDeadline(step, now);
  const meta = periodLine(step, now, endsAt !== null);
  const stages = studentStages(step);
  return (
    <section aria-labelledby="langkah-berikutnya" data-step={step.kind} data-urgent={endsAt ? "" : undefined} className={cn("space-y-8 p-4 sm:p-6", card)}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between lg:gap-8">
        {"upcoming" in step && step.upcoming && <CalendarTile date={step.upcoming.startsAt} />}
        <div className="min-w-0 space-y-1 lg:flex-1">
          <h2 id="langkah-berikutnya" className="text-xl leading-7 font-semibold tracking-tight text-balance">{title}</h2>
          <p className="max-w-prose text-sm leading-5">{text}</p>
          {meta && (
            <p className="flex items-start gap-2 pt-1 text-sm leading-5 text-muted-foreground">
              <CalendarClock aria-hidden className="h-5 w-4 shrink-0" />
              <span className="min-w-0 wrap-anywhere tabular-nums">{meta}</span>
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-col gap-3 lg:items-end">
          {endsAt && <DeadlineCountdown key={endsAt} endsAt={endsAt} onExpire={onReload} />}
          {!action ? (
            <WorkspaceButton variant="outline" onClick={onReload} className="max-md:w-full md:w-fit">
              <RotateCw aria-hidden />Periksa lagi
            </WorkspaceButton>
          ) : action.quiet ? (
            <Link href={action.href} className={workspaceButtonClass({ variant: "outline", className: "max-md:w-full md:w-fit" })}>
              {action.label}<ArrowRight aria-hidden />
            </Link>
          ) : (
            <MagneticAction className="max-md:w-full md:w-fit">
              <Link href={action.href} className={workspaceButtonClass({ className: "max-md:w-full" })}>
                {action.label}<ArrowRight aria-hidden />
              </Link>
            </MagneticAction>
          )}
        </div>
      </div>
      <PreviousNote step={step} />
      {stages && <StageTracker states={stages} details={stageDetails(step)} />}
    </section>
  );
}

function reviewDetail(review: UnitReviewState, submittedAt: string, now: number) {
  if (review.status !== "menunggu") return review.decidedAt ? formatWibDate(review.decidedAt) : "";
  const days = fullDaysBetween(review.resubmittedAt ?? submittedAt, now);
  const wait = days > 0 ? `Sudah ${days} hari` : "Kurang dari sehari";
  return review.revisionCount > 0 ? `Perbaikan ke-${review.revisionCount} · ${wait}` : wait;
}

const statusOrder = { disetujui: 0, ditolak: 1, menunggu: 2 };

function ReviewProgress({ application, now, className }: { application: StudentSubmittedApplication; now: number; className?: string }) {
  const items = [...application.units].sort((left, right) => statusOrder[left.status] - statusOrder[right.status])
    .map((review): UnitProgressItem => ({
      unit: review.unit, status: review.status, statusLabel: APPLICATION_UNIT_STATUS_LABELS[review.status],
      detail: reviewDetail(review, application.submittedAt, now), hint: APPLICATION_UNIT_STATUS_LABELS[review.status],
      weight: 1, fill: review.status === "menunggu" ? 0 : 1,
    }));
  const { approvedCount, totalUnits } = application.progress;
  return <UnitProgress title="Progres Pemeriksaan" value={approvedCount} total={totalUnits} caption="unit menyetujui" items={items} className={className} />;
}

function DraftProgress({ period, className }: { period: StudentOpenPeriod; className?: string }) {
  const items = VERIFIER_UNITS.flatMap((unit): UnitProgressItem[] => {
    const { stored, total } = draftProgress(period, unit);
    if (total === 0) return [];
    const complete = stored === total;
    return [{ unit, status: complete ? "disetujui" : "menunggu", statusLabel: complete ? "Lengkap" : "Belum Lengkap",
      detail: `${stored} dari ${total} berkas`, hint: `${stored} dari ${total} berkas`, weight: total, fill: stored / total }];
  });
  const { stored, total } = draftProgress(period);
  return <UnitProgress title="Kelengkapan Berkas" value={stored} total={total} caption="berkas tersimpan" items={items} className={className} />;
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

const columns = "grid gap-4 *:min-w-0 lg:grid-cols-7";

/** Sections rise in one after the other. The dashboard's MotionConfig drops the movement for reduced motion. */
function Section({ order, children, className }: { order: number; children: ReactNode; className?: string }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: order * 0.04, ease: [0.22, 1, 0.36, 1] }} className={cn("min-w-0", className)}>
      {children}
    </motion.div>
  );
}

function HomeContent({ overview, onReload }: { overview: StudentApplicationOverview; onReload: () => void }) {
  // Set once per visit, and again when the student comes back to this tab or the deadline passes.
  const [now, setNow] = useState(Date.now);
  const refresh = useCallback(() => {
    setNow(Date.now());
    onReload();
  }, [onReload]);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  const step = studentNextStep(overview);
  const wide = "lg:col-span-4", narrow = "lg:col-span-3";
  return (
    <div className="space-y-4">
      <Section order={0}><NextStepCard step={step} now={now} onReload={refresh} /></Section>
      {(step.kind === "perbaiki" || step.kind === "perbaikan-ditutup") ? <>
        <Section order={1} className={columns}>
          <RejectionReasons applicationId={step.application.id} canRevise={step.application.canRevise} items={studentRejections(step.application)} className={wide} />
          <ReviewProgress application={step.application} now={now} className={narrow} />
        </Section>
        <Section order={2}><ActivityTimeline activities={recentActivities(step.application)} now={now} /></Section>
      </> : "application" in step ? <>
        {/* Nobody checks a stopped application, so waiting times would be wrong. */}
        {step.kind !== "dihentikan" && <Section order={1}><ReviewProgress application={step.application} now={now} /></Section>}
        <Section order={2}><ActivityTimeline activities={recentActivities(step.application)} now={now} /></Section>
      </> : <>
        {"period" in step && step.total > 0 && (
          <Section order={1} className={columns}>
            <FileChecklist files={fileChecklist(step.period)} href={applicationHref(step.period.id)} className={wide} />
            <DraftProgress period={step.period} className={narrow} />
          </Section>
        )}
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
        <Skeleton className="h-60 rounded-xl bg-card" />
        <div className={columns}>
          <Skeleton className="h-96 rounded-xl bg-card lg:col-span-4" />
          <Skeleton className="h-96 rounded-xl bg-card lg:col-span-3" />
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
