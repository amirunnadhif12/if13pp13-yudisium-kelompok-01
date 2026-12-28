"use client";

import { ArrowUp, ArrowUpDown } from "lucide-react";
import type { ReactNode } from "react";
import { TableHead } from "@/components/ui/table";
import { nextSort, type TableSort } from "@/lib/table-sort";
import { cn } from "@/lib/utils";
import { WorkspaceButton, WorkspaceCombobox, WorkspaceField, WorkspaceTooltip } from "./workspace-controls";

export function ariaSort(sorted: false | "asc" | "desc") {
  return sorted === "asc" ? "ascending" as const : sorted === "desc" ? "descending" as const : undefined;
}

export function SortButton({ label, sorted, onClick }: {
  label: string;
  sorted: false | "asc" | "desc";
  onClick: ((event: unknown) => void) | undefined;
}) {
  const Icon = sorted ? ArrowUp : ArrowUpDown;
  return (
    <WorkspaceButton variant="ghost" small onClick={onClick} aria-label={`Urutkan ${label.toLowerCase()}`}
      className="h-auto max-w-full justify-start gap-1 px-1 text-left text-xs whitespace-normal text-muted-foreground">
      {label}<Icon aria-hidden className={cn("shrink-0 motion-safe:transition-[rotate]", sorted === "desc" && "rotate-180")} />
    </WorkspaceButton>
  );
}

/** Column header that sorts. The button's padding is pulled back so its text lines up with the cells. */
export function SortHead<Field extends string>({ id, children, sort, onSort, resettable, className }: {
  id: Field;
  children: string;
  sort: TableSort<Field> | undefined;
  onSort: (sort: TableSort<Field> | undefined) => void;
  resettable?: boolean;
  className?: string;
}) {
  const sorted = sort?.id === id && (sort.desc ? "desc" : "asc");
  return (
    <TableHead scope="col" aria-sort={ariaSort(sorted)} className={className}>
      <span className="-mx-1 inline-flex max-w-[calc(100%+0.5rem)]">
        <SortButton label={children} sorted={sorted} onClick={() => onSort(nextSort(sort, id, resettable))} />
      </span>
    </TableHead>
  );
}

/** Sorting for the card list on narrow screens, where there are no column headers. */
export function SortField<Field extends string>({ id, options, sort, onSort, defaultLabel }: {
  id: string;
  options: readonly { value: Field; label: string }[];
  sort: TableSort<Field> | undefined;
  onSort: (sort: TableSort<Field> | undefined) => void;
  /** Name of the list's own order. Leave it out when a column is always sorted. */
  defaultLabel?: string;
}): ReactNode {
  return (
    <div className="workspace-filters max-w-xs [--workspace-control:2.75rem]">
      <WorkspaceField label="Urutkan" htmlFor={id} action={
        <WorkspaceTooltip label={sort?.desc ? "Urutan menurun" : "Urutan menaik"} trigger={
          <WorkspaceButton variant="outline" className="size-11 shrink-0" aria-label="Urutan menurun"
            aria-pressed={sort?.desc ?? false} disabled={!sort}
            onClick={() => { if (sort) onSort({ ...sort, desc: !sort.desc }); }}>
            <ArrowUp aria-hidden className={cn("motion-safe:transition-[rotate]", sort?.desc && "rotate-180")} />
          </WorkspaceButton>
        } />
      }>
        <WorkspaceCombobox id={id} mobileFilter label="Urutkan daftar" value={sort?.id ?? ""}
          options={defaultLabel ? [{ value: "", label: defaultLabel }, ...options] : [...options]}
          onChange={(value) => {
            const option = options.find((item) => item.value === value);
            if (option ? option.value !== sort?.id : defaultLabel && sort) onSort(option && { id: option.value, desc: false });
          }} />
      </WorkspaceField>
    </div>
  );
}
