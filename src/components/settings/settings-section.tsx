import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function SettingsSection({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section aria-labelledby="settings-section-title" className="min-w-0 flex-1 rounded-xl border bg-surface p-4 shadow-card sm:p-6">
      <div className="border-b pb-4">
        <h2 id="settings-section-title" className="text-lg leading-7 font-medium">{title}</h2>
        <p className="text-muted-foreground">{description}</p>
      </div>
      <div className="grid max-w-xl gap-8 pt-6">{children}</div>
    </section>
  );
}

export function SettingsGroup({ title, description, badge, children }: {
  title: string; description?: string; badge?: ReactNode; children: ReactNode;
}) {
  return (
    <div className="grid gap-4">
      <div>
        <div className="flex flex-wrap items-center gap-2"><h3 className="font-medium">{title}</h3>{badge}</div>
        {description && <p className="text-muted-foreground">{description}</p>}
      </div>
      {children}
    </div>
  );
}

export function ComingSoonBadge() {
  return <Badge variant="secondary">Segera hadir</Badge>;
}

/** A bordered row with its own switch, as in the template's notification settings. */
export function SwitchRow({ label, description, checked, onChange, disabled }: {
  label: string; description?: string; checked: boolean; onChange?: (checked: boolean) => void; disabled?: boolean;
}) {
  return (
    <label className={cn("flex min-h-11 items-center justify-between gap-4 rounded-lg border p-4", disabled ? "cursor-not-allowed" : "cursor-pointer")}>
      <span className="min-w-0">
        <span className={cn("block font-medium", disabled && "text-muted-foreground")}>{label}</span>
        {description && <span className="block text-muted-foreground">{description}</span>}
      </span>
      <span className="relative inline-flex h-5 w-9 shrink-0">
        <input
          type="checkbox" role="switch" checked={checked} disabled={disabled}
          onChange={(event) => onChange?.(event.currentTarget.checked)}
          className="control-focus peer absolute inset-0 size-full cursor-[inherit] appearance-none rounded-full border border-(--control-border,var(--input)) bg-secondary checked:border-transparent checked:bg-primary-fill disabled:opacity-50 motion-safe:transition-colors"
        />
        <span aria-hidden className="pointer-events-none absolute top-0.5 left-0.5 size-4 rounded-full border bg-surface shadow-card peer-checked:translate-x-4 peer-disabled:opacity-60 motion-safe:transition-transform" />
      </span>
    </label>
  );
}
