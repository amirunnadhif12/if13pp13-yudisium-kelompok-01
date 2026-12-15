import type { Metadata } from "next";
import { YudisiumRequirements } from "@/components/admin/yudisium-requirements";
import { AdminPage } from "@/components/dashboard/admin-workspace";

export const metadata: Metadata = { title: "Persyaratan Yudisium | SIYudisium UISI" };

export default function YudisiumRequirementsPage() {
  return <AdminPage><YudisiumRequirements /></AdminPage>;
}
