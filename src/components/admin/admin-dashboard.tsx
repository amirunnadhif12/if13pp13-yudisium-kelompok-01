"use client";

import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  CircleOff,
  Clock as ClockLucide,
  FileText,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { z } from "zod";
import { Clock } from "@/components/animate-ui/icons/clock";
import { useAuth } from "@/components/auth/auth-provider";
import {
  WorkspaceButton,
  WorkspaceCombobox,
  WorkspaceLink,
} from "@/components/dashboard/workspace-controls";
import { CountUp, followSpotlight } from "@/components/dashboard/micro-motion";
import { PageHeader } from "@/components/dashboard/page-header";
import { useAdminNavBadge } from "@/components/dashboard/workspace-shell";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ACTIVE_APPLICATION_STATUSES,
  APPLICATION_OVERALL_STATUS_LABELS,
  APPLICATION_VERIFICATION_EVENT_LABELS,
  WHOLE_APPLICATION_LABEL,
  type ActiveApplicationStatus,
  type ApplicationVerificationEventType,
} from "@/lib/admin-applications";
import { VERIFIER_UNIT_LABELS } from "@/lib/auth-types";
import { YUDISIUM_TIME_ZONE, type YudisiumPeriodPage } from "@/lib/yudisium-periods";
import type { adminDashboardResponse } from "@/server/auth/admin-dashboard";
import {
  StatusDistributionDonutChart,
  UnitQueueBarChart,
} from "./admin-dashboard-charts";

type Dashboard = z.infer<typeof adminDashboardResponse>;
type Period = YudisiumPeriodPage["periods"][number];
type StatKey = "total" | ActiveApplicationStatus;

const monitoring = "/dashboard/admin/applications";
const RECENT_ACTIVITIES_LIMIT = 5;
const stats: StatKey[] = ["total", ...ACTIVE_APPLICATION_STATUSES];

const dateTime = new Intl.DateTimeFormat("id-ID", {
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  timeZone: YUDISIUM_TIME_ZONE,
});
const number = new Intl.NumberFormat("id-ID");
const percent = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });

/** Dark only: the same colors as the status chart below. */
const metricTone: Record<StatKey, string> = {
  total: "dark:text-callout-info",
  menunggu: "dark:text-unit-pending",
  ditolak: "dark:text-unit-rejected",
  lengkap: "dark:text-unit-approved",
};

const metricMeta: Record<
  StatKey,
  {
    Icon: typeof FileText;
    context: (data: Dashboard) => string;
  }
> = {
  total: {
    Icon: FileText,
    context: (data) =>
      data.statistics.total === 0
        ? data.statistics.dihentikan > 0 ? `${number.format(data.statistics.dihentikan)} pengajuan dihentikan` : "Belum ada pengajuan tercatat"
        : data.period
          ? `Periode ${data.period.code}${data.statistics.dihentikan > 0 ? ` · ${number.format(data.statistics.dihentikan)} dihentikan` : ""}`
          : "Seluruh pengajuan pada periode ini",
  },
  menunggu: {
    Icon: ClockLucide,
    context: (data) =>
      data.statistics.total > 0
        ? `${percent.format((data.statistics.menunggu / data.statistics.total) * 100)}% dari total pengajuan`
        : "Menunggu pemeriksaan unit",
  },
  ditolak: {
    Icon: AlertCircle,
    context: (data) =>
      data.statistics.total > 0
        ? `${percent.format((data.statistics.ditolak / data.statistics.total) * 100)}% perlu perbaikan berkas`
        : "Perlu tindak lanjut mahasiswa",
  },
  lengkap: {
    Icon: CheckCircle2,
    context: (data) =>
      data.statistics.total > 0
        ? `${percent.format((data.statistics.lengkap / data.statistics.total) * 100)}% tingkat penyelesaian`
        : "Seluruh unit telah menyetujui",
  },
};

const eventToneClasses: Record<ApplicationVerificationEventType, string> = {
  approved: "bg-verified-surface text-verified-text",
  rejected: "bg-rejected-surface text-rejected-text",
  resubmitted: "bg-revision-surface text-revision-text",
  stopped: "bg-secondary text-secondary-foreground",
  reactivated: "bg-secondary text-secondary-foreground",
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  const initials = parts.map((part) => Array.from(part)[0]).join("").toUpperCase();
  return initials || "VR";
}

async function readData<T>(url: string, signal: AbortSignal, refreshUser: () => Promise<void>): Promise<T> {
  const response = await fetch(url, { cache: "no-store", signal });
  if (response.status === 401 || response.status === 403) {
    if (!signal.aborted) void refreshUser();
    throw new Error("Access lost");
  }
  if (!response.ok) throw new Error("Request failed");
  const { data } = await response.json() as { data: T };
  return data;
}

function MonitoringLink({ periodId, status, applicationId, spotlight, children, className }: {
  periodId: string;
  status?: ActiveApplicationStatus;
  applicationId?: string;
  spotlight?: boolean;
  children: React.ReactNode;
  className: string;
}) {
  return (
    <Link
      className={className}
      data-spotlight={spotlight ? "" : undefined}
      prefetch={applicationId ? false : undefined}
      href={{
        pathname: monitoring,
        query: { periodId, ...(status ? { status } : {}), ...(applicationId ? { applicationId } : {}) },
      }}
    >
      {children}
    </Link>
  );
}

const cardSurface = "rounded-xl border bg-card text-card-foreground shadow-card";
const metricClass = `relative flex min-w-0 flex-col justify-between gap-2 p-4 sm:p-6 ${cardSurface}`;
const listPanelClass = `min-w-0 overflow-hidden ${cardSurface}`;
const rowClass = "group flex min-h-11 cursor-pointer items-center justify-between gap-3 px-4 py-3 sm:px-6 outline-offset-[-3px] motion-safe:transition-colors motion-safe:duration-150 hover:bg-secondary/70 focus-visible:outline-2 focus-visible:outline-ring";
const footerLinkClass = "inline-flex min-h-9 items-center gap-1 rounded-sm text-xs font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:min-h-7";
const entranceEase = [0.22, 1, 0.36, 1] as const;

const formatNumber = (value: number) => number.format(value);

function Metrics({ data, counts }: { data: Dashboard; counts: Map<string, number> }) {
  return (
    <div role="group" aria-label="Ringkasan pengajuan" onPointerMove={followSpotlight} className="grid grid-cols-2 gap-4 @3xl:grid-cols-4">
      {stats.map((stat, index) => {
        const label = stat === "total" ? "Total Pengajuan" : APPLICATION_OVERALL_STATUS_LABELS[stat];
        const { Icon, context } = metricMeta[stat];
        const content = (
          <>
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 text-sm font-medium">
                {label}
              </span>
              <Icon aria-hidden className={`size-4 shrink-0 text-muted-foreground ${metricTone[stat]}`} />
            </div>
            <div className="space-y-1">
              <span className="block text-2xl leading-8 font-bold tracking-tight tabular-nums">
                <CountUp id={stat} value={data.statistics[stat]} format={formatNumber} memory={counts} />
              </span>
              <span className="block text-xs leading-4 text-muted-foreground tabular-nums">
                {context(data)}
              </span>
            </div>
          </>
        );
        return (
          <motion.div
            key={stat}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.99 }}
            transition={{
              opacity: { duration: 0.28, delay: index * 0.04, ease: entranceEase },
              y: { duration: 0.28, delay: index * 0.04, ease: entranceEase },
              scale: { duration: 0.12 },
            }}
            className="min-w-0"
          >
            {data.period ? (
              <MonitoringLink
                periodId={data.period.id}
                status={stat === "total" ? undefined : stat}
                spotlight
                className={`group h-full cursor-pointer ${metricClass} motion-safe:transition-[border-color,box-shadow] motion-safe:duration-150 hover:border-border hover:shadow-card focus-visible:outline-2 focus-visible:outline-ring`}
              >
                {content}
              </MonitoringLink>
            ) : (
              <div className={`h-full ${metricClass}`}>
                {content}
              </div>
            )}
          </motion.div>
        );
      })}
    </div>
  );
}

function DashboardCharts({ data }: { data: Dashboard }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, delay: 0.16, ease: entranceEase }}
      className="grid grid-cols-1 gap-4 @4xl:grid-cols-7"
    >
      <div className="min-w-0 @4xl:col-span-4">
        <UnitQueueBarChart
          unitQueues={data.unitQueues}
          totalApplications={data.statistics.total}
        />
      </div>
      <div className="min-w-0 @4xl:col-span-3">
        <StatusDistributionDonutChart
          periodId={data.period?.id ?? null}
          statistics={data.statistics}
        />
      </div>
    </motion.div>
  );
}

function DashboardLists({ data }: { data: Dashboard }) {
  const period = data.period;
  const visibleActivities = data.recentActivities.slice(0, RECENT_ACTIVITIES_LIMIT);
  const hiddenActivitiesCount = Math.max(0, data.recentActivities.length - visibleActivities.length);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, delay: 0.22, ease: entranceEase }}
      className="grid items-start gap-4 @3xl:grid-cols-2"
    >
      <section className={listPanelClass} aria-labelledby="dashboard-attention">
        <div className="flex items-center justify-between gap-2 px-4 pt-5 pb-4 sm:px-6">
          <h2 id="dashboard-attention" className="text-base/6 font-semibold">Perlu Perhatian</h2>
          {data.unattendedApplications.length > 0 && (
            <span className="rounded-full bg-secondary px-2 py-1 text-[11px] font-medium text-muted-foreground tabular-nums">
              {number.format(data.unattendedApplications.length)} pengajuan
            </span>
          )}
        </div>
        {period && data.unattendedApplications.length ? (
          <>
            <ul className="max-h-[360px] divide-y divide-border/80 overflow-y-auto [scrollbar-gutter:stable] overscroll-contain border-t">
              {data.unattendedApplications.map((application) => (
                <li key={application.applicationId}>
                  <MonitoringLink periodId={period.id} applicationId={application.applicationId} className={rowClass}>
                    <span className="min-w-0 wrap-anywhere">
                      <span className="block text-sm/5 font-semibold">{application.studentName}</span>
                      {application.nim && <span className="block font-mono text-xs text-muted-foreground">{application.nim}</span>}
                    </span>
                    <span className="max-w-[48%] shrink-0 text-right text-xs text-muted-foreground">
                      <span className="block font-medium text-foreground"><span className="font-mono tabular-nums">{number.format(application.waitingDays)}</span> hari</span>
                      Belum diperiksa
                    </span>
                  </MonitoringLink>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 sm:px-6">
              <span className="text-xs text-muted-foreground">Diurutkan dari pengajuan terlama</span>
              <MonitoringLink periodId={period.id} status="menunggu" className={footerLinkClass}>
                <span>Lihat antrean menunggu</span>
                <ArrowRight aria-hidden className="size-3.5 shrink-0" />
              </MonitoringLink>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 border-t px-4 py-6 text-center">
            <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-verified-surface text-verified-text">
              <CheckCircle2 className="size-4" />
            </span>
            <p className="text-sm/5 font-medium text-foreground">Semua pengajuan sudah diperiksa</p>
            <p className="text-xs text-muted-foreground">Tidak ada antrean yang menunggu tindakan awal.</p>
          </div>
        )}
      </section>

      <section className={listPanelClass} aria-labelledby="dashboard-activity">
        <div className="flex items-center justify-between gap-2 px-4 pt-5 pb-4 sm:px-6">
          <h2 id="dashboard-activity" className="text-base/6 font-semibold">Aktivitas Terbaru</h2>
          {data.recentActivities.length > 0 && (
            <span className="rounded-full bg-secondary px-2 py-1 text-[11px] font-medium text-muted-foreground tabular-nums">
              {hiddenActivitiesCount > 0
                ? `${number.format(visibleActivities.length)} dari ${number.format(data.recentActivities.length)}`
                : `${number.format(data.recentActivities.length)} aktivitas`}
            </span>
          )}
        </div>
        {period && visibleActivities.length ? (
          <ul className="divide-y divide-border/80 border-t">
            {visibleActivities.map((activity) => {
              const toneClass = eventToneClasses[activity.eventType];
              return (
                <li key={activity.id}>
                  <MonitoringLink periodId={period.id} applicationId={activity.applicationId} className={rowClass}>
                    <span className="flex min-w-0 items-center gap-3">
                      <span
                        aria-hidden="true"
                        className={`grid size-8 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${toneClass}`}
                      >
                        {getInitials(activity.actorName)}
                      </span>
                      <span className="min-w-0 wrap-anywhere">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-sm/5 font-semibold text-foreground">
                            {activity.unit ? VERIFIER_UNIT_LABELS[activity.unit] : WHOLE_APPLICATION_LABEL}
                          </span>
                          <span className={`inline-flex items-center rounded-full px-2 py-1 text-[11px] leading-none font-medium whitespace-nowrap ${toneClass}`}>
                            {APPLICATION_VERIFICATION_EVENT_LABELS[activity.eventType]}
                          </span>
                        </span>
                        <span className="mt-1 block text-xs/4 text-muted-foreground">
                          {activity.actorName} · <time dateTime={activity.createdAt} className="font-mono tabular-nums">{dateTime.format(new Date(activity.createdAt))} WIB</time>
                        </span>
                      </span>
                    </span>
                    <ArrowUpRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground motion-safe:transition-transform motion-safe:duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
                  </MonitoringLink>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="flex items-center justify-center border-t px-4 py-6 text-center">
            <p className="text-sm/5 text-muted-foreground">Belum ada aktivitas verifikasi.</p>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 sm:px-6">
          <span className="text-xs text-muted-foreground">
            {hiddenActivitiesCount > 0
              ? `Menampilkan ${number.format(visibleActivities.length)} aktivitas teratas`
              : "Riwayat keputusan verifikasi"}
          </span>
          {period ? (
            <MonitoringLink periodId={period.id} className={footerLinkClass}>
              <span>Lihat semua aktivitas</span>
              <ArrowRight aria-hidden className="size-3.5 shrink-0" />
            </MonitoringLink>
          ) : (
            <Link href={monitoring} className={footerLinkClass}>
              <span>Lihat semua aktivitas</span>
              <ArrowRight aria-hidden className="size-3.5 shrink-0" />
            </Link>
          )}
        </div>
      </section>
    </motion.div>
  );
}

export function AdminDashboard() {
  const { user } = useAuth();
  return user?.role === "admin" ? <DashboardContent key={user.id} /> : null;
}

function DashboardContent() {
  const { refreshUser } = useAuth();
  const { setAttentionCount } = useAdminNavBadge();
  const [periodId, setPeriodId] = useState("");
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{ key: string; data: Dashboard | null }>();
  const [catalog, setCatalog] = useState<{ periods: Period[]; page: number; hasNext: boolean }>({
    periods: [], page: 0, hasNext: false,
  });
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogAttempt, retryCatalog] = useState(0);
  const [catalogFailure, setCatalogFailure] = useState("");
  const catalogKey = `${catalogPage}:${catalogAttempt}`;
  const catalogError = catalogFailure === catalogKey;
  const key = `${periodId}:${attempt}`;
  const pending = result?.key !== key;
  const data = pending ? undefined : result.data;

  useEffect(() => {
    const abort = new AbortController();
    const query = periodId ? `?${new URLSearchParams({ periodId })}` : "";
    queueMicrotask(() => {
      if (abort.signal.aborted) return;
      void readData<Dashboard>(`/api/admin/dashboard${query}`, abort.signal, refreshUser).then(
        (data) => { if (!abort.signal.aborted) setResult({ key, data }); },
        () => { if (!abort.signal.aborted) setResult({ key, data: null }); },
      );
    });
    return () => abort.abort();
  }, [key, periodId, refreshUser]);

  useEffect(() => {
    const abort = new AbortController();
    queueMicrotask(() => {
      if (abort.signal.aborted) return;
      void readData<YudisiumPeriodPage>(`/api/admin/yudisium-periods?page=${catalogPage}`, abort.signal, refreshUser).then(
        ({ periods, hasNext }) => {
          if (!abort.signal.aborted) setCatalog((previous) => ({
            periods: [...new Map([...previous.periods, ...periods].map((period) => [period.id, period])).values()],
            page: catalogPage,
            hasNext,
          }));
        },
        () => { if (!abort.signal.aborted) setCatalogFailure(catalogKey); },
      );
    });
    return () => abort.abort();
  }, [catalogKey, catalogPage, refreshUser]);

  useEffect(() => {
    if (!data) return;
    setAttentionCount(data.statistics.menunggu + data.statistics.ditolak);
  }, [data, setAttentionCount]);

  useEffect(() => {
    return () => setAttentionCount(null);
  }, [setAttentionCount]);

  // Outlives the skeleton between two periods, so the numbers can count from one to the other.
  const [counts] = useState(() => new Map<string, number>());
  const activePeriod = !periodId ? data?.period ?? null : null;
  const selectedPeriodMissing = Boolean(periodId && !catalog.periods.some((period) => period.id === periodId));
  const selectedPeriodName = data?.period?.name;

  const periodOptions = useMemo(
    () => [
      {
        value: "",
        label: activePeriod ? `Aktif · ${activePeriod.name}` : "Periode aktif",
      },
      ...(selectedPeriodMissing
        ? [{ value: periodId, label: selectedPeriodName ?? "Periode terpilih" }]
        : []),
      ...catalog.periods.map((period) => ({
        value: period.id,
        label: period.name,
      })),
    ],
    [activePeriod, catalog.periods, periodId, selectedPeriodMissing, selectedPeriodName],
  );

  return (
    <div className="@container min-w-0 space-y-4">
      <div className="mb-6">
      <PageHeader title="Beranda" description="Ringkasan pengajuan yudisium pada periode terpilih.">
        <div className="workspace-filters min-w-0 [--workspace-control:2.5rem] pointer-coarse:[--workspace-control:2.75rem]">
          <div className="flex items-center gap-3">
            <label
              htmlFor="dashboard-period"
              className="shrink-0 text-xs font-medium text-muted-foreground"
            >
              Periode
            </label>
            <div className="min-w-0 flex-1 @xl:w-72 @xl:flex-none">
              <WorkspaceCombobox
                id="dashboard-period"
                mobileFilter
                label={activePeriod ? `Aktif · ${activePeriod.name}` : "Periode aktif"}
                options={periodOptions}
                value={periodId}
                icon={(animate) => <Clock size={15} animate={animate} aria-hidden />}
                onChange={(value) => setPeriodId(value)}
              />
            </div>
          </div>
          {catalogError ? (
            <div className="mt-1 flex flex-wrap items-center justify-end gap-x-2 text-xs">
              <span role="alert">Pilihan periode gagal dimuat.</span>
              <WorkspaceButton small variant="ghost" className="min-h-11 md:min-h-7" onClick={() => retryCatalog((value) => value + 1)}>Coba lagi</WorkspaceButton>
            </div>
          ) : catalog.page !== catalogPage ? (
            <p role="status" className="mt-1 text-right text-xs text-muted-foreground">Memuat pilihan periode…</p>
          ) : catalog.hasNext && (
            <div className="mt-1 flex justify-end">
              <WorkspaceButton small variant="ghost" className="min-h-11 md:min-h-7" onClick={() => setCatalogPage((value) => value + 1)}>Muat periode lainnya</WorkspaceButton>
            </div>
          )}
        </div>
      </PageHeader>
      </div>

      <div className="space-y-4" aria-busy={pending}>
        {pending && (
          <div role="status" className="space-y-4">
            <span className="sr-only">Memuat ringkasan pengajuan…</span>
            <div aria-hidden className="grid grid-cols-2 gap-4 @3xl:grid-cols-4">
              {stats.map((stat) => <Skeleton key={stat} className="h-30 rounded-xl bg-card" />)}
            </div>
            <div aria-hidden className="grid grid-cols-1 gap-4 @4xl:grid-cols-7">
              <Skeleton className="h-72 rounded-xl bg-card @4xl:col-span-4" />
              <Skeleton className="h-72 rounded-xl bg-card @4xl:col-span-3" />
            </div>
            <div aria-hidden className="grid grid-cols-1 gap-4 @3xl:grid-cols-2">
              <Skeleton className="h-44 rounded-xl bg-card" />
              <Skeleton className="h-72 rounded-xl bg-card" />
            </div>
          </div>
        )}
        {data === null && (
          <div className={`${cardSurface} flex flex-wrap items-center justify-between gap-2 p-4`}>
            <p role="alert" className="text-sm">Ringkasan pengajuan gagal dimuat.</p>
            <WorkspaceButton variant="outline" className="min-h-11 md:min-h-8" onClick={() => retry((value) => value + 1)}>Coba lagi</WorkspaceButton>
          </div>
        )}
        {data && (
            <motion.div
              key={periodId || "active"}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.18, ease: entranceEase }}
              className="space-y-4"
            >
              {!data.period && <p role="status" className={`${cardSurface} p-4 text-sm/5`}>Tidak ada periode yang sedang menerima pengajuan. Pilih periode lain untuk melihat ringkasannya.</p>}
              {data.stuckApplications > 0 && (
                <div className={`${cardSurface} flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 sm:px-6`}>
                  <p className="flex min-w-0 items-center gap-3 text-sm/5">
                    <CircleOff aria-hidden className="size-4 shrink-0 text-rejected-text" />
                    <span><span className="font-semibold tabular-nums">{number.format(data.stuckApplications)} pengajuan</span> dari semua periode tidak bisa dilanjutkan</span>
                  </p>
                  <WorkspaceLink href={`${monitoring}?status=macet`} aria-label="Lihat pengajuan yang tidak bisa dilanjutkan">Lihat</WorkspaceLink>
                </div>
              )}
              <Metrics data={data} counts={counts} />
              <DashboardCharts data={data} />
              <DashboardLists data={data} />
            </motion.div>
        )}
      </div>
    </div>
  );
}
