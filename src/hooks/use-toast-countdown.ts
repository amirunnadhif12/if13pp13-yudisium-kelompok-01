"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import type { RefObject } from "react";

gsap.registerPlugin(useGSAP);

export function useToastCountdown(
  scope: RefObject<HTMLDivElement | null>,
  progress: RefObject<HTMLDivElement | null>,
  duration: number,
  onComplete: () => void,
) {
  useGSAP(() => {
    const card = scope.current;
    const bar = progress.current;
    if (!card || !bar) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const clock = { remaining: 1 };
    let hovering = window.matchMedia("(hover: hover)").matches && card.matches(":hover");
    let focused = card.contains(document.activeElement);
    let displayed = -1;

    const paint = () => {
      const remaining = reducedMotion.matches
        ? Math.ceil(clock.remaining * duration) / duration
        : clock.remaining;

      if (remaining !== displayed) {
        bar.style.setProperty("transform", `scaleX(${remaining})`);
        displayed = remaining;
      }
    };

    const timeline = gsap.timeline({ paused: true, onComplete });
    timeline.to(clock, { remaining: 0, duration, ease: "none", onUpdate: paint });

    const reconcilePause = () => {
      timeline.paused(hovering || focused || document.hidden);
    };
    const enter = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      hovering = true;
      reconcilePause();
    };
    const leave = () => {
      hovering = false;
      reconcilePause();
    };
    const focusIn = () => {
      focused = true;
      reconcilePause();
    };
    const focusOut = (event: FocusEvent) => {
      focused = event.relatedTarget instanceof Node && card.contains(event.relatedTarget);
      reconcilePause();
    };

    card.addEventListener("pointerenter", enter);
    card.addEventListener("pointerleave", leave);
    card.addEventListener("focusin", focusIn);
    card.addEventListener("focusout", focusOut);
    document.addEventListener("visibilitychange", reconcilePause);
    reducedMotion.addEventListener("change", paint);
    paint();
    reconcilePause();

    return () => {
      card.removeEventListener("pointerenter", enter);
      card.removeEventListener("pointerleave", leave);
      card.removeEventListener("focusin", focusIn);
      card.removeEventListener("focusout", focusOut);
      document.removeEventListener("visibilitychange", reconcilePause);
      reducedMotion.removeEventListener("change", paint);
      bar.style.removeProperty("transform");
    };
  }, { scope, dependencies: [duration, onComplete], revertOnUpdate: true });
}
