import { redirect } from "next/navigation";
import { getAdminContextForPermission } from "@/lib/admin-auth";
import AdminNotificationComposer from "@/components/admin-notification-composer";
import styles from "../operations.module.css";

export const instant = false;

export default async function AdminNotificationsPage() {
  const admin = await getAdminContextForPermission("customers.notify");
  if (!admin) redirect("/admin");

  return (
    <div className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>OPERATIONS / CUSTOMER COMMUNICATION</p>
          <h1>Notify users</h1>
          <p>Send an announcement to every customer or to selected users.</p>
        </div>
      </header>
      <AdminNotificationComposer />
    </div>
  );
}
