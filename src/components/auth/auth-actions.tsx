"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { RippleButton, RippleButtonRipples } from "@animate-ui/react/primitives/buttons/ripple";
import { HighlightText } from "@animate-ui/react/primitives/texts/highlight";
import { motion, useReducedMotion } from "motion/react";
import { buttonVariants } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

const MotionLink = motion.create(Link);

export function AuthSubmitButton({ children, disabled, pending }: { children: ReactNode; disabled?: boolean; pending?: boolean }) {
  return (
    <RippleButton
      type="submit"
      disabled={disabled || pending}
      aria-busy={pending}
      tapScale={0.985}
      className={buttonVariants({ className: "active:bg-primary-hover" })}
    >
      {pending && <Spinner aria-hidden />}
      {children}
      <RippleButtonRipples
        aria-hidden
        color="color-mix(in srgb, var(--primary-foreground) 38%, transparent)"
        scale={16}
        transition={{ duration: 0.2, ease: "easeOut" }}
      />
    </RippleButton>
  );
}

export function AuthSwitchLink({ children, href }: {
  children: string;
  href: "/sign-in" | "/sign-up" | "/forgot-password" | "https://accounts.google.com/signin/recovery";
}) {
  const reducedMotion = useReducedMotion();

  return (
    <MotionLink
      href={href}
      initial={false}
      animate="idle"
      whileHover="highlighted"
      whileFocus="highlighted"
      whileTap="highlighted"
      className="control-focus group inline-flex min-h-[var(--control-min-height)] items-center rounded-sm font-semibold text-primary hover:text-primary-hover motion-safe:transition-colors motion-safe:duration-150"
    >
      <HighlightText
        text={children}
        animate={undefined}
        initial={false}
        variants={{ idle: { backgroundSize: "0% 100%" }, highlighted: { backgroundSize: "100% 100%" } }}
        transition={{ duration: reducedMotion ? 0 : 0.18, ease: "easeOut" }}
        className="rounded-sm bg-linear-to-r from-secondary to-secondary px-1 underline decoration-1 underline-offset-4 group-hover:decoration-2 group-focus-visible:decoration-2"
      />
    </MotionLink>
  );
}
