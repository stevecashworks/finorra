import AdminAuditLog from "@/components/admin-audit-log";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getAdminContextForPermission } from "@/lib/admin-auth";
import styles from "../operations.module.css";

export default async function AdminAuditPage() {
  await connection();
  if (!(await getAdminContextForPermission("audit_logs.view"))) notFound();
  return (
    <div className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>GOVERNANCE / AUDIT</p>
          <h1>Administrative audit log</h1>
          <p>Append-only record of administrative changes made through this console.</p>
        </div>
      </header>
      <AdminAuditLog />
    </div>
  );
}
