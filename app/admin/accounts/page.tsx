import AdminAccountDirectory from "@/components/admin-account-directory";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getAdminContextForPermission } from "@/lib/admin-auth";
import styles from "../operations.module.css";

export default async function AdminAccountsPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; status?: string }>;
}) {
  await connection();
  if (!(await getAdminContextForPermission("accounts.view"))) notFound();
  const { search = "", status = "all" } = await searchParams;
  return (
    <div className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>OPERATIONS / ACCOUNTS</p>
          <h1>Account management</h1>
          <p>Review recorded account balances and manage account status.</p>
        </div>
      </header>
      <AdminAccountDirectory initialSearch={search} initialStatus={status} />
    </div>
  );
}
