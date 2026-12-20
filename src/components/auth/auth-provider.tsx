"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  fetchCurrentUser,
  fetchGoogleLinkStatus,
  logoutUser,
  type GoogleLinkStatus,
  type LogoutResult,
} from "@/lib/auth-client";
import type { CurrentUser } from "@/lib/auth-types";

export type AuthStatus =
  | "loading"
  | "authenticated"
  | "unauthenticated"
  | "unavailable";

interface AuthContextValue {
  status: AuthStatus;
  user: CurrentUser | null;
  googleLinkStatus: GoogleLinkStatus | null;
  googleLinkCheck: "loading" | "ready" | "unavailable";
  retryGoogleLinkCheck: () => void;
  rememberRegistration: (email: string) => void;
  takeRegistration: () => string | null;
  errorMessage: string | null;
  refreshUser: () => Promise<void>;
  setAuthenticatedUser: (user: CurrentUser) => void;
  clearAuth: () => void;
  logout: () => Promise<LogoutResult>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [linkState, setLinkState] = useState<{ userId: string; data: GoogleLinkStatus | null } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [linkAttempt, setLinkAttempt] = useState(0);
  const registrationEmail = useRef<string | null>(null);
  const sessionRequest = useRef<Promise<void> | null>(null);

  const rememberRegistration = useCallback((email: string) => {
    registrationEmail.current = email;
  }, []);

  const takeRegistration = useCallback(() => {
    const email = registrationEmail.current;
    registrationEmail.current = null;
    return email;
  }, []);

  const retryGoogleLinkCheck = useCallback(() => {
    setLinkState(null);
    setLinkAttempt((attempt) => attempt + 1);
  }, []);

  const activeUserId = status === "authenticated" ? user?.id : undefined;

  useEffect(() => {
    if (!activeUserId) return;
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      void fetchGoogleLinkStatus(controller.signal).then((data) => {
        if (!controller.signal.aborted) setLinkState({ userId: activeUserId, data });
      });
    });
    return () => controller.abort();
  }, [activeUserId, linkAttempt]);

  const refreshUser = useCallback(() => {
    if (sessionRequest.current) return sessionRequest.current;
    setStatus("loading");
    setErrorMessage(null);
    setLinkState(null);

    const request = fetchCurrentUser().then((result) => {
      if (sessionRequest.current !== request) return;
      sessionRequest.current = null;
      setUser(result.status === "authenticated" ? result.user : null);
      setErrorMessage(result.status === "unavailable" ? result.message : null);
      setStatus(result.status);
    });
    sessionRequest.current = request;
    return request;
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void refreshUser();
    });
    return () => {
      active = false;
    };
  }, [refreshUser]);

  const setAuthenticatedUser = useCallback((nextUser: CurrentUser) => {
    sessionRequest.current = null;
    setUser(nextUser);
    setErrorMessage(null);
    setStatus("authenticated");
  }, []);

  const clearAuth = useCallback(() => {
    sessionRequest.current = null;
    setUser(null);
    setLinkState(null);
    setErrorMessage(null);
    setStatus("unauthenticated");
  }, []);

  const logout = useCallback(async () => {
    const result = await logoutUser();
    if (result.ok) clearAuth();
    return result;
  }, [clearAuth]);

  const linkResult = activeUserId && linkState?.userId === activeUserId ? linkState : null;

  return (
    <AuthContext.Provider
      value={{
        status,
        user,
        googleLinkStatus: linkResult?.data ?? null,
        googleLinkCheck: linkResult ? (linkResult.data ? "ready" : "unavailable") : "loading",
        retryGoogleLinkCheck,
        rememberRegistration,
        takeRegistration,
        errorMessage,
        refreshUser,
        setAuthenticatedUser,
        clearAuth,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return ctx;
}
