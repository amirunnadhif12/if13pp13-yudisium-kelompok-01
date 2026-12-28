import type { ReactNode } from "react";

export function PageHeader({ title, description, status, children }: {
  title: string;
  description: string;
  status?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3">
          <h1 className="text-(length:--workspace-title) leading-8 font-bold tracking-tight">{title}</h1>
          {status}
        </div>
        <p className="text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  );
}
