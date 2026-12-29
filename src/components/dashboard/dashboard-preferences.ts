"use client";

import { createContext, useContext, useMemo, useSyncExternalStore } from "react";
import { DEFAULT_DASHBOARD_FONT, isDashboardFont, type DashboardFont } from "./dashboard-fonts";
import type { Theme } from "./workspace-shell";

const THEME_KEY = "siyudisium-workspace-theme";
const FONT_KEY = "siyudisium-dashboard-font";
const SIDEBAR_KEY = "siyudisium-sidebar-open";
const DISPLAY_KEY = "siyudisium-dashboard-display";
const KEYS = [THEME_KEY, FONT_KEY, SIDEBAR_KEY, DISPLAY_KEY];

/** Stored per browser, like the theme and font. */
export interface DisplayPreferences {
  largeText: boolean;
  /** Admin menu links left out of the sidebar. They stay reachable from the command palette. */
  hiddenMenus: string[];
  attentionBadge: boolean;
}

const defaults: DisplayPreferences = { largeText: false, hiddenMenus: [], attentionBadge: true };

function parseDisplay(raw: string | null): DisplayPreferences {
  try {
    const stored: unknown = JSON.parse(raw ?? "null");
    if (!stored || typeof stored !== "object") return defaults;
    const { largeText, hiddenMenus, attentionBadge } = stored as Partial<Record<keyof DisplayPreferences, unknown>>;
    return {
      largeText: largeText === true,
      hiddenMenus: Array.isArray(hiddenMenus) ? hiddenMenus.filter((href): href is string => typeof href === "string") : [],
      attentionBadge: attentionBadge !== false,
    };
  } catch {
    return defaults;
  }
}

interface StoredPreferences {
  theme: Theme;
  font: DashboardFont;
  sidebarOpen: boolean;
  display: DisplayPreferences;
}

const serverPreferences: StoredPreferences = { theme: "system", font: DEFAULT_DASHBOARD_FONT, sidebarOpen: true, display: defaults };
const listeners = new Set<() => void>();
let cache: { raw: string; value: StoredPreferences } | undefined;

/**
 * The browser storage is the only source. Next keeps the pages people came from mounted but hidden, each with its own
 * DashboardShell, so a copy in the state of one shell would go stale in the others.
 */
export function getPreferences(): StoredPreferences {
  const values = KEYS.map((key) => localStorage.getItem(key));
  const raw = JSON.stringify(values);
  if (cache?.raw === raw) return cache.value;
  const [theme, font, sidebar, display] = values;
  const value: StoredPreferences = {
    theme: theme === "light" || theme === "dark" ? theme : "system",
    font: isDashboardFont(font) ? font : DEFAULT_DASHBOARD_FONT,
    sidebarOpen: sidebar !== "false",
    display: parseDisplay(display),
  };
  cache = { raw, value };
  return value;
}

/** Also hears changes made in another tab. */
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function store(key: string, value: string) {
  localStorage.setItem(key, value);
  listeners.forEach((listener) => listener());
}

const setters = {
  setTheme: (theme: Theme) => store(THEME_KEY, theme),
  setFont: (font: DashboardFont) => store(FONT_KEY, font),
  setSidebarOpen: (open: boolean) => store(SIDEBAR_KEY, String(open)),
  setDisplay: (change: Partial<DisplayPreferences>) => store(DISPLAY_KEY, JSON.stringify({ ...getPreferences().display, ...change })),
};

/** For DashboardShell. Everything inside it uses useDashboardPreferences. */
export function useStoredPreferences(): DashboardPreferences {
  const stored = useSyncExternalStore(subscribe, getPreferences, () => serverPreferences);
  return useMemo(() => ({ ...stored, ...setters }), [stored]);
}

export type DashboardPreferences = StoredPreferences & typeof setters;

export const DashboardPreferencesContext = createContext<DashboardPreferences | null>(null);

export function useDashboardPreferences() {
  const value = useContext(DashboardPreferencesContext);
  if (!value) throw new Error("useDashboardPreferences must be used within DashboardShell.");
  return value;
}
