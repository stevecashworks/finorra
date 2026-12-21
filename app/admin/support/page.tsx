import { redirect } from "next/navigation";
import AdminSupportInbox from "@/components/admin-support-inbox";
import { getAdminContextForPermission } from "@/lib/admin-auth";
import styles from "../operations.module.css";

export const instant = false;

export default async function AdminSupportPage() {
  const admin = await getAdminContextForPermission("customers.support");
  if (!admin) redirect("/admin");

  return (
    <div className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>OPERATIONS / CUSTOMER SUPPORT</p>
          <h1>Support chat</h1>
          <p>Reply to customer messages and manage chat and email alert settings.</p>
        </div>
      </header>
      <AdminSupportInbox adminEmail={admin.email} />
    </div>
  );
}
