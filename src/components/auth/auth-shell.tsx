import type { ReactNode } from "react";
import Image, { getImageProps } from "next/image";
import { AuthParticles } from "@/components/auth/auth-particles";
import { ToastSlot } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

const {
  props: { srcSet: graduationSources, sizes: graduationSizes, alt: graduationAlt, ...graduationImage },
} = getImageProps({
  src: "/assets/auth/wisuda.webp",
  alt: "Ilustrasi wisudawan di kampus UISI",
  fill: true,
  sizes: "40vw",
  loading: "eager",
  fetchPriority: "high",
  className: "object-cover object-[65%_65%]",
});

const transparentPixel = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

export function AuthShell({
  children,
  withPhoto = false,
  animateParticles = false,
  contentClassName,
}: {
  children: ReactNode;
  withPhoto?: boolean;
  animateParticles?: boolean;
  contentClassName?: string;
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
                sizes="132px"
                loading="eager"
                alt="SIYudisium UISI"
                className="absolute top-[-12.78px] left-[-5.93px] h-[65.56px] w-[131.3px] max-w-none"
              />
            </div>
          </div>
        </header>
        {withPhoto && (
          <div className="absolute inset-0 hidden lg:block">
            <picture>
              <source media="(min-width: 1024px)" srcSet={graduationSources} sizes={graduationSizes} />
              <img {...graduationImage} src={transparentPixel} alt={graduationAlt} />
            </picture>
            {animateParticles && <AuthParticles />}
          </div>
        )}
      </div>
      <main className={cn(
        "relative isolate grid min-w-0 px-6 py-8 sm:py-12",
        withPhoto && "bg-[radial-gradient(ellipse_at_50%_42%,var(--surface)_30%,var(--waiting-surface)_100%)] lg:py-4",
      )}>
        {animateParticles && <AuthParticles variant="form" />}
        <ToastSlot className="absolute inset-x-0 top-0 z-30" />
        <div className={cn(
          "relative z-10 w-full max-w-110 justify-self-center self-center",
          withPhoto && "max-lg:self-start lg:py-6 xl:py-8",
          contentClassName,
        )}>{children}</div>
      </main>
    </div>
  );
}
