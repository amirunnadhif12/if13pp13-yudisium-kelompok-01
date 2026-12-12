import type { ReactNode } from "react";

export default function AuthTemplate({ children }: { children: ReactNode }) {
  return (
    <div className="motion-safe:animate-in motion-safe:fade-in-85 motion-safe:slide-in-from-bottom-[6px] motion-safe:duration-180 motion-safe:ease-out">
      {children}
    </div>
  );
}
