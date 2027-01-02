"use client";

import { CircleStop } from "lucide-react";
import type { ComponentProps } from "react";
import { CircleCheck } from "@/components/animate-ui/icons/circle-check";
import { CircleX } from "@/components/animate-ui/icons/circle-x";
import { Clock } from "@/components/animate-ui/icons/clock";
import { WorkspaceTooltip } from "@/components/dashboard/workspace-controls";
import { Badge } from "@/components/ui/badge";
import {
  APPLICATION_OVERALL_STATUS_DESCRIPTIONS,
  APPLICATION_OVERALL_STATUS_LABELS,
  APPLICATION_UNIT_STATUS_LABELS,
  type ApplicationOverallStatus,
  type ApplicationUnitStatus,
} from "@/lib/admin-applications";

const pending = { Icon: Clock, tone: "bg-revision-surface text-revision-text border-revision-text/20", text: "text-revision-text" };
const approved = { Icon: CircleCheck, tone: "bg-verified-surface text-verified-text border-verified-text/20", text: "text-verified-text" };
const rejected = { Icon: CircleX, tone: "bg-rejected-surface text-rejected-text border-rejected-text/20", text: "text-rejected-text" };
const stopped = { Icon: StoppedIcon, tone: "bg-secondary text-secondary-foreground border-border", text: "text-muted-foreground" };
const appearance = { menunggu: pending, disetujui: approved, ditolak: rejected, lengkap: approved, dihentikan: stopped };
/** Still on purpose: nothing happens to a stopped application anymore. */
function StoppedIcon({ animate, ...props }: ComponentProps<typeof CircleStop> & { animate?: boolean }) {
  void animate;
  return <CircleStop {...props} />;
}

const unitDescriptions: Record<ApplicationUnitStatus, string> = {
  menunggu: "Unit ini belum memberikan keputusan.",
  disetujui: "Unit ini telah menyetujui pengajuan.",
  ditolak: "Unit ini meminta perbaikan persyaratan.",
};

export function ApplicationStatusIcon({
  status, size = 14, animate = false,
}: {
  status: keyof typeof appearance;
  size?: number;
  animate?: boolean;
}) {
  const { Icon, text } = appearance[status];
  return <Icon size={size} animate={animate} className={`shrink-0 ${text}`} aria-hidden />;
}

export function ApplicationStatusBadge(props: { status: ApplicationOverallStatus } | { status: ApplicationUnitStatus; unit: true }) {
  const { status } = props;
  const label = "unit" in props ? APPLICATION_UNIT_STATUS_LABELS[props.status] : APPLICATION_OVERALL_STATUS_LABELS[props.status];
  const description = "unit" in props ? unitDescriptions[props.status] : APPLICATION_OVERALL_STATUS_DESCRIPTIONS[props.status];
  return (
    <WorkspaceTooltip
      label={description}
      trigger={
        <Badge tabIndex={0} variant="outline" className={`control-focus h-auto gap-2 rounded-sm px-2 py-1 text-xs leading-4 ${appearance[status].tone}`}>
          <ApplicationStatusIcon status={status} />
          {label}
        </Badge>
      }
    />
  );
}
