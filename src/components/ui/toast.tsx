"use client";

import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from "lucide-react";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useToastCountdown } from "@/hooks/use-toast-countdown";
import { Button } from "@/components/ui/button";

const toastVariants = {
  success: { Icon: CircleCheck, duration: 6 },
  info: { Icon: Info, duration: 6 },
  warning: { Icon: TriangleAlert, duration: 8 },
  error: { Icon: CircleAlert, duration: 8 },
};

interface ToastMessage {
  variant: keyof typeof toastVariants;
  title: string;
  description?: string;
}

type QueuedToast = ToastMessage & { id: number };

const ToastContext = createContext<((message: ToastMessage) => void) | null>(null);
const ToastSlotContext = createContext<React.Dispatch<React.SetStateAction<HTMLDivElement | null>> | null>(null);

export function ToastSlot({ className }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const setSlot = useContext(ToastSlotContext);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !setSlot) return;
    const position = () => {
      element.style.setProperty("--toast-anchor-top", `${Math.max(0, element.getBoundingClientRect().top)}px`);
    };
    const observer = new ResizeObserver(position);
    if (element.parentElement) observer.observe(element.parentElement);
    observer.observe(document.body);
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, { passive: true, capture: true });
    setSlot(element);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      setSlot((current) => current === element ? null : current);
    };
  }, [setSlot]);
  return <div ref={ref} className={className} />;
}

function ToastCard({ toast, dismiss }: { toast: QueuedToast; dismiss: (id: number) => void }) {
  const isPresent = useIsPresent();
  const scope = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const { Icon, duration } = toastVariants[toast.variant];
  const complete = useCallback(() => dismiss(toast.id), [dismiss, toast.id]);

  useToastCountdown(scope, progress, duration, complete);

  return (
    <div
      ref={scope}
      className="toast-card"
      inert={!isPresent}
      data-toast-variant={toast.variant}
      onFocusCapture={(event) => {
        if (event.relatedTarget instanceof HTMLElement &&
            !event.currentTarget.contains(event.relatedTarget)) {
          previousFocus.current = event.relatedTarget;
        }
      }}
    >
      <div className="flex items-start gap-3 ps-4 pe-2 py-2">
        <Icon className="mt-3 size-5 shrink-0 text-[var(--toast-tone)]" aria-hidden="true" />
        <div className="min-w-0 flex-1 break-words py-3 text-sm">
          <p className="font-semibold text-foreground">{toast.title}</p>
          {toast.description && <p className="mt-1 text-muted-foreground">{toast.description}</p>}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Tutup notifikasi"
          onClick={() => {
            if (scope.current?.contains(document.activeElement) && previousFocus.current?.isConnected) {
              previousFocus.current.focus({ preventScroll: true });
            }
            complete();
          }}
        >
          <X aria-hidden="true" />
        </Button>
      </div>
      <div className="toast-progress" aria-hidden="true">
        <div ref={progress} />
      </div>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const reducedMotion = useReducedMotion();
  const sequence = useRef(0);
  const [queue, setQueue] = useState<QueuedToast[]>([]);
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const notify = useCallback((message: ToastMessage) => {
    const id = ++sequence.current;
    setQueue((current) => [...current, { ...message, id }]);
  }, []);
  const dismiss = useCallback((id: number) => {
    setQueue((current) => current.filter((message) => message.id !== id));
  }, []);
  const toast = queue[0];
  const announcement = toast && (
    <span key={toast.id}>{[toast.title, toast.description].filter(Boolean).join(". ")}</span>
  );

  return (
    <ToastContext.Provider value={notify}>
      {slot && createPortal(
        <AnimatePresence mode="wait">
          {toast && (
            <motion.div
              key={toast.id}
              className="toast-viewport"
              data-toast-viewport
              initial={reducedMotion ? false : { y: -6, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -6, opacity: 0, transition: { duration: reducedMotion ? 0 : 0.15, ease: "easeIn" } }}
              transition={{ duration: reducedMotion ? 0 : 0.19, ease: [0.16, 1, 0.3, 1] }}
            >
              <ToastCard toast={toast} dismiss={dismiss} />
            </motion.div>
          )}
        </AnimatePresence>,
        slot,
      )}
      <ToastSlotContext.Provider value={setSlot}>{children}</ToastSlotContext.Provider>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {toast?.variant !== "error" && announcement}
      </div>
      <div className="sr-only" aria-live="assertive" aria-atomic="true">
        {toast?.variant === "error" && announcement}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const notify = useContext(ToastContext);
  if (!notify) throw new Error("useToast must be used within ToastProvider.");
  return notify;
}
