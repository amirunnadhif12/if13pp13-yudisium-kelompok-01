"use client";

import dynamic from "next/dynamic";
import { Progress } from "@animate-ui/react/primitives/base-ui/progress";
import { cn } from "@/lib/utils";

const PasswordScore = dynamic(() => import("./password-score").then((module) => module.PasswordScore));

const strengths = [
  { label: "Lemah", bar: "bg-rejected-text", text: "text-rejected-text" },
  { label: "Sedang", bar: "bg-revision-text", text: "text-revision-text" },
  { label: "Kuat", bar: "bg-verified-text", text: "text-verified-text" },
];

export function PasswordMeter({ password, name, email, tooShort }: {
  password: string; name?: string; email?: string; tooShort: boolean;
}) {
  return tooShort
    ? <PasswordStrengthDisplay level={1} compact />
    : <PasswordScore password={password} name={name} email={email} Display={PasswordStrengthDisplay} />;
}

function PasswordStrengthDisplay({ level, tip, compact }: { level: number; tip?: string; compact?: boolean }) {
  const strength = strengths[level - 1];
  return (
    <div className={cn("grid gap-1 text-sm", compact ? "ms-auto" : "w-full")}>
      <div className="flex items-center justify-between gap-2">
        <p className={strength.text}>
          <span className={compact ? "sr-only" : undefined}>Kekuatan kata sandi: </span>
          {strength.label}
        </p>
        <Progress.Root aria-hidden value={level} max={strengths.length} className="w-20 shrink-0">
          <Progress.Track className="relative h-1 overflow-hidden rounded-sm bg-muted">
            <Progress.Indicator className={`h-full rounded-sm ${strength.bar}`} transition={{ duration: 0.18, ease: "easeOut" }} />
            <span className="absolute inset-y-0 left-1/3 w-1 -translate-x-1/2 bg-surface" />
            <span className="absolute inset-y-0 left-2/3 w-1 -translate-x-1/2 bg-surface" />
          </Progress.Track>
        </Progress.Root>
      </div>
      {tip && <p className="text-muted-foreground">{tip}</p>}
    </div>
  );
}
