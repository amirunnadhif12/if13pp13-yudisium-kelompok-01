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
  canLinkGoogle: boolean | null;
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
  const [canLinkGoogle, setCanLinkGoogle] = useState<boolean | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const syncLinkStatus = useCallback(async () => {
    const linkStatus = await fetchGoogleLinkStatus();
    setCanLinkGoogle(linkStatus ? linkStatus.canLinkGoogle : null);
  }, []);

  const refreshUser = useCallback(async () => {
    setStatus("loading");
    setErrorMessage(null);

    const result = await fetchCurrentUser();
    if (result.status === "authenticated") {
      setUser(result.user);
      setStatus("authenticated");
      await syncLinkStatus();
      return;
    }

    if (result.status === "unavailable") {
      setUser(null);
      setCanLinkGoogle(null);
      setErrorMessage(result.message);
      setStatus("unavailable");
      return;
    }

    setUser(null);
    setCanLinkGoogle(null);
    setStatus("unauthenticated");
  }, [syncLinkStatus]);

  useEffect(() => {
    let active = true;
    fetchCurrentUser().then(async (result) => {
      if (!active) return;
      if (result.status === "authenticated") {
        setUser(result.user);
        setStatus("authenticated");
        const linkStatus = await fetchGoogleLinkStatus();
        if (active) {
          setCanLinkGoogle(linkStatus ? linkStatus.canLinkGoogle : null);
        }
      } else if (result.status === "unavailable") {
        setUser(null);
        setCanLinkGoogle(null);
        setErrorMessage(result.message);
        setStatus("unavailable");
      } else {
        setUser(null);
        setCanLinkGoogle(null);
        setStatus("unauthenticated");
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const setAuthenticatedUser = useCallback(
    (nextUser: CurrentUser) => {
      setUser(nextUser);
      setErrorMessage(null);
      setStatus("authenticated");
      void syncLinkStatus();
    },
    [syncLinkStatus]
  );

  const clearAuth = useCallback(() => {
    setUser(null);
    setCanLinkGoogle(null);
    setErrorMessage(null);
    setStatus("unauthenticated");
  }, []);

  const logout = useCallback(async () => {
    const result = await logoutUser();
    if (result.ok) {
      setUser(null);
      setCanLinkGoogle(null);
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
        canLinkGoogle,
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
