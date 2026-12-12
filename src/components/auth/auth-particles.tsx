"use client";

import { useEffect, useRef } from "react";

/*
 * Adapted from Magic UI Particles (https://magicui.design/docs/components/particles).
 *
 * MIT License
 *
 * Copyright (c) Magic UI
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
const duration = 3800;

export function AuthParticles({ variant = "illustration" }: { variant?: "illustration" | "form" }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const canAnimate = window.matchMedia("(min-width: 64rem) and (prefers-reduced-motion: no-preference)");
    const frameForm = variant === "form";
    const circles = Array.from({ length: frameForm ? 26 : 14 }, (_, index) => ({
      x: 0.06 + Math.random() * 0.88,
      y: 0.07 + Math.random() * (frameForm ? 0.85 : 0.48),
      radius: frameForm ? 1.6 + Math.random() * 2.1 : 1 + Math.random() * 1.6,
      alpha: frameForm ? 0.24 + Math.random() * 0.13 : 0.27 + Math.random() * 0.17,
      dx: (Math.random() - 0.5) * (frameForm ? 0.006 : 0.012),
      dy: -(0.003 + Math.random() * 0.005),
      right: index % 2 === 1,
    }));

    let frame = 0;
    let elapsed = 0;
    let lastFrame: number | undefined;
    let width = 0;
    let height = 0;

    const draw = (now: number) => {
      if (lastFrame !== undefined) elapsed += Math.min(now - lastFrame, 50);
      lastFrame = now;
      const fade = Math.min(elapsed / 200, 1);
      const offsetTime = frameForm ? duration * Math.sin(elapsed / duration) : Math.min(elapsed, duration);
      const gutter = (width - 440) / 2 - 24;
      context.clearRect(0, 0, width, height);

      for (const circle of circles) {
        const inset = 16 + Math.max(0, gutter - 16) * circle.x;
        const x = frameForm ? (circle.right ? width - inset : inset) : circle.x * width;
        context.globalAlpha = circle.alpha * fade;
        context.beginPath();
        context.arc(
          x + circle.dx * offsetTime,
          circle.y * height + circle.dy * offsetTime,
          circle.radius,
          0,
          2 * Math.PI,
        );
        context.fill();
      }

      if (frameForm || elapsed < duration) frame = requestAnimationFrame(draw);
    };

    const syncCanvas = () => {
      cancelAnimationFrame(frame);
      lastFrame = undefined;
      if (!canAnimate.matches) return;

      width = canvas.clientWidth;
      height = canvas.clientHeight;
      if (!width || !height) return;

      const ratio = Math.min(window.devicePixelRatio, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const color = frameForm ? "--muted-foreground" : "--surface";
      context.fillStyle = getComputedStyle(canvas).getPropertyValue(color).trim();
      draw(performance.now());
    };

    const resize = new ResizeObserver(syncCanvas);
    resize.observe(canvas);
    canAnimate.addEventListener("change", syncCanvas);
    syncCanvas();

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      canAnimate.removeEventListener("change", syncCanvas);
    };
  }, [variant]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-auth-particles={variant}
      className="pointer-events-none absolute inset-0 hidden size-full motion-safe:lg:block"
    />
  );
}
