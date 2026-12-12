import type { ReactNode } from "react";
import Image from "next/image";
import { AuthParticles } from "@/components/auth/auth-particles";
import { ToastSlot } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

export function AuthShell({
  children,
  withPhoto = false,
  animateParticles = false,
  contentClassName,
  toastClassName,
}: {
  children: ReactNode;
  withPhoto?: boolean;
  animateParticles?: boolean;
  contentClassName?: string;
  toastClassName?: string;
}) {
  return (
    <div
      data-auth-photo={withPhoto || undefined}
      className={cn(
        "grid min-h-dvh grid-rows-[auto_1fr] bg-surface",
        withPhoto && "lg:grid-cols-[2fr_3fr] lg:grid-rows-[auto]",
      )}
    >
      <div className={cn(
        "min-w-0 border-b bg-background",
        withPhoto && "lg:sticky lg:top-0 lg:h-dvh lg:self-start lg:isolate lg:overflow-hidden lg:border-r lg:border-b-0",
      )}>
        <header className={cn("px-6 py-4 lg:px-8", withPhoto && "lg:relative lg:z-10")}>
          <div className={cn(withPhoto && "lg:w-fit lg:rounded-md lg:bg-surface/95 lg:px-3 lg:py-2")}>
            {/* The PNG's visible bounds are 643 × 216, offset by (32, 69). */}
            <div className="relative h-10 w-[119.1px] overflow-hidden">
              <Image
                src="/assets/auth/LogoSIYudisium1.png"
                width={709}
                height={354}
                alt="SIYudisium UISI"
                className="absolute -top-[12.78px] -left-[5.93px] h-[65.56px] w-[131.3px] max-w-none"
              />
            </div>
          </div>
        </header>
        {withPhoto && (
          <div className="absolute inset-0 hidden lg:block">
            <Image
              src="/assets/auth/wisuda.webp"
              fill
              sizes="(min-width: 1024px) 40vw, 0px"
              alt="Ilustrasi wisudawan di kampus UISI"
              className="object-cover object-[65%_65%]"
            />
            {animateParticles && <AuthParticles />}
          </div>
        )}
      </div>
      <main className={cn(
        "relative isolate grid min-w-0 grid-rows-[auto_1fr] px-6 py-8 sm:py-12",
        withPhoto && "bg-[radial-gradient(ellipse_at_50%_42%,var(--surface)_30%,var(--waiting-surface)_100%)] lg:grid-rows-[minmax(min-content,1fr)_auto_minmax(0,1fr)] lg:py-4",
      )}>
        {animateParticles && <AuthParticles variant="form" />}
        <ToastSlot className={cn("relative z-20 min-w-0", toastClassName)} />
        <div className={cn(
          "relative z-10 w-full max-w-[440px] justify-self-center self-center",
          withPhoto && "max-lg:self-start lg:py-6 xl:py-8",
          contentClassName,
        )}>{children}</div>
      </main>
    </div>
  );
}
