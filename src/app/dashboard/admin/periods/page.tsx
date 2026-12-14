import type { Metadata } from "next";
import { YudisiumPeriods } from "@/components/admin/yudisium-periods";
import { AdminPage } from "@/components/dashboard/admin-workspace";

export const metadata: Metadata = { title: "Periode Yudisium | SIYudisium UISI" };

export default function YudisiumPeriodsPage() {
  return <AdminPage><YudisiumPeriods /></AdminPage>;
}
