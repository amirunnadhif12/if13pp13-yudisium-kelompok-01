"use client";

import { ChevronDown } from "lucide-react";
import { WorkspaceTooltip } from "@/components/dashboard/workspace-controls";
import {
  APPLICATION_UNIT_STATUSES,
  APPLICATION_UNIT_STATUS_LABELS,
  type ApplicationProgressSummary,
  type ApplicationUnitStatus,
} from "@/lib/admin-applications";
import { VERIFIER_UNITS, VERIFIER_UNIT_LABELS } from "@/lib/auth-types";
import { cn } from "@/lib/utils";

const dotColor = {
  menunggu: "bg-unit-pending",
  disetujui: "bg-unit-approved",
  ditolak: "bg-unit-rejected",
};

function UnitDot({ status }: { status: ApplicationUnitStatus }) {
  return <span aria-hidden="true" className={cn("inline-block size-2.5 shrink-0 rounded-full", dotColor[status])} />;
}

export function UnitVerificationLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span className="font-medium text-foreground">Status per unit</span>
      {APPLICATION_UNIT_STATUSES.map((status) => (
        <span key={status} className="inline-flex items-center gap-1.5">
          <UnitDot status={status} />
          {APPLICATION_UNIT_STATUS_LABELS[status]}
        </span>
      ))}
    </div>
  );
}

export function UnitVerification({ progress, studentName, touch }: {
  progress: ApplicationProgressSummary;
  studentName: string;
  touch: boolean;
}) {
  const units = VERIFIER_UNITS.map((unit) => {
    const status = progress.unitStatuses[unit];
    return { unit, status, label: `${VERIFIER_UNIT_LABELS[unit]}: ${APPLICATION_UNIT_STATUS_LABELS[status]}` };
  });

  return (
    <div className="space-y-1">
      <div className="text-xs font-medium tabular-nums">
        {progress.approvedCount}/{progress.totalUnits} Disetujui
        {progress.rejectedCount > 0 && <span className="ml-1.5 inline-block text-rejected-text">({progress.rejectedCount} ditolak)</span>}
      </div>
      {touch ? (
        <details className="group">
          <summary aria-label={`Rincian status unit untuk ${studentName}`} className="control-focus flex min-h-10 cursor-pointer list-none flex-wrap items-center gap-1.5 rounded-md text-muted-foreground [&::-webkit-details-marker]:hidden">
            {units.map(({ unit, status }) => <UnitDot key={unit} status={status} />)}
            <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 group-open:rotate-180" />
          </summary>
          <ul className="space-y-1 border-l pl-2 text-xs leading-4">
            {units.map(({ unit, label }) => <li key={unit}>{label}</li>)}
          </ul>
        </details>
      ) : (
        <div role="group" aria-label={`Status per unit untuk ${studentName}`} className="flex w-fit flex-wrap items-center gap-1.5">
          {units.map(({ unit, status, label }) => (
            <WorkspaceTooltip key={unit} label={label} trigger={
              <button type="button" aria-label={label} className="control-focus flex cursor-default items-center rounded-full">
                <UnitDot status={status} />
              </button>
            } />
          ))}
        </div>
      )}
    </div>
  );
}
