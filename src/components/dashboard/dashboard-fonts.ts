import { Inter, Manrope } from "next/font/google";

const inter = Inter({ subsets: ["latin"], display: "swap", preload: false });
const manrope = Manrope({ subsets: ["latin"], display: "swap", preload: false });

export const DEFAULT_DASHBOARD_FONT = "geist";

/** `family` replaces Geist while a dashboard is mounted. Geist itself is loaded by the root layout. */
export const DASHBOARD_FONTS = [
  { value: "geist", label: "Geist", family: null },
  { value: "inter", label: "Inter", family: inter.style.fontFamily },
  { value: "manrope", label: "Manrope", family: manrope.style.fontFamily },
  { value: "system", label: "Bawaan perangkat", family: "ui-sans-serif, system-ui, sans-serif" },
] as const;

export type DashboardFont = (typeof DASHBOARD_FONTS)[number]["value"];

export function isDashboardFont(value: unknown): value is DashboardFont {
  return DASHBOARD_FONTS.some((font) => font.value === value);
}
