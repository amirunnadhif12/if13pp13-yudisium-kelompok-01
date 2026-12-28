"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import type { AccountSettings } from "@/lib/account-settings";

export class AccountRequestError extends Error {
  constructor(message: string, readonly code?: string, readonly fields: { field: string; message: string }[] = []) { super(message); }
}

interface AccountContextValue {
  account: AccountSettings | null;
  failed: boolean;
  reload: () => void;
  avatarUrl: string | null;
  /** Calls /api/account and ends the local session on 401. A returned account replaces the shared one. */
  request: (path: "" | "/avatar" | "/password", init: RequestInit) => Promise<void>;
}

const AccountContext = createContext<AccountContextValue | null>(null);

export function AccountProvider({ children }: { children: ReactNode }) {
  const { clearAuth } = useAuth();
  const [account, setAccount] = useState<AccountSettings | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/account", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const { data } = await response.json() as { data: AccountSettings };
        setAccount(data);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);

  const reload = useCallback(() => {
    setFailed(false);
    setAttempt((value) => value + 1);
  }, []);

  const request = useCallback<AccountContextValue["request"]>(async (path, init) => {
    const response = await fetch("/api/account" + path, init)
      .catch(() => { throw new AccountRequestError("Server tidak dapat dihubungi. Periksa koneksi, lalu coba lagi."); });
    if (response.status === 401) clearAuth();
    const payload = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) {
      throw new AccountRequestError(payload?.error?.message ?? "Perubahan belum tersimpan. Coba lagi.", payload?.error?.code, payload?.error?.fields);
    }
    if (payload?.data) setAccount(payload.data);
  }, [clearAuth]);

  const value = useMemo(() => ({
    account, failed, reload, request,
    avatarUrl: account?.avatarUpdatedAt ? `/api/account/avatar?v=${encodeURIComponent(account.avatarUpdatedAt)}` : null,
  }), [account, failed, reload, request]);

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount() {
  const value = useContext(AccountContext);
  if (!value) throw new Error("useAccount must be used within DashboardShell.");
  return value;
}
