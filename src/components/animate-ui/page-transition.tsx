"use client";

import { blur, ease } from "@animate-ui/react/utils/motion";
import { useLayoutEffect, useRef, type ReactNode } from "react";

export function PageTransition({ pageKey, children }: {
  pageKey: string;
  children: ReactNode;
}) {
  const content = useRef<HTMLDivElement>(null);
  const previousPage = useRef(pageKey);

  useLayoutEffect(() => {
    const changed = previousPage.current !== pageKey;
    previousPage.current = pageKey;
    const element = content.current;
    if (
      !changed || !element ||
      document.visibilityState !== "visible" ||
      typeof document.startViewTransition !== "function" ||
      typeof element.animate !== "function"
    ) return;

    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (preference.matches) return;

    const animation = element.animate(
      [{ opacity: 0, filter: blur.panel }, { opacity: 1, filter: "blur(0px)" }],
      { duration: 240, easing: `cubic-bezier(${ease.out.join(",")})` },
    );

    const detach = () => {
      document.removeEventListener("visibilitychange", stopWhenIneligible);
      preference.removeEventListener("change", stopWhenIneligible);
    };
    const stop = () => {
      detach();
      animation.cancel();
    };
    const stopWhenIneligible = () => {
      if (document.visibilityState !== "visible" || preference.matches) stop();
    };

    document.addEventListener("visibilitychange", stopWhenIneligible);
    preference.addEventListener("change", stopWhenIneligible);
    void animation.finished.then(detach, detach);
    return stop;
  }, [pageKey]);

  return <div ref={content} data-slot="page-transition">{children}</div>;
}
