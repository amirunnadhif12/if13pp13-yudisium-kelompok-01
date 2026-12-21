"use client";

import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { AutoHeight } from "@animate-ui/react/primitives/effects/auto-height";
import { Tooltip } from "@animate-ui/react/primitives/base-ui/tooltip";
import { Eye, EyeOff } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type AuthFieldProps = ComponentProps<typeof Input> & {
  id: string;
  label: string;
  labelAction?: ReactNode;
  error?: string;
  feedback?: ReactNode;
};

const passwordIconClass = "col-start-1 row-start-1 motion-safe:transition-[opacity,scale] motion-safe:duration-150 motion-safe:ease-out";

export function AuthField({ id, label, labelAction, error, feedback, type, disabled, className, ...props }: AuthFieldProps) {
  const [visible, setVisible] = useState(false);
  const tooltipActions = useRef<Tooltip.Root.Actions>(null);
  const passwordField = type === "password";
  const passwordAction = `${visible ? "Sembunyikan" : "Tampilkan"} ${label.toLowerCase()}`;
  const describedBy = [props["aria-describedby"], error && `${id}-error`].filter(Boolean).join(" ");
  const errorMessage = error && (
    <p id={`${id}-error`} className="text-sm text-destructive motion-safe:animate-in motion-safe:fade-in-80 motion-safe:slide-in-from-top-[2px] motion-safe:duration-150 motion-safe:ease-out">
      {error}
    </p>
  );

  return (
    <div className="grid">
      {labelAction ? (
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <Label htmlFor={id}>{label}</Label>
          {labelAction}
        </div>
      ) : <Label htmlFor={id}>{label}</Label>}
      <div className={cn("mt-2", passwordField && "relative")}>
        <Input
          {...props}
          id={id}
          type={passwordField && visible ? "text" : type}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy || undefined}
          className={cn(passwordField && "auth-password-field pr-12", className)}
          onFocus={(event) => {
            tooltipActions.current?.close();
            props.onFocus?.(event);
          }}
        />
        {passwordField && (
          <Tooltip.Root
            actionsRef={tooltipActions}
            disabled={disabled}
            onOpenChange={(open, details) => {
              if (open && document.activeElement instanceof HTMLInputElement) details.cancel();
            }}
          >
            <Tooltip.Trigger
              delay={550}
              type="button"
              disabled={disabled}
              aria-label={passwordAction}
              className={buttonVariants({ variant: "ghost", size: "icon", className: "absolute inset-y-0 right-0 text-muted-foreground focus-visible:outline-offset-[-3px]" })}
              onClick={() => setVisible(!visible)}
            >
              <span className="grid place-items-center" aria-hidden>
                <Eye className={cn(passwordIconClass, visible && "opacity-0 motion-safe:scale-90")} />
                <EyeOff className={cn(passwordIconClass, !visible && "opacity-0 motion-safe:scale-90")} />
              </span>
            </Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Positioner side="top" align="end" sideOffset={8} className="z-50">
                <Tooltip.Popup data-slot="password-tooltip" className="max-w-48 origin-(--transform-origin) rounded-md bg-foreground px-2 py-1 text-xs font-medium text-background">
                  {passwordAction}
                </Tooltip.Popup>
              </Tooltip.Positioner>
            </Tooltip.Portal>
          </Tooltip.Root>
        )}
      </div>
      <AutoHeight initial={{ height: "auto" }} transition={{ duration: 0.18, ease: "easeOut" }}>
        {(error || feedback) && (
          <div className={cn("pt-2", feedback && "flex flex-wrap items-center gap-x-3 gap-y-1")}>
            {errorMessage}
            {feedback}
          </div>
        )}
      </AutoHeight>
    </div>
  );
}

export function useInvalidFieldFocus(errors: object) {
  const formRef = useRef<HTMLFormElement>(null);
  const focusInvalid = useRef(false);

  useEffect(() => {
    if (!focusInvalid.current) return;
    focusInvalid.current = false;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  function requestInvalidFocus() {
    focusInvalid.current = true;
  }

  return { formRef, requestInvalidFocus };
}
