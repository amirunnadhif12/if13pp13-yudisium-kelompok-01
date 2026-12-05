"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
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
  const activeUserId = status === "authenticated" ? user?.id : undefined;

  useEffect(() => {
    if (!activeUserId) return;
    let active = true;
    void fetchGoogleLinkStatus().then((data) => {
      if (active) setLinkState({ userId: activeUserId, data });
    });
    return () => {
      active = false;
    };
  }, [activeUserId]);

  const refreshUser = useCallback(async () => {
    setStatus("loading");
    setErrorMessage(null);
    setLinkState(null);

    const result = await fetchCurrentUser();
    if (result.status === "authenticated") {
      setUser(result.user);
      setStatus("authenticated");
      return;
    }

    if (result.status === "unavailable") {
      setUser(null);
      setErrorMessage(result.message);
      setStatus("unavailable");
      return;
    }

    setUser(null);
    setStatus("unauthenticated");
  }, []);

  useEffect(() => {
    let active = true;
    fetchCurrentUser().then((result) => {
      if (!active) return;
      if (result.status === "authenticated") {
        setUser(result.user);
        setStatus("authenticated");
      } else if (result.status === "unavailable") {
        setUser(null);
        setErrorMessage(result.message);
        setStatus("unavailable");
      } else {
        setUser(null);
        setStatus("unauthenticated");
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const setAuthenticatedUser = useCallback((nextUser: CurrentUser) => {
    setUser(nextUser);
    setErrorMessage(null);
    setStatus("authenticated");
  }, []);

  const clearAuth = useCallback(() => {
    setUser(null);
    setLinkState(null);
    setErrorMessage(null);
    setStatus("unauthenticated");
  }, []);

  const logout = useCallback(async () => {
    const result = await logoutUser();
    if (result.ok) {
      setUser(null);
      setLinkState(null);
      setErrorMessage(null);
      setStatus("unauthenticated");
    }
    return result;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        status,
        user,
        googleLinkStatus: activeUserId && linkState?.userId === activeUserId ? linkState.data : null,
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
