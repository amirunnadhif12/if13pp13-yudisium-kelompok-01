import { animate, useMotionValue, useReducedMotion, type AnimationPlaybackControls } from "motion/react";
import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";

/** The values of Animate UI's Spring. That component moves one loose element, so a scroll area can only borrow its physics. */
const SPRING = { stiffness: 200, damping: 16 };
const REACH = 64;
const MAX_BUMP_SPEED = 1200;
/** The farther past the edge, the heavier the pull. */
const stretch = (past: number) => Math.sign(past) * REACH * (1 - Math.exp(-Math.abs(past) / (2 * REACH)));

/**
 * Lets a mouse drag a horizontal scroll area, with leftover speed after letting go and a springy stop at both ends.
 * `pull` is the shift past the end: put it on the content as `x`, inside a wrapper that keeps the scroll width.
 * Touch keeps the scrolling and the bounce of its own system. Reduced motion only leaves plain dragging.
 */
export function useElasticScroll(ref: RefObject<HTMLDivElement | null>) {
  const reduced = useReducedMotion();
  const pull = useMotionValue(0);
  const motion = useRef<AnimationPlaybackControls | null>(null);
  const drag = useRef<{ startX: number; startAt: number; at: number; time: number; speed: number } | null>(null);
  const last = useRef({ left: 0, time: 0, touch: false });
  const [dragging, setDragging] = useState(false);

  useEffect(() => () => motion.current?.stop(), []);

  const place = (box: HTMLDivElement, at: number) => {
    const inside = Math.min(Math.max(at, 0), box.scrollWidth - box.clientWidth);
    box.scrollLeft = inside;
    pull.set(reduced ? 0 : -stretch(at - inside));
  };
  const stop = () => {
    motion.current?.stop();
    motion.current = null;
  };

  const release = (event: PointerEvent<HTMLDivElement>) => {
    const held = drag.current;
    if (!held) return;
    drag.current = null;
    setDragging(false);
    if (reduced) return;
    const box = event.currentTarget;
    const velocity = event.timeStamp - held.time > 80 ? 0 : held.speed * 1000;
    const max = box.scrollWidth - box.clientWidth;
    motion.current = animate(held.at, Math.min(Math.max(held.at + velocity, 0), max), {
      type: "inertia", velocity, min: 0, max, power: 0.3, timeConstant: 250,
      bounceStiffness: SPRING.stiffness, bounceDamping: SPRING.damping,
      onUpdate: (at) => place(box, at),
      onComplete: () => { motion.current = null; },
    });
  };

  return {
    pull,
    dragging,
    handlers: {
      onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
        const box = event.currentTarget;
        last.current.touch = event.pointerType !== "mouse";
        stop();
        pull.set(0);
        // Below the content is the scrollbar, which the browser handles.
        const onScrollbar = event.target === box && event.nativeEvent.offsetY > box.clientHeight;
        if (last.current.touch || event.button !== 0 || onScrollbar || box.scrollWidth <= box.clientWidth) return;
        drag.current = { startX: event.clientX, startAt: box.scrollLeft, at: box.scrollLeft, time: event.timeStamp, speed: 0 };
        box.setPointerCapture(event.pointerId);
        setDragging(true);
      },
      onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
        const held = drag.current;
        if (!held) return;
        const at = held.startAt - (event.clientX - held.startX);
        held.speed = 0.8 * (at - held.at) / Math.max(event.timeStamp - held.time, 1) + 0.2 * held.speed;
        held.at = at;
        held.time = event.timeStamp;
        place(event.currentTarget, at);
      },
      onPointerUp: release,
      onPointerCancel: release,
      onWheel: () => {
        last.current.touch = false;
        if (motion.current) { stop(); pull.set(0); }
      },
      // Otherwise the leftover speed of a drag would undo the arrow keys, Home, and End.
      onKeyDown: () => {
        last.current.touch = false;
        if (motion.current) { stop(); pull.set(0); }
      },
      // The scrollbar, the wheel, and the keyboard arrive here. Reaching an end at speed gives a small bounce.
      onScroll: () => {
        const box = ref.current;
        if (!box) return;
        const { left, time, touch } = last.current;
        const now = performance.now(), max = box.scrollWidth - box.clientWidth;
        const atEnd = (value: number) => value <= 1 || value >= max - 1;
        const speed = (box.scrollLeft - left) / Math.max(now - time, 8) * 1000;
        last.current = { left: box.scrollLeft, time: now, touch };
        if (reduced || touch || drag.current || motion.current || max <= 0 || !atEnd(box.scrollLeft) || atEnd(left) || now - time > 200) return;
        const velocity = -Math.sign(speed) * Math.min(Math.abs(speed), MAX_BUMP_SPEED);
        motion.current = animate(pull, 0, { type: "spring", ...SPRING, velocity, onComplete: () => { motion.current = null; } });
      },
    },
  };
}
