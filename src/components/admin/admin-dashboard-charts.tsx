"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  APPLICATION_OVERALL_STATUSES,
  APPLICATION_OVERALL_STATUS_LABELS,
  type ApplicationOverallStatus,
} from "@/lib/admin-applications";
import { VERIFIER_UNIT_LABELS, type VerifierUnit } from "@/lib/auth-types";

const numberFormat = new Intl.NumberFormat("id-ID");
const percentFormat = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
const monitoringPath = "/dashboard/admin/applications";

const SHORT_UNIT_LABELS: Record<VerifierUnit, string> = {
  perpustakaan: "Perpus",
  akademik: "Akad.",
  kaprodi: "Kaprodi",
  keuangan: "Keuang.",
  laboratorium: "Lab",
  kemahasiswaan: "Kmhs.",
};

const STATUS_CHART_COLORS: Record<ApplicationOverallStatus, string> = {
  menunggu: "var(--unit-pending)",
  ditolak: "var(--unit-rejected)",
  lengkap: "var(--unit-approved)",
};

const STATUS_SHORT_LABELS: Record<ApplicationOverallStatus, string> = {
  menunggu: "Menunggu",
  ditolak: "Revisi",
  lengkap: "Selesai",
};

function computeScale(maxValue: number): { max: number; ticks: number[] } {
  if (maxValue <= 0) return { max: 4, ticks: [0, 1, 2, 3, 4] };
  if (maxValue <= 4) {
    return {
      max: maxValue,
      ticks: Array.from({ length: maxValue + 1 }, (_, index) => index),
    };
  }
  const rawStep = maxValue / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;
  let step = magnitude;
  if (normalized <= 1) step = magnitude;
  else if (normalized <= 2) step = 2 * magnitude;
  else if (normalized <= 2.5) step = 2.5 * magnitude;
  else if (normalized <= 5) step = 5 * magnitude;
  else step = 10 * magnitude;
  step = Math.max(1, Math.ceil(step));
  const max = Math.ceil(maxValue / step) * step;
  const ticks: number[] = [];
  for (let tick = 0; tick <= max; tick += step) ticks.push(tick);
  return { max, ticks };
}

function tooltipAlignClass(index: number, count: number): string {
  if (index === 0) return "left-0";
  if (index === count - 1) return "right-0";
  return "left-1/2 -translate-x-1/2";
}

function roundedTopBarPath(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): string {
  const r = Math.max(0, Math.min(radius, width / 2, height));
  return [
    `M ${x} ${y + height}`,
    `L ${x} ${y + r}`,
    `Q ${x} ${y} ${x + r} ${y}`,
    `L ${x + width - r} ${y}`,
    `Q ${x + width} ${y} ${x + width} ${y + r}`,
    `L ${x + width} ${y + height}`,
    "Z",
  ].join(" ");
}

export function UnitQueueBarChart({
  unitQueues,
  totalApplications,
}: {
  unitQueues: ReadonlyArray<{ unit: VerifierUnit; menunggu: number }>;
  totalApplications: number;
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const [plotWidth, setPlotWidth] = useState(0);

  useEffect(() => {
    const element = plotRef.current;
    if (!element) return;
    const update = () => setPlotWidth(Math.round(element.clientWidth));
    const observer = new ResizeObserver(update);
    observer.observe(element);
    update();
    return () => observer.disconnect();
  }, []);

  const highestValue = Math.max(0, ...unitQueues.map((item) => item.menunggu));
  const highestItem =
    highestValue > 0 ? unitQueues.find((item) => item.menunggu === highestValue) : undefined;
  const { max, ticks } = computeScale(highestValue);
  const plotHeight = 192;
  const svgWidth = Math.max(plotWidth, 240);
  const columnCount = Math.max(1, unitQueues.length);
  const slotWidth = svgWidth / columnCount;
  const barWidth = Math.max(16, Math.min(44, Math.floor(slotWidth * 0.52)));
  const barRadius = Math.min(8, barWidth / 2);
  const activeItem = activeIndex === null ? null : unitQueues[activeIndex];
  const hasAnyQueue = highestValue > 0;

  return (
    <section
      className="@container flex h-full min-w-0 flex-col rounded-2xl border border-border/80 bg-card p-4 text-card-foreground shadow-xs"
      aria-labelledby="dashboard-queues"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id="dashboard-queues" className="text-base/6 font-semibold">
            Antrean per Unit
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Pengajuan yang menunggu keputusan di tiap unit.
          </p>
        </div>
        {highestItem && (
          <p className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary tabular-nums">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
            Tertinggi: {VERIFIER_UNIT_LABELS[highestItem.unit]} ({numberFormat.format(highestItem.menunggu)})
          </p>
        )}
      </div>

      <div className="mt-3 flex min-w-0 flex-1 flex-col justify-end pt-4">
        <div className="flex min-w-0 items-stretch gap-2 sm:gap-3">
          {/* Y-axis labels */}
          <div
            aria-hidden="true"
            className="relative w-7 shrink-0 select-none text-right text-[11px] leading-none text-muted-foreground tabular-nums sm:w-8"
            style={{ height: plotHeight }}
          >
            {ticks.map((tick) => {
              const bottom = (tick / max) * 100;
              return (
                <span
                  key={tick}
                  className="absolute right-0 translate-y-1/2"
                  style={{ bottom: `${bottom}%` }}
                >
                  {numberFormat.format(tick)}
                </span>
              );
            })}
          </div>

          {/* Plot + interactive overlay */}
          <div ref={plotRef} className="relative min-w-0 flex-1" style={{ height: plotHeight }}>
            {/* Crisp SVG gridlines, capsule tracks and bars */}
            <svg
              aria-hidden="true"
              className="block h-full w-full overflow-visible"
              viewBox={`0 0 ${svgWidth} ${plotHeight}`}
              preserveAspectRatio="none"
            >
              {ticks.map((tick) => {
                const y = plotHeight - (tick / max) * plotHeight;
                return (
                  <line
                    key={tick}
                    x1={0}
                    x2={svgWidth}
                    y1={y}
                    y2={y}
                    stroke="var(--border)"
                    strokeWidth={1}
                    strokeDasharray={tick === 0 ? undefined : "3 3"}
                  />
                );
              })}

              {unitQueues.map((item, index) => {
                const centerX = slotWidth * index + slotWidth / 2;
                const rawHeight = (item.menunggu / max) * plotHeight;
                const barHeight = item.menunggu > 0 ? Math.max(8, rawHeight) : 0;
                const x = centerX - barWidth / 2;
                const y = plotHeight - barHeight;
                const isActive = activeIndex === index;
                const isBottleneck = hasAnyQueue && item.menunggu === highestValue;
                const dimmed = activeIndex !== null && !isActive;

                return (
                  <g key={item.unit}>
                    {/* Capsule background track */}
                    <rect
                      x={x}
                      y={0}
                      width={barWidth}
                      height={plotHeight}
                      rx={barRadius}
                      fill="var(--secondary)"
                      className="motion-safe:transition-opacity motion-safe:duration-150"
                      style={{ opacity: dimmed ? 0.5 : 0.8 }}
                    />
                    {barHeight > 0 && (
                      <motion.path
                        d={roundedTopBarPath(x, y, barWidth, barHeight, barRadius)}
                        fill={isBottleneck ? "var(--primary-fill)" : "var(--chart-bar-muted)"}
                        initial={{ scaleY: 0 }}
                        animate={{ scaleY: 1, opacity: dimmed ? 0.4 : 1 }}
                        transition={{
                          scaleY: {
                            duration: 0.5,
                            delay: index * 0.04,
                            ease: [0.22, 1, 0.36, 1],
                          },
                          opacity: { duration: 0.15 },
                        }}
                        style={{
                          transformBox: "fill-box",
                          transformOrigin: "bottom",
                        }}
                      />
                    )}
                  </g>
                );
              })}
            </svg>

            {/* Accessible interactive hit areas, value readouts & tooltip */}
            <div className="absolute inset-0 grid grid-cols-6">
              {unitQueues.map((item, index) => {
                const isActive = activeIndex === index;
                const isBottleneck = hasAnyQueue && item.menunggu === highestValue;
                const ratio = (item.menunggu / max) * 100;
                const fullLabel = VERIFIER_UNIT_LABELS[item.unit];
                const share =
                  totalApplications > 0 ? (item.menunggu / totalApplications) * 100 : 0;

                return (
                  <button
                    key={item.unit}
                    type="button"
                    aria-label={`${fullLabel}: ${numberFormat.format(item.menunggu)} pengajuan menunggu${isBottleneck ? " (antrean tertinggi)" : ""}`}
                    onPointerEnter={() => setActiveIndex(index)}
                    onPointerLeave={() =>
                      setActiveIndex((current) => (current === index ? null : current))
                    }
                    onFocus={() => setActiveIndex(index)}
                    onBlur={() =>
                      setActiveIndex((current) => (current === index ? null : current))
                    }
                    className="group relative flex h-full w-full cursor-pointer flex-col items-center rounded-md outline-offset-[-2px] focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {/* Value label seated directly above each bar */}
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute -translate-y-full pb-1.5 text-[11px] leading-none font-semibold tabular-nums motion-safe:transition-opacity motion-safe:duration-150 ${
                        item.menunggu === 0
                          ? "text-muted-foreground"
                          : isBottleneck
                            ? "text-primary"
                            : "text-foreground"
                      } ${activeIndex !== null && !isActive ? "opacity-45" : "opacity-100"}`}
                      style={{ bottom: `${item.menunggu > 0 ? Math.max(4, ratio) : 1}%` }}
                    >
                      {numberFormat.format(item.menunggu)}
                    </span>

                    {/* Hover/focus tooltip */}
                    <AnimatePresence>
                      {isActive && activeItem && (
                        <motion.span
                          key={activeItem.unit}
                          role="tooltip"
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 2 }}
                          transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                          className={`pointer-events-none absolute z-20 -top-2 -translate-y-full whitespace-nowrap rounded-lg border bg-popover px-2.5 py-1.5 text-left text-xs text-popover-foreground shadow-md ${tooltipAlignClass(
                            index,
                            unitQueues.length,
                          )}`}
                        >
                          <span className="block font-semibold">{fullLabel}</span>
                          <span className="block text-muted-foreground tabular-nums">
                            {numberFormat.format(activeItem.menunggu)} pengajuan menunggu
                            {totalApplications > 0 ? ` (${percentFormat.format(share)}%)` : ""}
                          </span>
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Crisp HTML X-axis labels */}
        <div className="mt-2.5 ml-9 grid grid-cols-6 gap-1 sm:ml-11">
          {unitQueues.map((item, index) => {
            const isActive = activeIndex === index;
            const isBottleneck = hasAnyQueue && item.menunggu === highestValue;
            return (
              <div
                key={item.unit}
                className={`min-w-0 text-center text-[11px] leading-4 ${
                  isActive || isBottleneck
                    ? "font-semibold text-foreground"
                    : "text-muted-foreground"
                }`}
              >
                <span className="hidden @lg:inline">{VERIFIER_UNIT_LABELS[item.unit]}</span>
                <span className="@lg:hidden">{SHORT_UNIT_LABELS[item.unit]}</span>
              </div>
            );
          })}
        </div>

        {!hasAnyQueue && (
          <p className="mt-2 text-center text-xs text-muted-foreground">
            Tidak ada antrean yang menunggu keputusan pada periode ini.
          </p>
        )}
      </div>
    </section>
  );
}

export function StatusDistributionDonutChart({
  periodId,
  statistics,
}: {
  periodId: string | null;
  statistics: {
    total: number;
    menunggu: number;
    ditolak: number;
    lengkap: number;
  };
}) {
  const [activeStatus, setActiveStatus] = useState<ApplicationOverallStatus | null>(null);

  const size = 176;
  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;

  const segments = APPLICATION_OVERALL_STATUSES.map((status) => {
    const value = statistics[status];
    const percentage = statistics.total > 0 ? (value / statistics.total) * 100 : 0;
    return {
      status,
      label: APPLICATION_OVERALL_STATUS_LABELS[status],
      shortLabel: STATUS_SHORT_LABELS[status],
      value,
      percentage,
      color: STATUS_CHART_COLORS[status],
    };
  });

  const completionPercentage =
    statistics.total > 0 ? (statistics.lengkap / statistics.total) * 100 : 0;
  const activeSegments = segments.filter((segment) => segment.value > 0);
  const gap = activeSegments.length > 1 ? 3 : 0;

  const slices = activeSegments.map((segment, index) => {
    const previousTotal = activeSegments
      .slice(0, index)
      .reduce((sum, item) => sum + item.value, 0);
    const arcLength = (segment.value / statistics.total) * circumference;
    const drawLength = Math.max(1.5, arcLength - gap);
    const offset = (previousTotal / statistics.total) * circumference;
    return {
      ...segment,
      dasharray: `${drawLength} ${Math.max(0, circumference - drawLength)}`,
      dashoffset: -offset,
    };
  });

  const highlighted = activeStatus
    ? segments.find((segment) => segment.status === activeStatus) ?? null
    : null;

  return (
    <section
      className="flex h-full min-w-0 flex-col rounded-2xl border border-border/80 bg-card p-4 text-card-foreground shadow-xs"
      aria-labelledby="dashboard-status-distribution"
    >
      <div>
        <h2 id="dashboard-status-distribution" className="text-base/6 font-semibold">
          Distribusi Status
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Proporsi status pengajuan pada periode terpilih.
        </p>
      </div>

      <div className="mt-4 flex flex-1 flex-col items-center justify-center gap-4 sm:flex-row sm:gap-5 @4xl:flex-col @4xl:gap-4">
        <div className="relative shrink-0" style={{ width: size, height: size }}>
          <svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            role="img"
            aria-label={
              statistics.total > 0
                ? `Grafik donat distribusi status: ${segments
                    .map(
                      (segment) =>
                        `${segment.label} ${numberFormat.format(segment.value)} (${percentFormat.format(segment.percentage)}%)`,
                    )
                    .join(", ")}`
                : "Belum ada pengajuan pada periode ini"
            }
            className="block -rotate-90"
          >
            <circle
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke="var(--secondary)"
              strokeWidth={strokeWidth}
            />
            {slices.map((slice, index) => {
              const isHighlighted = highlighted?.status === slice.status;
              const isDimmed = highlighted !== null && !isHighlighted;
              return (
                <motion.circle
                  key={slice.status}
                  cx={center}
                  cy={center}
                  r={radius}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth={isHighlighted ? strokeWidth + 3 : strokeWidth}
                  strokeDasharray={slice.dasharray}
                  strokeLinecap="butt"
                  initial={{ strokeDashoffset: slice.dashoffset + (slice.value / statistics.total) * circumference }}
                  animate={{ strokeDashoffset: slice.dashoffset, opacity: isDimmed ? 0.35 : 1 }}
                  transition={{
                    strokeDashoffset: {
                      duration: 0.55,
                      delay: index * 0.05,
                      ease: [0.22, 1, 0.36, 1],
                    },
                    opacity: { duration: 0.15 },
                  }}
                  className="cursor-pointer motion-safe:transition-[stroke-width] motion-safe:duration-150 motion-safe:ease-out"
                  onPointerEnter={() => setActiveStatus(slice.status)}
                  onPointerLeave={() =>
                    setActiveStatus((current) => (current === slice.status ? null : current))
                  }
                >
                  <title>{`${slice.label}: ${numberFormat.format(slice.value)} pengajuan (${percentFormat.format(slice.percentage)}%)`}</title>
                </motion.circle>
              );
            })}
          </svg>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center"
          >
            <AnimatePresence mode="wait">
              {highlighted ? (
                <motion.div
                  key={highlighted.status}
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="flex flex-col items-center"
                >
                  <span className="text-[11px] leading-4 font-medium text-muted-foreground">
                    {highlighted.shortLabel}
                  </span>
                  <span className="font-mono text-2xl leading-7 font-semibold tracking-tight tabular-nums">
                    {percentFormat.format(highlighted.percentage)}%
                  </span>
                  <span className="mt-0.5 text-[11px] leading-3 text-muted-foreground tabular-nums">
                    {numberFormat.format(highlighted.value)} pengajuan
                  </span>
                </motion.div>
              ) : (
                <motion.div
                  key="summary"
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="flex flex-col items-center"
                >
                  <span className="text-[11px] leading-4 font-medium text-muted-foreground">
                    Selesai
                  </span>
                  <span className="font-mono text-2xl leading-7 font-semibold tracking-tight tabular-nums">
                    {percentFormat.format(completionPercentage)}%
                  </span>
                  <span className="mt-0.5 text-[11px] leading-3 text-muted-foreground tabular-nums">
                    Total {numberFormat.format(statistics.total)}
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        <ul className="w-full min-w-0 space-y-1" aria-label="Rincian status pengajuan">
          {segments.map((segment) => {
            const isHighlighted = highlighted?.status === segment.status;
            const rowClasses = `flex min-h-9 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs motion-safe:transition-colors motion-safe:duration-150 focus-visible:outline-2 focus-visible:outline-ring ${
              isHighlighted ? "bg-secondary" : "hover:bg-secondary/70"
            }`;
            const content = (
              <>
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: segment.color }}
                  />
                  <span className="truncate font-medium text-foreground">{segment.label}</span>
                </span>
                <span className="flex shrink-0 items-baseline gap-1.5 tabular-nums">
                  <span className="font-semibold text-foreground">
                    {numberFormat.format(segment.value)}
                  </span>
                  <span className="w-11 text-right text-muted-foreground">
                    {percentFormat.format(segment.percentage)}%
                  </span>
                </span>
              </>
            );

            return (
              <li key={segment.status}>
                {periodId ? (
                  <Link
                    href={{
                      pathname: monitoringPath,
                      query: { periodId, status: segment.status },
                    }}
                    className={`cursor-pointer ${rowClasses}`}
                    onPointerEnter={() => setActiveStatus(segment.status)}
                    onPointerLeave={() =>
                      setActiveStatus((current) => (current === segment.status ? null : current))
                    }
                    onFocus={() => setActiveStatus(segment.status)}
                    onBlur={() =>
                      setActiveStatus((current) => (current === segment.status ? null : current))
                    }
                  >
                    {content}
                  </Link>
                ) : (
                  <div
                    className={rowClasses}
                    onPointerEnter={() => setActiveStatus(segment.status)}
                    onPointerLeave={() =>
                      setActiveStatus((current) => (current === segment.status ? null : current))
                    }
                  >
                    {content}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
