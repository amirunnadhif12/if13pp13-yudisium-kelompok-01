"use client";

import Image from "next/image";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

const revealAfterMs = 220;

type LoadingOptions = {
  title: string;
  description?: string;
  scope?: "fullscreen" | "region";
  progress?: number;
};

export function BrandedLoadingBoundary({
  pending, children, scope = "fullscreen", title, description, progress,
}: LoadingOptions & { pending: boolean; children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => {
      previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setReady(true);
    }, revealAfterMs);
    return () => {
      window.clearTimeout(timer);
      setReady(false);
    };
  }, [pending]);

  const visible = pending && ready;
  const layer = (
    <AnimatePresence>
      {visible && (
        <LoadingLayer key="loading" title={title} description={description} progress={progress} scope={scope} previousFocus={previousFocus} />
      )}
    </AnimatePresence>
  );

  return (
    <div className={scope === "region" ? "relative isolate" : "contents"}>
      <div className="contents" inert={visible} aria-busy={pending || undefined}>{children}</div>
      {scope === "region" ? layer : <FullscreenPortal>{layer}</FullscreenPortal>}
    </div>
  );
}

function FullscreenPortal({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setMounted(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);
  return mounted ? createPortal(children, document.body) : null;
}

function LoadingLayer({
  title, description, scope, progress, previousFocus,
}: LoadingOptions & { previousFocus: RefObject<HTMLElement | null> }) {
  const present = useIsPresent();
  const reduced = useReducedMotion();
  const layer = useRef<HTMLDivElement>(null);
  const value = typeof progress === "number" && Number.isFinite(progress)
    ? Math.max(0, Math.min(100, progress))
    : undefined;

  useLayoutEffect(() => {
    if (!present) return;
    const currentLayer = layer.current;
    const target = previousFocus.current;
    if (scope === "region" && !currentLayer?.parentElement?.contains(target)) return;
    currentLayer?.focus({ preventScroll: true });
    return () => {
      queueMicrotask(() => {
        if (target?.isConnected && !target.closest("[inert]") &&
          (document.activeElement === document.body || document.activeElement === currentLayer)) {
          target.focus({ preventScroll: true });
        }
      });
    };
  }, [present, scope, previousFocus]);

  return (
    <motion.div
      ref={layer}
      tabIndex={present ? -1 : undefined}
      inert={!present}
      data-branded-loading={scope}
      data-loading-active={present || undefined}
      className={cn("branded-loading inset-0 z-[100] grid place-items-center overflow-auto p-4 outline-none",
        scope === "fullscreen" ? "fixed w-screen" : "absolute", !present && "pointer-events-none")}
      initial={reduced ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: reduced ? 0 : 0.14, ease: "easeOut" } }}
      transition={{ duration: reduced ? 0 : 0.18 }}
    >
      <motion.div
        className="branded-loading-panel w-full max-w-[20rem] rounded-lg border p-6 text-center sm:px-8"
        initial={reduced ? false : { scale: 0.98, opacity: 0.7, y: 4 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ duration: reduced ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
      >
        <div aria-hidden="true" className="branded-loading-lockup mx-auto mb-4 grid h-24 w-full max-w-[13.75rem] grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-3">
          <div className="branded-loading-symbol relative grid size-[5.5rem] place-items-center rounded-full">
            <Image src="/assets/auth/LogoSIYudisium2.png" width={72} height={72} alt="" loading="eager" className="relative" />
          </div>
          <picture className="branded-loading-wordmark">
            <source media="(prefers-color-scheme: dark)" srcSet="/assets/auth/LogoSIYudisium3.png" />
            <img src="/assets/auth/LogoSIYudisium1.png" width={709} height={354} alt="" className="max-w-none" />
          </picture>
        </div>
        <div role="status" aria-live="polite" aria-atomic="true">
          <p className="text-lg leading-6 font-semibold tracking-[-0.02em]">{title}</p>
          {description && <p className="mt-1 text-sm leading-5">{description}</p>}
        </div>
        <div role="progressbar" aria-label={title} aria-valuenow={value} className="branded-loading-track mx-auto mt-5 h-1 w-28 overflow-hidden rounded-full">
          <div
            className={cn("branded-loading-fill h-full rounded-full", value === undefined && "branded-loading-indeterminate w-1/2")}
            style={value === undefined ? undefined : { width: `${value}%` }}
          />
        </div>
      </motion.div>
    </motion.div>
  );
}
