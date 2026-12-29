"use client";

import { Combobox } from "@animate-ui/react/primitives/base-ui/combobox";
import { Tooltip } from "@animate-ui/react/primitives/base-ui/tooltip";
import { RippleButton, RippleButtonRipples } from "@animate-ui/react/primitives/buttons/ripple";
import { ArrowRight, Check, ChevronDown } from "lucide-react";
import { useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { Layers } from "@/components/animate-ui/icons/layers";
import { Users } from "@/components/animate-ui/icons/users";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

/** Also for links that look like buttons. */
export function workspaceButtonClass({ variant, small, className }: {
  variant?: "default" | "outline" | "ghost" | "secondary" | "destructive";
  small?: boolean;
  className?: string;
} = {}) {
  return cn(
    buttonVariants({ variant }), "relative min-h-(--workspace-control) min-w-(--workspace-small-control) cursor-pointer overflow-hidden gap-(--workspace-control-gap) px-(--workspace-control-x) py-1 text-[length:var(--workspace-text)] leading-[1.125rem] font-medium [&_svg]:size-3.5",
    small && "min-h-(--workspace-small-control)", className,
  );
}

export function WorkspaceButton({ variant, small, className, children, pending, disabled, ...props }: Omit<ComponentProps<typeof RippleButton>, "children" | "asChild"> & {
  variant?: "default" | "outline" | "ghost" | "secondary" | "destructive";
  small?: boolean;
  children?: ReactNode;
  pending?: boolean;
}) {
  const reduced = useReducedMotion();
  return (
    <RippleButton type="button" tapScale={1} {...props} disabled={disabled || pending} aria-busy={pending || props["aria-busy"]} className={workspaceButtonClass({ variant, small, className })}>
      {pending && <Spinner aria-hidden />}
      {children}
      {!reduced && <RippleButtonRipples aria-hidden color="color-mix(in srgb, currentColor 15%, transparent)" transition={{ duration: 0.18 }} />}
    </RippleButton>
  );
}

/** Ends a shortened list and opens the page with all of it. `aria-label` names that page and starts with the visible text. */
export function WorkspaceLink({ className, children, ...props }: ComponentProps<typeof Link> & { "aria-label": string }) {
  return (
    <Link {...props} className={cn("group/link control-focus inline-flex min-h-11 items-center gap-1 rounded-sm text-sm leading-5 font-medium text-primary underline decoration-input underline-offset-4 transition-colors duration-150 hover:decoration-current md:min-h-6", className)}>
      {children}<ArrowRight aria-hidden className="size-4 transition-transform duration-200 motion-safe:group-hover/link:translate-x-1" />
    </Link>
  );
}

export function WorkspaceTooltip({ label, trigger, delay = 350 }: { label: ReactNode; trigger: ReactElement; delay?: number }) {
  const reduced = useReducedMotion();
  const tooltipId = useId();
  const [open, setOpen] = useState(false);
  return (
    <Tooltip.Root open={open} onOpenChange={setOpen}>
      <Tooltip.Trigger delay={delay} render={trigger} aria-describedby={open ? tooltipId : undefined} />
      <Tooltip.Portal>
        <Tooltip.Positioner side="top" sideOffset={6} className="z-60">
          <Tooltip.Popup id={tooltipId} role="tooltip" transition={{ duration: reduced ? 0 : 0.14 }}
            className="max-w-[min(24rem,85vw)] rounded-md border bg-popover px-2 py-1 text-xs leading-4 wrap-anywhere text-foreground shadow-card">
            {label}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function OverflowText({ children, className }: { children: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let active = true;
    const measure = () => { if (active) setOverflow(element.scrollWidth > element.clientWidth + 1); };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    void document.fonts.ready.then(measure);
    return () => { active = false; observer.disconnect(); };
  }, [children, overflow]);
  const trigger = <span ref={ref} className={cn("control-focus block min-w-0 truncate rounded-sm", className)} tabIndex={overflow ? 0 : undefined}>{children}</span>;
  return overflow ? <WorkspaceTooltip label={children} trigger={trigger} /> : trigger;
}

type Option = { value: string; label: string; description?: string; detail?: string };
const mobileFilterText = "max-md:text-sm/5 max-md:font-normal";

export function WorkspaceCombobox({ id, label, options, value, onChange, disabled, icon, optionIcon, portalContainer, mobileFilter, compact }: {
  id: string;
  label: string;
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  icon?: "role" | "unit" | ((animate: boolean) => ReactNode);
  optionIcon?: (value: string) => ReactNode;
  portalContainer?: HTMLElement | null;
  mobileFilter?: boolean;
  compact?: boolean;
}) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const animate = open && !reduced;
  const selected = options.find((option) => option.value === value) ?? null;
  return (
    <Combobox.Root items={options} value={selected}
      itemToStringLabel={(option) => option.label} onValueChange={(option) => onChange(option?.value ?? "")}
      onOpenChange={setOpen} disabled={disabled} openOnInputClick>
      <div data-slot="workspace-combobox" className="relative min-w-0">
        {icon && <span data-slot="workspace-combobox-icon" className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-muted-foreground">
          {typeof icon === "function" ? icon(animate) : icon === "role" ? <Users size={15} animate={animate} aria-hidden /> : <Layers size={compact ? 16 : 15} animate={animate} animation="default-loop" aria-hidden />}
        </span>}
        <Combobox.Input id={id} placeholder={label} aria-label={label} title={selected?.label}
          className={cn("control-focus min-h-(--workspace-control) w-full rounded-md border border-input bg-control-surface py-1 pr-8 text-base leading-[1.125rem] md:text-[length:var(--workspace-text)] disabled:opacity-50",
            icon ? "pl-8" : "pl-(--workspace-control-x)", mobileFilter && mobileFilterText, compact && "max-md:min-h-11 max-md:text-[length:var(--workspace-text)]")} />
        <Combobox.Trigger aria-label={`Buka pilihan ${label.toLowerCase()}`}
          className="control-focus absolute inset-y-0 right-0 grid w-8 cursor-pointer place-items-center rounded-md text-muted-foreground">
          <ChevronDown className={compact ? "size-4" : "size-3.5"} aria-hidden />
        </Combobox.Trigger>
      </div>
      <Combobox.Portal container={portalContainer}>
        <Combobox.Positioner sideOffset={4} positionMethod={portalContainer ? "fixed" : undefined} className="z-60">
          <Combobox.Popup transition={{ duration: reduced ? 0 : 0.14, ease: "easeOut" }}
            className={cn("w-(--anchor-width) max-w-(--available-width) overflow-hidden rounded-md border bg-popover p-1 text-[length:var(--workspace-text)] shadow-overlay", mobileFilter && mobileFilterText)}>
            <Combobox.Empty className="px-2 py-1 text-muted-foreground">Tidak ada hasil.</Combobox.Empty>
            <Combobox.List className="max-h-[min(22rem,calc(var(--available-height)_-_10px))] overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable] overscroll-contain">
              {(option: Option) => {
                const content = (
                  <span className="flex min-w-0 flex-1 items-center gap-2 wrap-anywhere">
                    {optionIcon?.(option.value)}
                    {option.detail ? <span>
                      {option.label}
                      <span className="block text-xs text-muted-foreground">{option.detail}</span>
                    </span> : option.label}
                  </span>
                );
                return (
                  <Combobox.Item key={option.value} value={option} aria-description={option.description}
                    className="flex min-h-(--workspace-control) cursor-pointer items-center gap-2 rounded-sm px-2 py-1 translate-none! opacity-100! filter-none! data-highlighted:bg-secondary">
                    {option.description ? <WorkspaceTooltip label={option.description} trigger={content} /> : content}
                    <Combobox.ItemIndicator><Check className="size-3.5 text-primary" aria-hidden /></Combobox.ItemIndicator>
                  </Combobox.Item>
                );
              }}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}

export function WorkspaceField({ label, htmlFor, children, action }: { label: string; htmlFor: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={htmlFor} className="block text-xs leading-4 font-medium">{label}</label>
      {action ? <div className="flex items-center gap-2"><div className="min-w-0 flex-1">{children}</div>{action}</div> : children}
    </div>
  );
}
