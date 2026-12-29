"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { STUDENT_HOME_PATH } from "@/lib/student-paths";

const KEY = "siyudisium:return-to";

function takePath() {
  try {
    const path = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return path?.startsWith(`${STUDENT_HOME_PATH}/`) ? path : null;
  } catch {
    return null;
  }
}

/** Signing in always opens the portal's home page. This brings the student back to the page an email linked to. */
export function ReturnAfterSignIn() {
  const router = useRouter();
  const { status, user } = useAuth();
  const wasSignedIn = useRef(false);

  useEffect(() => {
    if (status === "authenticated" && user?.role === "mahasiswa" && user.profileComplete !== false) {
      wasSignedIn.current = true;
      const path = takePath();
      if (path && path !== location.pathname + location.hash) router.replace(path);
    } else if (status === "unauthenticated" && !wasSignedIn.current) {
      // Signing out on purpose must not bring the next person here.
      try {
        sessionStorage.setItem(KEY, location.pathname + location.hash);
      } catch {}
    }
  }, [status, user, router]);

  return null;
}
