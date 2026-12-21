import AdminCustomerDirectory from "@/components/admin-customer-directory";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getAdminContextForPermission } from "@/lib/admin-auth";
import styles from "../operations.module.css";

type AdminCustomersPageProps = {
  searchParams: Promise<{ search?: string; status?: string }>;
};

export default async function AdminCustomersPage({ searchParams }: AdminCustomersPageProps) {
  await connection();
  if (!(await getAdminContextForPermission("customers.view"))) notFound();
  const { search = "", status = "all" } = await searchParams;
  return (
    <div className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>OPERATIONS / CUSTOMERS</p>
          <h1>Customer directory</h1>
          <p>Review customer records and manage account access.</p>
        </div>
      </header>
      <AdminCustomerDirectory initialSearch={search} initialStatus={status} />
    </div>
  );
}
