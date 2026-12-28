"use client";

import { createContext, useContext } from "react";
import type { DashboardFont } from "./dashboard-fonts";
import type { Theme } from "./workspace-shell";

const DISPLAY_KEY = "siyudisium-dashboard-display";

/** Stored per browser, like the theme and font. */
export interface DisplayPreferences {
  largeText: boolean;
  /** Admin menu links left out of the sidebar. They stay reachable from the command palette. */
  hiddenMenus: string[];
  attentionBadge: boolean;
}

const defaults: DisplayPreferences = { largeText: false, hiddenMenus: [], attentionBadge: true };

export function readDisplayPreferences(): DisplayPreferences {
  if (typeof window === "undefined") return defaults;
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(DISPLAY_KEY) ?? "null");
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

export function saveDisplayPreferences(value: DisplayPreferences) {
  localStorage.setItem(DISPLAY_KEY, JSON.stringify(value));
}

export interface DashboardPreferences {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  font: DashboardFont;
  setFont: (font: DashboardFont) => void;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  display: DisplayPreferences;
  setDisplay: (change: Partial<DisplayPreferences>) => void;
}

export const DashboardPreferencesContext = createContext<DashboardPreferences | null>(null);

export function useDashboardPreferences() {
  const value = useContext(DashboardPreferencesContext);
  if (!value) throw new Error("useDashboardPreferences must be used within DashboardShell.");
  return value;
}
