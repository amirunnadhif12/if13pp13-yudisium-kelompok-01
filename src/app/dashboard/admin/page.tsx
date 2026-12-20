import { AdminDashboard } from "@/components/admin/admin-dashboard";
import styles from "@/components/admin/admin-dashboard.module.css";
import { AdminPage } from "@/components/dashboard/admin-workspace";

export default function DashboardAdminPage() {
  return (
    <AdminPage className={`${styles.dashboard} min-h-[calc(100svh-3.5rem)] bg-background text-foreground`}>
      <AdminDashboard />
    </AdminPage>
  );
}
