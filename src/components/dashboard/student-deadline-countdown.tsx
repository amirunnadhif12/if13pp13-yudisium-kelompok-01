"use client";

import { useEffect, useState } from "react";
import { formatWib } from "@/lib/format-wib";
import { DEADLINE_WARNING_DAYS, timeLeft, timeLeftLabel } from "@/lib/student-home";
import { cn } from "@/lib/utils";
import { WorkspaceTooltip } from "./workspace-controls";

const DAY_MS = 86_400_000;
const twoDigits = (value: number) => String(value).padStart(2, "0");
/** Until the last day only the hour changes, so a check per minute is enough. After that, wake up as each second passes. */
const untilNextChange = (left: number) => left < DAY_MS ? left % 1000 + 1 : Math.min(60_000, left - DAY_MS + 1);

/** A still clock whose rim is the time left of the warning period. */
function DrainingClock({ left, lastDay }: { left: number; lastDay: boolean }) {
  const share = Math.min(left / (DEADLINE_WARNING_DAYS * DAY_MS), 1);
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" className="size-6 shrink-0">
      <circle cx="12" cy="12" r="10" strokeWidth={2.5} className="text-border" />
      <circle data-rim={share.toFixed(2)} cx="12" cy="12" r="10" strokeWidth={2.5} pathLength={1} strokeDasharray={`${share} 1`} transform="rotate(-90 12 12)"
        className={lastDay ? "text-unit-rejected" : "text-callout-warning"} />
      <path d="M12 7v5h3" strokeWidth={2} strokeLinejoin="round" />
    </svg>
  );
}

/** Days and hours at first, then a running clock in red on the last day. No filled background and no motion: the size and the rim draw the eye. */
export function DeadlineCountdown({ endsAt, onExpire }: { endsAt: string; onExpire: () => void }) {
  const end = Date.parse(endsAt);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => { timer = setTimeout(tick, Math.max(untilNextChange(end - Date.now()), 0)); };
    const tick = () => {
      setNow(Date.now());
      if (Date.now() < end) wait();
      else onExpire();
    };
    wait();
    return () => clearTimeout(timer);
  }, [end, onExpire]);

  const left = timeLeft(endsAt, now);
  const lastDay = left.days === 0;
  const clock = [left.hours, left.minutes, left.seconds].map(twoDigits).join(":");
  return (
    <WorkspaceTooltip label={`Ditutup ${formatWib(endsAt)}`} trigger={
      // The one-pixel inset matches the clear border of the main button below, so both visible edges end on the same line.
      <div role="timer" className={cn("inline-flex min-h-8 w-fit items-center gap-2 px-px text-base leading-6 font-semibold whitespace-nowrap tabular-nums",
        lastDay ? "text-rejected-text" : "text-foreground")}>
        <DrainingClock left={Math.max(end - now, 0)} lastDay={lastDay} />
        {lastDay ? <>
          <span className="sr-only">Sisa {left.hours} jam {left.minutes} menit</span>
          <span aria-hidden data-clock={clock}>{clock}</span>
        </> : <span>{timeLeftLabel(left)}</span>}
      </div>
    } />
  );
}
