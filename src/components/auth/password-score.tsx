"use client";

import { useMemo, type ComponentType } from "react";
import { estimatePasswordStrength } from "@/lib/password-strength";

export function PasswordScore({ password, name, email, Display }: {
  password: string; name?: string; email?: string; Display: ComponentType<{ level: number; tip?: string }>;
}) {
  const result = useMemo(() => estimatePasswordStrength(password, name, email), [password, name, email]);
  return <Display {...result} />;
}
