"use client";

import { Magnetic } from "@animate-ui/react/primitives/effects/magnetic";
import { animate, motion, useReducedMotion } from "motion/react";
import { useLayoutEffect, useRef, type PointerEvent, type ReactNode } from "react";

const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";
/** Starts from wherever the highlight is, so a quick second click never waits for the first. */
export const highlightSpring = { type: "spring", visualDuration: 0.22, bounce: 0.12 } as const;

/** How long a table row takes to reach its new place. Shared, so every table sorts at the same pace. */
export const ROW_MOVE_MS = 320;

function canAnimate() {
  return document.visibilityState === "visible" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Forward enters from the right, back from the left. Moves the children, so fixed and sticky ones keep their place. */
export function slideChildren(parent: Element | null, direction: 1 | -1) {
  if (!parent || !canAnimate()) return;
  for (const child of parent.children) {
    child.animate(
      [{ opacity: 0, transform: `translateX(${direction * 12}px)` }, { opacity: 1, transform: "none" }],
      { duration: 200, easing: EASE_OUT },
    );
  }
}

/**
 * Lets people follow rows marked with data-row. Reordered rows travel to their new place, new rows rise in,
 * and another page slides in from its own direction.
 */
export function useRowMotion(page: number) {
  const root = useRef<HTMLDivElement>(null);
  const previous = useRef({ order: "", page, tops: new Map<string, number>() });
  const running = useRef(new Map<string, Animation>());

  useLayoutEffect(() => {
    const rows = [...root.current?.querySelectorAll<HTMLElement>("[data-row]") ?? []].filter((row) => row.offsetParent);
    const before = previous.current;
    // offsetTop ignores transforms, so it is the resting place even while a row is still moving.
    const tops = new Map(rows.map((row) => [row.dataset.row ?? "", row.offsetTop]));
    const order = [...tops.keys()].join("|");
    previous.current = { order, page, tops };
    if (order === before.order || !before.order || !rows.length || !canAnimate()) return;

    const play = (row: HTMLElement, from: Keyframe, duration: number) => {
      const id = row.dataset.row ?? "";
      running.current.get(id)?.cancel();
      const animation = row.animate([from, { opacity: 1, transform: "none" }], { duration, easing: EASE_OUT });
      running.current.set(id, animation);
      const forget = () => { if (running.current.get(id) === animation) running.current.delete(id); };
      animation.finished.then(forget, forget);
      return animation;
    };

    if (page !== before.page && !rows.some((row) => before.tops.has(row.dataset.row ?? ""))) {
      const scroller = rows[0].closest<HTMLElement>('[data-slot="table-container"]');
      const clip = scroller && scroller.scrollWidth <= scroller.clientWidth;
      if (clip) scroller.style.overflowX = "clip";
      const from = { opacity: 0, transform: `translateX(${page > before.page ? 12 : -12}px)` };
      const animations = rows.map((row) => play(row, from, 200).finished);
      if (clip) void Promise.allSettled(animations).then(() => { scroller.style.overflowX = ""; });
      return;
    }
    for (const row of rows) {
      const oldTop = before.tops.get(row.dataset.row ?? "");
      if (oldTop === undefined) {
        play(row, { opacity: 0, transform: "translateY(12px)" }, ROW_MOVE_MS);
        continue;
      }
      const offset = running.current.has(row.dataset.row ?? "") ? new DOMMatrix(getComputedStyle(row).transform).m42 : 0;
      const distance = oldTop + offset - row.offsetTop;
      if (distance) play(row, { opacity: 1, transform: `translateY(${distance}px)` }, ROW_MOVE_MS);
    }
  });

  return root;
}

/** Counts from the last value shown to the new one. `memory` keeps that value while the number is unmounted. */
export function CountUp({ value, format, memory, id = "" }: {
  value: number;
  format: (value: number) => string;
  memory?: Map<string, number>;
  id?: string;
}) {
  const element = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  useLayoutEffect(() => {
    const from = memory?.get(id) ?? shown.current;
    const write = (next: number) => {
      shown.current = next;
      memory?.set(id, next);
      if (element.current) element.current.textContent = format(next);
    };
    if (from === value || !canAnimate()) {
      write(value);
      return;
    }
    write(from);
    const controls = animate(from, value, { duration: 0.4, ease: "easeOut", onUpdate: (next) => write(Math.round(next)) });
    return () => controls.stop();
  }, [value, format, memory, id]);
  return <span ref={element}>{format(value)}</span>;
}

/** Moves the light on the [data-spotlight] card under the pointer. The light itself is in globals.css. */
export function followSpotlight(event: PointerEvent<HTMLElement>) {
  const card = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-spotlight]") : null;
  if (!card || event.pointerType !== "mouse") return;
  const box = card.getBoundingClientRect();
  card.style.setProperty("--spot-x", `${event.clientX - box.left}px`);
  card.style.setProperty("--spot-y", `${event.clientY - box.top}px`);
}

/** For the one main action of a page. It leans a few pixels at most, so it stays easy to hit. */
export function MagneticAction({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <Magnetic onlyOnHover strength={0.2} range={120} springOptions={{ stiffness: 320, damping: 24, mass: 0.5 }} className={className}>
      {children}
    </Magnetic>
  );
}

// Both shapes use the same five curves, so one can bend into the other.
const SUN = "M16 12C16 14.209 14.209 16 12 16C9.791 16 8 14.209 8 12C8 9.791 9.791 8 12 8C13.061 8 14.078 8.422 14.828 9.172C15.578 9.922 16 10.939 16 12Z";
const MOON = "M21 12C21 16.971 16.971 21 12 21C7.029 21 3 16.971 3 12C3 7.029 7.029 3 12 3C9.515 5.485 9.515 9.515 12 12C14.485 14.485 18.515 14.485 21 12Z";

export function ThemeIcon({ dark }: { dark: boolean }) {
  const reduced = useReducedMotion();
  const transition = { duration: reduced ? 0 : 0.3, ease: [0.22, 1, 0.36, 1] as const };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <motion.path initial={false} animate={{ d: dark ? MOON : SUN }} transition={transition} />
      <motion.path
        d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"
        initial={false} animate={{ opacity: dark ? 0 : 1, scale: dark ? 0.5 : 1, rotate: dark ? 45 : 0 }} transition={transition}
      />
    </svg>
  );
}
